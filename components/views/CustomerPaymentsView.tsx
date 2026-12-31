'use client';

import { useSaved } from '@/components/ui/saved';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Banknote, FileText, Pencil, Plus, Receipt, Users } from '@/components/ui/icons';
import { Card, EmptyState, Modal, PageHeader } from '@/components/ui/Primitives';
import { PrimaryButton, SecondaryButton } from '@/components/ui/Glass';
import { PeriodButton, PeriodNote, filterByPeriod, periodLabel, useListPeriod } from '@/components/ui/PeriodFilter';
import { IconAction } from '@/components/ui/IconAction';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { ReversePostingButton } from './ReversePostingButton';
import { DirectPaymentDialog, MoneyRoute } from './DirectPaymentDialog';
import { useErp } from '@/lib/erp-store';
import { formatPKR, formatQty } from '@/lib/erp-engine';
import { factoryDate } from '@/lib/procurement';
import { invoiceBalance, salesAmount } from '@/lib/sales';
import { isRecordedInvoiceNumber } from '@/lib/customer-payments';
import { openingBalanceDue } from '@/lib/party-ledger';
import { openingByNumber } from '@/lib/party-master';
import { canManageFinance } from '@/lib/finance-registers';
import type { CustomerReceipt } from '@/lib/erp-types';
import { documentEntryLayout, ProcurementDate, procurementInputClass as inputClass } from './ProcurementControls';
import { EntryUpdateReason, useEntryUpdate } from './EntryUpdate';
import { Select } from '@/components/ui/Select';

const manualInvoiceOption = '__manual_invoice__';
const paymentOptions: CustomerReceipt['method'][] = ['Bank Transfer', 'Cheque', 'Cash'];
const muted = 'text-xs text-fg-3 ';

const paymentDateFormat = new Intl.DateTimeFormat('en-PK', { dateStyle: 'medium', timeZone: 'UTC' });

function PaymentSummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] items-baseline gap-3">
    <dt className="text-fg-3">{label}</dt>
    <dd className="wrap-break-word text-right font-medium tabular-nums">{children}</dd>
  </div>;
}

