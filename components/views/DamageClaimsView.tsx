'use client';

import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Card, EmptyState, EntrySection, FieldError, Modal, PageHeader, PageTabs, RegisterSearch, RegisterToolbar, StatusLabel, inputClass, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { AlertTriangle, Boxes, Check, Fan, Plus, Printer, RotateCcw, Search, Settings, Trash2, Truck, Wrench } from '@/components/ui/icons';
import { PurchasePrintPreview } from '@/components/views/PurchasePrintPreview';
import { ListTools, PeriodNote, filterByPeriod, inPeriod, periodLabel, useListPeriod } from '@/components/ui/PeriodFilter';
import { useErp } from '@/lib/erp-store';
import { DEFAULT_FACTORY_DETAILS } from '@/lib/erp-seed';
import { formatPKR, formatQty } from '@/lib/erp-engine';
import { factoryDate } from '@/lib/procurement';
import type { CatalogItem, DamageAction, DamageClaim, DamageFault } from '@/lib/erp-types';
import { availableStock, roundQuantity } from '@/lib/item-master';
import {
  DAMAGE_ACTION_LABEL, DAMAGE_FAULT_LABEL, DAMAGE_RECEIVED_LABEL, DAMAGE_STATUS_LABEL, canBillDamage, canInspectDamage, canSettleDamage,
  damageActions, damageChargeDue, damageClaimCost, damageClaimSale, damageClaimStatus, heldReturnsWithoutClaim, recipeParts, type DamageClaimStatus,
} from '@/lib/damage-claims';
import { damageClaimDocument } from '@/lib/print-damage';
import { cn } from '@/lib/utils';

const grid = 'grid gap-x-3 gap-y-3.5 sm:grid-cols-2';
const STATUS_TONE: Record<DamageClaimStatus, string> = {
  received: 'pending', inspected: 'pending', settled: 'ready_to_ship', returned: 'delivered', closed: 'posted', cancelled: 'reversed',
};
const COMPLAINTS = ['Motor not running', 'Slow speed', 'Noise or vibration', 'Burnt smell', 'Capacitor fault', 'Physical damage', 'Wobbling'];
const FINDINGS = ['Winding burnt', 'Bearing worn', 'Capacitor failed', 'Shaft bent', 'Body cracked', 'Wrong wiring', 'Water damage', 'Manufacturing defect'];
const money = (value: number) => formatPKR(Math.round(value * 100) / 100);

function Field({ label, hint, children, wide }: { label: string; hint?: ReactNode; children: ReactNode; wide?: boolean }) {
  return <label className={cn('block min-w-0 space-y-1 text-sm font-medium', wide && 'sm:col-span-2')}>
    <span className="block">{label}</span>
    {children}
    {hint && <span className="block text-xs font-normal text-fg-3">{hint}</span>}
  </label>;
}

