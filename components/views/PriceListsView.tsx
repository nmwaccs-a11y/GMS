'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Spinner } from '@/components/ui/Loading';
import { ArrowLeft, ChevronDown, ChevronUp, Copy, Download, FileText, Pencil, Plus, Printer, Trash2 } from '@/components/ui/icons';
import { Card, EmptyState, Modal, PageHeader, PageTabs, inputClass, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { Select } from '@/components/ui/Select';
import { useErp } from '@/lib/erp-store';
import { factoryDate } from '@/lib/procurement';
import { priceListPaperHtml, priceListPdfFile, termsWithoutUrdu, type PrintablePriceList } from '@/lib/price-list-paper';
import {
  PRICE_LIST_GEOMETRY, PRICE_LIST_LIMITS, canEditPriceLists, copyPriceListInput, defaultPriceListTerms, layoutPriceList, priceListDateLabel,
  priceListMissingPrices, priceListRows, priceListTemplate,
  type PriceList, type PriceListInput, type PriceListLanguage, type PriceListRow, type PriceListSection, type PriceListTerm,
} from '@/lib/price-lists';
import { callStaffApi } from '@/lib/supabase-browser';
import { hasStandardUrdu, toUrdu } from '@/lib/urdu-text';
import { cn } from '@/lib/utils';

const uid = (prefix: string) => prefix + '-' + crypto.randomUUID();
const formatDate = (value: string) => {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return year && month && day ? new Date(year, month - 1, day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : value;
};
const savedAt = (value: string) => new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const rupees = (value: number) => 'Rs ' + value.toLocaleString('en-US');
const iconBtn = 'grid size-8 shrink-0 place-items-center rounded-md text-fg-3 transition-colors hover:bg-surface-3 hover:text-fg disabled:pointer-events-none disabled:opacity-30';
const dangerIconBtn = cn(iconBtn, 'hover:text-[var(--erp-danger)]');

function move<T>(list: T[], index: number, step: -1 | 1) {
  const target = index + step;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

const asInput = (list: PriceList): PriceListInput => structuredClone(list);

function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return <div className={cn('min-w-0 space-y-1', className)}>
    <label className="block space-y-1 text-sm font-medium">
      <span className="block">{label}</span>
      {children}
    </label>
    {hint && <p className="text-xs text-fg-3">{hint}</p>}
  </div>;
}

/** Footer for the small edit dialogs: the error, Cancel and the save buttons. */
function DialogFooter({ form, error, onClose, saveLabel, extra, busy }: { form: string; error: string; onClose: () => void; saveLabel: string; extra?: ReactNode; busy?: string }) {
  return <div className="flex flex-wrap items-center justify-end gap-2">
    {error && <p role="alert" className="mr-auto text-sm text-[var(--erp-danger)]">{error}</p>}
    <button type="button" onClick={onClose} className={secondaryBtnClass}>Cancel</button>
    {extra}
    <button type="submit" form={form} className={primaryBtnClass} disabled={Boolean(busy)}>{busy ? <><Spinner label={busy} /> {busy}</> : saveLabel}</button>
  </div>;
}

/** What the Urdu PDF prints for the English typed above: converted automatically, nothing to type. */
const termUrdu = (text: string) => hasStandardUrdu(text) ? toUrdu(text) : '';

/** Urdu for terms that are not one of the standard ones, from the ERP's translation route. */
async function translateTerms(texts: string[]) {
  const { translations } = await callStaffApi<{ translations: string[] }>('/api/translate-urdu', { method: 'POST', body: { texts } });
  return translations;
}

const translationFailed = (error: unknown) =>
  'Saved in English. The Urdu translation failed: ' + (error instanceof Error ? error.message : 'try again.') + ' Use Translate to Urdu on this tab to try again.';

function withoutKey<T extends object, K extends keyof T>(value: T, key: K): Omit<T, K> {
  const copy = { ...value };
  delete copy[key];
  return copy;
}

function UrduPreview({ urdu, empty = 'Type in English above and the Urdu appears here.' }: { urdu: string; empty?: string }) {
  return <div className="rounded-lg border border-line bg-surface-2 px-3 py-2">
    <p className="text-xs font-medium text-fg-3">In the Urdu PDF</p>
    {urdu ? <p dir="rtl" lang="ur" className="font-[GMS_Urdu,serif] text-[15px] leading-9 text-fg">{urdu}</p>
      : <p className="text-xs text-fg-3">{empty}</p>}
  </div>;
}

/* ---------- Preview, print and PDF ---------- */

function PriceListPreview({ list, onClose }: { list: PrintablePriceList; onClose: () => void }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [lang, setLang] = useState<PriceListLanguage>('en');
  const [ready, setReady] = useState(false);
  const [scale, setScale] = useState(0.6);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const pages = layoutPriceList(list).length;
  const pxPerMm = 96 / 25.4;
  const frameWidth = Math.round(PRICE_LIST_GEOMETRY.pageWidth * pxPerMm) + 32;
  const frameHeight = pages * (Math.round(PRICE_LIST_GEOMETRY.pageHeight * pxPerMm) + 16) + 16;
  const untranslated = termsWithoutUrdu(list);
  const html = useMemo(() => priceListPaperHtml(list, lang, typeof location === 'undefined' ? '' : location.origin)
    .replace('</style>', '@media screen { body { background: #e7e7ea !important; padding: 16px; } .pl-page { margin: 0 0 16px; box-shadow: 0 1px 4px rgba(0,0,0,.18); } }</style>'), [list, lang]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const fit = () => setScale(Math.min(1, box.clientWidth / frameWidth));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, [frameWidth]);

  function print() {
    const frameWindow = frameRef.current?.contentWindow;
    if (!frameWindow || typeof frameWindow.print !== 'function') { setFeedback('The browser could not open printing. Use Download PDF instead.'); return; }
    setFeedback('');
    frameWindow.print();
  }

  async function download() {
    setBusy(true);
    setFeedback('');
    try {
      const file = await priceListPdfFile(list, lang);
      const shareData = { files: [file] };
      if (navigator.canShare?.(shareData) && navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share(shareData); return; } catch (error) { if (error instanceof DOMException && error.name === 'AbortError') return; }
      }
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setFeedback('Downloaded ' + file.name + '. Send it on WhatsApp or print it.');
    } catch {
      setFeedback('The PDF could not be made. Try again, or use Print and choose Save as PDF.');
    } finally {
      setBusy(false);
    }
  }

  return <Modal open compact maxWidth="max-w-6xl" bodyClassName="p-3 sm:p-4" title={list.name} subtitle={(list.number ? list.number + ' · ' : '') + list.dateLabel + ' · ' + pages + ' pages, A4 landscape'} onClose={onClose}
    headerActions={<>
      <div role="radiogroup" aria-label="PDF language" className="inline-flex rounded-lg border border-line bg-surface-2 p-0.5">
        {([['en', 'English'], ['ur', 'اردو Urdu']] as const).map(([value, label]) =>
          <button key={value} type="button" role="radio" aria-checked={lang === value} onClick={() => { if (lang !== value) { setReady(false); setLang(value); setFeedback(''); } }}
            className={cn('h-8 rounded-md px-3 text-[13px] font-medium transition-colors', lang === value ? 'bg-surface text-fg shadow-sm' : 'text-fg-3 hover:text-fg')}>{label}</button>)}
      </div>
      <button type="button" onClick={download} disabled={busy || !ready} className={secondaryBtnClass}>
        {busy ? <Spinner label="Making the PDF" /> : <Download className="size-4" aria-hidden="true" />} Download PDF
      </button>
      <button type="button" onClick={print} disabled={!ready} className={primaryBtnClass}>
        <Printer className="size-4" aria-hidden="true" /> Print
      </button>
    </>}>
    {lang === 'ur' && untranslated > 0 && <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
      {untranslated} {untranslated === 1 ? 'term has' : 'terms have'} no Urdu yet and {untranslated === 1 ? 'prints' : 'print'} in English. Edit the list and turn on Show Urdu to type {untranslated === 1 ? 'it' : 'them'}.
    </p>}
    {feedback && <p role="status" className="mb-3 text-sm text-fg-2">{feedback}</p>}
    <div ref={boxRef} className="relative overflow-hidden rounded-lg border border-line" style={{ height: Math.ceil(frameHeight * scale) }}>
      {!ready && <div role="status" className="absolute inset-0 z-10 grid place-items-center bg-surface-2 text-sm text-fg-3"><Spinner label="Preparing the price list" /></div>}
      <iframe key={lang} ref={frameRef} srcDoc={html} onLoad={() => setReady(true)} title={list.name + ' preview'}
        style={{ width: frameWidth, height: frameHeight, transform: `scale(${scale})`, transformOrigin: 'top left' }} className="block border-0 bg-white" />
    </div>
  </Modal>;
}

/* ---------- Edit dialogs ---------- */

type Commit = (change: (input: PriceListInput) => PriceListInput) => string | undefined;

function RowDialog({ section, row, commit, onClose }: { section: PriceListSection; row?: PriceListRow; commit: Commit; onClose: () => void }) {
  const { data } = useErp();
  const blank = { description: '', model: '', size: '', price: '' };
  const [form, setForm] = useState(row ? { description: row.description, model: row.model, size: row.size, price: row.price === null ? '' : String(row.price) } : blank);
  const [itemId, setItemId] = useState(row?.itemId);
  const [error, setError] = useState('');
  const [added, setAdded] = useState(0);
  const first = useRef<HTMLInputElement>(null);
  const items = useMemo(() => data.items.filter(item => item.role === 'finished_good' && item.status !== 'inactive')
    .map(item => ({ value: item.id, label: item.name, detail: item.sku })), [data.items]);
  const set = (patch: Partial<typeof form>) => setForm(previous => ({ ...previous, ...patch }));

  function save(another: boolean) {
    const next: PriceListRow = { id: row?.id ?? uid('plr'), ...(itemId ? { itemId } : {}), description: form.description,
      model: form.model, size: form.size, price: form.price ? Number(form.price) : null };
    const result = commit(input => ({ ...input, sections: input.sections.map(entry => entry.id !== section.id ? entry
      : { ...entry, rows: row ? entry.rows.map(current => current.id === row.id ? next : current) : [...entry.rows, next] }) }));
    if (result) { setError(result); return; }
    if (!another) { onClose(); return; }
    setAdded(count => count + 1);
    setForm(blank);
    setItemId(undefined);
    setError('');
    first.current?.focus();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const another = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('data-another') === 'true';
    save(another);
  }

  return <Modal open onClose={onClose} title={row ? 'Edit product' : 'Add product'} subtitle={(section.title || 'Section') + (added ? ` · ${added} added` : '')} maxWidth="max-w-2xl"
    footer={<DialogFooter form="price-row" error={error} onClose={onClose} saveLabel={row ? 'Save product' : 'Add product'}
      extra={!row && <button type="submit" form="price-row" data-another="true" className={secondaryBtnClass}>Add and add another</button>} />}>
    <form id="price-row" onSubmit={submit} noValidate className="grid gap-3.5 sm:grid-cols-2">
      {items.length > 0 && <Field label="Fill from an ERP item" hint="Optional. Copies the item's name and code; you can change them." className="sm:col-span-2">
        <Select aria-label="Fill from an ERP item" placeholder="Choose a finished product" searchPlaceholder="Search products" value={itemId ?? ''} options={items} onChange={id => {
          const item = data.items.find(entry => entry.id === id);
          if (!item) return;
          setItemId(id);
          set({ description: item.name.slice(0, PRICE_LIST_LIMITS.description), model: item.sku.slice(0, PRICE_LIST_LIMITS.model) });
        }} />
      </Field>}
      <Field label="Description" hint="For example Supreme Model or Heavy Duty Motor." className="sm:col-span-2">
        <input ref={first} autoFocus className={inputClass} maxLength={PRICE_LIST_LIMITS.description} value={form.description} onChange={event => set({ description: event.target.value })} />
      </Field>
      <Field label="Model number">
        <input className={inputClass} maxLength={PRICE_LIST_LIMITS.model} placeholder="GM 1010" value={form.model} onChange={event => set({ model: event.target.value })} />
      </Field>
      <Field label="Size">
        <input className={inputClass} maxLength={PRICE_LIST_LIMITS.size} placeholder={'56" (1400 MM)'} value={form.size} onChange={event => set({ size: event.target.value })} />
      </Field>
      <Field label="Price, Rs" hint="Whole rupees. Leave empty if not decided yet.">
        <input className={cn(inputClass, 'tabular-nums')} inputMode="numeric" value={form.price} onChange={event => set({ price: event.target.value.replace(/[^\d]/g, '').slice(0, 7) })} />
      </Field>
      <div className="sm:col-span-2"><UrduPreview urdu={toUrdu(form.description)} /></div>
    </form>
  </Modal>;
}

function SectionDialog({ section, after, commit, onClose }: { section?: PriceListSection; after?: number; commit: Commit; onClose: () => void }) {
  const [form, setForm] = useState({ title: section?.title ?? '', subtitle: section?.subtitle ?? 'AC 220v' });
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!section && !form.title.trim()) { setError('Enter a heading for the section.'); return; }
    const result = commit(input => {
      if (section) return { ...input, sections: input.sections.map(entry => entry.id === section.id ? { ...withoutKey(entry, 'titleUr'), ...form } : entry) };
      const created: PriceListSection = { id: uid('pls'), ...form, rows: [] };
      const at = after === undefined ? input.sections.length : after + 1;
      return { ...input, sections: [...input.sections.slice(0, at), created, ...input.sections.slice(at)] };
    });
    if (result) setError(result); else onClose();
  }
  return <Modal open onClose={onClose} title={section ? 'Edit section' : 'Add section'} subtitle={section ? section.title : 'A new group of products, for example GMS Room Heater.'} maxWidth="max-w-xl"
    footer={<DialogFooter form="price-section" error={error} onClose={onClose} saveLabel={section ? 'Save section' : 'Add section'} />}>
    <form id="price-section" onSubmit={submit} noValidate className="space-y-3.5">
      <Field label="Heading" hint="Printed on the red band above the table.">
        <input autoFocus className={inputClass} maxLength={PRICE_LIST_LIMITS.title} placeholder="GMS Ceiling Fan" value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} />
      </Field>
      <Field label="Line under the heading" hint="Voltage and watts, for example AC 220v (30 Watt). Printed as typed in both languages.">
        <input className={inputClass} maxLength={PRICE_LIST_LIMITS.subtitle} value={form.subtitle} onChange={event => setForm({ ...form, subtitle: event.target.value })} />
      </Field>
      <div className="sm:col-span-2"><UrduPreview urdu={toUrdu(form.title)} /></div>
    </form>
  </Modal>;
}

