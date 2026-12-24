'use client';

import { useEffect, useRef, useState } from 'react';
import { Modal, inputClass } from '@/components/ui/Primitives';
import { PrimaryButton, SecondaryButton } from '@/components/ui/Glass';
import { Loader, Sparkles } from '@/components/ui/icons';
import { useErp } from '@/lib/erp-store';
import { fillPriceListUrdu, knownPriceListUrdu, priceListUrduGaps, type PriceList, type PriceListInput } from '@/lib/price-lists';
import { callStaffApi } from '@/lib/supabase-browser';
import { URDU_LIMITS, urduKey, type UrduPair } from '@/lib/urdu';
import { cn } from '@/lib/utils';

export const urduClass = cn(inputClass, 'font-[GMS_Urdu,serif] text-[15px] leading-8');
type Known = Map<string, UrduPair>;

const words = (text: string) => urduKey(text).split(/[^a-z0-9]+/).filter(Boolean);

/** Asks the ERP's server for one batch, with the factory's own spellings of similar names as a guide. */
async function writeUrdu(texts: string[], known: Known) {
  const wanted = new Set(texts.flatMap(words));
  const likeness = (pair: UrduPair) => words(pair.en).filter(word => wanted.has(word)).length;
  const guide = [...known.values()].filter(pair => pair.en.length <= 60).sort((a, b) => likeness(b) - likeness(a)).slice(0, URDU_LIMITS.known);
  return (await callStaffApi<{ translations: UrduPair[] }>('/api/urdu', { method: 'POST', body: { texts, known: guide } })).translations;
}
const reason = (problem: unknown) => problem instanceof Error ? problem.message : 'The Urdu could not be written. Try again.';

