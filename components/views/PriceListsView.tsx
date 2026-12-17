'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Spinner } from '@/components/ui/Loading';
import { ArrowLeft, ChevronDown, ChevronUp, Copy, Download, FileText, Pencil, Plus, Printer, Trash2 } from '@/components/ui/icons';
import { Card, EmptyState, Modal, PageHeader, inputClass, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { Select } from '@/components/ui/Select';
import { useErp } from '@/lib/erp-store';
import { factoryDate } from '@/lib/procurement';
import { priceListPaperHtml, priceListPdfFile, type PrintablePriceList } from '@/lib/price-list-paper';
import {
  DEFAULT_PRICE_LIST_TERMS, PRICE_LIST_GEOMETRY, PRICE_LIST_LIMITS, layoutPriceList, canEditPriceLists, copyPriceListInput, priceListDateLabel, priceListMissingPrices,
  priceListRows, priceListTemplate, type PriceList, type PriceListInput, type PriceListRow, type PriceListSection,
} from '@/lib/price-lists';
import { cn } from '@/lib/utils';

const urduInput = cn(inputClass, 'font-[GMS_Urdu,serif] text-[15px] leading-8');
const uid = (prefix: string) => prefix + '-' + crypto.randomUUID();
const blankRow = (): PriceListRow => ({ id: uid('plr'), description: '', model: '', size: '', price: null });
const formatDate = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return <label className={cn('block min-w-0 space-y-1 text-sm font-medium', className)}>
    <span className="block">{label}</span>
    {children}
    {hint && <span className="block text-xs font-normal text-fg-3">{hint}</span>}
  </label>;
}

/* ---------- Preview, print and PDF ---------- */

function PriceListPreview({ list, onClose }: { list: PrintablePriceList; onClose: () => void }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [scale, setScale] = useState(0.6);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const pages = layoutPriceList(list).length;
  const pxPerMm = 96 / 25.4;
  const pageWidth = Math.round(PRICE_LIST_GEOMETRY.pageWidth * pxPerMm);
  const pageHeight = Math.round(PRICE_LIST_GEOMETRY.pageHeight * pxPerMm);
  const frameWidth = pageWidth + 32;
  const frameHeight = pages * (pageHeight + 16) + 16;
  const html = useMemo(() => priceListPaperHtml(list, typeof location === 'undefined' ? '' : location.origin)
    .replace('</style>', '@media screen { body { background: #e7e7ea !important; padding: 16px; } .pl-page { margin: 0 0 16px; box-shadow: 0 1px 4px rgba(0,0,0,.18); } }</style>'), [list]);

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
      const file = await priceListPdfFile(list);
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
      <button type="button" onClick={download} disabled={busy || !ready} className={secondaryBtnClass}>
        {busy ? <Spinner label="Making the PDF" /> : <Download className="size-4" aria-hidden="true" />} Download PDF
      </button>
      <button type="button" onClick={print} disabled={!ready} className={primaryBtnClass}>
        <Printer className="size-4" aria-hidden="true" /> Print
      </button>
    </>}>
    {feedback && <p role="status" className="mb-3 text-sm text-fg-2">{feedback}</p>}
    <div ref={boxRef} className="relative overflow-hidden rounded-lg border border-line" style={{ height: Math.ceil(frameHeight * scale) }}>
      {!ready && <div role="status" className="absolute inset-0 z-10 grid place-items-center bg-surface-2 text-sm text-fg-3"><Spinner label="Preparing the price list" /></div>}
      <iframe ref={frameRef} srcDoc={html} onLoad={() => setReady(true)} title={list.name + ' preview'}
        style={{ width: frameWidth, height: frameHeight, transform: `scale(${scale})`, transformOrigin: 'top left' }} className="block border-0 bg-white" />
    </div>
  </Modal>;
}

/* ---------- Editor ---------- */

