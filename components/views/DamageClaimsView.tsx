'use client';

import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Card, EmptyState, EntrySection, FieldError, Modal, PageHeader, PageTabs, RegisterSearch, RegisterToolbar, StatusLabel, inputClass, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { Plus, Search, Trash2, Truck, Wrench } from '@/components/ui/icons';
import { useErp } from '@/lib/erp-store';
import { formatPKR, formatQty } from '@/lib/erp-engine';
import { factoryDate } from '@/lib/procurement';
import type { DamageAction, DamageClaim, DamageFault } from '@/lib/erp-types';
import { availableStock } from '@/lib/item-master';
import {
  DAMAGE_ACTION_LABEL, DAMAGE_FAULT_LABEL, DAMAGE_RECEIVED_LABEL, DAMAGE_STATUS_LABEL, canBillDamage, canInspectDamage, canSettleDamage,
  damageChargeDue, damageClaimCost, damageClaimStatus, type DamageClaimStatus,
} from '@/lib/damage-claims';
import { cn } from '@/lib/utils';

const grid = 'grid gap-x-3 gap-y-3.5 sm:grid-cols-2';
const STATUS_TONE: Record<DamageClaimStatus, string> = { received: 'pending', inspected: 'pending', settled: 'ready_to_ship', returned: 'delivered', cancelled: 'reversed' };

function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return <label className={cn('block min-w-0 space-y-1 text-sm font-medium', wide && 'sm:col-span-2')}>
    <span className="block">{label}</span>
    {children}
    {hint && <span className="block text-xs font-normal text-fg-3">{hint}</span>}
  </label>;
}

