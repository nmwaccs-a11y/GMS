'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronRight, TriangleAlert, Volume2, VolumeX, X } from '@/components/ui/icons';
import { CollectionDetail } from '@/components/views/CollectionDetail';
import { collectionsByCustomer, pendingCollections } from '@/lib/collections';
import { formatPKR, getRolePermissions } from '@/lib/erp-engine';
import { useErp } from '@/lib/erp-store';
import { factoryDate } from '@/lib/procurement';
import { overdueCustomerSpeech, overdueSummarySpeech } from '@/lib/urdu-speech';
import { cn } from '@/lib/utils';

type Step =
  | { kind: 'summary'; customers: number; amount: number; speech: string }
  | { kind: 'customer'; customerId: string; name: string; amount: number; days: number; invoices: number; rowId: string; speech: string };

const VOICE_KEY = 'gms-overdue-voice';
/** How long a card stays when it is not being read aloud, and the pause after the voice finishes. */
const SHOW_MS = 6500;
const AFTER_VOICE_MS = 1400;
const URDU_FONT = { fontFamily: "'GMS Urdu', var(--font-sans), sans-serif" };

function urduVoice() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  return voices.find(voice => /^ur([-_]PK)?$/i.test(voice.lang)) ?? voices.find(voice => /^ur\b/i.test(voice.lang)) ?? null;
}