function PricesDialog({ section, commit, onClose }: { section: PriceListSection; commit: Commit; onClose: () => void }) {
  const [prices, setPrices] = useState(() => Object.fromEntries(section.rows.map(row => [row.id, row.price === null ? '' : String(row.price)])));
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const result = commit(input => ({ ...input, sections: input.sections.map(entry => entry.id !== section.id ? entry
      : { ...entry, rows: entry.rows.map(row => ({ ...row, price: prices[row.id] ? Number(prices[row.id]) : null })) }) }));
    if (result) setError(result); else onClose();
  }
  return <Modal open onClose={onClose} title="Update prices" subtitle={section.title + ' · ' + section.rows.length + ' products'} maxWidth="max-w-2xl"
    footer={<DialogFooter form="price-prices" error={error} onClose={onClose} saveLabel="Save prices" />}>
    <form id="price-prices" onSubmit={submit} noValidate>
      <table className="w-full text-[13px]">
        <thead className="text-left text-[11.5px] text-fg-3"><tr><th className="pb-2 font-medium">Product</th><th className="pb-2 font-medium">Size</th><th className="w-36 pb-2 text-right font-medium">Price, Rs</th></tr></thead>
        <tbody className="divide-y divide-line">
          {section.rows.map((row, index) => <tr key={row.id}>
            <td className="py-1.5 pr-3"><span className="font-medium text-fg">{row.description || row.model}</span>{row.description && row.model && <span className="block text-xs text-fg-3">{row.model}</span>}</td>
            <td className="py-1.5 pr-3 text-fg-3">{row.size || '—'}</td>
            <td className="py-1.5"><input autoFocus={index === 0} aria-label={'Price of ' + (row.description || row.model) + ' ' + row.model} inputMode="numeric"
              className={cn(inputClass, 'text-right tabular-nums', !prices[row.id] && 'border-amber-300 dark:border-amber-700')} value={prices[row.id]}
              onChange={event => setPrices({ ...prices, [row.id]: event.target.value.replace(/[^\d]/g, '').slice(0, 7) })} /></td>
          </tr>)}
        </tbody>
      </table>
    </form>
  </Modal>;
}