function Choice<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; label: string; options: { value: T; label: string; detail?: string }[] }) {
  return <div role="radiogroup" aria-label={label} className={cn('grid gap-2', options.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
    {options.map(option => <button key={option.value} type="button" role="radio" aria-checked={value === option.value} onClick={() => onChange(option.value)}
      className={cn('rounded-lg border px-3 py-2.5 text-left transition-colors', value === option.value ? 'border-accent bg-accent-soft' : 'border-line hover:bg-surface-2')}>
      <span className="block text-sm font-medium">{option.label}</span>
      {option.detail && <span className="mt-0.5 block text-xs text-fg-3">{option.detail}</span>}
    </button>)}
  </div>;
}

function Footer({ error, onClose, formId, label }: { error: string; onClose: () => void; formId: string; label: string }) {
  return <div className="flex flex-wrap items-center justify-end gap-2">
    {error && <p role="alert" className="mr-auto text-sm text-[var(--erp-danger)]">{error}</p>}
    <button type="button" className={secondaryBtnClass} onClick={onClose}>Cancel</button>
    <button type="submit" form={formId} className={primaryBtnClass}>{label}</button>
  </div>;
}

// ---------------------------------------------------------------------------
// 1. Receive
// ---------------------------------------------------------------------------

function ReceiveDialog({ onClose }: { onClose: () => void }) {
  const { data, receiveDamage } = useErp();
  const today = factoryDate();
  const [dealerId, setDealerId] = useState('');
  const [itemId, setItemId] = useState('');
  const [received, setReceived] = useState<DamageClaim['received']>('motor');
  const [error, setError] = useState('');
  const products = data.items.filter(item => item.role === 'finished_good' && item.status !== 'inactive');
  const invoices = data.salesInvoices.filter(invoice => invoice.dealerId === dealerId && invoice.status === 'posted');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!dealerId) { setError('Choose the customer who sent it.'); return; }
    if (!itemId) { setError('Choose the product the damaged unit belongs to.'); return; }
    const result = receiveDamage({ dealerId, itemId, received, quantity: Number(form.get('quantity') || 0), receivedDate: String(form.get('date') || today),
      invoiceNumber: String(form.get('invoice') ?? ''), complaint: String(form.get('complaint') ?? '') });
    if ('error' in result) setError(result.error);
    else onClose();
  }

  return <Modal open onClose={onClose} maxWidth="max-w-2xl" title="Receive damaged goods"
    subtitle="A fan, motor or part a customer has sent back. It stays the customer's property: nothing enters stock until it is repaired or replaced."
    footer={<Footer error={error} onClose={onClose} formId="damage-receive" label="Save claim" />}>
    <form id="damage-receive" onSubmit={submit} noValidate className="space-y-4">
      {error && <FieldError message={error} />}
      <EntrySection title="From whom">
        <div className={grid}>
          <div className="space-y-1">
            <label htmlFor="damage-dealer" className="block text-sm font-medium">Customer *</label>
            <SearchableDropdown id="damage-dealer" value={dealerId} onChange={value => { setDealerId(value); setError(''); }} placeholder="Choose a customer"
              options={data.dealers.filter(row => row.status !== 'inactive').map(row => ({ value: row.id, label: row.name, detail: row.code + ' · ' + row.city }))} />
          </div>
          <Field label="Received on *"><input name="date" type="date" defaultValue={today} max={today} className={inputClass} /></Field>
        </div>
      </EntrySection>
      <EntrySection title="What came back">
        <Choice label="What was received" value={received} onChange={setReceived} options={[
          { value: 'motor', label: 'Motor only', detail: 'The usual way repairs are sent' },
          { value: 'complete_fan', label: 'Complete fan' },
          { value: 'other', label: 'Other part' },
        ]} />
        <div className={grid}>
          <div className="space-y-1">
            <label htmlFor="damage-item" className="block text-sm font-medium">Product *</label>
            <SearchableDropdown id="damage-item" value={itemId} onChange={value => { setItemId(value); setError(''); }} placeholder="Which fan model"
              options={products.map(item => ({ value: item.id, label: item.name, detail: item.sku }))} />
          </div>
          <Field label="Units *"><input name="quantity" type="number" min="1" step="1" defaultValue={1} inputMode="numeric" className={inputClass} /></Field>
          <Field label="Sale invoice" hint={invoices.length ? 'Optional. Helps check the guarantee period.' : 'Optional'}>
            <input name="invoice" list="damage-invoices" maxLength={40} className={inputClass} placeholder="INV-2026-001" />
            <datalist id="damage-invoices">{invoices.map(invoice => <option key={invoice.id} value={invoice.invoiceNumber}>{invoice.date}</option>)}</datalist>
          </Field>
          <Field label="Customer's complaint *" wide><textarea name="complaint" rows={2} maxLength={240} className={inputClass} placeholder="Motor not running, makes noise, slow speed…" /></Field>
        </div>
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
  const [error, setError] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = inspectDamage({ claimId: claim.id, fault, date: String(form.get('date') || today), finding: String(form.get('finding') ?? '') });
    if ('error' in result) setError(result.error);
    else onClose();
  }

  return <Modal open onClose={onClose} maxWidth="max-w-2xl" title={'Inspect ' + claim.number} subtitle={'Complaint: ' + claim.complaint}
    footer={<Footer error={error} onClose={onClose} formId="damage-inspect" label="Save inspection" />}>
    <form id="damage-inspect" onSubmit={submit} noValidate className="space-y-4">
      {error && <FieldError message={error} />}
      <EntrySection title="Whose fault is the damage?">
        <Choice label="Fault" value={fault} onChange={setFault} options={[
          { value: 'company', label: 'Company fault', detail: 'Manufacturing defect, under guarantee. The company bears the repair cost.' },
          { value: 'customer', label: 'Customer fault', detail: 'Mishandling, a wrong rod, bad wiring or a drop. The customer is billed.' },
        ]} />
      </EntrySection>
      <EntrySection title="Findings">
        <div className={grid}>
          <Field label="What the inspection found *" wide><textarea name="finding" rows={3} maxLength={240} defaultValue={claim.inspection?.finding} className={inputClass}
            placeholder="Winding burnt, bearing broken, shaft bent, capacitor failed…" /></Field>
          <Field label="Inspected on *"><input name="date" type="date" defaultValue={claim.inspection?.date ?? today} min={claim.receivedDate} max={today} className={inputClass} /></Field>
        </div>
      </EntrySection>
    </form>
  </Modal>;
}