function SectionEditor({ section, index, count, items, onChange, onMove, onRemove }: {
  section: PriceListSection; index: number; count: number;
  items: { value: string; label: string; detail?: string }[];
  onChange: (next: PriceListSection) => void; onMove: (step: -1 | 1) => void; onRemove: () => void;
}) {
  const { data } = useErp();
  const setRow = (rowIndex: number, patch: Partial<PriceListRow>) =>
    onChange({ ...section, rows: section.rows.map((row, i) => i === rowIndex ? { ...row, ...patch } : row) });
  const moveRow = (rowIndex: number, step: -1 | 1) => {
    const rows = [...section.rows];
    const target = rowIndex + step;
    if (target < 0 || target >= rows.length) return;
    [rows[rowIndex], rows[target]] = [rows[target], rows[rowIndex]];
    onChange({ ...section, rows });
  };
  const addItem = (itemId: string) => {
    const item = data.items.find(entry => entry.id === itemId);
    if (!item) return;
    onChange({ ...section, rows: [...section.rows, { ...blankRow(), itemId, model: item.name.slice(0, PRICE_LIST_LIMITS.model) }] });
  };
  const missing = section.rows.filter(row => row.price === null).length;

  return <Card className="p-4 sm:p-5">
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-[13px] font-semibold text-fg">Section {index + 1}</h3>
        <p className="text-xs text-fg-3">{section.rows.length} {section.rows.length === 1 ? 'row' : 'rows'}{missing ? ` · ${missing} without a price` : ''}</p>
      </div>
      <div className="flex items-center gap-1">
        <button type="button" className={secondaryBtnClass} disabled={index === 0} onClick={() => onMove(-1)} aria-label={'Move section ' + (index + 1) + ' up'}><ChevronUp className="size-4" aria-hidden="true" /></button>
        <button type="button" className={secondaryBtnClass} disabled={index === count - 1} onClick={() => onMove(1)} aria-label={'Move section ' + (index + 1) + ' down'}><ChevronDown className="size-4" aria-hidden="true" /></button>
        <button type="button" className={cn(secondaryBtnClass, 'text-[var(--erp-danger)]')} onClick={onRemove}><Trash2 className="size-4" aria-hidden="true" /> Remove section</button>
      </div>
    </div>
    <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
      <Field label="Heading (Urdu)" hint="Printed in red above the table, for example جی ایم ایس سیلنگ فین.">
        <input className={urduInput} dir="rtl" lang="ur" maxLength={PRICE_LIST_LIMITS.title} value={section.title} onChange={event => onChange({ ...section, title: event.target.value })} />
      </Field>
      <Field label="Line under the heading" hint="Voltage and watts, for example AC 220v (30 Watt).">
        <input className={inputClass} maxLength={PRICE_LIST_LIMITS.subtitle} value={section.subtitle} onChange={event => onChange({ ...section, subtitle: event.target.value })} />
      </Field>
    </div>
    <div className="relative mt-4 overflow-x-auto">
      <table className="w-full min-w-[640px] text-[13px]">
        <thead className="text-left text-[11.5px] text-fg-3">
          <tr><th className="w-8 pb-1.5 font-medium">#</th><th className="pb-1.5 font-medium">Description (تفصیل)</th><th className="w-[19%] pb-1.5 font-medium">Model (ماڈل نمبر)</th>
            <th className="w-[19%] pb-1.5 font-medium">Size (سائز)</th><th className="w-[14%] pb-1.5 font-medium">Price, Rs (قیمت)</th><th className="w-[104px] pb-1.5"><span className="sr-only">Row actions</span></th></tr>
        </thead>
        <tbody>
          {section.rows.map((row, rowIndex) => <tr key={row.id} className="align-top">
            <td className="py-1 pr-2 pt-3 text-xs tabular-nums text-fg-3">{rowIndex + 1}</td>
            <td className="py-1 pr-2"><input aria-label={`Row ${rowIndex + 1} description`} className={urduInput} dir="rtl" lang="ur" maxLength={PRICE_LIST_LIMITS.description} value={row.description} onChange={event => setRow(rowIndex, { description: event.target.value })} /></td>
            <td className="py-1 pr-2"><input aria-label={`Row ${rowIndex + 1} model`} className={inputClass} maxLength={PRICE_LIST_LIMITS.model} value={row.model} onChange={event => setRow(rowIndex, { model: event.target.value })} /></td>
            <td className="py-1 pr-2"><input aria-label={`Row ${rowIndex + 1} size`} className={inputClass} maxLength={PRICE_LIST_LIMITS.size} placeholder={'56" (1400 MM)'} value={row.size} onChange={event => setRow(rowIndex, { size: event.target.value })} /></td>
            <td className="py-1 pr-2"><input aria-label={`Row ${rowIndex + 1} price`} className={cn(inputClass, 'text-right tabular-nums', row.price === null && 'border-amber-300 dark:border-amber-700')} inputMode="numeric" placeholder="Price"
              value={row.price ?? ''} onChange={event => {
                const digits = event.target.value.replace(/[^\d]/g, '').slice(0, 7);
                setRow(rowIndex, { price: digits ? Number(digits) : null });
              }} /></td>
            <td className="py-1"><div className="flex justify-end gap-0.5">
              <button type="button" className="grid size-9 place-items-center rounded-md text-fg-3 hover:bg-surface-3 hover:text-fg disabled:opacity-30" disabled={rowIndex === 0} onClick={() => moveRow(rowIndex, -1)} aria-label={`Move row ${rowIndex + 1} up`}><ChevronUp className="size-4" aria-hidden="true" /></button>
              <button type="button" className="grid size-9 place-items-center rounded-md text-fg-3 hover:bg-surface-3 hover:text-fg disabled:opacity-30" disabled={rowIndex === section.rows.length - 1} onClick={() => moveRow(rowIndex, 1)} aria-label={`Move row ${rowIndex + 1} down`}><ChevronDown className="size-4" aria-hidden="true" /></button>
              <button type="button" className="grid size-9 place-items-center rounded-md text-fg-3 hover:bg-surface-3 hover:text-[var(--erp-danger)]" onClick={() => onChange({ ...section, rows: section.rows.filter((_, i) => i !== rowIndex) })} aria-label={`Remove row ${rowIndex + 1}`}><Trash2 className="size-4" aria-hidden="true" /></button>
            </div></td>
          </tr>)}
        </tbody>
      </table>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button type="button" className={secondaryBtnClass} onClick={() => onChange({ ...section, rows: [...section.rows, blankRow()] })}><Plus className="size-4" aria-hidden="true" /> Add row</button>
      {items.length > 0 && <Select className="w-full sm:w-72" aria-label="Add a product from items" placeholder="Add a product from items" searchPlaceholder="Search products" value="" options={items} onChange={addItem} />}
    </div>
  </Card>;
}

