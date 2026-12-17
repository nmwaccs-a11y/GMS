'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Spinner } from '@/components/ui/Loading';
import { ArrowLeft, ChevronDown, ChevronUp, Copy, Download, FileText, Pencil, Plus, Printer, Trash2 } from '@/components/ui/icons';
import { Card, EmptyState, Modal, PageHeader, inputClass, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { Select } from '@/components/ui/Select';
import { useErp } from '@/lib/erp-store';
import { factoryDate } from '@/lib/procurement';
import { priceListPaperHtml, priceListPdfFile, termsWithoutUrdu, type PrintablePriceList } from '@/lib/price-list-paper';
import {
  PRICE_LIST_GEOMETRY, PRICE_LIST_LIMITS, canEditPriceLists, copyPriceListInput, defaultPriceListTerms, layoutPriceList, priceListDateLabel,
  priceListMissingPrices, priceListRows, priceListTemplate,
  type PriceList, type PriceListInput, type PriceListLanguage, type PriceListRow, type PriceListSection, type PriceListTerm,
} from '@/lib/price-lists';
import { hasStandardUrdu, toUrdu } from '@/lib/urdu-text';
import { cn } from '@/lib/utils';

const urduInput = cn(inputClass, 'font-[GMS_Urdu,serif] text-[15px] leading-8 placeholder:text-fg-3/70');
const uid = (prefix: string) => prefix + '-' + crypto.randomUUID();
const blankRow = (): PriceListRow => ({ id: uid('plr'), description: '', model: '', size: '', price: null });
const blankSection = (): PriceListSection => ({ id: uid('pls'), title: '', subtitle: 'AC 220v', rows: [blankRow()] });
const formatDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const iconBtn = 'grid size-9 shrink-0 place-items-center rounded-md text-fg-3 transition-colors hover:bg-surface-3 hover:text-fg disabled:pointer-events-none disabled:opacity-30';

function move<T>(list: T[], index: number, step: -1 | 1) {
  const target = index + step;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
const insertAfter = <T,>(list: T[], index: number, value: T) => [...list.slice(0, index + 1), value, ...list.slice(index + 1)];

function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return <label className={cn('block min-w-0 space-y-1 text-sm font-medium', className)}>
    <span className="block">{label}</span>
    {children}
    {hint && <span className="block text-xs font-normal text-fg-3">{hint}</span>}
  </label>;
}

/** Urdu box under an English field: empty means "use the automatic Urdu", shown as the placeholder. */
function UrduField({ label, english, value, onChange, max, multiline }: {
  label: string; english: string; value?: string; onChange: (value: string) => void; max: number; multiline?: boolean;
}) {
  const auto = multiline ? (hasStandardUrdu(english) ? toUrdu(english) : '') : toUrdu(english);
  const props = { 'aria-label': label, dir: 'rtl' as const, lang: 'ur', maxLength: max, value: value ?? '', placeholder: auto || (multiline ? 'اردو یہاں لکھیں' : ''),
    onChange: (event: { target: { value: string } }) => onChange(event.target.value) };
  return <div className="mt-1.5">
    {multiline ? <textarea {...props} rows={2} className={cn(urduInput, 'min-h-[76px] py-1.5 leading-9')} /> : <input {...props} className={urduInput} />}
    <span className="mt-0.5 block text-[11px] text-fg-3">
      {value ? 'Urdu written by hand' : auto ? 'Automatic Urdu. Type over it to change.' : 'No automatic Urdu for this sentence: type it, or the Urdu PDF prints the English.'}
    </span>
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

/* ---------- Editor ---------- */

function SectionEditor({ section, index, count, items, showUrdu, onChange, onMove, onRemove, onAddBelow }: {
  section: PriceListSection; index: number; count: number; showUrdu: boolean;
  items: { value: string; label: string; detail?: string }[];
  onChange: (next: PriceListSection) => void; onMove: (step: -1 | 1) => void; onRemove: () => void; onAddBelow: () => void;
}) {
  const { data } = useErp();
  const setRow = (rowIndex: number, patch: Partial<PriceListRow>) =>
    onChange({ ...section, rows: section.rows.map((row, i) => i === rowIndex ? { ...row, ...patch } : row) });
  const addItem = (itemId: string) => {
    const item = data.items.find(entry => entry.id === itemId);
    if (!item) return;
    onChange({ ...section, rows: [...section.rows, { ...blankRow(), itemId, description: item.name.slice(0, PRICE_LIST_LIMITS.description), model: item.sku.slice(0, PRICE_LIST_LIMITS.model) }] });
  };
  const missing = section.rows.filter(row => row.price === null).length;
  const name = section.title || 'Section ' + (index + 1);

  return <Card className="p-4 sm:p-5">
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-[13px] font-semibold text-fg">{name}</h3>
        <p className="text-xs text-fg-3">Section {index + 1} of {count} · {section.rows.length} {section.rows.length === 1 ? 'row' : 'rows'}{missing ? ` · ${missing} without a price` : ''}</p>
      </div>
      <div className="flex items-center gap-1">
        <button type="button" className={iconBtn} disabled={index === 0} onClick={() => onMove(-1)} aria-label={'Move ' + name + ' up'}><ChevronUp className="size-4" aria-hidden="true" /></button>
        <button type="button" className={iconBtn} disabled={index === count - 1} onClick={() => onMove(1)} aria-label={'Move ' + name + ' down'}><ChevronDown className="size-4" aria-hidden="true" /></button>
        <button type="button" className={cn(secondaryBtnClass, 'text-[var(--erp-danger)]')} onClick={onRemove}><Trash2 className="size-4" aria-hidden="true" /> Remove section</button>
      </div>
    </div>
    <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
      <Field label="Heading" hint="Printed in red above the table, for example GMS Ceiling Fan.">
        <input aria-label={`Section ${index + 1} heading`} className={inputClass} maxLength={PRICE_LIST_LIMITS.title} value={section.title} onChange={event => onChange({ ...section, title: event.target.value })} />
        {showUrdu && <UrduField label={name + ' heading in Urdu'} english={section.title} value={section.titleUr} max={PRICE_LIST_LIMITS.title} onChange={value => onChange({ ...section, titleUr: value })} />}
      </Field>
      <Field label="Line under the heading" hint="Voltage and watts, for example AC 220v (30 Watt). Printed as typed in both languages.">
        <input className={inputClass} maxLength={PRICE_LIST_LIMITS.subtitle} value={section.subtitle} onChange={event => onChange({ ...section, subtitle: event.target.value })} />
      </Field>
    </div>
    <div className="relative mt-4 overflow-x-auto">
      <table className="w-full min-w-[700px] text-[13px]">
        <thead className="text-left text-[11.5px] text-fg-3">
          <tr><th className="w-8 pb-1.5 font-medium">#</th><th className="pb-1.5 font-medium">Description</th><th className="w-[18%] pb-1.5 font-medium">Model no.</th>
            <th className="w-[18%] pb-1.5 font-medium">Size</th><th className="w-[13%] pb-1.5 font-medium">Price, Rs</th><th className="w-[148px] pb-1.5"><span className="sr-only">Row actions</span></th></tr>
        </thead>
        <tbody>
          {section.rows.map((row, rowIndex) => <tr key={row.id} className="align-top">
            <td className="py-1 pr-2 pt-3 text-xs tabular-nums text-fg-3">{rowIndex + 1}</td>
            <td className="py-1 pr-2">
              <input aria-label={`${name} row ${rowIndex + 1} description`} className={inputClass} maxLength={PRICE_LIST_LIMITS.description} value={row.description} onChange={event => setRow(rowIndex, { description: event.target.value })} />
              {showUrdu && <UrduField label={`${name} row ${rowIndex + 1} description in Urdu`} english={row.description} value={row.descriptionUr} max={PRICE_LIST_LIMITS.description} onChange={value => setRow(rowIndex, { descriptionUr: value })} />}
            </td>
            <td className="py-1 pr-2"><input aria-label={`${name} row ${rowIndex + 1} model`} className={inputClass} maxLength={PRICE_LIST_LIMITS.model} value={row.model} onChange={event => setRow(rowIndex, { model: event.target.value })} /></td>
            <td className="py-1 pr-2"><input aria-label={`${name} row ${rowIndex + 1} size`} className={inputClass} maxLength={PRICE_LIST_LIMITS.size} placeholder={'56" (1400 MM)'} value={row.size} onChange={event => setRow(rowIndex, { size: event.target.value })} /></td>
            <td className="py-1 pr-2"><input aria-label={`${name} row ${rowIndex + 1} price`} className={cn(inputClass, 'text-right tabular-nums', row.price === null && 'border-amber-300 dark:border-amber-700')} inputMode="numeric" placeholder="Price"
              value={row.price ?? ''} onChange={event => {
                const digits = event.target.value.replace(/[^\d]/g, '').slice(0, 7);
                setRow(rowIndex, { price: digits ? Number(digits) : null });
              }} /></td>
            <td className="py-1"><div className="flex justify-end gap-0.5">
              <button type="button" className={iconBtn} onClick={() => onChange({ ...section, rows: insertAfter(section.rows, rowIndex, blankRow()) })} aria-label={`Add a row below row ${rowIndex + 1}`} title="Add a row below"><Plus className="size-4" aria-hidden="true" /></button>
              <button type="button" className={iconBtn} disabled={rowIndex === 0} onClick={() => onChange({ ...section, rows: move(section.rows, rowIndex, -1) })} aria-label={`Move row ${rowIndex + 1} up`}><ChevronUp className="size-4" aria-hidden="true" /></button>
              <button type="button" className={iconBtn} disabled={rowIndex === section.rows.length - 1} onClick={() => onChange({ ...section, rows: move(section.rows, rowIndex, 1) })} aria-label={`Move row ${rowIndex + 1} down`}><ChevronDown className="size-4" aria-hidden="true" /></button>
              <button type="button" className={cn(iconBtn, 'hover:text-[var(--erp-danger)]')} onClick={() => onChange({ ...section, rows: section.rows.filter((_, i) => i !== rowIndex) })} aria-label={`Remove row ${rowIndex + 1}`}><Trash2 className="size-4" aria-hidden="true" /></button>
            </div></td>
          </tr>)}
        </tbody>
      </table>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button type="button" className={secondaryBtnClass} onClick={() => onChange({ ...section, rows: [...section.rows, blankRow()] })}><Plus className="size-4" aria-hidden="true" /> Add row</button>
      {items.length > 0 && <Select className="w-full sm:w-72" aria-label={'Add a product from items to ' + name} placeholder="Add a product from items" searchPlaceholder="Search products" value="" options={items} onChange={addItem} />}
      <button type="button" className={cn(secondaryBtnClass, 'sm:ml-auto')} onClick={onAddBelow}><Plus className="size-4" aria-hidden="true" /> Add section below</button>
    </div>
  </Card>;
}

function TermsEditor({ terms, showUrdu, onChange }: { terms: PriceListTerm[]; showUrdu: boolean; onChange: (terms: PriceListTerm[]) => void }) {
  const setTerm = (index: number, patch: Partial<PriceListTerm>) => onChange(terms.map((term, i) => i === index ? { ...term, ...patch } : term));
  const full = terms.length >= PRICE_LIST_LIMITS.terms;
  return <Card className="p-4 sm:p-5">
    <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-[13px] font-semibold text-fg">Terms and conditions</h2>
        <p className="text-xs text-fg-3">Printed on the back page between dashed lines, up to {PRICE_LIST_LIMITS.terms}. The standard terms have their Urdu written in; for new ones, type the Urdu with Show Urdu.</p>
      </div>
      <button type="button" className={secondaryBtnClass} onClick={() => {
        if (terms.length && !window.confirm('Replace these terms with the 12 standard terms?')) return;
        onChange(defaultPriceListTerms());
      }}>Use the standard terms</button>
    </div>
    <ol className="space-y-2">
      {terms.map((term, index) => <li key={term.id} className="flex items-start gap-2">
        <span className="w-6 shrink-0 pt-2.5 text-right text-xs tabular-nums text-fg-3">{index + 1}</span>
        <div className="min-w-0 flex-1">
          <textarea aria-label={`Term ${index + 1}`} rows={2} maxLength={PRICE_LIST_LIMITS.term} className={cn(inputClass, 'min-h-[56px] resize-y py-2 leading-5')} value={term.text} onChange={event => setTerm(index, { text: event.target.value })} />
          {showUrdu && <UrduField multiline label={`Term ${index + 1} in Urdu`} english={term.text} value={term.textUr} max={PRICE_LIST_LIMITS.term} onChange={value => setTerm(index, { textUr: value })} />}
        </div>
        <div className="flex shrink-0 gap-0.5 pt-0.5">
          <button type="button" className={iconBtn} disabled={full} onClick={() => onChange(insertAfter(terms, index, { id: uid('plt'), text: '' }))} aria-label={`Add a term below term ${index + 1}`} title="Add a term below"><Plus className="size-4" aria-hidden="true" /></button>
          <button type="button" className={iconBtn} disabled={index === 0} onClick={() => onChange(move(terms, index, -1))} aria-label={`Move term ${index + 1} up`}><ChevronUp className="size-4" aria-hidden="true" /></button>
          <button type="button" className={iconBtn} disabled={index === terms.length - 1} onClick={() => onChange(move(terms, index, 1))} aria-label={`Move term ${index + 1} down`}><ChevronDown className="size-4" aria-hidden="true" /></button>
          <button type="button" className={cn(iconBtn, 'hover:text-[var(--erp-danger)]')} onClick={() => onChange(terms.filter((_, i) => i !== index))} aria-label={`Remove term ${index + 1}`}><Trash2 className="size-4" aria-hidden="true" /></button>
        </div>
      </li>)}
    </ol>
    <button type="button" className={cn(secondaryBtnClass, 'mt-3')} disabled={full} onClick={() => onChange([...terms, { id: uid('plt'), text: '' }])}>
      <Plus className="size-4" aria-hidden="true" /> Add term
    </button>
  </Card>;
}

function PriceListEditor({ list, initial, first, onDone }: { list?: PriceList; initial: PriceListInput; first?: boolean; onDone: () => void }) {
  const { data, savePriceList } = useErp();
  const [draft, setDraft] = useState<PriceListInput>(initial);
  const [showUrdu, setShowUrdu] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);
  const [dirty, setDirty] = useState(!list);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const update = (patch: Partial<PriceListInput>) => { setDraft(previous => ({ ...previous, ...patch })); setDirty(true); };
  const items = useMemo(() => data.items.filter(item => item.role === 'finished_good' && item.status !== 'inactive')
    .map(item => ({ value: item.id, label: item.name, detail: item.sku })), [data.items]);
  const setSection = (index: number, next: PriceListSection) => update({ sections: draft.sections.map((section, i) => i === index ? next : section) });
  const rows = priceListRows(draft);
  const missing = priceListMissingPrices(draft);

  function save() {
    const result = savePriceList(draft, list?.id);
    if ('error' in result) {
      setError(result.error);
      requestAnimationFrame(() => errorRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      return;
    }
    setDirty(false);
    onDone();
  }

  function leave() {
    if (dirty && !window.confirm('Leave without saving this price list? Your changes will be lost.')) return;
    onDone();
  }

  const actions = <>
    <button type="button" aria-pressed={showUrdu} onClick={() => setShowUrdu(value => !value)} className={cn(secondaryBtnClass, showUrdu && 'border-[var(--accent)] text-[var(--accent)]')}>
      <span className="font-[GMS_Urdu,serif] text-[15px] leading-none">اردو</span> {showUrdu ? 'Hide Urdu' : 'Show Urdu'}
    </button>
    <button type="button" className={secondaryBtnClass} onClick={() => setPreview(true)}><FileText className="size-4" aria-hidden="true" /> Preview and PDF</button>
    <button type="button" className={primaryBtnClass} onClick={save}>Save price list</button>
  </>;

  return <div className="space-y-5 pb-20">
    {!first && <button type="button" onClick={leave} className="-ml-1 inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-[13px] text-fg-3 transition-colors hover:text-fg">
      <ArrowLeft className="size-3.5" aria-hidden="true" /> Price lists
    </button>}
    <PageHeader title={first ? 'Price lists' : list ? 'Edit ' + list.number : 'New price list'}
      subtitle={(first ? 'Your first price list is ready below, filled in from the GMS catalogue. Add the prices, change anything, then save. ' : '')
        + `${draft.sections.length} sections, ${rows} products${missing ? `, ${missing} still without a price` : ', all priced'}. Type in English; the Urdu PDF is converted automatically.`}
      actions={actions} />
    {error && <p ref={errorRef} role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-[var(--erp-danger)] dark:border-red-900 dark:bg-red-950/40">{error}</p>}

    <Card className="p-4 sm:p-5">
      <h2 className="mb-4 text-[13px] font-semibold text-fg">List details</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="List name" hint="For your register, for example Retail Dec-2026." className="lg:col-span-2">
          <input className={inputClass} maxLength={80} value={draft.name} onChange={event => update({ name: event.target.value })} />
        </Field>
        <Field label="Prices start on">
          <input type="date" className={inputClass} value={draft.effectiveDate} onChange={event => {
            const label = priceListDateLabel(event.target.value);
            update({ effectiveDate: event.target.value, ...(label && draft.dateLabel === priceListDateLabel(draft.effectiveDate) ? { dateLabel: label } : {}) });
          }} />
        </Field>
        <Field label="Date printed on the list" hint="Shown in red beside the heading.">
          <input className={inputClass} maxLength={20} value={draft.dateLabel} onChange={event => update({ dateLabel: event.target.value })} />
        </Field>
        <Field label="Heading">
          <input className={inputClass} maxLength={40} value={draft.heading} onChange={event => update({ heading: event.target.value })} />
        </Field>
        <Field label="Company name">
          <input className={inputClass} maxLength={80} value={draft.company.name} onChange={event => update({ company: { ...draft.company, name: event.target.value } })} />
        </Field>
        <Field label="Address" className="lg:col-span-2">
          <input className={inputClass} maxLength={120} value={draft.company.address} onChange={event => update({ company: { ...draft.company, address: event.target.value } })} />
        </Field>
        <Field label="Contact numbers" className="lg:col-span-2">
          <input className={inputClass} maxLength={120} value={draft.company.contact} onChange={event => update({ company: { ...draft.company, contact: event.target.value } })} />
        </Field>
        <Field label="Website, email and social links" hint="One per line, up to 4." className="lg:col-span-2">
          <textarea className={cn(inputClass, 'min-h-[72px] py-2')} value={draft.company.links} onChange={event => update({ company: { ...draft.company, links: event.target.value } })} />
        </Field>
      </div>
    </Card>

    {draft.sections.map((section, index) => <SectionEditor key={section.id} section={section} index={index} count={draft.sections.length} items={items} showUrdu={showUrdu}
      onChange={next => setSection(index, next)} onMove={step => update({ sections: move(draft.sections, index, step) })}
      onAddBelow={() => update({ sections: insertAfter(draft.sections, index, blankSection()) })}
      onRemove={() => {
        if (section.rows.length && !window.confirm('Remove ' + (section.title || 'section ' + (index + 1)) + ' and its ' + section.rows.length + ' rows?')) return;
        update({ sections: draft.sections.filter((_, i) => i !== index) });
      }} />)}
    <button type="button" className={secondaryBtnClass} onClick={() => update({ sections: [...draft.sections, blankSection()] })}>
      <Plus className="size-4" aria-hidden="true" /> Add section
    </button>

    <TermsEditor terms={draft.terms} showUrdu={showUrdu} onChange={terms => update({ terms })} />

    <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-end gap-2 rounded-xl border border-line bg-surface/95 p-3 shadow-(--overlay-shadow) backdrop-blur">
      <span className="mr-auto text-xs text-fg-3">{dirty ? 'Unsaved changes' : 'Saved'}</span>
      {!first && <button type="button" className={secondaryBtnClass} onClick={leave}>Cancel</button>}
      <button type="button" className={secondaryBtnClass} onClick={() => setPreview(true)}><FileText className="size-4" aria-hidden="true" /> Preview and PDF</button>
      <button type="button" className={primaryBtnClass} onClick={save}>Save price list</button>
    </div>
    {preview && <PriceListPreview list={{ ...draft, number: list?.number }} onClose={() => setPreview(false)} />}
  </div>;
}

/* ---------- Register ---------- */

export function PriceListsView() {
  const { data, role, deletePriceList } = useErp();
  const lists = data.priceLists ?? [];
  const canEdit = canEditPriceLists(role);
  const [editing, setEditing] = useState<{ list?: PriceList; initial: PriceListInput } | null>(null);
  const [starter] = useState(() => priceListTemplate(factoryDate()));
  const [preview, setPreview] = useState<PriceList | null>(null);
  const [message, setMessage] = useState('');

  if (editing) return <PriceListEditor key={editing.list?.id ?? 'new'} list={editing.list} initial={editing.initial} onDone={() => setEditing(null)} />;
  // With no lists yet, the page opens on a ready-made list to fill in.
  if (!lists.length && canEdit) return <PriceListEditor key="first" first initial={starter} onDone={() => undefined} />;
  const startNew = () => setEditing({ initial: priceListTemplate(factoryDate()) });

  return <div className="space-y-5">
    <PageHeader title="Price lists"
      subtitle="Dealer and retail price lists with terms and conditions. Print them or download a PDF in English or Urdu to send on WhatsApp."
      actions={canEdit && <button type="button" className={primaryBtnClass} onClick={startNew}><Plus className="size-4" aria-hidden="true" /> New price list</button>} />
    {message && <p role="alert" className="text-sm text-[var(--erp-danger)]">{message}</p>}
    <Card className="overflow-hidden">
      {lists.length === 0 ? <EmptyState title="No price lists yet" description="The owner or an accounts officer can create price lists." />
        : <div className="overflow-x-auto"><table className="w-full text-left text-[13px]">
          <thead className="border-b border-line bg-surface-2 text-[11.5px] text-fg-3">
            <tr><th className="px-5 py-3 font-medium">Number</th><th className="px-4 py-3 font-medium">Name</th><th className="px-4 py-3 font-medium">Prices from</th>
              <th className="px-4 py-3 text-right font-medium">Products</th><th className="px-4 py-3 font-medium">Last saved</th><th className="px-5 py-3 text-right font-medium">Actions</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {lists.map(list => {
              const missing = priceListMissingPrices(list);
              const edit = () => setEditing({ list, initial: structuredClone(list) });
              return <tr key={list.id} className="hover:bg-surface-2/60">
                <td className="px-5 py-3 font-mono text-xs">{list.number}</td>
                <td className="px-4 py-3">{canEdit ? <button type="button" onClick={edit} className="text-left font-medium text-fg hover:underline">{list.name}</button> : <span className="font-medium text-fg">{list.name}</span>}
                  <span className="block text-xs text-fg-3">{list.dateLabel}</span></td>
                <td className="px-4 py-3 tabular-nums">{formatDate(list.effectiveDate)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{priceListRows(list)}{missing > 0 && <span className="block text-xs text-amber-700 dark:text-amber-400">{missing} without a price</span>}</td>
                <td className="px-4 py-3 text-fg-3">{formatDate(list.updatedAt)}</td>
                <td className="px-5 py-3"><div className="flex flex-wrap justify-end gap-1.5">
                  <button type="button" className={secondaryBtnClass} onClick={() => setPreview(list)}><FileText className="size-4" aria-hidden="true" /> PDF</button>
                  {canEdit && <>
                    <button type="button" className={secondaryBtnClass} onClick={edit}><Pencil className="size-4" aria-hidden="true" /> Edit</button>
                    <button type="button" className={secondaryBtnClass} onClick={() => setEditing({ initial: copyPriceListInput(list, factoryDate()) })}><Copy className="size-4" aria-hidden="true" /> Copy</button>
                    <button type="button" className={cn(secondaryBtnClass, 'text-[var(--erp-danger)]')} aria-label={'Delete ' + list.name} onClick={() => {
                      if (!window.confirm('Delete ' + list.number + ' ' + list.name + '? This cannot be undone.')) return;
                      setMessage(deletePriceList(list.id) ?? '');
                    }}><Trash2 className="size-4" aria-hidden="true" /></button>
                  </>}
                </div></td>
              </tr>;
            })}
          </tbody>
        </table></div>}
    </Card>
    {preview && <PriceListPreview list={preview} onClose={() => setPreview(null)} />}
  </div>;
}