function TermDialog({ term, commit, onClose, onNotice }: { term?: PriceListTerm; commit: Commit; onClose: () => void; onNotice: (message: string) => void }) {
  const [form, setForm] = useState({ text: term?.text ?? '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const text = form.text.trim();
  // A standard term has fixed Urdu; an unchanged term keeps the translation it already has; anything else is translated on save.
  const kept = term && term.text.trim() === text ? term.textUr : undefined;
  const preview = termUrdu(text) || kept || '';
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!text) { setError('Write the term in English.'); return; }
    let textUr = preview && !termUrdu(text) ? preview : undefined;
    let notice = '';
    if (!preview) {
      setBusy(true);
      try { textUr = (await translateTerms([text]))[0]; } catch (failure) { notice = translationFailed(failure); }
      setBusy(false);
    }
    const next = (entry: PriceListTerm) => ({ ...withoutKey(entry, 'textUr'), text, ...(textUr ? { textUr } : {}) });
    const result = commit(input => ({ ...input, terms: term ? input.terms.map(entry => entry.id === term.id ? next(entry) : entry) : [...input.terms, next({ id: uid('plt'), text })] }));
    if (result) { setError(result); return; }
    onNotice(notice);
    onClose();
  }
  return <Modal open onClose={onClose} title={term ? 'Edit term' : 'Add term'} subtitle="Printed on the back page of the price list." maxWidth="max-w-2xl"
    footer={<DialogFooter form="price-term" error={error} onClose={onClose} saveLabel={term ? 'Save term' : 'Add term'} busy={busy ? 'Translating to Urdu' : undefined} />}>
    <form id="price-term" onSubmit={submit} noValidate className="space-y-3.5">
      <Field label="Term">
        <textarea autoFocus rows={3} maxLength={PRICE_LIST_LIMITS.term} className={cn(inputClass, 'min-h-[84px] py-2 leading-5')} value={form.text} onChange={event => setForm({ ...form, text: event.target.value })} />
      </Field>
      <UrduPreview urdu={preview} empty={text ? 'This term is translated into Urdu automatically when you save it.' : undefined} />
    </form>
  </Modal>;
}

