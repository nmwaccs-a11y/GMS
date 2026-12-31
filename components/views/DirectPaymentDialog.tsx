'use client';

import { useId, useState, type FormEvent } from 'react';
import { ArrowLeftRight, Truck, Users } from '@/components/ui/icons';
import { inputClass } from '@/components/ui/Primitives';
import { DateField } from '@/components/ui/DateField';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { useErp } from '@/lib/erp-store';
import { formatPKR } from '@/lib/erp-engine';
import { paise } from '@/lib/inventory-cost';
import { factoryDate } from '@/lib/procurement';
import { billsTotal, customerOpenBills, spreadPayment, supplierOpenBills, type OpenBill } from '@/lib/direct-payments';
import { cn } from '@/lib/utils';
import { PayrollConfigDialog, PayrollFormSection, PayrollPreview, PayrollPreviewRow } from './PayrollConfigDialog';

export type DirectPaymentPreset = { customerId?: string; customerBillNumber?: string; supplierId?: string; supplierBillId?: string; amount?: string };

const KIND: Record<OpenBill['kind'], string> = { invoice: 'Invoice', opening: 'Opening balance', damage: 'Damage invoice' };

/** Whether the money passes through our own cash or bank, or goes straight from a customer to a supplier. */
export function MoneyRoute({ side, direct, onChange }: { side: 'customer' | 'supplier'; direct: boolean; onChange: (direct: boolean) => void }) {
  const options = side === 'customer'
    ? [['Our cash or bank', 'We receive the money'], ['Straight to a supplier', 'Customer pays them']]
    : [['Our cash or bank', 'We pay the supplier'], ['Paid by a customer', 'Customer pays them']];
  return <div role="radiogroup" aria-label={side === 'customer' ? 'Where the money goes' : 'Who pays the supplier'} className="grid grid-cols-2 gap-1 rounded-xl bg-surface-3 p-1">
    {options.map(([label, hint], index) => {
      const active = direct === (index === 1);
      return <button key={label} type="button" role="radio" aria-checked={active} onClick={() => { if (!active) onChange(index === 1); }}
        className={cn('min-w-0 rounded-lg px-3 py-2 text-left transition-colors', active ? 'bg-surface shadow-sm ring-1 ring-line' : 'text-fg-2 hover:text-fg')}>
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-fg-3">{hint}</span>
      </button>;
    })}
  </div>;
}

/** A party's balance in words: below zero it is an advance, not a debt. */
const balanceText = (value: number) => value < 0 ? formatPKR(-value) + ' advance' : formatPKR(value);