function PriceListEditor({ list, initial, onDone }: { list?: PriceList; initial: PriceListInput; onDone: () => void }) {
  const { data, savePriceList } = useErp();
  const [draft, setDraft] = useState<PriceListInput>(initial);
  const [termsText, setTermsText] = useState(initial.terms.join('\n'));
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);
  const [dirty, setDirty] = useState(!list);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const update = (patch: Partial<PriceListInput>) => { setDraft(previous => ({ ...previous, ...patch })); setDirty(true); };
  const current = (): PriceListInput => ({ ...draft, terms: termsText.split('\n').map(term => term.trim()).filter(Boolean) });
  const items = useMemo(() => data.items.filter(item => item.role === 'finished_good' && item.status !== 'inactive')
    .map(item => ({ value: item.id, label: item.name, detail: item.sku })), [data.items]);
  const setSection = (index: number, next: PriceListSection) => update({ sections: draft.sections.map((section, i) => i === index ? next : section) });
  const moveSection = (index: number, step: -1 | 1) => {
    const sections = [...draft.sections];
    [sections[index], sections[index + step]] = [sections[index + step], sections[index]];
    update({ sections });
  };
  const rows = priceListRows(draft);
  const missing = priceListMissingPrices(draft);

  function save() {
    const result = savePriceList(current(), list?.id);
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

  return <div className="space-y-5 pb-20">
    <button type="button" onClick={leave} className="-ml-1 inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-[13px] text-fg-3 transition-colors hover:text-fg">
      <ArrowLeft className="size-3.5" aria-hidden="true" /> Price lists
    </button>
    <PageHeader title={list ? 'Edit ' + list.number : 'New price list'}
      subtitle={`${draft.sections.length} sections, ${rows} products${missing ? `, ${missing} still without a price` : ', all priced'}. Write headings and descriptions in Urdu; they print right to left like a dealer list.`}
      actions={<>
        <button type="button" className={secondaryBtnClass} onClick={() => setPreview(true)}><FileText className="size-4" aria-hidden="true" /> Preview and PDF</button>
        <button type="button" className={primaryBtnClass} onClick={save}>Save price list</button>
      </>} />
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
        <Field label="Date printed on the list" hint="Shown in red under the heading.">
          <input className={inputClass} maxLength={20} value={draft.dateLabel} onChange={event => update({ dateLabel: event.target.value })} />
        </Field>
        <Field label="Heading on the back page">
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

    {draft.sections.map((section, index) => <SectionEditor key={section.id} section={section} index={index} count={draft.sections.length} items={items}
      onChange={next => setSection(index, next)} onMove={step => moveSection(index, step)}
      onRemove={() => {
        if (section.rows.length && !window.confirm('Remove section ' + (index + 1) + ' and its ' + section.rows.length + ' rows?')) return;
        update({ sections: draft.sections.filter((_, i) => i !== index) });
      }} />)}
    <button type="button" className={secondaryBtnClass} onClick={() => update({ sections: [...draft.sections, { id: uid('pls'), title: '', subtitle: 'AC 220v', rows: [blankRow()] }] })}>
      <Plus className="size-4" aria-hidden="true" /> Add section
    </button>

    <Card className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[13px] font-semibold text-fg">Terms and conditions <span className="font-[GMS_Urdu,serif] font-normal">(شرائط و ضوابط)</span></h2>
          <p className="text-xs text-fg-3">One term per line, up to {PRICE_LIST_LIMITS.terms}. Printed on the back page between dashed lines.</p>
        </div>
        <button type="button" className={secondaryBtnClass} onClick={() => { setTermsText(DEFAULT_PRICE_LIST_TERMS.join('\n')); setDirty(true); }}>Use the standard terms</button>
      </div>
      <textarea aria-label="Terms and conditions" dir="rtl" lang="ur" className={cn(urduInput, 'min-h-[360px] py-2 leading-9')} value={termsText} onChange={event => { setTermsText(event.target.value); setDirty(true); }} />
    </Card>

    <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-end gap-2 rounded-xl border border-line bg-surface/95 p-3 shadow-(--overlay-shadow) backdrop-blur">
      <span className="mr-auto text-xs text-fg-3">{dirty ? 'Unsaved changes' : 'Saved'}</span>
      <button type="button" className={secondaryBtnClass} onClick={leave}>Cancel</button>
      <button type="button" className={secondaryBtnClass} onClick={() => setPreview(true)}><FileText className="size-4" aria-hidden="true" /> Preview and PDF</button>
      <button type="button" className={primaryBtnClass} onClick={save}>Save price list</button>
    </div>
    {preview && <PriceListPreview list={{ ...current(), number: list?.number }} onClose={() => setPreview(false)} />}
  </div>;
}