export function CustomerPaymentForm({ edit, preset, onClose }: { edit?: CustomerReceipt;
  /** Opens a new payment already pointed at one invoice, as from the collections page. */
  preset?: { customerId: string; invoiceNumber: string; amount?: number }; onClose: () => void }) {
  const { data, role, recordCustomerReceipt } = useErp();
  const [direct, setDirect] = useState(false);
  const update = useEntryUpdate();
  const fields = edit && update.editor('customerReceipts', edit.id);
  const amountLocked = !!edit && !(fields && 'amount' in fields.values);
  const methodLocked = !!edit && !(fields && 'method' in fields.values);
  const id = useId();
  const [customerId, setCustomerId] = useState(edit?.dealerId ?? preset?.customerId ?? '');
  const [invoiceNumber, setInvoiceNumber] = useState(edit?.invoiceNumber ?? preset?.invoiceNumber ?? '');
  const [manualInvoice, setManualInvoice] = useState(Boolean(edit?.manualInvoice));
  const [olderInvoice, setOlderInvoice] = useState(edit?.manualInvoice ? edit.invoiceNumber : '');
  const [pickedOpening, setPickedOpening] = useState(false);
  const [amount, setAmount] = useState(edit ? String(edit.amount) : preset?.amount ? String(preset.amount) : '');
  const [method, setMethod] = useState<CustomerReceipt['method']>(edit?.method ?? 'Bank Transfer');
  const [reference, setReference] = useState(edit?.reference ?? '');
  const [error, setError] = useState('');
  const today = factoryDate();
  const customer = data.dealers.find(entry => entry.id === customerId);
  const posted = data.salesInvoices.filter(invoice => invoice.dealerId === customerId && invoice.status === 'posted' &&
    (edit ? invoice.invoiceNumber === edit.invoiceNumber : invoice.date <= today && invoiceBalance(data, invoice) > 0));
  const invoice = manualInvoice ? undefined : posted.find(entry => entry.invoiceNumber === invoiceNumber);
  const openings = edit ? [] : (data.partyOpenings ?? []).filter(row => row.side === 'ar' && row.partyId === customerId && row.amount > 0 && openingBalanceDue(data, row) > 0);
  const opening = manualInvoice && customerId ? openingByNumber(data, 'ar', customerId, olderInvoice.trim()) : undefined;
  const currentBalance = invoice ? invoiceBalance(data, invoice) : opening ? openingBalanceDue(data, opening) : undefined;
  const previousAmount = edit?.amount ?? 0;
  const available = currentBalance === undefined ? undefined : salesAmount(currentBalance + previousAmount);
  // A correction can reduce an existing receipt even if subsequent returns left the invoice in credit.
  const maximum = available === undefined ? undefined : Math.max(previousAmount, available);
  const entered = Number(amount);
  const validAmount = Number.isFinite(entered) && entered > 0 && salesAmount(entered) === entered;
  const exceedsBalance = validAmount && maximum !== undefined && entered > maximum;
  const duplicateInvoice = manualInvoice && !edit && !!olderInvoice.trim() && isRecordedInvoiceNumber(data, olderInvoice);
  const canSubmit = edit ? !!update.reason.trim() && (amountLocked || (validAmount && !exceedsBalance))
    : Boolean(customer && validAmount && !exceedsBalance && (manualInvoice ? olderInvoice.trim() && !duplicateInvoice : invoice));
  const previewAmount = validAmount ? entered : 0;
  const balanceAfter = available === undefined || exceedsBalance || ((!!edit || !!amount) && !validAmount) ? undefined : salesAmount(available - previewAmount);
  const customerBalanceAfter = customer && manualInvoice && !duplicateInvoice && (validAmount || !amount)
    ? salesAmount(customer.outstandingBalance + previousAmount - previewAmount) : undefined;
  const projectedBalance = manualInvoice ? customerBalanceAfter : balanceAfter;
  const dueDate = new Date((invoice?.dueDate ?? '') + 'T00:00:00Z');
  const returnCredits = invoice ? salesAmount((data.salesReturns ?? []).filter(row => row.invoiceId === invoice.id && !row.reversal).reduce((sum, row) => sum + row.credit, 0)) : 0;
  const rateNotes = invoice ? salesAmount((data.salesPriceNotes ?? []).filter(row => row.invoiceId === invoice.id).reduce((sum, row) => sum + row.amount, 0)) : 0;
  const amountHintId = id + '-amount-hint';

  function changeAmount(value: string) {
    setAmount(value);
    setError('');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = edit ? update.update([{ collection: 'customerReceipts', id: edit.id, values: { amount, method, reference } }])
      : recordCustomerReceipt({ dealerId: customerId, invoiceNumber: manualInvoice ? olderInvoice.trim() : invoiceNumber, manualInvoice, amount: Number(amount), method, reference });
    if (result && 'error' in result) setError(result.error);
    else onClose();
  }

  if (direct) return <DirectPaymentDialog side="customer" onBack={() => setDirect(false)} onClose={onClose}
    preset={{ customerId, customerBillNumber: manualInvoice ? olderInvoice.trim() : invoiceNumber, amount }} />;

  return <Modal open compact expandable title={edit ? 'Edit customer payment' : 'Record customer payment'}
    subtitle={edit?.receiptNumber ?? 'Apply a payment to an open sales invoice.'}
    maxWidth="max-w-5xl" bodyClassName={documentEntryLayout.body} onClose={onClose}
    footer={<>
      {error && <p role="alert" className="mb-2 text-sm text-[var(--erp-danger)]">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <SecondaryButton type="button" onClick={onClose}>Cancel</SecondaryButton>
        <PrimaryButton type="submit" form={id} disabled={!canSubmit}>{edit ? 'Update payment' : 'Record payment'}</PrimaryButton>
      </div>
    </>}>
    <form id={id} className={documentEntryLayout.form + ' text-sm'} onSubmit={submit}>
      <div className={documentEntryLayout.fields}>
        {!edit && canManageFinance(role) && <MoneyRoute side="customer" direct={false} onChange={setDirect} />}
        <section aria-labelledby={id + '-invoice-heading'} className="space-y-2.5">
          <h3 id={id + '-invoice-heading'} className={documentEntryLayout.heading}>Customer and invoice</h3>
          <div className="space-y-1">
            <label htmlFor={id + '-customer'} className={documentEntryLayout.label}>Customer</label>
            <SearchableDropdown id={id + '-customer'} aria-label="Customer" placeholder="Search customers" disabled={!!edit}
              value={customerId} onChange={value => { setCustomerId(value); setInvoiceNumber(''); setManualInvoice(false); setPickedOpening(false); setOlderInvoice(''); changeAmount(''); }}
              options={data.dealers.map(dealer => ({ value: dealer.id, label: dealer.name, detail: dealer.code }))} />
          </div>
          <div className="space-y-1">
            <label htmlFor={id + '-invoice'} className={documentEntryLayout.label}>Invoice</label>
            <SearchableDropdown id={id + '-invoice'} aria-label="Invoice" placeholder="Choose an invoice or enter a reference" disabled={!!edit || !customerId}
              value={pickedOpening && opening ? 'ob:' + opening.number : manualInvoice ? manualInvoiceOption : invoiceNumber}
              onChange={value => {
                const openingPick = value.startsWith('ob:');
                setPickedOpening(openingPick);
                setManualInvoice(value === manualInvoiceOption || openingPick);
                setOlderInvoice(openingPick ? value.slice(3) : '');
                setInvoiceNumber(value === manualInvoiceOption || openingPick ? '' : value);
                changeAmount('');
              }}
              options={[
                ...(edit && !manualInvoice ? [{ value: edit.invoiceNumber, label: edit.invoiceNumber }] :
                  posted.map(entry => ({ value: entry.invoiceNumber, label: entry.invoiceNumber, detail: 'Due ' + formatPKR(invoiceBalance(data, entry)) }))),
                ...openings.map(row => ({ value: 'ob:' + row.number, label: row.number, detail: 'Opening balance · due ' + formatPKR(openingBalanceDue(data, row)) })),
                { value: manualInvoiceOption, label: 'Enter invoice number manually', detail: 'For an older invoice outside the ERP' },
              ]} />
            {!edit && customerId && !posted.length && !openings.length && !manualInvoice && <p className={muted}>No open invoices. You can enter an older invoice number manually.</p>}
            {manualInvoice && !pickedOpening && <div className="space-y-1 pt-1.5">
              <label htmlFor={id + '-older-invoice'} className={documentEntryLayout.label}>Older invoice number</label>
              <input id={id + '-older-invoice'} className={inputClass} required readOnly={!!edit}
                value={olderInvoice} onChange={event => { setOlderInvoice(event.target.value); setError(''); }}
                placeholder="Enter the original invoice number" aria-invalid={duplicateInvoice || undefined}
                aria-describedby={duplicateInvoice ? id + '-older-error' : undefined} />
              {duplicateInvoice && <p id={id + '-older-error'} className="text-xs text-[var(--erp-danger)]" role="status">
                This invoice is already in the ERP. Use the recorded invoice.
              </p>}
            </div>}
          </div>
        </section>
        <section aria-labelledby={id + '-payment-heading'} className="space-y-2.5 border-t border-[var(--erp-card-border)] pt-3">
          <h3 id={id + '-payment-heading'} className={documentEntryLayout.heading}>Payment details</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor={id + '-amount'} className={documentEntryLayout.label}>Amount (PKR)</label>
              <input id={id + '-amount'} className={inputClass} type="number" min="0.01" max={maximum}
                step="0.01" required value={amount} readOnly={amountLocked} onChange={event => changeAmount(event.target.value)}
                placeholder="0.00" aria-invalid={exceedsBalance || undefined} aria-describedby={amountHintId} />
              {exceedsBalance ? <p id={amountHintId} className="text-xs text-[var(--erp-danger)]" role="status">
                Enter {formatPKR(maximum ?? 0)} or less.
              </p> : <div id={amountHintId} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                {maximum !== undefined && <span className={muted}>Available to apply {formatPKR(maximum)}</span>}
                {!edit && maximum !== undefined && maximum > 0 && <button type="button"
                  className="rounded font-medium underline underline-offset-2 hover:text-[var(--accent-ink)]"
                  onClick={() => changeAmount(String(maximum))}>Use full balance</button>}
              </div>}
            </div>
            <div className="space-y-1">
              <label htmlFor={id + '-method'} className={documentEntryLayout.label}>Payment method</label>
              <SearchableDropdown id={id + '-method'} aria-label="Payment method" value={method}
                onChange={value => { setMethod(value as CustomerReceipt['method']); setError(''); }}
                disabled={methodLocked} options={(edit?.direct ? [edit.method] : paymentOptions).map(value => ({ value, label: value }))} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1"><span className={documentEntryLayout.label}>Payment reference</span>
              <input className={inputClass} value={reference} onChange={event => { setReference(event.target.value); setError(''); }} placeholder="Optional" />
            </label>
            <label className="block space-y-1"><span className={documentEntryLayout.label}>Payment date</span>
              <ProcurementDate value={edit?.date ?? today} readOnly />
            </label>
          </div>
        </section>
        {edit && <EntryUpdateReason value={update.reason} onChange={update.setReason} limitation={fields?.limitation} />}
      </div>
      <section aria-labelledby={id + '-summary-heading'} className={documentEntryLayout.review}>
        <h3 id={id + '-summary-heading'} className={documentEntryLayout.heading}>Payment summary</h3>
        {invoice && customer ? <>
          <div className="flex items-start gap-3 rounded-xl border border-line bg-surface p-3">
            <FileText className="mt-0.5 size-4 shrink-0 text-[var(--accent-ink)]" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold">{invoice.invoiceNumber}</p>
              <p className={muted}>{customer.name}</p>
              {Number.isFinite(dueDate.getTime()) && <p className="mt-1 text-xs text-[var(--erp-chart-caption)]">Due {paymentDateFormat.format(dueDate)}</p>}
            </div>
          </div>
          <dl className="space-y-2 py-1">
            <PaymentSummaryRow label="Invoice total">{formatPKR(invoice.totalAmount)}</PaymentSummaryRow>
            <PaymentSummaryRow label="Payments already recorded">{formatPKR(invoice.paidAmount)}</PaymentSummaryRow>
            {rateNotes !== 0 && <PaymentSummaryRow label="Invoice adjustments">{formatPKR(rateNotes)}</PaymentSummaryRow>}
            {returnCredits !== 0 && <PaymentSummaryRow label="Return credits">{formatPKR(returnCredits)}</PaymentSummaryRow>}
            <PaymentSummaryRow label={(currentBalance ?? 0) < 0 ? 'Current customer credit' : 'Current balance due'}>{formatPKR(Math.abs(currentBalance ?? 0))}</PaymentSummaryRow>
          </dl>
        </> : manualInvoice && customer ? <div className="space-y-2 rounded-xl border border-line bg-surface p-3">
          <p className="font-semibold">{olderInvoice.trim() || 'Older invoice reference'}</p>
          <p className={muted}>{customer.name} · {edit?.onAccount ? 'Not tied to a bill' : 'Manual invoice reference'}</p>
          <p className={muted}>{edit?.onAccount ? 'The payment lowers the customer’s balance, or stands as their advance.'
            : 'The payment will be applied to the customer’s account. The original invoice is outside the ERP.'}</p>
          <dl className="border-t border-[var(--erp-card-border)] pt-2">
            <PaymentSummaryRow label={customer.outstandingBalance < 0 ? 'Current customer credit' : 'Current customer balance'}>
              {formatPKR(Math.abs(customer.outstandingBalance))}
            </PaymentSummaryRow>
          </dl>
        </div> : <div className="grid min-h-32 flex-1 place-content-center gap-2 rounded-lg border border-dashed border-[var(--erp-card-border)] p-4 text-center">
          <FileText className="mx-auto size-5 text-fg-3" aria-hidden="true" />
          <p className="font-medium">{edit ? invoiceNumber : 'Select an invoice'}</p>
          <p className={muted}>{edit ? 'The original invoice details are unavailable.' : 'The invoice balance and payment breakdown will appear here.'}</p>
        </div>}
        <dl className={documentEntryLayout.totals + ' mt-auto'} aria-live="polite">
          {edit && <PaymentSummaryRow label="Original payment">{formatPKR(edit.amount)}</PaymentSummaryRow>}
          <PaymentSummaryRow label={edit ? 'Updated payment' : 'Payment amount'}>{formatPKR(previewAmount)}</PaymentSummaryRow>
          <PaymentSummaryRow label="Method">{edit?.direct ? method + ' ' + edit.direct.partyName : method}</PaymentSummaryRow>
          {reference.trim() && <PaymentSummaryRow label="Reference">{reference.trim()}</PaymentSummaryRow>}
          <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-[var(--erp-card-border)] pt-2.5">
            <dt className="font-semibold">{(projectedBalance ?? 0) < 0 ? 'Customer credit after payment' : manualInvoice ? 'Customer balance after payment' : 'Balance after payment'}</dt>
            <dd className="shrink-0 text-base font-semibold tabular-nums">{projectedBalance === undefined ? '—' : formatPKR(Math.abs(projectedBalance))}</dd>
          </div>
        </dl>
      </section>
    </form>
  </Modal>;
}

export function CustomerPaymentsView() {
  const { data } = useErp();
  const [form, setForm] = useState<{ edit?: CustomerReceipt } | null>(null);
  const [period, setPeriod] = useListPeriod('customer_payments');
  const { shown: payments, hidden } = filterByPeriod([...data.customerReceipts].sort((a, b) => b.date.localeCompare(a.date)), period, payment => payment.date);
  const customers = new Map(data.dealers.map(dealer => [dealer.id, dealer.name]));
  const live = payments.filter(payment => !payment.reversal);
  const received = salesAmount(live.reduce((sum, payment) => sum + payment.amount, 0));
  const paidToSuppliers = salesAmount(live.reduce((sum, payment) => sum + (payment.direct ? payment.amount : 0), 0));
  const tiles = [
    { label: 'Payments recorded · ' + periodLabel(period), value: formatQty(payments.length), icon: Receipt },
    { label: 'Total received', value: formatPKR(received), icon: Banknote,
      detail: paidToSuppliers ? formatPKR(paidToSuppliers) + ' of this went straight to suppliers' : undefined },
    { label: 'Customers who paid', value: formatQty(new Set(payments.map(payment => payment.dealerId)).size), icon: Users },
  ];

  return <div className="space-y-5">
    <PageHeader title="Customer payments" subtitle="Record payments against sales invoices and review payments received."
      actions={<PrimaryButton type="button" onClick={() => setForm({})}>
        <Plus className="size-4" aria-hidden="true" /> Record payment
      </PrimaryButton>} />
    <section aria-label="Customer payment summary" className="grid gap-3 sm:grid-cols-3">
      {tiles.map(({ label, value, icon: Icon, detail }) => <Card key={label} className="space-y-2 p-4">
        <p className="flex items-center gap-2 text-sm font-medium"><Icon className="size-4" aria-hidden="true" />{label}</p>
        <p className="text-xl font-semibold tabular-nums">{value}</p>
        {detail && <p className={muted}>{detail}</p>}
      </Card>)}
    </section>
    <CustomerRefunds />
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--erp-card-border)] px-4 py-3">
        <h2 className="text-base font-semibold">Payments received</h2>
        <PeriodButton period={period} onChange={setPeriod} label="Payment dates" />
      </div>
      <PeriodNote period={period} hidden={hidden} noun="payment" onShowAll={() => setPeriod(null)} className="px-4 pt-3" />
      {payments.length ? <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-[var(--erp-card-border)] bg-surface-2 text-fg-3 dark:bg-surface">
            <tr>{['Receipt', 'Date', 'Customer', 'Invoice', 'Method', 'Reference', 'Amount', 'Actions'].map(label =>
              <th key={label} scope="col" className={'whitespace-nowrap px-4 py-3 font-medium' + (label === 'Amount' ? ' text-right' : '')}>{label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-[var(--erp-card-border)]">
            {payments.map(payment => <tr key={payment.id}>
              <td className="whitespace-nowrap px-4 py-3 font-semibold">{payment.receiptNumber}</td>
              <td className="whitespace-nowrap px-4 py-3">{payment.date}</td>
              <td className="px-4 py-3">{customers.get(payment.dealerId) ?? '—'}</td>
              <td className="whitespace-nowrap px-4 py-3">{payment.invoiceNumber}{payment.manualInvoice && !payment.onAccount && <span className={muted + ' block'}>Manual reference</span>}</td>
              <td className="whitespace-nowrap px-4 py-3">{payment.method}{payment.direct && <span className={muted + ' block'}>{payment.direct.partyName}</span>}</td>
              <td className="px-4 py-3">{payment.reference || '—'}</td>
              <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">{formatPKR(payment.amount)}</td>
              <td className="px-4 py-3"><IconAction icon={Pencil} label={'Edit ' + payment.receiptNumber} hint="Edit customer payment"
                onClick={() => setForm({ edit: payment })} />
                {payment.reversal ? <span>{payment.reversal.number}</span> : <ReversePostingButton kind="customer_payment" reference={payment.receiptNumber} />}
              </td>
            </tr>)}
          </tbody>
        </table>
      </div> : <EmptyState title={hidden ? 'No payments in these dates' : 'No payments recorded yet'} description={hidden ? 'Choose other dates to see earlier payments.' : 'Recorded customer payments will appear here.'} />}
    </Card>
    {form && <CustomerPaymentForm edit={form.edit} onClose={() => setForm(null)} />}
  </div>;
}

function CustomerRefunds() {
  const { data, role, recordCustomerRefund } = useErp();
  const [error, setError] = useState('');
  const [saved, showSaved] = useSaved();
  if (role !== 'owner_admin' && role !== 'accounts_officer') return null;
  const invoices = data.salesInvoices.filter(row => row.status === 'posted' && invoiceBalance(data, row) < 0);
  const refunds = data.customerRefunds ?? [];
  if (!invoices.length && !refunds.length) return null;
  return <Card className="p-4 space-y-3">
    <h2 className="text-base font-semibold">Customer refunds</h2>
    {invoices.length > 0 && <form className="space-y-3" onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      const values = new FormData(form);
      const result = recordCustomerRefund({ invoiceId: String(values.get('invoice')), amount: Number(values.get('amount')),
        method: values.get('method') === 'Cash' ? 'Cash' : 'Bank Transfer', reason: String(values.get('reason')) });
      if ('error' in result) setError(result.error);
      else { setError(''); form.reset(); showSaved(); }
    }}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label>Invoice with credit<Select name="invoice" required placeholder="Choose an invoice"
          options={invoices.map(invoice => ({ value: invoice.id, label: invoice.invoiceNumber, detail: formatPKR(-invoiceBalance(data, invoice)) + ' credit' }))} /></label>
        <label>Amount<input name="amount" type="number" min="0.01" step="0.01" className={inputClass} required /></label>
        <label>Method<Select name="method" defaultValue="Bank Transfer" options={[{ value: 'Bank Transfer', label: 'Bank Transfer' }, { value: 'Cash', label: 'Cash' }]} /></label>
        <label>Reason<input className={inputClass} name="reason" required /></label>
      </div>
      <PrimaryButton type="submit" saved={saved}>Post refund</PrimaryButton>
      {error && <p role="alert">{error}</p>}
    </form>}
    {refunds.map(refund => <p className="text-sm" key={refund.id}>{refund.number} · {refund.date} · {formatPKR(refund.amount)} · {refund.method} · {refund.reason}</p>)}
  </Card>;
}