function DetailsDialog({ list, commit, onClose }: { list: PriceList; commit: Commit; onClose: () => void }) {
  const [form, setForm] = useState({ name: list.name, effectiveDate: list.effectiveDate, dateLabel: list.dateLabel, heading: list.heading,
    companyName: list.company.name, address: list.company.address, contact: list.company.contact, links: list.company.links });
  const [error, setError] = useState('');
  const set = (patch: Partial<typeof form>) => setForm(previous => ({ ...previous, ...patch }));
  function submit(event: FormEvent) {
    event.preventDefault();
    const { companyName, address, contact, links, ...details } = form;
    const result = commit(input => ({ ...input, ...details, company: { name: companyName, address, contact, links } }));
    if (result) setError(result); else onClose();
  }
  return <Modal open onClose={onClose} title="Edit list details" subtitle={list.number + ' · ' + list.name} maxWidth="max-w-3xl"
    footer={<DialogFooter form="price-details" error={error} onClose={onClose} saveLabel="Save details" />}>
    <form id="price-details" onSubmit={submit} noValidate className="grid gap-3.5 sm:grid-cols-2">
      <Field label="List name" hint="For your register, for example Retail Dec-2026." className="sm:col-span-2">
        <input autoFocus className={inputClass} maxLength={80} value={form.name} onChange={event => set({ name: event.target.value })} />
      </Field>
      <Field label="Prices start on">
        <input type="date" className={inputClass} value={form.effectiveDate} onChange={event => {
          const label = priceListDateLabel(event.target.value);
          set({ effectiveDate: event.target.value, ...(label && form.dateLabel === priceListDateLabel(form.effectiveDate) ? { dateLabel: label } : {}) });
        }} />
      </Field>
      <Field label="Date printed on the list" hint="Shown in the red badge, for example Dec-2026.">
        <input className={inputClass} maxLength={20} value={form.dateLabel} onChange={event => set({ dateLabel: event.target.value })} />
      </Field>
      <Field label="Heading">
        <input className={inputClass} maxLength={40} value={form.heading} onChange={event => set({ heading: event.target.value })} />
      </Field>
      <Field label="Company name">
        <input className={inputClass} maxLength={80} value={form.companyName} onChange={event => set({ companyName: event.target.value })} />
      </Field>
      <Field label="Address" className="sm:col-span-2">
        <input className={inputClass} maxLength={120} value={form.address} onChange={event => set({ address: event.target.value })} />
      </Field>
      <Field label="Contact numbers" className="sm:col-span-2">
        <input className={inputClass} maxLength={120} value={form.contact} onChange={event => set({ contact: event.target.value })} />
      </Field>
      <Field label="Website, email and social links" hint="One per line, up to 4." className="sm:col-span-2">
        <textarea className={cn(inputClass, 'min-h-[76px] py-2')} value={form.links} onChange={event => set({ links: event.target.value })} />
      </Field>
    </form>
  </Modal>;
}

/* ---------- One price list: overview, products, terms and details ---------- */

type Dialog =
  | { kind: 'row'; section: PriceListSection; row?: PriceListRow }
  | { kind: 'section'; section?: PriceListSection; after?: number }
  | { kind: 'prices'; section: PriceListSection }
  | { kind: 'term'; term?: PriceListTerm }
  | { kind: 'details' };

type Tab = 'overview' | 'products' | 'terms' | 'details';

function Stat({ label, value, detail, tone }: { label: string; value: string; detail?: string; tone?: 'warn' }) {
  return <Card className="p-4">
    <p className="text-xs font-medium text-fg-3">{label}</p>
    <p className={cn('mt-1 text-[22px] font-semibold tracking-[-0.02em] tabular-nums', tone === 'warn' ? 'text-amber-700 dark:text-amber-400' : 'text-fg')}>{value}</p>
    {detail && <p className="mt-0.5 text-xs text-fg-3">{detail}</p>}
  </Card>;
}

const priceRange = (rows: PriceListRow[]) => {
  const prices = rows.map(row => row.price).filter((price): price is number => price !== null);
  return prices.length ? { low: Math.min(...prices), high: Math.max(...prices) } : null;
};