/** One entry for a customer who pays our supplier: lowers what the customer owes us and what we owe the supplier. */
export function DirectPaymentDialog({ side, preset = {}, onBack, onClose }: {
  /** The form this was opened from, which the money route switches back to. */
  side: 'customer' | 'supplier'; preset?: DirectPaymentPreset; onBack?: () => void; onClose: () => void;
}) {
  const { data, recordDirectPayment } = useErp();
  const id = useId();
  const today = factoryDate();
  const [customerId, setCustomer] = useState(preset.customerId ?? '');
  const [supplierId, setSupplier] = useState(preset.supplierId ?? '');
  const [customerBillId, setCustomerBill] = useState(() => preset.customerId && preset.customerBillNumber
    ? customerOpenBills(data, preset.customerId, today).find(bill => bill.number === preset.customerBillNumber)?.id ?? '' : '');
  const [supplierBillId, setSupplierBill] = useState(preset.supplierBillId ?? '');
  const [amount, setAmount] = useState(preset.amount ?? '');
  const [date, setDate] = useState(today);
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');

  // Anyone can be chosen, owing or not; those who owe, or are owed, the most come first.
  const customers = [...data.dealers].sort((a, b) => b.outstandingBalance - a.outstandingBalance || a.name.localeCompare(b.name));
  const suppliers = [...data.suppliers].sort((a, b) => b.payableBalance - a.payableBalance || a.name.localeCompare(b.name));
  const customer = data.dealers.find(row => row.id === customerId);
  const supplier = data.suppliers.find(row => row.id === supplierId);
  const customerBills = customer ? customerOpenBills(data, customer.id, date) : [];
  const supplierBills = supplier ? supplierOpenBills(data, supplier.id, date) : [];
  const chosen = (bills: OpenBill[], billId: string) => billId ? bills.filter(bill => bill.id === billId) : bills;
  const fromBills = chosen(customerBills, customerBillId);
  const toBills = chosen(supplierBills, supplierBillId);
  const entered = Number(amount) || 0;
  // Only a bill picked by name limits the amount. Without one, whatever the bills do not need stays on account.
  const limits = [customerBillId && fromBills[0], supplierBillId && toBills[0]].filter(bill => !!bill).sort((a, b) => a.balance - b.balance);
  const tooMuch = !!limits[0] && entered > limits[0].balance;
  const due = customer && supplier ? Math.min(billsTotal(fromBills), billsTotal(toBills)) : 0;
  const received = spreadPayment(fromBills, entered);
  const paid = spreadPayment(toBills, entered);

  function change(set: (value: string) => void) {
    return (value: string) => { set(value); setError(''); };
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = recordDirectPayment({ customerId, supplierId, amount: Number(amount), date, reference,
      customerBillId: customerBillId || undefined, supplierBillId: supplierBillId || undefined });
    if ('error' in result) setError(result.error); else onClose();
  }

  const billPicker = (label: string, bills: OpenBill[], value: string, onChange: (value: string) => void, ready: boolean, choose: string) =>
    <div className="space-y-1 text-sm font-medium"><span>{label} <span className="font-normal text-fg-3">(optional)</span></span>
      <SearchableDropdown aria-label={label} value={ready ? value || 'oldest' : ''} placeholder={choose} disabled={!ready}
        onChange={next => onChange(next === 'oldest' ? '' : next)}
        options={[{ value: 'oldest', label: 'No bill selected', detail: bills.length ? 'Settles the oldest first, the rest stays on account' : 'Nothing is due, so it stays on account' },
          ...bills.map(bill => ({ value: bill.id, label: bill.number, detail: KIND[bill.kind] + ' · ' + formatPKR(bill.balance) + ' due' }))]} />
    </div>;

  const settled = (title: string, name: string | undefined, spread: typeof received, before: number) => <div className="rounded-xl border border-line bg-surface p-3">
    <p className="text-xs text-fg-3">{title}</p>
    <p className="font-semibold [overflow-wrap:anywhere]">{name ?? '—'}</p>
    <dl className="mt-1 divide-y divide-[var(--erp-card-border)]">
      {!tooMuch && spread.parts.map(part => <PayrollPreviewRow key={part.bill.id} label={part.bill.number}>{formatPKR(part.amount)}</PayrollPreviewRow>)}
      {!tooMuch && name && spread.unused > 0 && <PayrollPreviewRow label="Not tied to a bill">{formatPKR(spread.unused)}</PayrollPreviewRow>}
      <PayrollPreviewRow label="Balance before">{name ? balanceText(before) : '—'}</PayrollPreviewRow>
      <PayrollPreviewRow label="Balance after">{name && !tooMuch ? balanceText((paise(before) - paise(entered)) / 100) : '—'}</PayrollPreviewRow>
    </dl>
  </div>;

  return <PayrollConfigDialog formId={id} title="Customer pays a supplier" subtitle="One entry settles both accounts. Your cash and bank do not change."
    saveLabel="Post payment" error={error} onClose={onClose} onSubmit={save}
    preview={<PayrollPreview title="What this entry does">
      <p className="text-2xl font-semibold tabular-nums">{amount ? formatPKR(entered) : '—'}</p>
      <div className="mt-3 space-y-3 tabular-nums">
        {settled('Customer owes you less', customer?.name, received, customer?.outstandingBalance ?? 0)}
        {settled('You owe the supplier less', supplier?.name, paid, supplier?.payableBalance ?? 0)}
      </div>
      <p className="mt-3 text-sm text-[var(--erp-chart-caption)]">It shows in Customer payments and in Supplier payments under one number. Reversing it puts both accounts back.</p>
    </PayrollPreview>}>
    {onBack && <MoneyRoute side={side} direct onChange={onBack} />}
    <PayrollFormSection title="Customer who paid" icon={Users}>
      <div className="space-y-1 text-sm font-medium"><span>Customer</span>
        <SearchableDropdown aria-label="Customer" value={customerId} placeholder="Choose a customer" searchable
          onChange={value => { change(setCustomer)(value); setCustomerBill(''); }}
          options={customers.map(row => ({ value: row.id, label: row.name, detail: row.outstandingBalance > 0 ? 'Owes ' + formatPKR(row.outstandingBalance)
            : row.outstandingBalance < 0 ? 'Advance ' + formatPKR(-row.outstandingBalance) : 'Owes nothing' }))} />
      </div>
      {billPicker('Customer bill', customerBills, customerBillId, change(setCustomerBill), !!customer, 'Choose a customer first')}
    </PayrollFormSection>
    <PayrollFormSection title="Supplier who received it" icon={Truck}>
      {!suppliers.length && <p className="text-sm text-fg-3">No suppliers yet. Add one under Master data, Suppliers.</p>}
      <div className="space-y-1 text-sm font-medium"><span>Supplier</span>
        <SearchableDropdown aria-label="Supplier" value={supplierId} placeholder="Choose a supplier" searchable
          onChange={value => { change(setSupplier)(value); setSupplierBill(''); }}
          options={suppliers.map(row => ({ value: row.id, label: row.name, detail: row.payableBalance > 0 ? 'You owe ' + formatPKR(row.payableBalance)
            : row.payableBalance < 0 ? 'Advance ' + formatPKR(-row.payableBalance) : 'You owe nothing' }))} />
      </div>
      {billPicker('Supplier bill', supplierBills, supplierBillId, change(setSupplierBill), !!supplier, 'Choose a supplier first')}
    </PayrollFormSection>
    <PayrollFormSection title="Payment details" icon={ArrowLeftRight}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm font-medium">Amount (PKR)
          <input type="number" min="0.01" step="0.01" value={amount} onChange={event => change(setAmount)(event.target.value)}
            className={inputClass} aria-invalid={tooMuch || undefined} required />
          {tooMuch ? <span role="status" className="block text-xs font-normal text-[var(--erp-danger)]">{limits[0].number} has {formatPKR(limits[0].balance)} due. Enter that or less, or leave the bill out.</span>
            : due > 0 && <button type="button" className="text-xs font-medium text-fg-3 underline underline-offset-2 hover:text-fg"
              onClick={() => change(setAmount)(String(due))}>Use {formatPKR(due)}, due on both sides</button>}
        </label>
        <label className="block space-y-1 text-sm font-medium">Date
          <DateField value={date} max={today} onChange={event => { setDate(event.target.value); setCustomerBill(''); setSupplierBill(''); setError(''); }} className={inputClass} required />
        </label>
      </div>
      <label className="block space-y-1 text-sm font-medium">Reference
        <input value={reference} onChange={event => change(setReference)(event.target.value)} className={inputClass} placeholder="Optional, e.g. bank slip or cheque number" />
      </label>
    </PayrollFormSection>
  </PayrollConfigDialog>;
}