/** An Urdu box with a button that writes it from the English beside it. */
export function UrduField({ label, english, value, onChange, max, rows, className }: {
  label: string; english: string; value: string; onChange: (value: string) => void; max: number; rows?: number; className?: string;
}) {
  const { data } = useErp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef(english);
  useEffect(() => { latest.current = english; }, [english]);

  async function write() {
    const text = english.trim();
    setError('');
    const known = knownPriceListUrdu({ sections: [], terms: [] }, data.priceLists ?? []);
    const saved = known.get(urduKey(text));
    if (saved) { onChange(saved.ur.slice(0, max)); return; }
    setBusy(true);
    try {
      const [pair] = await writeUrdu([text], known);
      // The English may have been changed, or cleared for the next product, while waiting.
      if (urduKey(latest.current) !== urduKey(text)) return;
      if (pair) onChange(pair.ur.slice(0, max)); else setError('The free models could not write this one. Try again, or type it.');
    } catch (problem) {
      setError(reason(problem));
    } finally {
      setBusy(false);
    }
  }

  const box = { 'aria-label': label, dir: 'rtl', lang: 'ur', maxLength: max, value } as const;
  return <div className={cn('min-w-0 space-y-1', className)}>
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
      <span>{label}</span>
      <button type="button" disabled={busy || !english.trim()} onClick={write}
        className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[13px] text-[var(--accent)] hover:bg-surface-3 disabled:cursor-not-allowed disabled:text-fg-4 disabled:hover:bg-transparent">
        {busy ? <Loader className="size-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="size-3.5" aria-hidden="true" />}
        {busy ? 'Writing…' : 'Write in Urdu'}
      </button>
    </div>
    {rows ? <textarea {...box} rows={rows} className={cn(urduClass, 'min-h-[84px] py-1.5 leading-9')} onChange={event => onChange(event.target.value)} />
      : <input {...box} className={urduClass} onChange={event => onChange(event.target.value)} />}
    {error ? <p role="alert" className="text-xs text-danger">{error}</p>
      : <p className="text-xs text-fg-3">Optional. Write in Urdu fills it from the English; check it before you save. Left empty, the Urdu PDF prints the English.</p>}
  </div>;
}

/** Writes all the Urdu a price list is missing, for a person to check, correct and save. */
export function UrduFillDialog({ list, commit, onClose }: {
  list: PriceList; commit: (change: (input: PriceListInput) => PriceListInput) => string | undefined; onClose: () => void;
}) {
  const { data } = useErp();
  const [gaps] = useState(() => priceListUrduGaps(list));
  const [known] = useState(() => knownPriceListUrdu(list, (data.priceLists ?? []).filter(entry => entry.id !== list.id)));
  const [urdu, setUrdu] = useState<Record<string, string>>(() => Object.fromEntries(gaps.map(gap => [gap.en, known.get(urduKey(gap.en))?.ur ?? ''])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [setUp, setSetUp] = useState(true);
  const started = useRef(false);
  const open = useRef(true);
  const empty = gaps.filter(gap => !urdu[gap.en].trim());
  const ready = gaps.length - empty.length;

  async function write() {
    setBusy(true);
    setError('');
    const texts = empty.map(gap => gap.en);
    try {
      for (let from = 0; from < texts.length && open.current; from += URDU_LIMITS.batch) {
        const pairs = await writeUrdu(texts.slice(from, from + URDU_LIMITS.batch), known);
        // Never over something typed while waiting.
        setUrdu(previous => ({ ...previous, ...Object.fromEntries(pairs.filter(pair => previous[pair.en] === '').map(pair => [pair.en, pair.ur])) }));
      }
    } catch (problem) {
      setError(reason(problem));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    open.current = true;
    if (!started.current) {
      started.current = true;
      void (async () => {
        const answer = await fetch('/api/urdu', { cache: 'no-store' }).then(response => response.json()).catch(() => ({ available: true })); // Asking will say what is wrong.
        if (!answer.available) setSetUp(false); else if (empty.length) await write();
      })();
    }
    return () => { open.current = false; };
    // Runs once, when the window opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function save() {
    const long = gaps.find(gap => urdu[gap.en].trim().length > gap.max);
    if (long) { setError('The Urdu for “' + long.en.slice(0, 40) + '” is longer than ' + long.max + ' letters. Shorten it.'); return; }
    const result = commit(input => fillPriceListUrdu(input, gaps.map(gap => ({ en: gap.en, ur: urdu[gap.en] }))));
    if (result) setError(result); else onClose();
  }

  return <Modal open expandable onClose={onClose} title="Fill Urdu with AI" maxWidth="max-w-4xl"
    subtitle="Check every line and correct what you like. Nothing is saved until you press Save."
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      {error ? <p role="alert" className="mr-auto min-w-0 text-sm text-danger">{error}</p>
        : <p role="status" className="mr-auto text-[13px] text-fg-3">{busy ? 'Writing the Urdu. This can take up to a minute.' : ready + ' of ' + gaps.length + ' written'}</p>}
      <SecondaryButton type="button" onClick={onClose}>Cancel</SecondaryButton>
      {setUp && (busy || empty.length > 0) && <SecondaryButton type="button" disabled={busy} onClick={write}>
        {busy ? <Loader className="size-4 animate-spin" aria-hidden="true" /> : <Sparkles className="size-4" aria-hidden="true" />}
        <span>{busy ? 'Writing…' : 'Write the empty ones'}</span></SecondaryButton>}
      <PrimaryButton type="button" disabled={busy || !ready} onClick={save}>Save Urdu</PrimaryButton>
    </div>}>
    <div className="space-y-4">
      {!setUp && <div role="status" className="rounded-lg border border-line bg-surface-2 p-3 text-[13px] leading-5">
        <p className="font-semibold">Urdu translation is not set up yet</p>
        <p className="text-fg-3">Create a free key at openrouter.ai/keys, add it in Vercel under Settings → Environment Variables as OPENROUTER_API_KEY, then redeploy. You can still type the Urdu here.</p>
      </div>}
      <ul className="divide-y divide-line rounded-lg border border-line">
        {gaps.map(gap => {
          const box = { 'aria-label': 'Urdu for ' + gap.en, dir: 'rtl', lang: 'ur', value: urdu[gap.en], placeholder: busy ? '…' : '',
            onChange: (event: { target: { value: string } }) => { setError(''); setUrdu(previous => ({ ...previous, [gap.en]: event.target.value })); } } as const;
          return <li key={gap.en} className="grid gap-2 px-3 py-2.5 sm:grid-cols-2 sm:gap-4">
            <div className="min-w-0 self-center text-[13px]"><p className="break-words text-fg">{gap.en}</p><p className="text-xs text-fg-3">{gap.kind}</p></div>
            {gap.kind === 'Term' ? <textarea {...box} rows={2} className={cn(urduClass, 'min-h-[84px] py-1.5 leading-9')} /> : <input {...box} className={urduClass} />}
          </li>;
        })}
      </ul>
      <p className="text-xs leading-5 text-fg-3">
        Written by free AI models through OpenRouter, which may keep the text to improve their models. Only this list’s headings, product names, terms and the Urdu spellings you already use are sent. Prices and customers are not.
      </p>
    </div>
  </Modal>;
}