/* ---------- Register ---------- */

export function PriceListsView() {
  const { data, role, deletePriceList } = useErp();
  const lists = data.priceLists ?? [];
  const canEdit = canEditPriceLists(role);
  const [editing, setEditing] = useState<{ list?: PriceList; initial: PriceListInput } | null>(null);
  const [preview, setPreview] = useState<PriceList | null>(null);
  const [message, setMessage] = useState('');

  if (editing) return <PriceListEditor key={editing.list?.id ?? 'new'} list={editing.list} initial={editing.initial} onDone={() => setEditing(null)} />;
  const startNew = () => setEditing({ initial: priceListTemplate(factoryDate()) });

  return <div className="space-y-5">
    <PageHeader title="Price lists"
      subtitle="Dealer and retail price lists in Urdu, with terms and conditions. Print them or download a PDF to send on WhatsApp."
      actions={canEdit && <button type="button" className={primaryBtnClass} onClick={startNew}><Plus className="size-4" aria-hidden="true" /> New price list</button>} />
    {message && <p role="alert" className="text-sm text-[var(--erp-danger)]">{message}</p>}
    <Card className="overflow-hidden">
      {lists.length === 0 ? <EmptyState title="No price lists yet"
        description={canEdit ? 'Start one from the GMS catalogue: every ceiling, pedestal, bracket and exhaust fan, the washing machine, dryer and madhani are filled in. Add the prices and print.' : 'The owner or an accounts officer can create price lists.'}
        actionLabel={canEdit ? 'New price list' : undefined} onAction={canEdit ? startNew : undefined} />
        : <div className="overflow-x-auto"><table className="w-full text-left text-[13px]">
          <thead className="border-b border-line bg-surface-2 text-[11.5px] text-fg-3">
            <tr><th className="px-5 py-3 font-medium">Number</th><th className="px-4 py-3 font-medium">Name</th><th className="px-4 py-3 font-medium">Prices from</th>
              <th className="px-4 py-3 text-right font-medium">Products</th><th className="px-4 py-3 font-medium">Last saved</th><th className="px-5 py-3 text-right font-medium">Actions</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {lists.map(list => {
              const missing = priceListMissingPrices(list);
              return <tr key={list.id} className="hover:bg-surface-2/60">
                <td className="px-5 py-3 font-mono text-xs">{list.number}</td>
                <td className="px-4 py-3"><span className="font-medium text-fg">{list.name}</span><span className="block text-xs text-fg-3">{list.dateLabel}</span></td>
                <td className="px-4 py-3 tabular-nums">{formatDate(list.effectiveDate)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{priceListRows(list)}{missing > 0 && <span className="block text-xs text-amber-700 dark:text-amber-400">{missing} without a price</span>}</td>
                <td className="px-4 py-3 text-fg-3">{formatDate(list.updatedAt)}</td>
                <td className="px-5 py-3"><div className="flex flex-wrap justify-end gap-1.5">
                  <button type="button" className={secondaryBtnClass} onClick={() => setPreview(list)}><FileText className="size-4" aria-hidden="true" /> PDF</button>
                  {canEdit && <>
                    <button type="button" className={secondaryBtnClass} onClick={() => setEditing({ list, initial: structuredClone({ ...list }) })}><Pencil className="size-4" aria-hidden="true" /> Edit</button>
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
