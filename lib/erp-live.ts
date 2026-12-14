'use client';

import type { RealtimeChannel } from '@supabase/supabase-js';
import { createBlankLedger, type ErpSeedData } from './erp-seed';
import { applyRows, buildLedger, diffLedger, type Change, type RowIndex, type SnapshotRow } from './erp-sync';
import { supabase } from './supabase-browser';

export type SyncStatus = 'loading' | 'saved' | 'saving' | 'offline';

type Hooks = {
  /** Shows a ledger that came from the server (first load, another user's change, or a rollback). */
  render: (data: ErpSeedData) => void;
  status: (status: SyncStatus) => void;
  warn: (title: string, detail: string) => void;
};

type Snapshot = { revision: number; records: SnapshotRow[] };

const POLL_MS = 20_000;

/**
 * Keeps the ERP ledger in Supabase. Local changes show at once and are saved in order; each save
 * names the revision it was based on, so if another user saved first the server refuses it and the
 * ledger reloads instead of overwriting their work. Other users' saves arrive through Realtime
 * (with a slow poll as a fallback) and are fetched as just the rows that changed.
 */
export class LiveLedger {
  private index: RowIndex = new Map();
  private revision = 0;
  private data: ErpSeedData | null = null;
  private queue: Change[][] = [];
  private saving = false;
  private pulling = false;
  private remoteWaiting = false;
  private localEdits = 0;
  private stopped = false;
  private channel: RealtimeChannel | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly onFocus = () => { if (document.visibilityState === 'visible') void this.pull(); };

  constructor(private readonly hooks: Hooks) {}

  get ready() { return this.data !== null; }
  get pending() { return this.queue.length > 0 || this.saving; }
  current() { return this.data; }

  async start() {
    this.hooks.status('loading');
    await this.reload();
    if (this.stopped) return;
    const client = supabase();
    this.channel = client.channel('erp-revision')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'erp_revision' }, () => { void this.pull(); })
      .subscribe();
    this.timer = setInterval(() => { void this.pull(); }, POLL_MS);
    document.addEventListener('visibilitychange', this.onFocus);
    window.addEventListener('focus', this.onFocus);
  }

  stop() {
    this.stopped = true;
    if (this.channel) void supabase().removeChannel(this.channel);
    clearInterval(this.timer);
    document.removeEventListener('visibilitychange', this.onFocus);
    window.removeEventListener('focus', this.onFocus);
  }

  /** Applies a change locally and queues it for saving. */
  commit(next: ErpSeedData) {
    if (!this.data) throw new Error('The ledger is still loading. Try again once it opens.');
    const changes = diffLedger(this.data, next, this.index);
    this.data = next;
    if (!changes.length) return;
    this.localEdits += 1;
    this.queue.push(changes);
    void this.flush();
  }

  private async snapshot(since: number): Promise<Snapshot> {
    const { data, error } = await supabase().rpc('erp_snapshot', { p_since: since });
    if (error) throw error;
    return data as unknown as Snapshot;
  }

  private async reload() {
    for (let attempt = 0; !this.stopped; attempt += 1) {
      try {
        const snapshot = await this.snapshot(0);
        const index: RowIndex = new Map();
        applyRows(index, snapshot.records);
        this.index = index;
        this.revision = snapshot.revision;
        this.queue = [];
        if (snapshot.revision === 0) {
          // A brand-new database: start the books with the chart of accounts and nothing else.
          this.data = buildLedger(index);
          this.commit(createBlankLedger());
        } else {
          this.data = buildLedger(index);
        }
        this.hooks.render(this.data);
        this.hooks.status(this.queue.length ? 'saving' : 'saved');
        return;
      } catch {
        this.hooks.status('offline');
        await wait(Math.min(30_000, 1000 * 2 ** attempt));
      }
    }
  }

  private async flush() {
    if (this.saving) return;
    this.saving = true;
    this.hooks.status('saving');
    let attempt = 0;
    while (this.queue.length && !this.stopped) {
      const { data, error } = await supabase().rpc('commit_erp_changes', { p_base: this.revision, p_changes: this.queue[0] as never });
      if (!error) {
        this.revision = Number(data);
        this.queue.shift();
        attempt = 0;
        continue;
      }
      if (error.message === 'stale_revision' || error.code === '42501' || error.code === '22023' || error.code === '23514') {
        const stale = error.message === 'stale_revision';
        this.queue = [];
        this.hooks.warn(stale ? 'Your last change was not saved' : 'This change could not be saved',
          stale ? 'Someone else saved a change at the same moment. The ledger has been refreshed: please enter it again.'
            : error.message);
        this.saving = false;
        await this.reload();
        return;
      }
      // Network trouble: keep the change and try again.
      this.hooks.status('offline');
      await wait(Math.min(30_000, 1000 * 2 ** attempt));
      attempt += 1;
      this.hooks.status('saving');
    }
    this.saving = false;
    this.hooks.status('saved');
    if (this.remoteWaiting) void this.pull();
  }

  /** Fetches rows other users saved since our revision. */
  private async pull() {
    if (!this.data || this.stopped) return;
    if (this.pending || this.pulling) { this.remoteWaiting = true; return; }
    this.pulling = true;
    this.remoteWaiting = false;
    const editsBefore = this.localEdits;
    try {
      const snapshot = await this.snapshot(this.revision);
      // A local change made meanwhile will be refused as stale and reload everything; skip this one.
      if (snapshot.revision <= this.revision || this.localEdits !== editsBefore || this.pending || !this.data) return;
      const touched = applyRows(this.index, snapshot.records);
      this.revision = snapshot.revision;
      this.data = buildLedger(this.index, this.data, touched);
      this.hooks.render(this.data);
      this.hooks.status('saved');
    } catch {
      this.hooks.status('offline');
    } finally {
      this.pulling = false;
      if (this.remoteWaiting && !this.pending) void this.pull();
    }
  }
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