/** On each sign-in or reload, shows the customers with overdue payments one card at a time, read out in Urdu. */
export function OverdueAlerts({ lifted }: { lifted: boolean }) {
  const { data, role, navigate } = useErp();
  const dataRef = useRef(data);
  useEffect(() => { dataRef.current = data; }, [data]);
  const allowed = getRolePermissions(role).canViewAccountsCogs;
  const [steps, setSteps] = useState<Step[]>([]);
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [voiceOn, setVoiceOn] = useState(() => {
    try { return typeof window === 'undefined' || window.localStorage.getItem(VOICE_KEY) !== 'off'; } catch { return true; }
  });
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  /** Browsers only allow sound after the person has clicked or typed on the page. */
  const [canSpeak, setCanSpeak] = useState(() => typeof navigator !== 'undefined' && Boolean(navigator.userActivation?.hasBeenActive));
  const [speaking, setSpeaking] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Build the list once, a moment after the page opens, from the books as they are then.
  useEffect(() => {
    if (!allowed) return;
    const start = setTimeout(() => {
      const current = dataRef.current;
      const rows = pendingCollections(current, factoryDate()).filter(row => row.status === 'overdue');
      if (!rows.length) return;
      const groups = collectionsByCustomer(rows);
      const amount = groups.reduce((sum, group) => sum + group.overdue, 0);
      const list: Step[] = [{ kind: 'summary', customers: groups.length, amount, speech: overdueSummarySpeech(groups.length, amount) }];
      for (const group of groups) {
        const dealer = current.dealers.find(entry => entry.id === group.customerId);
        const oldest = group.rows.reduce((worst, row) => row.daysPastDue > worst.daysPastDue ? row : worst, group.rows[0]);
        const name = dealer?.name ?? 'Unknown customer';
        list.push({ kind: 'customer', customerId: group.customerId, name, amount: group.overdue, days: oldest.daysPastDue,
          invoices: group.rows.length, rowId: oldest.id, speech: overdueCustomerSpeech(dealer?.urduName?.trim() || name, group.overdue, oldest.daysPastDue) });
      }
      setSteps(list);
      setIndex(0);
      setOpen(true);
    }, 1200);
    return () => clearTimeout(start);
  }, [allowed]);

  // Voices load in the background in some browsers.
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const load = () => setVoice(urduVoice());
    load();
    window.speechSynthesis.addEventListener('voiceschanged', load);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', load);
  }, []);

  // Sound is allowed once the person has interacted with the page (signing in counts).
  useEffect(() => {
    if (canSpeak) return;
    const allow = () => setCanSpeak(true);
    window.addEventListener('pointerdown', allow, { once: true });
    window.addEventListener('keydown', allow, { once: true });
    return () => { window.removeEventListener('pointerdown', allow); window.removeEventListener('keydown', allow); };
  }, [canSpeak]);

  const close = useCallback(() => {
    clearTimeout(timer.current);
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeaking(false);
    setOpen(false);
  }, []);

  const next = useCallback(() => {
    clearTimeout(timer.current);
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeaking(false);
    if (index + 1 >= steps.length) setOpen(false);
    else setIndex(index + 1);
  }, [index, steps.length]);

  const step = open ? steps[index] : undefined;
  const willSpeak = Boolean(step && voiceOn && voice && canSpeak);
  /** A voice is ready but the browser has not allowed sound yet: wait on this card instead of moving on silently. */
  const waitingForSound = Boolean(step && voiceOn && voice && !canSpeak);

  // A card that is not read aloud moves on after a few seconds; hovering keeps it on screen.
  useEffect(() => {
    if (!step || willSpeak || waitingForSound || detail || hovered) return;
    timer.current = setTimeout(next, SHOW_MS);
    return () => clearTimeout(timer.current);
  }, [step, willSpeak, waitingForSound, detail, hovered, next]);

  // Read the current card aloud, then move on after a short pause.
  useEffect(() => {
    if (!step || !willSpeak || detail) return;
    const synth = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(step.speech);
    try { utterance.voice = voice; } catch { /* The language below still picks an Urdu voice. */ }
    utterance.lang = voice?.lang ?? 'ur-PK';
    utterance.rate = 0.95;
    let done = false;
    let started = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(watchdog);
      setSpeaking(false);
      timer.current = setTimeout(next, AFTER_VOICE_MS);
    };
    // The browser refused sound (no click on the page yet): wait for one, then read this card again.
    const refused = () => {
      if (done) return;
      done = true;
      clearTimeout(watchdog);
      setSpeaking(false);
      if (synth.speaking || synth.pending) synth.cancel();
      setCanSpeak(false);
    };
    utterance.onstart = () => { started = true; if (!done) setSpeaking(true); };
    utterance.onend = finish;
    utterance.onerror = event => {
      if (event.error === 'not-allowed') refused();
      else if (event.error !== 'interrupted' && event.error !== 'canceled') finish();
    };
    // Chrome sometimes drops speech without any error: if it has not started in a few seconds, treat it as refused.
    const watchdog = setTimeout(() => { if (!started) refused(); }, 4000);
    // Cancelling right before speaking can make Chrome drop the new speech, so only clear what is really queued.
    if (synth.speaking || synth.pending) synth.cancel();
    synth.resume();
    synth.speak(utterance);
    return () => {
      done = true;
      clearTimeout(watchdog);
      utterance.onend = null;
      utterance.onerror = null;
      utterance.onstart = null;
      clearTimeout(timer.current);
      if (synth.speaking || synth.pending) synth.cancel();
    };
  }, [step, willSpeak, voice, detail, next]);

  useEffect(() => () => { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); }, []);

  function toggleVoice() {
    const on = !voiceOn;
    setVoiceOn(on);
    setCanSpeak(true);
    try { window.localStorage.setItem(VOICE_KEY, on ? 'on' : 'off'); } catch { /* Kept for this visit only. */ }
  }

  if (!allowed) return null;
  const customers = steps.filter(entry => entry.kind === 'customer').length;
  const voiceLabel = !voiceOn ? 'Turn on Urdu voice' : !voice ? 'No Urdu voice on this device' : 'Turn off Urdu voice';

  return <>
    {step && <section aria-label="Overdue payments" aria-live="polite" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      className={cn('erp-toast fixed inset-x-4 z-40 overflow-hidden rounded-xl border border-edge bg-surface shadow-(--overlay-shadow) transition-[bottom] duration-200 sm:left-auto sm:right-5 sm:w-[23rem]',
        lifted ? 'bottom-24 sm:bottom-28' : 'bottom-4 sm:bottom-5')}>
      <span className="absolute inset-y-0 left-0 w-1 bg-danger" aria-hidden="true" />
      <div className="flex items-center gap-2 py-2 pl-4 pr-2 text-xs text-fg-3">
        <TriangleAlert className="size-3.5 shrink-0 text-danger" aria-hidden="true" />
        <span className="flex-1 font-medium">Overdue payments{customers ? ` · ${index === 0 ? customers + (customers === 1 ? ' customer' : ' customers') : index + ' of ' + customers}` : ''}</span>
        {speaking && <span className="flex h-3 items-end gap-0.5" aria-hidden="true">
          {[0, 1, 2].map(bar => <span key={bar} className="w-0.5 animate-pulse rounded-full bg-danger" style={{ height: 6 + bar * 3, animationDelay: bar * 150 + 'ms' }} />)}
        </span>}
        <button type="button" onClick={toggleVoice} aria-pressed={voiceOn && Boolean(voice)} aria-label={voiceLabel} title={voiceLabel}
          className="grid size-7 place-items-center rounded-md text-fg-3 transition-colors hover:bg-surface-2 hover:text-fg">
          {voiceOn && voice ? <Volume2 className="size-4" aria-hidden="true" /> : <VolumeX className="size-4" aria-hidden="true" />}
        </button>
        <button type="button" onClick={close} aria-label="Close overdue payments" className="grid size-7 place-items-center rounded-md text-fg-3 transition-colors hover:bg-surface-2 hover:text-fg">
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div key={index} className="px-4 pb-3">
        {step.kind === 'summary' ? <>
          <p className="text-[15px] font-semibold">{step.customers} {step.customers === 1 ? 'customer has' : 'customers have'} overdue payments</p>
          <p className="mt-0.5 text-[13px] text-fg-2"><span className="font-semibold tabular-nums text-danger">{formatPKR(step.amount)}</span> overdue in total</p>
        </> : <>
          <p className="truncate text-[15px] font-semibold">{step.name}</p>
          <p className="mt-0.5 text-[13px] text-fg-2"><span className="font-semibold tabular-nums text-danger">{formatPKR(step.amount)}</span> overdue
            · {step.days} {step.days === 1 ? 'day' : 'days'}{step.invoices > 1 ? ` · ${step.invoices} invoices` : ''}</p>
        </>}
        <p dir="rtl" lang="ur" className="mt-2 rounded-lg bg-surface-2 px-3 py-1.5 text-[14px] leading-8 text-fg-2" style={URDU_FONT}>{step.speech}</p>
        {waitingForSound && <button type="button" onClick={() => setCanSpeak(true)}
          className="mt-2 flex w-full items-center gap-2 rounded-lg border border-dashed border-line px-3 py-2 text-left text-xs text-fg-2 transition-colors hover:bg-surface-2">
          <Volume2 className="size-4 shrink-0 text-accent-ink" aria-hidden="true" />
          <span>Click anywhere to hear these reminders. Browsers play sound only after a click.</span>
        </button>}
        {voiceOn && !voice && index === 0 && <p className="mt-2 text-xs text-fg-3">
          No Urdu voice on this device, so the reminders are not read aloud. Use Microsoft Edge, or add Urdu (with speech) in Windows language settings.</p>}
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <div className="flex gap-1" aria-hidden="true">
            {steps.map((_, dot) => <span key={dot} className={cn('h-1 rounded-full transition-[width,background-color]', dot === index ? 'w-4 bg-danger' : 'w-1.5 bg-surface-3')} />)}
          </div>
          <div className="flex items-center gap-1">
            <button type="button" className="inline-flex h-7 items-center rounded-md px-2 text-xs font-medium text-fg-2 hover:bg-surface-2"
              onClick={() => {
                if (step.kind === 'summary') { navigate('sales', 'payment_collections', { filter: 'overdue' }); close(); }
                else { clearTimeout(timer.current); window.speechSynthesis?.cancel(); setDetail(step.rowId); }
              }}>{step.kind === 'summary' ? 'View all' : 'Details'}</button>
            {index + 1 < steps.length && <button type="button" onClick={next}
              className="inline-flex h-7 items-center gap-0.5 rounded-md px-2 text-xs font-medium text-fg-2 hover:bg-surface-2">
              Next <ChevronRight className="size-3.5" aria-hidden="true" /></button>}
          </div>
        </div>
      </div>
    </section>}
    {detail && <CollectionDetail rowId={detail} onClose={() => setDetail(null)} />}
  </>;
}