type ChoiceOption<T extends string> = { value: T; label: string; detail?: string; icon?: typeof Fan; tone?: 'danger' };
function Choice<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; label: string; options: ChoiceOption<T>[] }) {
  return <div role="radiogroup" aria-label={label} className={cn('grid gap-2', options.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
    {options.map(option => {
      const active = value === option.value;
      return <button key={option.value} type="button" role="radio" aria-checked={active} onClick={() => onChange(option.value)}
        className={cn('relative flex gap-3 rounded-xl border px-3.5 py-3 text-left transition-[background-color,border-color,box-shadow] duration-150',
          active ? (option.tone === 'danger' ? 'border-[var(--erp-danger)] bg-danger-soft/50 shadow-sm' : 'border-accent bg-accent-soft shadow-sm') : 'border-line hover:border-line-strong hover:bg-surface-2')}>
        {option.icon && <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg', active ? 'bg-surface text-accent-ink' : 'bg-surface-2 text-fg-2')}>
          <option.icon className="size-[18px]" aria-hidden="true" /></span>}
        <span className="min-w-0 pr-4">
          <span className="block text-sm font-medium">{option.label}</span>
          {option.detail && <span className="mt-0.5 block text-xs leading-snug text-fg-3">{option.detail}</span>}
        </span>
        {active && <Check className="absolute right-2.5 top-2.5 size-3.5 text-accent-ink" aria-hidden="true" />}
      </button>;
    })}
  </div>;
}

function Chips({ options, value, onChange, label }: { options: string[]; value: string; onChange: (value: string) => void; label: string }) {
  const parts = value.split(',').map(part => part.trim()).filter(Boolean);
  return <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
    {options.map(option => {
      const on = parts.some(part => part.toLowerCase() === option.toLowerCase());
      return <button key={option} type="button" aria-pressed={on}
        onClick={() => onChange((on ? parts.filter(part => part.toLowerCase() !== option.toLowerCase()) : [...parts, option]).join(', '))}
        className={cn('rounded-full border px-2.5 py-1 text-xs font-medium transition-colors', on ? 'border-accent bg-accent-soft text-accent-ink' : 'border-line text-fg-2 hover:bg-surface-2')}>
        {on && <Check className="-ml-0.5 mr-1 inline size-3" aria-hidden="true" />}{option}
      </button>;
    })}
  </div>;
}

function Facts({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  return <dl className="grid gap-x-4 gap-y-2.5 rounded-xl bg-surface-2/60 p-3.5 text-sm sm:grid-cols-2">
    {rows.map(row => <div key={row.label} className="min-w-0"><dt className="text-xs text-fg-3">{row.label}</dt><dd className="mt-0.5 font-medium">{row.value}</dd></div>)}
  </dl>;
}

function Footer({ error, onClose, formId, label }: { error: string; onClose: () => void; formId: string; label: string }) {
  return <div className="flex flex-wrap items-center justify-end gap-2">
    {error && <p role="alert" className="mr-auto text-sm text-[var(--erp-danger)]">{error}</p>}
    <button type="button" className={secondaryBtnClass} onClick={onClose}>Cancel</button>
    <button type="submit" form={formId} className={primaryBtnClass}>{label}</button>
  </div>;
}

/** What the claim is about, shown at the top of each step. */
function ClaimFacts({ claim }: { claim: DamageClaim }) {
  const { data } = useErp();
  const product = data.items.find(row => row.id === claim.itemId);
  const sale = damageClaimSale(data, claim);
  return <Facts rows={[
    { label: 'Customer', value: data.dealers.find(row => row.id === claim.dealerId)?.name ?? 'Customer' },
    { label: 'Goods', value: formatQty(claim.quantity) + ' × ' + (product?.name ?? 'product') + ' · ' + DAMAGE_RECEIVED_LABEL[claim.received] },
    claim.source
      ? { label: 'Came back on', value: <>Sales return {claim.source.salesReturnNumber} · <span className="text-fg-2">{money(claim.source.credit)} already credited, unit on quality hold</span></> }
      : { label: 'Sold on', value: sale ? sale.invoice.invoiceNumber + ' · ' + sale.invoice.date + ' · ' + ageLabel(sale.months) : claim.invoiceNumber || 'Invoice not known' },
    { label: 'Complaint', value: claim.complaint },
  ]} />;
}

const ageLabel = (months: number) => months < 1 ? 'under a month ago' : months === 1 ? '1 month ago' : months + ' months ago';

// ---------------------------------------------------------------------------
// 1. Receive
// ---------------------------------------------------------------------------

function ReceiveDialog({ onClose }: { onClose: () => void }) {
  const { data, receiveDamage } = useErp();
  const today = factoryDate();
  const [dealerId, setDealerId] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [itemId, setItemId] = useState('');
  const [date, setDate] = useState(today);
  const [quantity, setQuantity] = useState('1');
  const [complaint, setComplaint] = useState('');
  const [received, setReceived] = useState<DamageClaim['received']>('motor');
  const [error, setError] = useState('');
  const invoices = data.salesInvoices.filter(invoice => invoice.dealerId === dealerId && invoice.status === 'posted');
  const invoice = invoices.find(row => row.id === invoiceId);
  const onInvoice = invoice ? new Set(invoice.lines.map(line => line.itemId)) : undefined;
  const products = data.items.filter(item => item.role === 'finished_good' && item.status !== 'inactive' && (!onInvoice || onInvoice.has(item.id)));
  const sold = invoice?.lines.filter(line => line.itemId === itemId).reduce((sum, line) => sum + line.qty, 0);
  const sale = invoice ? damageClaimSale(data, { invoiceNumber: invoice.invoiceNumber, dealerId, receivedDate: date }) : undefined;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dealerId) { setError('Choose the customer who sent it.'); return; }
    if (!itemId) { setError('Choose the product the damaged unit belongs to.'); return; }
    const result = receiveDamage({ dealerId, itemId, received, quantity: Number(quantity || 0), receivedDate: date, invoiceNumber: invoice?.invoiceNumber ?? '', complaint });
    if ('error' in result) setError(result.error);
    else onClose();
  }

  return <Modal open onClose={onClose} maxWidth="max-w-3xl" title="Receive damaged goods"
    subtitle="A fan, motor or part a customer sent in for repair. It stays the customer's property: nothing enters stock until it is repaired or replaced."
    footer={<Footer error={error} onClose={onClose} formId="damage-receive" label="Open damage claim" />}>
    <form id="damage-receive" onSubmit={submit} noValidate className="space-y-5">
      {error && <FieldError message={error} />}
      <EntrySection title="Customer and sale">
        <div className="grid gap-x-3 gap-y-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_10rem]">
          <div className="space-y-1">
            <label htmlFor="damage-dealer" className="block text-sm font-medium">Customer *</label>
            <SearchableDropdown id="damage-dealer" value={dealerId} placeholder="Choose a customer"
              onChange={value => { setDealerId(value); setInvoiceId(''); setError(''); }}
              options={data.dealers.filter(row => row.status !== 'inactive').map(row => ({ value: row.id, label: row.name, detail: row.code + ' · ' + row.city }))} />
          </div>
          <div className="space-y-1">
            <label htmlFor="damage-invoice" className="block text-sm font-medium">Sale invoice</label>
            <SearchableDropdown id="damage-invoice" value={invoiceId} disabled={!dealerId} placeholder={dealerId ? (invoices.length ? 'Choose the invoice' : 'No posted invoices') : 'Choose the customer first'}
              onChange={value => { setInvoiceId(value); const lines = invoices.find(row => row.id === value)?.lines ?? []; if (itemId && !lines.some(line => line.itemId === itemId)) setItemId(''); }}
              options={[{ value: '', label: 'Invoice not known', detail: 'Any product' }, ...invoices.map(row => ({ value: row.id, label: row.invoiceNumber, detail: row.date + ' · ' + formatPKR(row.totalAmount) }))]} />
          </div>
          <Field label="Received on *"><input type="date" value={date} max={today} onChange={event => setDate(event.target.value)} className={inputClass} /></Field>
        </div>
        {sale && <p className="flex items-center gap-2 rounded-lg bg-surface-2/60 px-3 py-2 text-xs text-fg-2">
          <Fan className="size-4 text-fg-3" aria-hidden="true" />Sold on {sale.invoice.date}, {ageLabel(sale.months)}. Use this to judge the guarantee.
        </p>}
      </EntrySection>

      <EntrySection title="What came back">
        <Choice label="What was received" value={received} onChange={setReceived} options={[
          { value: 'motor', label: 'Motor only', detail: 'The usual way repairs are sent', icon: Settings },
          { value: 'complete_fan', label: 'Complete fan', detail: 'Blades, canopy and motor', icon: Fan },
          { value: 'other', label: 'Other part', detail: 'Regulator, body or a single part', icon: Boxes },
        ]} />
        <div className="grid gap-x-3 gap-y-3.5 sm:grid-cols-[minmax(0,1fr)_8rem]">
          <div className="space-y-1">
            <label htmlFor="damage-item" className="block text-sm font-medium">Product *</label>
            <SearchableDropdown id="damage-item" value={itemId} onChange={value => { setItemId(value); setError(''); }}
              placeholder={invoice ? 'Products on ' + invoice.invoiceNumber : 'Which fan model'}
              options={products.map(item => ({ value: item.id, label: item.name, detail: item.sku }))} />
            {sold !== undefined && sold > 0 && <span className="block text-xs text-fg-3">{formatQty(sold)} sold on this invoice</span>}
          </div>
          <Field label="Units *"><input type="number" min="1" step="1" inputMode="numeric" value={quantity} onChange={event => setQuantity(event.target.value)} className={inputClass} /></Field>
        </div>
      </EntrySection>

      <EntrySection title="Customer's complaint">
        <Chips label="Common complaints" options={COMPLAINTS} value={complaint} onChange={setComplaint} />
        <textarea aria-label="Customer's complaint" rows={2} maxLength={240} className={inputClass} value={complaint} onChange={event => setComplaint(event.target.value)}
          placeholder="Tap the common faults above, or describe it in the customer's words" />
      </EntrySection>
    </form>
  </Modal>;
}

// ---------------------------------------------------------------------------
// 2. Inspect
// ---------------------------------------------------------------------------

function InspectDialog({ claim, onClose }: { claim: DamageClaim; onClose: () => void }) {
  const { inspectDamage } = useErp();
  const today = factoryDate();
  const [fault, setFault] = useState<DamageFault>(claim.inspection?.fault ?? 'company');
  const [finding, setFinding] = useState(claim.inspection?.finding ?? '');
  const [error, setError] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = inspectDamage({ claimId: claim.id, fault, date: String(form.get('date') || today), finding });
    if ('error' in result) setError(result.error);
    else onClose();
  }

  return <Modal open onClose={onClose} maxWidth="max-w-2xl" title={'Inspect ' + claim.number} subtitle="Open the unit, find the cause, and decide who bears the cost."
    footer={<Footer error={error} onClose={onClose} formId="damage-inspect" label="Save inspection" />}>
    <form id="damage-inspect" onSubmit={submit} noValidate className="space-y-5">
      {error && <FieldError message={error} />}
      <ClaimFacts claim={claim} />
      <EntrySection title="What the inspection found">
        <Chips label="Common findings" options={FINDINGS} value={finding} onChange={setFinding} />
        <textarea aria-label="What the inspection found" rows={3} maxLength={240} value={finding} onChange={event => setFinding(event.target.value)} className={inputClass}
          placeholder="Winding burnt, bearing broken, shaft bent, capacitor failed…" />
      </EntrySection>
      <EntrySection title="Whose fault is the damage?">
        <Choice label="Fault" value={fault} onChange={setFault} options={[
          { value: 'company', label: 'Company fault', detail: 'Manufacturing defect, under guarantee. The company bears the repair cost.', icon: Wrench },
          { value: 'customer', label: 'Customer fault', detail: 'Mishandling, a drop, bad wiring or wrong voltage. The customer gets a damage invoice.', icon: AlertTriangle, tone: 'danger' },
        ]} />
        <div className={grid}>
          <Field label="Inspected on *"><input name="date" type="date" defaultValue={claim.inspection?.date ?? today} min={claim.receivedDate} max={today} className={inputClass} /></Field>
        </div>
      </EntrySection>
    </form>
  </Modal>;
}