function PriceListDetail({ list, onBack, onOpen }: { list: PriceList; onBack: () => void; onOpen: (id: string) => void }) {
  const { data, role, savePriceList, deletePriceList } = useErp();
  const canEdit = canEditPriceLists(role);
  const [tab, setTab] = useState<Tab>('overview');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [preview, setPreview] = useState(false);
  const [message, setMessage] = useState('');
  const rows = priceListRows(list);
  const missing = priceListMissingPrices(list);
  const range = priceRange(list.sections.flatMap(section => section.rows));
  const lists = data.priceLists ?? [];

  const commit: Commit = change => {
    const result = savePriceList(change(asInput(list)), list.id);
    return 'error' in result ? result.error : undefined;
  };
  const quick = (change: (input: PriceListInput) => PriceListInput) => setMessage(commit(change) ?? '');
  const mapSections = (change: (sections: PriceListSection[]) => PriceListSection[]) => quick(input => ({ ...input, sections: change(input.sections) }));
  const mapRows = (sectionId: string, change: (rows: PriceListRow[]) => PriceListRow[]) =>
    mapSections(sections => sections.map(section => section.id === sectionId ? { ...section, rows: change(section.rows) } : section));

  const untranslated = list.terms.filter(term => !term.textUr && !termUrdu(term.text));
  const [translating, setTranslating] = useState(false);
  async function translateMissing() {
    setTranslating(true);
    try {
      const translations = await translateTerms(untranslated.map(term => term.text));
      const byId = new Map(untranslated.map((term, index) => [term.id, translations[index]]));
      setMessage(commit(input => ({ ...input, terms: input.terms.map(term => byId.has(term.id) && !term.textUr ? { ...term, textUr: byId.get(term.id) } : term) })) ?? '');
    } catch (failure) {
      setMessage('The Urdu translation failed: ' + (failure instanceof Error ? failure.message : 'try again.'));
    }
    setTranslating(false);
  }

  function copy() {
    const input = copyPriceListInput(list, factoryDate());
    const result = savePriceList({ ...input, name: uniqueName(input.name, lists) });
    if ('error' in result) setMessage(result.error); else onOpen(result.id);
  }

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'products', label: 'Products', count: rows },
    { id: 'terms', label: 'Terms & conditions', count: list.terms.length },
    { id: 'details', label: 'Company & details' },
  ];

  return <div className="space-y-5">
    <button type="button" onClick={onBack} className="-ml-1 inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-[13px] text-fg-3 transition-colors hover:text-fg">
      <ArrowLeft className="size-3.5" aria-hidden="true" /> Price lists
    </button>
    <PageHeader title={list.name}
      subtitle={`${list.number} · Prices from ${formatDate(list.effectiveDate)} · Printed as ${list.dateLabel} · Last saved ${savedAt(list.updatedAt)}`}
      actions={<>
        {canEdit && <>
          <button type="button" className={secondaryBtnClass} onClick={copy}><Copy className="size-4" aria-hidden="true" /> Copy as new list</button>
          <button type="button" className={cn(secondaryBtnClass, 'text-[var(--erp-danger)]')} onClick={() => {
            if (!window.confirm('Delete ' + list.number + ' ' + list.name + '? This cannot be undone.')) return;
            const error = deletePriceList(list.id);
            if (error) setMessage(error); else onBack();
          }}><Trash2 className="size-4" aria-hidden="true" /> Delete</button>
        </>}
        <button type="button" className={primaryBtnClass} onClick={() => setPreview(true)}><FileText className="size-4" aria-hidden="true" /> Preview and PDF</button>
      </>} />
    {message && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-[var(--erp-danger)] dark:border-red-900 dark:bg-red-950/40">{message}</p>}
    <PageTabs label="Price list views" tabs={tabs} active={tab} onChange={id => setTab(id as Tab)} />

    {tab === 'overview' && <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Products" value={String(rows)} detail={`in ${list.sections.length} ${list.sections.length === 1 ? 'section' : 'sections'}`} />
        <Stat label="Without a price" value={String(missing)} detail={missing ? 'Print as a dash until priced' : 'Every product is priced'} tone={missing ? 'warn' : undefined} />
        <Stat label="Price range" value={range ? rupees(range.low) : '—'} detail={range ? 'up to ' + rupees(range.high) : 'No prices yet'} />
        <Stat label="Terms" value={String(list.terms.length)} detail={termsWithoutUrdu(list) ? termsWithoutUrdu(list) + ' without Urdu' : 'All have Urdu'} />
      </div>
      {missing > 0 && canEdit && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
        <span className="mr-auto">{missing} {missing === 1 ? 'product has' : 'products have'} no price yet. Use Update prices on each section to fill them in.</span>
        <button type="button" className={secondaryBtnClass} onClick={() => setTab('products')}>Go to products</button>
      </div>}
      <Card className="overflow-hidden">
        <div className="border-b border-line px-5 py-3.5"><h2 className="text-[13px] font-semibold text-fg">Sections</h2></div>
        {list.sections.length === 0 ? <EmptyState title="No sections yet" description="Add a section on the Products tab, then add its products." />
          : <div className="overflow-x-auto"><table className="w-full text-left text-[13px]">
            <thead className="border-b border-line bg-surface-2 text-[11.5px] text-fg-3"><tr>
              <th className="px-5 py-2.5 font-medium">Section</th><th className="px-4 py-2.5 font-medium">Line under heading</th>
              <th className="px-4 py-2.5 text-right font-medium">Products</th><th className="px-4 py-2.5 text-right font-medium">Without a price</th>
              <th className="px-5 py-2.5 text-right font-medium">Price range</th></tr></thead>
            <tbody className="divide-y divide-line">
              {list.sections.map(section => {
                const sectionRange = priceRange(section.rows);
                const sectionMissing = section.rows.filter(row => row.price === null).length;
                return <tr key={section.id} className="hover:bg-surface-2/60">
                  <td className="px-5 py-2.5"><button type="button" className="text-left font-medium text-fg hover:underline" onClick={() => setTab('products')}>{section.title}</button></td>
                  <td className="px-4 py-2.5 text-fg-3">{section.subtitle || '—'}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{section.rows.length}</td>
                  <td className={cn('px-4 py-2.5 text-right tabular-nums', sectionMissing ? 'text-amber-700 dark:text-amber-400' : 'text-fg-3')}>{sectionMissing || '—'}</td>
                  <td className="px-5 py-2.5 text-right tabular-nums">{sectionRange ? (sectionRange.low === sectionRange.high ? rupees(sectionRange.low) : rupees(sectionRange.low) + ' – ' + sectionRange.high.toLocaleString('en-US')) : '—'}</td>
                </tr>;
              })}
            </tbody>
          </table></div>}
      </Card>
    </div>}

    {tab === 'products' && <div className="space-y-4">
      {canEdit && <div className="flex justify-end"><button type="button" className={secondaryBtnClass} onClick={() => setDialog({ kind: 'section' })}><Plus className="size-4" aria-hidden="true" /> Add section</button></div>}
      {list.sections.length === 0 && <Card><EmptyState title="No sections yet" description="Sections group your products, for example GMS Ceiling Fan or GMS Exhaust Fan."
        actionLabel={canEdit ? 'Add section' : undefined} onAction={canEdit ? () => setDialog({ kind: 'section' }) : undefined} /></Card>}
      {list.sections.map((section, index) => {
        const sectionMissing = section.rows.filter(row => row.price === null).length;
        return <Card key={section.id} className="overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-3.5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[14px] font-semibold text-fg">{section.title}</h2>
                {section.subtitle && <span className="rounded-md bg-surface-3 px-1.5 py-0.5 text-[11.5px] font-medium text-fg-2">{section.subtitle}</span>}
              </div>
              <p className="text-xs text-fg-3">{section.rows.length} {section.rows.length === 1 ? 'product' : 'products'}{sectionMissing ? ` · ${sectionMissing} without a price` : ''}</p>
            </div>
            {canEdit && <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" className={secondaryBtnClass} onClick={() => setDialog({ kind: 'row', section })}><Plus className="size-4" aria-hidden="true" /> Add product</button>
              {section.rows.length > 0 && <button type="button" className={secondaryBtnClass} onClick={() => setDialog({ kind: 'prices', section })}>Update prices</button>}
              <button type="button" className={iconBtn} aria-label={'Edit section ' + section.title} title="Edit section" onClick={() => setDialog({ kind: 'section', section })}><Pencil className="size-4" aria-hidden="true" /></button>
              <button type="button" className={iconBtn} aria-label={'Move ' + section.title + ' up'} disabled={index === 0} onClick={() => mapSections(sections => move(sections, index, -1))}><ChevronUp className="size-4" aria-hidden="true" /></button>
              <button type="button" className={iconBtn} aria-label={'Move ' + section.title + ' down'} disabled={index === list.sections.length - 1} onClick={() => mapSections(sections => move(sections, index, 1))}><ChevronDown className="size-4" aria-hidden="true" /></button>
              <button type="button" className={dangerIconBtn} aria-label={'Delete section ' + section.title} onClick={() => {
                if (!window.confirm('Delete ' + section.title + (section.rows.length ? ' and its ' + section.rows.length + ' products' : '') + '?')) return;
                mapSections(sections => sections.filter(entry => entry.id !== section.id));
              }}><Trash2 className="size-4" aria-hidden="true" /></button>
            </div>}
          </div>
          {section.rows.length === 0 ? <p className="px-5 py-6 text-center text-sm text-fg-3">No products in this section yet.{canEdit && <> <button type="button" className="font-medium text-[var(--accent)] hover:underline" onClick={() => setDialog({ kind: 'row', section })}>Add a product</button></>}</p>
            : <div className="overflow-x-auto"><table className="w-full text-left text-[13px]">
              <thead className="bg-surface-2 text-[11.5px] text-fg-3"><tr>
                <th className="w-10 py-2 pl-5 pr-2 font-medium">#</th><th className="px-3 py-2 font-medium">Description</th><th className="px-3 py-2 font-medium">Model no.</th>
                <th className="px-3 py-2 font-medium">Size</th><th className="px-3 py-2 text-right font-medium">Price</th>{canEdit && <th className="w-[140px] py-2 pr-4"><span className="sr-only">Actions</span></th>}</tr></thead>
              <tbody className="divide-y divide-line">
                {section.rows.map((row, rowIndex) => <tr key={row.id} className="group hover:bg-surface-2/60">
                  <td className="py-2 pl-5 pr-2 text-xs tabular-nums text-fg-3">{rowIndex + 1}</td>
                  <td className="px-3 py-2"><span className="text-fg">{row.description || '—'}</span></td>
                  <td className="whitespace-nowrap px-3 py-2 font-medium">{row.model || '—'}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-fg-2">{row.size || '—'}</td>
                  <td className={cn('whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums', row.price === null && 'font-normal text-amber-700 dark:text-amber-400')}>{row.price === null ? 'No price' : rupees(row.price)}</td>
                  {canEdit && <td className="py-1.5 pr-4"><div className="flex justify-end gap-0.5">
                    <button type="button" className={iconBtn} aria-label={'Edit ' + (row.description || row.model) + ' ' + row.model} title="Edit" onClick={() => setDialog({ kind: 'row', section, row })}><Pencil className="size-4" aria-hidden="true" /></button>
                    <button type="button" className={iconBtn} aria-label={'Move row ' + (rowIndex + 1) + ' up'} disabled={rowIndex === 0} onClick={() => mapRows(section.id, list => move(list, rowIndex, -1))}><ChevronUp className="size-4" aria-hidden="true" /></button>
                    <button type="button" className={iconBtn} aria-label={'Move row ' + (rowIndex + 1) + ' down'} disabled={rowIndex === section.rows.length - 1} onClick={() => mapRows(section.id, list => move(list, rowIndex, 1))}><ChevronDown className="size-4" aria-hidden="true" /></button>
                    <button type="button" className={dangerIconBtn} aria-label={'Delete ' + (row.description || row.model) + ' ' + row.model} onClick={() => {
                      if (!window.confirm('Delete ' + [row.description, row.model].filter(Boolean).join(' ') + ' from this list?')) return;
                      mapRows(section.id, list => list.filter(entry => entry.id !== row.id));
                    }}><Trash2 className="size-4" aria-hidden="true" /></button>
                  </div></td>}
                </tr>)}
              </tbody>
            </table></div>}
          {canEdit && <div className="flex justify-end border-t border-line px-5 py-2">
            <button type="button" className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium text-fg-3 hover:bg-surface-3 hover:text-fg" onClick={() => setDialog({ kind: 'section', after: index })}>
              <Plus className="size-3.5" aria-hidden="true" /> Add section below
            </button>
          </div>}
        </Card>;
      })}
    </div>}

    {tab === 'terms' && <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-3.5">
        <div><h2 className="text-[14px] font-semibold text-fg">Terms and conditions</h2>
          <p className="text-xs text-fg-3">{list.terms.length} of {PRICE_LIST_LIMITS.terms}. Printed on the back page.</p></div>
        {canEdit && <div className="flex flex-wrap gap-1.5">
          {untranslated.length > 0 && <button type="button" className={secondaryBtnClass} disabled={translating} onClick={translateMissing}>
            {translating ? <><Spinner label="Translating to Urdu" /> Translating…</> : `Translate ${untranslated.length} to Urdu`}
          </button>}
          <button type="button" className={secondaryBtnClass} onClick={() => {
            if (list.terms.length && !window.confirm('Replace these terms with the 12 standard terms?')) return;
            quick(input => ({ ...input, terms: defaultPriceListTerms() }));
          }}>Use the standard terms</button>
          <button type="button" className={primaryBtnClass} disabled={list.terms.length >= PRICE_LIST_LIMITS.terms} onClick={() => setDialog({ kind: 'term' })}><Plus className="size-4" aria-hidden="true" /> Add term</button>
        </div>}
      </div>
      {list.terms.length === 0 ? <EmptyState title="No terms" description="The back page prints without a terms box." />
        : <ol className="divide-y divide-line">
          {list.terms.map((term, index) => {
            const urdu = Boolean(term.textUr || termUrdu(term.text));
            return <li key={term.id} className="flex items-start gap-3 px-5 py-3">
              <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-red-50 text-xs font-semibold tabular-nums text-red-700 dark:bg-red-950/50 dark:text-red-300">{index + 1}</span>
              <div className="min-w-0 flex-1 text-[13px]">
                <p className="text-fg">{term.text}</p>
                {!urdu && <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">Not translated into Urdu yet, so the Urdu PDF prints it in English.</p>}
              </div>
              {canEdit && <div className="flex shrink-0 gap-0.5">
                <button type="button" className={iconBtn} aria-label={'Edit term ' + (index + 1)} title="Edit" onClick={() => setDialog({ kind: 'term', term })}><Pencil className="size-4" aria-hidden="true" /></button>
                <button type="button" className={iconBtn} aria-label={'Move term ' + (index + 1) + ' up'} disabled={index === 0} onClick={() => quick(input => ({ ...input, terms: move(input.terms, index, -1) }))}><ChevronUp className="size-4" aria-hidden="true" /></button>
                <button type="button" className={iconBtn} aria-label={'Move term ' + (index + 1) + ' down'} disabled={index === list.terms.length - 1} onClick={() => quick(input => ({ ...input, terms: move(input.terms, index, 1) }))}><ChevronDown className="size-4" aria-hidden="true" /></button>
                <button type="button" className={dangerIconBtn} aria-label={'Delete term ' + (index + 1)} onClick={() => {
                  if (!window.confirm('Delete term ' + (index + 1) + '?')) return;
                  quick(input => ({ ...input, terms: input.terms.filter(entry => entry.id !== term.id) }));
                }}><Trash2 className="size-4" aria-hidden="true" /></button>
              </div>}
            </li>;
          })}
        </ol>}
    </Card>}

    {tab === 'details' && <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-3.5">
        <div><h2 className="text-[14px] font-semibold text-fg">Company and list details</h2><p className="text-xs text-fg-3">Printed in the page header and on the back page.</p></div>
        {canEdit && <button type="button" className={secondaryBtnClass} onClick={() => setDialog({ kind: 'details' })}><Pencil className="size-4" aria-hidden="true" /> Edit details</button>}
      </div>
      <dl className="grid gap-x-8 gap-y-4 px-5 py-5 text-[13px] sm:grid-cols-2">
        {([
          ['List name', list.name], ['Number', list.number], ['Prices start on', formatDate(list.effectiveDate)], ['Date printed on the list', list.dateLabel],
          ['Heading', list.heading], ['Company name', list.company.name], ['Address', list.company.address], ['Contact numbers', list.company.contact],
          ['Website, email and social links', list.company.links.split('\n').filter(Boolean).join(' · ')], ['Last saved', savedAt(list.updatedAt)],
        ] as const).map(([label, value]) => <div key={label}>
          <dt className="text-xs font-medium text-fg-3">{label}</dt>
          <dd className="mt-0.5 text-fg">{value || <span className="text-fg-4">Not set</span>}</dd>
        </div>)}
      </dl>
    </Card>}

    {dialog?.kind === 'row' && <RowDialog key={dialog.row?.id ?? 'new'} section={list.sections.find(entry => entry.id === dialog.section.id) ?? dialog.section} row={dialog.row} commit={commit} onClose={() => setDialog(null)} />}
    {dialog?.kind === 'section' && <SectionDialog section={dialog.section} after={dialog.after} commit={commit} onClose={() => setDialog(null)} />}
    {dialog?.kind === 'prices' && <PricesDialog section={dialog.section} commit={commit} onClose={() => setDialog(null)} />}
    {dialog?.kind === 'term' && <TermDialog term={dialog.term} commit={commit} onClose={() => setDialog(null)} onNotice={setMessage} />}
    {dialog?.kind === 'details' && <DetailsDialog list={list} commit={commit} onClose={() => setDialog(null)} />}
    {preview && <PriceListPreview list={list} onClose={() => setPreview(false)} />}
  </div>;
}

/* ---------- Register ---------- */

function uniqueName(name: string, lists: PriceList[]) {
  const taken = new Set(lists.map(list => list.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) if (!taken.has((name + ' (' + n + ')').toLowerCase())) return name + ' (' + n + ')';
}

export function PriceListsView() {
  const { data, role, savePriceList } = useErp();
  const lists = data.priceLists ?? [];
  const canEdit = canEditPriceLists(role);
  const [openId, setOpenId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PriceList | null>(null);
  const [message, setMessage] = useState('');
  const open = lists.find(list => list.id === openId);

  if (open) return <PriceListDetail key={open.id} list={open} onBack={() => setOpenId(null)} onOpen={setOpenId} />;

  function create() {
    const input = priceListTemplate(factoryDate());
    const result = savePriceList({ ...input, name: uniqueName(input.name, lists) });
    if ('error' in result) setMessage(result.error); else setOpenId(result.id);
  }

  return <div className="space-y-5">
    <PageHeader title="Price lists"
      subtitle="Dealer and retail price lists with terms and conditions. Open a list to review or change it, then print it or download a PDF in English or Urdu."
      actions={canEdit && <button type="button" className={primaryBtnClass} onClick={create}><Plus className="size-4" aria-hidden="true" /> New price list</button>} />
    {message && <p role="alert" className="text-sm text-[var(--erp-danger)]">{message}</p>}
    <Card className="overflow-hidden">
      {lists.length === 0 ? <EmptyState title="No price lists yet"
        description={canEdit ? 'Create one and it starts filled in from the GMS catalogue: 7 sections and 35 products with the standard terms. Then add the prices.' : 'The owner or an accounts officer can create price lists.'}
        actionLabel={canEdit ? 'Create price list' : undefined} onAction={canEdit ? create : undefined} />
        : <>
        <ul className="divide-y divide-line sm:hidden">
          {lists.map(list => {
            const missing = priceListMissingPrices(list);
            return <li key={list.id} className="px-4 py-3.5">
              <button type="button" onClick={() => setOpenId(list.id)} className="block w-full text-left">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate font-medium text-fg">{list.name}</span>
                  <span className="shrink-0 font-mono text-xs text-fg-3">{list.number}</span>
                </span>
                <span className="mt-0.5 block text-xs text-fg-3">
                  From {formatDate(list.effectiveDate)} · {list.sections.length} sections · {priceListRows(list)} products
                  {missing > 0 && <span className="text-amber-700 dark:text-amber-400"> · {missing} without a price</span>}
                </span>
              </button>
              <div className="mt-2.5 flex gap-1.5">
                <button type="button" className={secondaryBtnClass} onClick={() => setOpenId(list.id)}>Open</button>
                <button type="button" className={secondaryBtnClass} onClick={() => setPreview(list)}><FileText className="size-4" aria-hidden="true" /> PDF</button>
              </div>
            </li>;
          })}
        </ul>
        <div className="hidden overflow-x-auto sm:block"><table className="w-full text-left text-[13px]">
          <thead className="border-b border-line bg-surface-2 text-[11.5px] text-fg-3">
            <tr><th className="whitespace-nowrap px-5 py-3 font-medium">Number</th><th className="px-4 py-3 font-medium">Name</th><th className="px-4 py-3 font-medium">Prices from</th>
              <th className="px-4 py-3 text-right font-medium">Sections</th><th className="px-4 py-3 text-right font-medium">Products</th><th className="px-4 py-3 font-medium">Last saved</th><th className="px-5 py-3 text-right font-medium"><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {lists.map(list => {
              const missing = priceListMissingPrices(list);
              return <tr key={list.id} className="cursor-pointer hover:bg-surface-2/60" onClick={() => setOpenId(list.id)}>
                <td className="whitespace-nowrap px-5 py-3 font-mono text-xs">{list.number}</td>
                <td className="px-4 py-3"><button type="button" onClick={event => { event.stopPropagation(); setOpenId(list.id); }} className="text-left font-medium text-fg hover:underline">{list.name}</button>
                  <span className="block text-xs text-fg-3">{list.dateLabel}</span></td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDate(list.effectiveDate)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{list.sections.length}</td>
                <td className="px-4 py-3 text-right tabular-nums">{priceListRows(list)}{missing > 0 && <span className="block text-xs text-amber-700 dark:text-amber-400">{missing} without a price</span>}</td>
                <td className="px-4 py-3 text-fg-3">{savedAt(list.updatedAt)}</td>
                <td className="px-5 py-3"><div className="flex justify-end gap-1.5">
                  <button type="button" className={secondaryBtnClass} onClick={event => { event.stopPropagation(); setPreview(list); }}><FileText className="size-4" aria-hidden="true" /> PDF</button>
                  <button type="button" className={secondaryBtnClass} onClick={event => { event.stopPropagation(); setOpenId(list.id); }}>Open</button>
                </div></td>
              </tr>;
            })}
          </tbody>
        </table></div></>}
    </Card>
    {preview && <PriceListPreview list={preview} onClose={() => setPreview(null)} />}
  </div>;
}
