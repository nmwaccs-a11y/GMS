'use client';

import type { RealtimeChannel } from '@supabase/supabase-js';
import { createBlankLedger, type ErpSeedData } from './erp-seed';
import { applyRows, buildLedger, diffLedger, type Change, type RowIndex, type SnapshotRow } from './erp-sync';
import { supabase } from './supabase-browser';

export type SyncStatus = 'loading' | 'saved' | 'saving' | 'offline';
/** Whether this browser hears other users' saves the moment they happen. */
export type LiveStatus = 'connecting' | 'live' | 'down';
/** Who saved a change another browser just received, and which lists it touched. */
export type RemoteChange = { name: string | null; collections: string[] };

type Hooks = {
  /** Shows a ledger that came from the server (first load, another user's change, or a rollback). */
  render: (data: ErpSeedData) => void;
  status: (status: SyncStatus) => void;
  warn: (title: string, detail: string) => void;
  live?: (status: LiveStatus) => void;
  remote?: (change: RemoteChange) => void;
};

type Snapshot = { revision: number; records: SnapshotRow[] };
type Announcement = { revision?: number; by?: string | null; name?: string | null; collections?: string[] };

/** The regular check: slow while saves are announced instantly, quick while the live channel is down. */
const POLL_LIVE_MS = 60_000;
const POLL_DOWN_MS = 10_000;
/** A save the server keeps failing on (5xx) is given up after this many tries; a lost connection is retried until it returns. */
const MAX_RETRIES = 6;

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
  private timer: ReturnType<typeof setTimeout> | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private reconnects = 0;
  private liveStatus: LiveStatus = 'connecting';
  private userId: string | null = null;
  /** Other users' announcements heard but not yet fetched. */
  private heard: Announcement[] = [];
  private readonly onFocus = () => {
    if (document.visibilityState !== 'visible') return;
    void this.pull();
    if (this.liveStatus === 'down') this.connect();
  };
  private readonly onOnline = () => { void this.pull(); this.connect(); };

  constructor(private readonly hooks: Hooks) {}

  get ready() { return this.data !== null; }
  get pending() { return this.queue.length > 0 || this.saving; }
  current() { return this.data; }

  async start() {
    this.hooks.status('loading');
    await this.reload();
    if (this.stopped) return;
    try {
      const { data } = await supabase().auth.getSession();
      this.userId = data.session?.user.id ?? null;
    } catch { /* Only used to skip notices about this user's own saves. */ }
    this.connect();
    this.schedulePoll();
    document.addEventListener('visibilitychange', this.onFocus);
    window.addEventListener('focus', this.onFocus);
    window.addEventListener('online', this.onOnline);
  }

  stop() {
    this.stopped = true;
    const channel = this.channel;
    this.channel = null;
    if (channel) void supabase().removeChannel(channel);
    clearTimeout(this.timer);
    clearTimeout(this.reconnectTimer);
    document.removeEventListener('visibilitychange', this.onFocus);
    window.removeEventListener('focus', this.onFocus);
    window.removeEventListener('online', this.onOnline);
  }

  private setLive(status: LiveStatus) {
    if (this.liveStatus === status) return;
    this.liveStatus = status;
    this.hooks.live?.(status);
    this.schedulePoll();
  }

  private schedulePoll() {
    if (this.stopped) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.pull(); this.schedulePoll(); }, this.liveStatus === 'live' ? POLL_LIVE_MS : POLL_DOWN_MS);
  }

  /** Joins the private channel the database announces every save on, and rejoins whenever it drops. */
  private connect() {
    if (this.stopped) return;
    clearTimeout(this.reconnectTimer);
    const client = supabase();
    const previous = this.channel;
    this.channel = null;
    if (previous) void client.removeChannel(previous);
    this.setLive('connecting');
    void (async () => {
      // A private channel checks the signed-in user's token, so hand it over before joining.
      try { await client.realtime.setAuth(); } catch { /* The join below reports the failure. */ }
      if (this.stopped || this.channel) return;
      const channel = client.channel('erp-ledger', { config: { private: true } });
      this.channel = channel;
      channel
        .on('broadcast', { event: 'revision' }, ({ payload }) => this.announced(payload as Announcement))
        .subscribe(status => {
          if (this.channel !== channel || this.stopped) return;
          if (status === 'SUBSCRIBED') {
            this.reconnects = 0;
            this.setLive('live');
            // Anything saved while the channel was down arrives now.
            void this.pull();
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            this.setLive('down');
            const delay = Math.min(30_000, 1000 * 2 ** this.reconnects);
            this.reconnects += 1;
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = setTimeout(() => this.connect(), delay);
          }
        });
    })();
  }

  private announced(message: Announcement) {
    if (typeof message.revision !== 'number' || message.revision <= this.revision) return;
    if (message.by && message.by !== this.userId) this.heard.push(message);
    void this.pull();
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
        this.heard = [];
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
      const { data, error, status } = await supabase().rpc('commit_erp_changes', { p_base: this.revision, p_changes: this.queue[0] as never });
      if (!error) {
        this.revision = Number(data);
        this.queue.shift();
        attempt = 0;
        continue;
      }
      // 4xx (other than an expired sign-in, a timeout or rate limiting) means the server refused this save:
      // retrying cannot help and would stop this browser from receiving anyone else's changes.
      const refused = status >= 400 && status < 500 && status !== 401 && status !== 408 && status !== 429;
      if (error.message === 'stale_revision' || error.code === '42501' || error.code === '22023' || error.code === '23514'
        || refused || (status >= 500 && attempt >= MAX_RETRIES)) {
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
      if (snapshot.revision <= this.revision || this.localEdits !== editsBefore || this.pending || !this.data) {
        this.heard = this.heard.filter(message => (message.revision ?? 0) > this.revision);
        return;
      }
      const touched = applyRows(this.index, snapshot.records);
      this.revision = snapshot.revision;
      this.data = buildLedger(this.index, this.data, touched);
      this.hooks.render(this.data);
      this.hooks.status('saved');
      const heard = this.heard.filter(message => (message.revision ?? 0) <= snapshot.revision);
      this.heard = this.heard.filter(message => (message.revision ?? 0) > snapshot.revision);
      if (heard.length) this.hooks.remote?.({
        name: heard.at(-1)?.name ?? null,
        collections: [...new Set(heard.flatMap(message => message.collections ?? []))],
      });
    } catch {
      this.hooks.status('offline');
    } finally {
      this.pulling = false;
      if (this.remoteWaiting && !this.pending) void this.pull();
    }
  }
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