// ---------------------------------------------------------------------------
// 3. Repair / replace
// ---------------------------------------------------------------------------

type PartLine = { key: number; itemId: string; quantity: string };

function SettleDialog({ claim, onClose }: { claim: DamageClaim; onClose: () => void }) {
  const { data, role, settleDamage } = useErp();
  const today = factoryDate();
  const customerFault = claim.inspection?.fault === 'customer';
  const product = data.items.find(item => item.id === claim.itemId);
  const [action, setAction] = useState<DamageAction>('repair');
  const [lines, setLines] = useState<PartLine[]>([{ key: 1, itemId: '', quantity: '' }]);
  const [charge, setCharge] = useState('');
  const [error, setError] = useState('');
  const spares = data.items.filter(item => item.role !== 'finished_good' && item.status !== 'inactive' && availableStock(item) > 0);
  const usesParts = action !== 'no_repair';
  const partsCost = usesParts ? lines.reduce((sum, line) => {
    const item = data.items.find(row => row.id === line.itemId);
    return sum + (item ? (Number(line.quantity) || 0) * item.weightedAvgCost : 0);
  }, 0) : 0;
  const replacementCost = action === 'replace' && product ? claim.quantity * product.weightedAvgCost : 0;
  const cost = Math.round((partsCost + replacementCost) * 100) / 100;
  const billing = customerFault && canBillDamage(role);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parts = usesParts ? lines.filter(line => line.itemId).map(line => ({ itemId: line.itemId, quantity: Number(line.quantity) })) : [];
    const result = settleDamage({ claimId: claim.id, action, parts, charge: billing ? Number(charge) || 0 : 0,
      date: String(form.get('date') || today), notes: String(form.get('notes') ?? '') });
    if ('error' in result) setError(result.error);
    else onClose();
  }

  return <Modal open onClose={onClose} maxWidth="max-w-2xl" title={'Repair ' + claim.number}
    subtitle={DAMAGE_FAULT_LABEL[claim.inspection!.fault] + ': ' + claim.inspection!.finding}
    footer={<Footer error={error} onClose={onClose} formId="damage-settle" label="Post repair" />}>
    <form id="damage-settle" onSubmit={submit} noValidate className="space-y-4">
      {error && <FieldError message={error} />}
      <EntrySection title="What was done">
        <Choice label="Action" value={action} onChange={setAction} options={[
          { value: 'repair', label: 'Repaired', detail: 'With spare parts from stock' },
          { value: 'replace', label: 'Replaced', detail: 'A new ' + (product?.name ?? 'unit') + ' from stock' },
          { value: 'no_repair', label: 'Not repaired', detail: 'Sent back as it came' },
        ]} />
      </EntrySection>
      {usesParts && <EntrySection title={action === 'replace' ? 'Extra parts used (optional)' : 'Spare parts used'}>
        <div className="space-y-2">
          {lines.map((line, index) => {
            const item = data.items.find(row => row.id === line.itemId);
            return <div key={line.key} className="grid grid-cols-[minmax(0,1fr)_7.5rem_2.25rem] items-start gap-2">
              <SearchableDropdown aria-label={'Part ' + (index + 1)} value={line.itemId} placeholder="Choose a part"
                onChange={value => setLines(lines.map(row => row.key === line.key ? { ...row, itemId: value } : row))}
                options={spares.map(row => ({ value: row.id, label: row.name, detail: formatQty(availableStock(row), row.baseUnit) + ' free · ' + formatPKR(row.weightedAvgCost) + ' per ' + row.baseUnit }))} />
              <input aria-label={'Quantity of part ' + (index + 1)} type="number" min="0" step="any" inputMode="decimal" className={inputClass}
                placeholder={item ? item.baseUnit : 'Qty'} value={line.quantity} onChange={event => setLines(lines.map(row => row.key === line.key ? { ...row, quantity: event.target.value } : row))} />
              <button type="button" aria-label={'Remove part ' + (index + 1)} onClick={() => setLines(lines.length > 1 ? lines.filter(row => row.key !== line.key) : [{ key: line.key + 1, itemId: '', quantity: '' }])}
                className="grid size-9 place-items-center rounded-md text-fg-3 transition-colors hover:bg-surface-2 hover:text-fg"><Trash2 className="size-4" aria-hidden="true" /></button>
            </div>;
          })}
          <button type="button" className={cn(secondaryBtnClass, 'h-8')} onClick={() => setLines([...lines, { key: Math.max(...lines.map(row => row.key)) + 1, itemId: '', quantity: '' }])}>
            <Plus className="size-4" aria-hidden="true" />Add part
          </button>
        </div>
      </EntrySection>}
      <EntrySection title="Cost and billing">
        <dl className="grid gap-2 rounded-lg bg-surface-2/60 p-3 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-fg-3">Cost to the company (at stock cost)</dt><dd className="font-semibold tabular-nums">{formatPKR(cost)}</dd></div>
          <div><dt className="text-xs text-fg-3">Who pays</dt><dd className="font-medium">{customerFault ? 'The customer is billed' : 'The company (guarantee)'}</dd></div>
        </dl>
        <div className={grid}>
          {customerFault && (billing
            ? <Field label="Repair charge to the customer (PKR)" hint={cost ? 'Parts cost ' + formatPKR(cost) + '. Add labour as you see fit.' : 'Labour or inspection fee, if any'}>
                <input type="number" min="0" step="1" inputMode="numeric" className={inputClass} value={charge} onChange={event => setCharge(event.target.value)} placeholder="0" />
              </Field>
            : <p className="text-xs text-fg-3 sm:col-span-2">The owner or an accounts officer bills the customer. Post the repair now; no charge is added.</p>)}
          <Field label="Repair date *"><input name="date" type="date" defaultValue={today} min={claim.inspection!.date} max={today} className={inputClass} /></Field>
          <Field label="Notes" wide><textarea name="notes" rows={2} maxLength={240} className={inputClass} placeholder="Rewound, bearing changed…" /></Field>
        </div>
        <p className="text-xs text-fg-3">Parts and new units leave stock at their average cost and are booked to Warranty &amp; Repair Cost. A repair charge is added to what the customer owes.</p>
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