// ---------------------------------------------------------------------------
// 3. Assess damage, repair and bill
// ---------------------------------------------------------------------------

type PartRow = { key: number; itemId: string; quantity: string; billRate: string };
const defaultRate = (item: CatalogItem | undefined) => item ? String(Math.ceil(item.weightedAvgCost)) : '';

const ACTION_COPY: Record<DamageAction, { detail: string; icon: typeof Fan }> = {
  repair: { detail: 'Fix it with spare parts from stock', icon: Wrench },
  replace: { detail: 'Give a new unit from stock', icon: Fan },
  no_repair: { detail: 'Send it back as it came', icon: RotateCcw },
  restock: { detail: 'Fix it and put it back into saleable stock', icon: Wrench },
  scrap: { detail: 'Damaged beyond repair: take it out of stock', icon: Trash2 },
};

function SettleDialog({ claim, onClose }: { claim: DamageClaim; onClose: () => void }) {
  const { data, role, settleDamage } = useErp();
  const today = factoryDate();
  const inspection = claim.inspection!;
  const customerFault = inspection.fault === 'customer';
  const billing = customerFault && canBillDamage(role);
  const product = data.items.find(item => item.id === claim.itemId);
  const actions = damageActions(claim);
  const [action, setAction] = useState<DamageAction>(actions[0]);
  const [rows, setRows] = useState<PartRow[]>([]);
  const [labour, setLabour] = useState('');
  const [unitRate, setUnitRate] = useState(defaultRate(product));
  const [error, setError] = useState('');
  const groups = useMemo(() => recipeParts(data, claim.itemId), [data, claim.itemId]);
  const spares = data.items.filter(item => item.role !== 'finished_good' && item.status !== 'inactive');
  const item = (id: string) => data.items.find(row => row.id === id);
  const usesParts = action !== 'no_repair' && action !== 'scrap';
  const unitLine = action === 'replace' || action === 'scrap';
  const nextKey = () => Math.max(0, ...rows.map(row => row.key)) + 1;

  function toggle(part: { item: CatalogItem; perUnit: number }) {
    if (rows.some(row => row.itemId === part.item.id)) { setRows(rows.filter(row => row.itemId !== part.item.id)); return; }
    const quantity = roundQuantity(part.perUnit * claim.quantity, part.item.baseUnit);
    setRows([...rows, { key: nextKey(), itemId: part.item.id, quantity: String(quantity), billRate: defaultRate(part.item) }]);
  }
  const update = (key: number, patch: Partial<PartRow>) => setRows(rows.map(row => row.key === key ? { ...row, ...patch } : row));

  const lines = usesParts ? rows.map(row => {
    const part = item(row.itemId);
    const quantity = Number(row.quantity) || 0;
    return { row, part, quantity, cost: part ? quantity * part.weightedAvgCost : 0, bill: billing ? quantity * (Number(row.billRate) || 0) : 0, short: part ? quantity > availableStock(part) : false };
  }) : [];
  const unitCost = unitLine && product ? claim.quantity * product.weightedAvgCost : 0;
  const companyCost = lines.reduce((sum, line) => sum + line.cost, 0) + unitCost;
  const unitBill = billing && unitLine ? claim.quantity * (Number(unitRate) || 0) : 0;
  const invoiceTotal = lines.reduce((sum, line) => sum + line.bill, 0) + unitBill + (billing ? Number(labour) || 0 : 0);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (usesParts && rows.some(row => !row.itemId)) { setError('Choose a part on each row, or remove the empty row.'); return; }
    const result = settleDamage({
      claimId: claim.id, action, date: String(form.get('date') || today), notes: String(form.get('notes') ?? ''),
      parts: usesParts ? rows.map(row => ({ itemId: row.itemId, quantity: Number(row.quantity), billRate: billing ? Number(row.billRate) || 0 : 0 })) : [],
      labour: billing ? Number(labour) || 0 : 0, unitBillRate: billing && unitLine ? Number(unitRate) || 0 : 0,
    });
    if ('error' in result) setError(result.error);
    else onClose();
  }

  const submitLabel = invoiceTotal > 0 ? 'Post and create damage invoice' : customerFault ? 'Post repair' : 'Save warranty repair';
  return <Modal open onClose={onClose} maxWidth="max-w-4xl" title={'Assess damage · ' + claim.number}
    subtitle={DAMAGE_FAULT_LABEL[inspection.fault] + ' · ' + inspection.finding}
    footer={<Footer error={error} onClose={onClose} formId="damage-settle" label={submitLabel} />}>
    <form id="damage-settle" onSubmit={submit} noValidate className="space-y-5">
      {error && <FieldError message={error} />}
      <div className={cn('flex items-start gap-3 rounded-xl border px-3.5 py-3 text-sm', customerFault ? 'border-[var(--erp-danger)]/30 bg-danger-soft/40' : 'border-line bg-surface-2/60')}>
        {customerFault ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" /> : <Wrench className="mt-0.5 size-4 shrink-0 text-fg-2" aria-hidden="true" />}
        <p>{customerFault
          ? billing ? <>The customer caused this damage. Choose the damaged parts and set what to bill: a <span className="font-medium">damage invoice</span> is created for {data.dealers.find(row => row.id === claim.dealerId)?.name ?? 'the customer'}.</>
            : 'The customer caused this damage, but only the owner or an accounts officer can bill them. Posting now records the repair with no charge.'
          : 'Manufacturing fault under guarantee. The parts are free to the customer; the cost is booked to Warranty & Repair Cost.'}</p>
      </div>

      <EntrySection title="Outcome">
        <Choice label="Outcome" value={action} onChange={next => { setAction(next); setError(''); }}
          options={actions.map(value => ({ value, label: DAMAGE_ACTION_LABEL[value], detail: value === 'replace' ? 'A new ' + (product?.name ?? 'unit') + ' from stock' : ACTION_COPY[value].detail, icon: ACTION_COPY[value].icon }))} />
      </EntrySection>

      {usesParts && <EntrySection title={action === 'replace' ? 'Extra parts used (optional)' : 'Damaged parts'}>
        {groups.length ? <div className="space-y-3">
          <p className="text-xs text-fg-3">From the {product?.name ?? 'product'} recipe. Tick each part that was damaged and replaced; quantities are for {plural(claim.quantity, 'unit')}.</p>
          <div className="grid gap-3 md:grid-cols-2">
            {groups.map(group => <fieldset key={group.label} className="min-w-0 rounded-xl border border-line p-2">
              <legend className="px-1.5 text-xs font-semibold uppercase tracking-wide text-fg-3">{group.label}</legend>
              <ul className="space-y-0.5">
                {group.parts.map(part => {
                  const on = rows.some(row => row.itemId === part.item.id);
                  const free = availableStock(part.item);
                  return <li key={group.label + part.item.id}>
                    <label className={cn('flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition-colors', on ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                      <input type="checkbox" checked={on} onChange={() => toggle(part)} className="size-4 accent-[var(--accent)]" />
                      <span className="min-w-0 flex-1 truncate">{part.item.name}</span>
                      <span className={cn('shrink-0 text-xs tabular-nums', free > 0 ? 'text-fg-3' : 'text-danger')}>{formatQty(free, part.item.baseUnit)} free</span>
                    </label>
                  </li>;
                })}
              </ul>
            </fieldset>)}
          </div>
        </div> : <p className="text-xs text-fg-3">{product?.name ?? 'This product'} has no recipe, so add the parts used by hand.</p>}

        {rows.length > 0 && <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="bg-surface-2/60 text-left text-xs text-fg-3">
              <tr>
                <th className="px-3 py-2 font-medium">Part</th>
                <th className="w-28 px-2 py-2 font-medium">Quantity</th>
                <th className="w-28 px-2 py-2 text-right font-medium">Stock cost</th>
                {billing && <th className="w-32 px-2 py-2 font-medium">Bill rate</th>}
                {billing && <th className="w-28 px-2 py-2 text-right font-medium">Bill amount</th>}
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {lines.map(({ row, part, cost, bill, short }, index) => <tr key={row.key} className="align-top">
                <td className="px-3 py-2">
                  {groups.some(group => group.parts.some(entry => entry.item.id === row.itemId)) && part
                    ? <><p className="font-medium">{part.name}</p><p className="text-xs text-fg-3">{formatPKR(part.weightedAvgCost)} per {part.baseUnit} at stock cost</p></>
                    : <SearchableDropdown aria-label={'Part ' + (index + 1)} value={row.itemId} placeholder="Choose a part"
                        onChange={value => update(row.key, { itemId: value, billRate: defaultRate(item(value)) })}
                        options={spares.map(entry => ({ value: entry.id, label: entry.name, detail: formatQty(availableStock(entry), entry.baseUnit) + ' free · ' + formatPKR(entry.weightedAvgCost) + ' per ' + entry.baseUnit }))} />}
                </td>
                <td className="px-2 py-2">
                  <div className="relative">
                    <input aria-label={'Quantity of part ' + (index + 1)} type="number" min="0" step="any" inputMode="decimal" value={row.quantity}
                      onChange={event => update(row.key, { quantity: event.target.value })} className={cn(inputClass, 'pr-9', short && 'border-[var(--erp-danger)]')} />
                    {part && <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-fg-3">{part.baseUnit}</span>}
                  </div>
                  {short && part && <p className="mt-1 text-xs text-danger">Only {formatQty(availableStock(part), part.baseUnit)} free</p>}
                </td>
                <td className="px-2 py-2 pt-3.5 text-right tabular-nums text-fg-2">{money(cost)}</td>
                {billing && <td className="px-2 py-2">
                  <input aria-label={'Bill rate of part ' + (index + 1)} type="number" min="0" step="1" inputMode="numeric" value={row.billRate}
                    onChange={event => update(row.key, { billRate: event.target.value })} className={inputClass} />
                </td>}
                {billing && <td className="px-2 py-2 pt-3.5 text-right font-medium tabular-nums">{money(bill)}</td>}
                <td className="py-2 pr-2">
                  <button type="button" aria-label={'Remove part ' + (index + 1)} onClick={() => setRows(rows.filter(entry => entry.key !== row.key))}
                    className="grid size-9 place-items-center rounded-md text-fg-3 transition-colors hover:bg-surface-2 hover:text-fg"><Trash2 className="size-4" aria-hidden="true" /></button>
                </td>
              </tr>)}
            </tbody>
          </table>
        </div>}
        <button type="button" className={cn(secondaryBtnClass, 'h-8')} onClick={() => setRows([...rows, { key: nextKey(), itemId: '', quantity: '', billRate: '' }])}>
          <Plus className="size-4" aria-hidden="true" />Add other part
        </button>
      </EntrySection>}

      <EntrySection title={billing ? 'Damage invoice' : 'Cost'}>
        <div className={grid}>
          {billing && unitLine && <Field label={(action === 'replace' ? 'Rate for each new unit' : 'Rate for each unit written off') + ' (PKR)'}
            hint={product ? 'Stock cost ' + formatPKR(product.weightedAvgCost) + ' each · ' + plural(claim.quantity, 'unit') : undefined}>
            <input type="number" min="0" step="1" inputMode="numeric" className={inputClass} value={unitRate} onChange={event => setUnitRate(event.target.value)} />
          </Field>}
          {billing && <Field label="Labour and service (PKR)" hint="Rewinding, fitting and testing">
            <input type="number" min="0" step="1" inputMode="numeric" className={inputClass} value={labour} onChange={event => setLabour(event.target.value)} placeholder="0" />
          </Field>}
          <Field label="Date *"><input name="date" type="date" defaultValue={today} min={inspection.date} max={today} className={inputClass} /></Field>
          <Field label="Notes" wide={!billing || !unitLine}><input name="notes" maxLength={240} className={inputClass} placeholder="Rewound, bearing changed, tested for 2 hours…" /></Field>
        </div>
        <div className={cn('grid gap-3', billing ? 'sm:grid-cols-2' : '')}>
          <div className="rounded-xl bg-surface-2/60 p-3.5">
            <p className="text-xs text-fg-3">Cost to the company, at stock cost</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{money(companyCost)}</p>
            <p className="mt-0.5 text-xs text-fg-3">Booked to Warranty &amp; Repair Cost; stock goes down.</p>
          </div>
          {billing && <div className="rounded-xl border border-accent/40 bg-accent-soft p-3.5">
            <p className="text-xs text-accent-ink">Damage invoice to the customer</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{money(invoiceTotal)}</p>
            <p className="mt-0.5 text-xs text-fg-3">{invoiceTotal > 0 ? 'Added to what the customer owes, as Repair Charges Income.' : 'Nothing to bill yet: set the rates above.'}</p>
          </div>}
        </div>
      </EntrySection>
    </form>
  </Modal>;
}

// ---------------------------------------------------------------------------
// 4. Send back, and the claim's details
// ---------------------------------------------------------------------------

function ReturnDialog({ claim, onClose }: { claim: DamageClaim; onClose: () => void }) {
  const { returnDamage } = useErp();
  const today = factoryDate();
  const [error, setError] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = returnDamage({ claimId: claim.id, date: String(form.get('date') || today), reference: String(form.get('reference') ?? '') });
    if ('error' in result) setError(result.error);
    else onClose();
  }
  return <Modal open onClose={onClose} title={'Send back ' + claim.number} subtitle="Record when the goods left for the customer."
    footer={<Footer error={error} onClose={onClose} formId="damage-return" label="Mark as sent back" />}>
    <form id="damage-return" onSubmit={submit} noValidate className={grid}>
      {error && <div className="sm:col-span-2"><FieldError message={error} /></div>}
      <Field label="Sent on *"><input name="date" type="date" defaultValue={today} min={claim.resolution?.date} max={today} className={inputClass} /></Field>
      <Field label="Bilty or gate pass"><input name="reference" maxLength={60} className={inputClass} /></Field>
    </form>
  </Modal>;
}

function Step({ done, title, date, children }: { done: boolean; title: string; date?: string; children?: ReactNode }) {
  return <li className="relative pb-4 pl-6 last:pb-0">
    <span className={cn('absolute left-0 top-1 size-2.5 rounded-full', done ? 'bg-success' : 'border border-line bg-surface')} aria-hidden="true" />
    <p className={cn('text-sm font-medium', !done && 'text-fg-3')}>{title}{date && <span className="ml-2 text-xs font-normal text-fg-3">{date}</span>}</p>
    {children && <div className="mt-0.5 text-[13px] text-fg-2">{children}</div>}
  </li>;
}

type Kind = 'detail' | 'inspect' | 'settle' | 'return' | 'print';

function DetailDialog({ claim, onClose, onAction }: { claim: DamageClaim; onClose: () => void; onAction: (kind: Kind) => void }) {
  const { data, role, cancelDamage } = useErp();
  const [reason, setReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');
  const dealer = data.dealers.find(row => row.id === claim.dealerId);
  const product = data.items.find(row => row.id === claim.itemId);
  const status = damageClaimStatus(claim);
  const name = (itemId: string) => data.items.find(row => row.id === itemId);
  const due = damageChargeDue(data, claim);
  const invoice = claim.resolution?.invoice;

  return <Modal open onClose={onClose} maxWidth="max-w-2xl" title={claim.number + ' · ' + (dealer?.name ?? 'Customer')}
    subtitle={formatQty(claim.quantity) + ' × ' + (product?.name ?? 'product') + ' · ' + DAMAGE_RECEIVED_LABEL[claim.received]}
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      {error && <p role="alert" className="mr-auto text-sm text-[var(--erp-danger)]">{error}</p>}
      {!claim.resolution && !claim.cancelled && !claim.source && canSettleDamage(role) && !cancelling &&
        <button type="button" className={cn(secondaryBtnClass, 'mr-auto')} onClick={() => setCancelling(true)}>Cancel claim</button>}
      <button type="button" className={secondaryBtnClass} onClick={onClose}>Close</button>
      {claim.resolution && <button type="button" className={secondaryBtnClass} onClick={() => onAction('print')}>
        <Printer className="size-4" aria-hidden="true" />{invoice ? 'Damage invoice' : 'Repair note'}</button>}
      {status === 'received' && canInspectDamage(role) && <button type="button" className={primaryBtnClass} onClick={() => onAction('inspect')}>Inspect</button>}
      {status === 'inspected' && canSettleDamage(role) && <button type="button" className={primaryBtnClass} onClick={() => onAction('settle')}>Assess damage</button>}
      {status === 'settled' && <button type="button" className={primaryBtnClass} onClick={() => onAction('return')}>Send back</button>}
    </div>}>
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatusLabel status={STATUS_TONE[status]} label={DAMAGE_STATUS_LABEL[status]} />
        {claim.inspection && <span className={cn('text-xs font-medium', claim.inspection.fault === 'customer' ? 'text-danger' : 'text-fg-2')}>{DAMAGE_FAULT_LABEL[claim.inspection.fault]}</span>}
        {claim.source && <span className="text-xs text-fg-3">From sales return {claim.source.salesReturnNumber}</span>}
      </div>
      <ol className="border-l border-line pl-0 [&>li]:-ml-[5px]">
        <Step done title={claim.source ? 'Returned and held for inspection' : 'Received'} date={claim.receivedDate}>
          {claim.complaint}{claim.invoiceNumber && <span className="text-fg-3"> · Invoice {claim.invoiceNumber}</span>}
          {claim.source && <span className="text-fg-3"> · {money(claim.source.credit)} credited</span>}
        </Step>
        <Step done={Boolean(claim.inspection)} title="Inspected" date={claim.inspection?.date}>
          {claim.inspection ? <>{claim.inspection.finding}{status === 'inspected' && canInspectDamage(role) &&
            <button type="button" className="ml-2 text-xs font-medium text-accent-ink hover:underline" onClick={() => onAction('inspect')}>Change</button>}</> : 'Not inspected yet'}
        </Step>
        <Step done={Boolean(claim.resolution)} title={claim.resolution ? DAMAGE_ACTION_LABEL[claim.resolution.action] : 'Repaired or settled'} date={claim.resolution?.date}>
          {claim.resolution ? <div className="space-y-1">
            {claim.resolution.parts.map(part => <p key={part.itemId}>{name(part.itemId)?.name}: {formatQty(part.quantity, name(part.itemId)?.baseUnit)} · {money(part.value)} at cost</p>)}
            {claim.resolution.replacementValue > 0 && <p>New {product?.name ?? 'unit'} × {claim.quantity} · {money(claim.resolution.replacementValue)} at cost</p>}
            {(claim.resolution.scrapValue ?? 0) > 0 && <p>Written off × {claim.quantity} · {money(claim.resolution.scrapValue ?? 0)} at cost</p>}
            <p>Cost to the company: <span className="font-semibold">{money(damageClaimCost(claim))}</span></p>
            {claim.resolution.notes && <p className="text-fg-3">{claim.resolution.notes}</p>}
            {claim.resolution.journalNumber && <p className="text-xs text-fg-3">Posted as {claim.resolution.journalNumber}</p>}
          </div> : 'Waiting for the damage assessment'}
        </Step>
        {!claim.source && <Step done={Boolean(claim.returned)} title="Sent back to the customer" date={claim.returned?.date}>
          {claim.returned ? claim.returned.reference || 'Sent' : claim.cancelled ? 'Cancelled: ' + claim.cancelled.reason : 'Not sent yet'}
        </Step>}
        {claim.source && claim.cancelled && <Step done={false} title="Cancelled">{claim.cancelled.reason}</Step>}
      </ol>
      {invoice && <div className="overflow-hidden rounded-xl border border-line">
        <div className="flex items-center justify-between gap-2 bg-surface-2/60 px-3.5 py-2.5">
          <p className="text-sm font-semibold">Damage invoice {invoice.number}</p>
          <span className={cn('text-xs font-medium', due > 0 ? 'text-danger' : 'text-success')}>{due > 0 ? money(due) + ' unpaid' : 'Paid'}</span>
        </div>
        <ul className="divide-y divide-line text-sm">
          {invoice.lines.map((line, index) => <li key={index} className="flex justify-between gap-3 px-3.5 py-2">
            <span className="min-w-0">{line.description}<span className="text-xs text-fg-3"> · {line.unit === 'job' ? 'job' : formatQty(line.quantity, line.unit) + ' @ ' + formatPKR(line.rate)}</span></span>
            <span className="tabular-nums">{money(line.amount)}</span>
          </li>)}
          <li className="flex justify-between gap-3 px-3.5 py-2 font-semibold"><span>Total</span><span className="tabular-nums">{money(claim.resolution!.charge)}</span></li>
        </ul>
      </div>}
      {due > 0 && <p className="rounded-lg bg-surface-2/60 px-3 py-2 text-xs text-fg-2">The customer pays this under Sales › Customer payments: choose “Enter invoice number manually” and type {invoice?.number ?? claim.number}.</p>}
      {cancelling && <div className="space-y-2 rounded-lg border border-line p-3">
        <label htmlFor="damage-cancel" className="block text-sm font-medium">Why is this claim being cancelled?</label>
        <input id="damage-cancel" className={inputClass} maxLength={200} value={reason} onChange={event => setReason(event.target.value)} />
        <div className="flex justify-end gap-2">
          <button type="button" className={secondaryBtnClass} onClick={() => setCancelling(false)}>Keep claim</button>
          <button type="button" className={primaryBtnClass} onClick={() => {
            const result = cancelDamage({ claimId: claim.id, reason });
            if ('error' in result) setError(result.error); else onClose();
          }}>Cancel claim</button>
        </div>
      </div>}
    </div>
  </Modal>;
}

// ---------------------------------------------------------------------------
// Register
// ---------------------------------------------------------------------------

type Tab = 'open' | 'received' | 'inspected' | 'settled' | 'done' | 'all';

export function DamageClaimsView() {
  const { data, role, claimHeldReturns } = useErp();
  const [tab, setTab] = useState<Tab>('open');
  const [query, setQuery] = useState('');
  const [receiving, setReceiving] = useState(false);
  const [open, setOpen] = useState<{ id: string; kind: Kind } | null>(null);
  const claims = useMemo(() => data.damageClaims ?? [], [data.damageClaims]);
  const dealers = useMemo(() => new Map(data.dealers.map(row => [row.id, row])), [data.dealers]);
  const items = useMemo(() => new Map(data.items.map(row => [row.id, row])), [data.items]);
  const unclaimed = useMemo(() => heldReturnsWithoutClaim(data), [data]);
  const [period, setPeriod] = useListPeriod('damage_claims');
  const { shown: dated, hidden } = filterByPeriod(claims, period, claim => claim.receivedDate);
  // Work waiting (to inspect, to repair) counts every claim; the stages and money follow the chosen dates.
  const backlog = (status: DamageClaimStatus) => claims.filter(claim => damageClaimStatus(claim) === status).length;
  const count = (status: DamageClaimStatus) => dated.filter(claim => damageClaimStatus(claim) === status).length;
  const openCount = count('received') + count('inspected') + count('settled');
  const settled = claims.filter(claim => claim.resolution && inPeriod(claim.resolution.date, period));
  const companyCost = settled.reduce((sum, claim) => sum + damageClaimCost(claim), 0);
  const billed = settled.reduce((sum, claim) => sum + (claim.resolution?.charge ?? 0), 0);
  const unpaid = settled.reduce((sum, claim) => sum + damageChargeDue(data, claim), 0);

  const needle = query.trim().toLowerCase();
  const shown = dated.filter(claim => {
    const status = damageClaimStatus(claim);
    if (tab === 'open' && !['received', 'inspected', 'settled'].includes(status)) return false;
    if (tab === 'done' && status !== 'returned' && status !== 'closed') return false;
    if (!['open', 'done', 'all'].includes(tab) && status !== tab) return false;
    if (!needle) return true;
    return [claim.number, claim.resolution?.invoice?.number, claim.source?.salesReturnNumber, dealers.get(claim.dealerId)?.name, items.get(claim.itemId)?.name,
      claim.complaint, claim.invoiceNumber, claim.inspection?.finding].some(value => value?.toLowerCase().includes(needle));
  });
  const current = open && claims.find(claim => claim.id === open.id);

  function nextStep(claim: DamageClaim) {
    const status = damageClaimStatus(claim);
    if (status === 'received' && canInspectDamage(role)) return { label: 'Inspect', kind: 'inspect' as const, icon: Search };
    if (status === 'inspected' && canSettleDamage(role)) return { label: 'Assess damage', kind: 'settle' as const, icon: Wrench };
    if (status === 'settled') return { label: 'Send back', kind: 'return' as const, icon: Truck };
    if (claim.resolution) return { label: claim.resolution.invoice ? 'Invoice' : 'Note', kind: 'print' as const, icon: Printer };
  }

  return <div className="space-y-5">
    <PageHeader title="Damage claims" subtitle="Damaged fans, motors and parts from customers: inspect, decide the fault, repair with parts from the recipe, and bill the customer when the damage is theirs."
      actions={<button type="button" className={primaryBtnClass} onClick={() => setReceiving(true)}><Plus className="size-4" aria-hidden="true" />Receive damaged goods</button>} />

    {unclaimed.length > 0 && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--erp-warning,#d97706)]/40 bg-warning-soft/50 px-4 py-3">
      <AlertTriangle className="size-5 shrink-0 text-warning" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-sm">
        <span className="font-medium">{plural(unclaimed.length, 'sales return')} held for inspection {unclaimed.length === 1 ? 'has' : 'have'} no damage claim.</span>
        <span className="text-fg-2"> {unclaimed.map(entry => entry.number).join(', ')}</span>
      </p>
      <button type="button" className={cn(secondaryBtnClass, 'h-8')} onClick={() => claimHeldReturns()}>Bring into damage claims</button>
    </div>}

    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[
        { label: 'To inspect', value: String(backlog('received')), detail: 'Waiting for a fault decision' },
        { label: 'To repair', value: String(backlog('inspected')), detail: 'Inspected, damage not assessed' },
        { label: 'Repair cost to company', value: formatPKR(companyCost), detail: plural(settled.length, 'claim') + ' settled · ' + periodLabel(period) },
        { label: 'Damage invoices', value: formatPKR(billed), detail: unpaid > 0 ? formatPKR(unpaid) + ' unpaid' : 'All paid' },
      ].map(stat => <Card key={stat.label} className="p-4">
        <p className="text-[12.5px] font-medium text-fg-2">{stat.label}</p>
        <p className="mt-2 text-xl font-semibold tabular-nums tracking-[-0.01em]">{stat.value}</p>
        <p className="mt-0.5 text-xs text-fg-3">{stat.detail}</p>
      </Card>)}
    </div>

    <RegisterToolbar label="Damage claim filters">
      <PageTabs label="Claim stage" active={tab} onChange={id => setTab(id as Tab)} tabs={[
        { id: 'open', label: 'Open', count: openCount }, { id: 'received', label: 'To inspect', count: count('received') },
        { id: 'inspected', label: 'To repair', count: count('inspected') }, { id: 'settled', label: 'To send back', count: count('settled') },
        { id: 'done', label: 'Done', count: count('returned') + count('closed') }, { id: 'all', label: 'All', count: dated.length },
      ]} />
      <ListTools period={period} onPeriod={setPeriod} label="Claim dates">
        <RegisterSearch label="Search damage claims" placeholder="Claim, invoice, customer or fault" value={query} onChange={setQuery} />
      </ListTools>
    </RegisterToolbar>
    <PeriodNote period={period} hidden={hidden} noun="claim" onShowAll={() => setPeriod(null)} className="-mt-2" />
    <Card className="overflow-hidden">
      {!shown.length ? <EmptyState title={claims.length ? 'No claims here' : 'No damage claims yet'}
        description={claims.length ? 'Try another stage, dates or search.' : 'Sales returns held for inspection appear here. A fan or motor sent in for repair is received here too.'}
        actionLabel={claims.length ? undefined : 'Receive damaged goods'} onAction={claims.length ? undefined : () => setReceiving(true)} />
        : <ul className="divide-y divide-line">
          {shown.map(claim => {
            const status = damageClaimStatus(claim);
            const step = nextStep(claim);
            const cost = damageClaimCost(claim);
            return <li key={claim.id} className="grid gap-3 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <button type="button" className="min-w-0 text-left" onClick={() => setOpen({ id: claim.id, kind: 'detail' })}>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  <span className="font-semibold">{claim.number}</span>
                  <span className="truncate text-fg-2">{dealers.get(claim.dealerId)?.name ?? 'Customer'}</span>
                  <StatusLabel status={STATUS_TONE[status]} label={DAMAGE_STATUS_LABEL[status]} />
                  {claim.inspection && <span className={cn('text-xs font-medium', claim.inspection.fault === 'customer' ? 'text-danger' : 'text-fg-3')}>{DAMAGE_FAULT_LABEL[claim.inspection.fault]}</span>}
                  {claim.source && <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-fg-2">Return {claim.source.salesReturnNumber}</span>}
                </p>
                <p className="mt-1 truncate text-[13px] text-fg-3">
                  {formatQty(claim.quantity)} × {items.get(claim.itemId)?.name ?? 'product'} · {DAMAGE_RECEIVED_LABEL[claim.received]} · {claim.inspection?.finding ?? claim.complaint}
                </p>
                {claim.resolution && <p className="mt-0.5 text-xs text-fg-3">
                  {DAMAGE_ACTION_LABEL[claim.resolution.action]} · cost {money(cost)}
                  {claim.resolution.invoice && ' · ' + claim.resolution.invoice.number + ' ' + money(claim.resolution.charge)}
                </p>}
              </button>
              <div className="flex items-center gap-2 sm:justify-end">
                <span className="text-xs text-fg-3">{claim.receivedDate}</span>
                {step && <button type="button" className={cn(secondaryBtnClass, 'h-8')} onClick={() => setOpen({ id: claim.id, kind: step.kind })}>
                  <step.icon className="size-4" aria-hidden="true" />{step.label}</button>}
              </div>
            </li>;
          })}
        </ul>}
    </Card>

    {receiving && <ReceiveDialog onClose={() => setReceiving(false)} />}
    {current && open.kind === 'detail' && <DetailDialog claim={current} onClose={() => setOpen(null)} onAction={kind => setOpen({ id: current.id, kind })} />}
    {current && open.kind === 'inspect' && <InspectDialog claim={current} onClose={() => setOpen(null)} />}
    {current && open.kind === 'settle' && current.inspection && <SettleDialog claim={current} onClose={() => setOpen(null)} />}
    {current && open.kind === 'return' && <ReturnDialog claim={current} onClose={() => setOpen(null)} />}
    {current && open.kind === 'print' && current.resolution && <PurchasePrintPreview record={damageClaimDocument(data, current)}
      company={data.factoryDetails ?? DEFAULT_FACTORY_DETAILS} onClose={() => setOpen({ id: current.id, kind: 'detail' })} />}
  </div>;
}

const plural = (count: number, word: string) => count + ' ' + word + (count === 1 ? '' : 's');