function DetailDialog({ claim, onClose, onAction }: { claim: DamageClaim; onClose: () => void; onAction: (kind: 'inspect' | 'settle' | 'return') => void }) {
  const { data, role, cancelDamage } = useErp();
  const [reason, setReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState('');
  const dealer = data.dealers.find(row => row.id === claim.dealerId);
  const product = data.items.find(row => row.id === claim.itemId);
  const status = damageClaimStatus(claim);
  const name = (itemId: string) => data.items.find(row => row.id === itemId);
  const due = damageChargeDue(data, claim);

  return <Modal open onClose={onClose} maxWidth="max-w-2xl" title={claim.number + ' · ' + (dealer?.name ?? 'Customer')}
    subtitle={formatQty(claim.quantity) + ' × ' + (product?.name ?? 'product') + ' · ' + DAMAGE_RECEIVED_LABEL[claim.received]}
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      {error && <p role="alert" className="mr-auto text-sm text-[var(--erp-danger)]">{error}</p>}
      {!claim.resolution && !claim.cancelled && canSettleDamage(role) && !cancelling &&
        <button type="button" className={cn(secondaryBtnClass, 'mr-auto')} onClick={() => setCancelling(true)}>Cancel claim</button>}
      <button type="button" className={secondaryBtnClass} onClick={onClose}>Close</button>
      {status === 'received' && canInspectDamage(role) && <button type="button" className={primaryBtnClass} onClick={() => onAction('inspect')}>Inspect</button>}
      {status === 'inspected' && canSettleDamage(role) && <button type="button" className={primaryBtnClass} onClick={() => onAction('settle')}>Post repair</button>}
      {status === 'settled' && <button type="button" className={primaryBtnClass} onClick={() => onAction('return')}>Send back</button>}
    </div>}>
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatusLabel status={STATUS_TONE[status]} label={DAMAGE_STATUS_LABEL[status]} />
        {claim.inspection && <span className={cn('text-xs font-medium', claim.inspection.fault === 'customer' ? 'text-danger' : 'text-fg-2')}>{DAMAGE_FAULT_LABEL[claim.inspection.fault]}</span>}
      </div>
      <ol className="border-l border-line pl-0 [&>li]:-ml-[5px]">
        <Step done title="Received" date={claim.receivedDate}>{claim.complaint}{claim.invoiceNumber && <span className="text-fg-3"> · Invoice {claim.invoiceNumber}</span>}</Step>
        <Step done={Boolean(claim.inspection)} title="Inspected" date={claim.inspection?.date}>
          {claim.inspection ? <>{claim.inspection.finding}{status === 'inspected' && canInspectDamage(role) &&
            <button type="button" className="ml-2 text-xs font-medium text-accent-ink hover:underline" onClick={() => onAction('inspect')}>Change</button>}</> : 'Not inspected yet'}
        </Step>
        <Step done={Boolean(claim.resolution)} title={claim.resolution ? DAMAGE_ACTION_LABEL[claim.resolution.action] : 'Repaired or replaced'} date={claim.resolution?.date}>
          {claim.resolution ? <div className="space-y-1">
            {claim.resolution.parts.map(part => <p key={part.itemId}>{name(part.itemId)?.name}: {formatQty(part.quantity, name(part.itemId)?.baseUnit)} · {formatPKR(part.value)}</p>)}
            {claim.resolution.replacementValue > 0 && <p>New {product?.name ?? 'unit'} × {claim.quantity} · {formatPKR(claim.resolution.replacementValue)}</p>}
            <p>Cost to the company: <span className="font-semibold">{formatPKR(damageClaimCost(claim))}</span>
              {claim.resolution.charge > 0 && <> · Billed to customer: <span className="font-semibold">{formatPKR(claim.resolution.charge)}</span>{due > 0 ? ' (' + formatPKR(due) + ' unpaid)' : ' (paid)'}</>}</p>
            {claim.resolution.notes && <p className="text-fg-3">{claim.resolution.notes}</p>}
            {claim.resolution.journalNumber && <p className="text-xs text-fg-3">Posted as {claim.resolution.journalNumber}</p>}
          </div> : 'Waiting for the repair'}
        </Step>
        <Step done={Boolean(claim.returned)} title="Sent back to the customer" date={claim.returned?.date}>
          {claim.returned ? claim.returned.reference || 'Sent' : claim.cancelled ? 'Cancelled: ' + claim.cancelled.reason : 'Not sent yet'}
        </Step>
      </ol>
      {due > 0 && <p className="rounded-lg bg-surface-2/60 px-3 py-2 text-xs text-fg-2">The customer pays this under Sales › Customer payments: choose “Enter invoice number manually” and type {claim.number}.</p>}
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

type Tab = 'open' | 'received' | 'inspected' | 'settled' | 'returned' | 'all';

export function DamageClaimsView() {
  const { data, role } = useErp();
  const [tab, setTab] = useState<Tab>('open');
  const [query, setQuery] = useState('');
  const [receiving, setReceiving] = useState(false);
  const [open, setOpen] = useState<{ id: string; kind: 'detail' | 'inspect' | 'settle' | 'return' } | null>(null);
  const claims = useMemo(() => data.damageClaims ?? [], [data.damageClaims]);
  const dealers = useMemo(() => new Map(data.dealers.map(row => [row.id, row])), [data.dealers]);
  const items = useMemo(() => new Map(data.items.map(row => [row.id, row])), [data.items]);
  const count = (status: DamageClaimStatus) => claims.filter(claim => damageClaimStatus(claim) === status).length;
  const openCount = count('received') + count('inspected') + count('settled');
  const settled = claims.filter(claim => claim.resolution);
  const companyCost = settled.reduce((sum, claim) => sum + damageClaimCost(claim), 0);
  const billed = settled.reduce((sum, claim) => sum + (claim.resolution?.charge ?? 0), 0);
  const customerFault = settled.filter(claim => claim.inspection?.fault === 'customer').length;

  const needle = query.trim().toLowerCase();
  const shown = claims.filter(claim => {
    const status = damageClaimStatus(claim);
    if (tab === 'open' && !['received', 'inspected', 'settled'].includes(status)) return false;
    if (tab !== 'open' && tab !== 'all' && status !== tab) return false;
    if (!needle) return true;
    return [claim.number, dealers.get(claim.dealerId)?.name, items.get(claim.itemId)?.name, claim.complaint, claim.invoiceNumber, claim.inspection?.finding]
      .some(value => value?.toLowerCase().includes(needle));
  });
  const current = open && claims.find(claim => claim.id === open.id);

  function nextStep(claim: DamageClaim) {
    const status = damageClaimStatus(claim);
    if (status === 'received' && canInspectDamage(role)) return { label: 'Inspect', kind: 'inspect' as const, icon: Search };
    if (status === 'inspected' && canSettleDamage(role)) return { label: 'Post repair', kind: 'settle' as const, icon: Wrench };
    if (status === 'settled') return { label: 'Send back', kind: 'return' as const, icon: Truck };
  }

  return <div className="space-y-5">
    <PageHeader title="Damage claims" subtitle="Damaged fans, motors and parts sent back by customers: inspect, repair or replace, and send back. The company pays for its own faults; customers pay for theirs."
      actions={<button type="button" className={primaryBtnClass} onClick={() => setReceiving(true)}><Plus className="size-4" aria-hidden="true" />Receive damaged goods</button>} />

    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[
        { label: 'To inspect', value: String(count('received')), detail: 'Waiting for a fault decision' },
        { label: 'To repair', value: String(count('inspected')), detail: 'Inspected, not yet repaired' },
        { label: 'Repair cost to company', value: formatPKR(companyCost), detail: plural(settled.length, 'settled claim') },
        { label: 'Billed to customers', value: formatPKR(billed), detail: plural(customerFault, 'customer-fault claim') },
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
        { id: 'returned', label: 'Sent back', count: count('returned') }, { id: 'all', label: 'All', count: claims.length },
      ]} />
      <div className="w-full sm:ml-auto sm:w-72">
        <RegisterSearch label="Search damage claims" placeholder="Claim, customer, product or fault" value={query} onChange={setQuery} />
      </div>
    </RegisterToolbar>
    <Card className="overflow-hidden">
      {!shown.length ? <EmptyState title={claims.length ? 'No claims here' : 'No damage claims yet'}
        description={claims.length ? 'Try another stage or search.' : 'When a customer sends back a damaged fan or motor, receive it here to inspect and repair it.'}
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
                </p>
                <p className="mt-1 truncate text-[13px] text-fg-3">
                  {formatQty(claim.quantity)} × {items.get(claim.itemId)?.name ?? 'product'} · {DAMAGE_RECEIVED_LABEL[claim.received]} · {claim.inspection?.finding ?? claim.complaint}
                </p>
                {claim.resolution && <p className="mt-0.5 text-xs text-fg-3">
                  {DAMAGE_ACTION_LABEL[claim.resolution.action]} · cost {formatPKR(cost)}{claim.resolution.charge > 0 && ' · billed ' + formatPKR(claim.resolution.charge)}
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
  </div>;
}

const plural = (count: number, word: string) => count + ' ' + word + (count === 1 ? '' : 's');
