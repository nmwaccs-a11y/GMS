'use client';

import { useId, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Banknote, Pencil, Receipt, Truck, Users, Wallet } from '@/components/ui/icons';
import { PageTabs, Card, EmptyState, PageHeader, RegisterSearch, inputClass } from '@/components/ui/Primitives';
import { PrimaryButton, SecondaryButton } from '@/components/ui/Glass';
import { DateField } from '@/components/ui/DateField';
import { IconAction } from '@/components/ui/IconAction';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { useErp } from '@/lib/erp-store';
import { formatPKR, getRolePermissions } from '@/lib/erp-engine';
import { factoryDate } from '@/lib/procurement';
import { monthRange, type DashboardRange } from '@/lib/dashboard-data';
import { canManageFinance, cashbookDay, cashbookKind, cashbookOffsets, moneyEntries, type MoneyEntryType } from '@/lib/finance-registers';
import { openingBalanceDue, supplierInvoiceBalance } from '@/lib/party-ledger';
import type { JournalEntry, PaymentVoucher } from '@/lib/erp-types';
import { cn } from '@/lib/utils';
import { DashboardDatePicker } from './DashboardDatePicker';
import { CustomerPaymentForm } from './CustomerPaymentsView';
import { DirectPaymentDialog, MoneyRoute } from './DirectPaymentDialog';
import { PayrollConfigDialog, PayrollFormSection, PayrollPreview, PayrollPreviewRow } from './PayrollConfigDialog';

type EntryMode = 'expense' | 'receipt' | 'payment';
type OpenForm = { kind: 'cash'; mode: EntryMode; journal?: JournalEntry } | { kind: 'customer' } | { kind: 'supplier' } | { kind: 'direct' };

const TYPE_LABEL: Record<MoneyEntryType, string> = { expense: 'Expense', receipt: 'Receipt', payment: 'Payment', transfer: 'Transfer' };
const TYPE_TONE: Record<MoneyEntryType, string> = {
  expense: 'bg-[var(--erp-danger)]', receipt: 'bg-[var(--erp-success)]', payment: 'bg-[var(--erp-warning)]', transfer: 'bg-fg-4',
};
const FILTERS: { value: '' | MoneyEntryType; label: string }[] = [
  { value: '', label: 'All' }, { value: 'expense', label: 'Expenses' }, { value: 'receipt', label: 'Receipts' }, { value: 'payment', label: 'Payments' },
];
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const showDate = (date: string) => dateFormat.format(new Date(date + 'T00:00:00Z'));

export function MoneyEntriesView() {
  const { data, role } = useErp();
  const today = factoryDate();
  const canManage = canManageFinance(role);
  const perms = getRolePermissions(role);
  const [range, setRange] = useState<DashboardRange>(() => ({ start: monthRange(today.slice(0, 7)).start, end: today }));
  const [type, setType] = useState<'' | MoneyEntryType>('');
  const [accountCode, setAccount] = useState('');
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<OpenForm | null>(null);
  const funds = data.accounts.filter(account => cashbookKind(account));
  const fundName = funds.find(account => account.code === accountCode)?.name;

  const entries = useMemo(() => moneyEntries(data, range.start, range.end)
    .filter(entry => perms.canViewPayrollTotals || entry.journal.category !== 'payroll'),
  [data, range, perms.canViewPayrollTotals]);
  const search = query.trim().toLowerCase();
  const rows = entries.filter(entry => (!type || entry.type === type) && (!fundName || entry.via.split(', ').includes(fundName)) &&
    (!search || [entry.journal.sourceRef, entry.journal.description, entry.counterpart, entry.via, entry.journal.relatedRef ?? '']
      .some(text => text.toLowerCase().includes(search))));
  const sum = (kind: MoneyEntryType, field: 'moneyIn' | 'moneyOut') => entries.filter(entry => entry.type === kind)
    .reduce((total, entry) => total + entry[field] - (field === 'moneyIn' ? entry.moneyOut : entry.moneyIn), 0);
  const received = sum('receipt', 'moneyIn');
  const spent = sum('expense', 'moneyOut');
  const paid = sum('payment', 'moneyOut');
  const balance = funds.reduce((total, account) => total + account.balance, 0);
  const totalIn = rows.reduce((total, entry) => total + entry.moneyIn, 0);
  const totalOut = rows.reduce((total, entry) => total + entry.moneyOut, 0);

  function editMode(journal: JournalEntry): EntryMode {
    if (journal.cashbook?.kind === 'receipt') return 'receipt';
    return data.accounts.find(account => account.code === journal.cashbook?.offsetCode)?.type === 'Expense' ? 'expense' : 'payment';
  }

  return <div className="space-y-5">
    <PageHeader title="Expenses, receipts & payments"
      subtitle="Record money that leaves or comes into the business. Each entry posts to the ledger and updates the cash or bank balance." />

    {canManage && <div className="grid gap-3 md:grid-cols-3">
      <ActionCard icon={ArrowUpRight} title="Expenses" text="Rent, utilities, fuel, repairs and other running costs.">
        <PrimaryButton type="button" onClick={() => setForm({ kind: 'cash', mode: 'expense' })}>Record expense</PrimaryButton>
      </ActionCard>
      <ActionCard icon={ArrowDownLeft} title="Receipts" text="Money received from customers, owners or lenders.">
        <SecondaryButton type="button" onClick={() => setForm({ kind: 'customer' })}><Users className="size-4" /> From a customer</SecondaryButton>
        <SecondaryButton type="button" onClick={() => setForm({ kind: 'cash', mode: 'receipt' })}>Other receipt</SecondaryButton>
      </ActionCard>
      <ActionCard icon={Banknote} title="Payments" text="Money paid against supplier bills, loans or the owner's account.">
        <SecondaryButton type="button" onClick={() => setForm({ kind: 'supplier' })}><Truck className="size-4" /> To a supplier</SecondaryButton>
        <SecondaryButton type="button" onClick={() => setForm({ kind: 'cash', mode: 'payment' })}>Other payment</SecondaryButton>
        <SecondaryButton type="button" onClick={() => setForm({ kind: 'direct' })}><ArrowLeftRight className="size-4" /> Customer pays supplier</SecondaryButton>
      </ActionCard>
    </div>}

    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {([
        ['Received', received, 'text-[var(--erp-success)]'], ['Expenses', spent, 'text-[var(--erp-danger)]'],
        ['Payments', paid, ''], ['Cash & bank balance now', balance, ''],
      ] as const).map(([label, amount, tone]) => <Card key={label} className="p-4">
        <h2 className="text-[13px] text-fg-3">{label}</h2>
        <p className={cn('mt-1 text-lg font-semibold tabular-nums', tone)}>{formatPKR(amount)}</p>
      </Card>)}
    </div>

    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--erp-card-border)] px-4 py-3">
        <PageTabs label="Entry type" active={type || 'all'} onChange={id => setType(FILTERS.find(filter => (filter.value || 'all') === id)!.value)}
          tabs={FILTERS.map(filter => ({ id: filter.value || 'all', label: filter.label }))} />
        <DashboardDatePicker range={range} onChange={setRange} label="Entry dates" />
        <SearchableDropdown className="w-full sm:w-56" aria-label="Cash or bank account" value={accountCode} onChange={setAccount}
          options={[{ value: '', label: 'All cash and bank accounts' }, ...funds.map(account => ({ value: account.code, label: account.name }))]} />
        <div className="w-full sm:ml-auto sm:w-auto"><RegisterSearch label="Search entries" placeholder="Search reference, party or details" value={query} onChange={setQuery} /></div>
      </div>
      {rows.length ? <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-[13px] tabular-nums">
        <thead className="bg-surface-2 text-[11.5px] text-fg-3"><tr>
          {['Date', 'Reference', 'Type', 'Paid to / received from', 'Details', 'Money in', 'Money out', ''].map((label, index) =>
            <th key={label || index} scope="col" className={cn('whitespace-nowrap px-4 py-2.5 font-medium', index >= 5 && index < 7 && 'text-right')}>{label}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-[var(--erp-card-border)]">
          {rows.map(entry => {
            const { journal } = entry;
            const editable = canManage && journal.cashbook && !entry.reversed && !journal.reversesEntryId;
            return <tr key={journal.id} className={cn(entry.reversed && 'text-fg-4')}>
              <td className="whitespace-nowrap px-4 py-2.5">{showDate(journal.date)}</td>
              <th scope="row" className="whitespace-nowrap px-4 py-2.5 font-mono text-xs font-semibold">{journal.sourceRef}</th>
              <td className="whitespace-nowrap px-4 py-2.5"><span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className={cn('size-1.5 rounded-full', TYPE_TONE[entry.type])} />
                {TYPE_LABEL[entry.type]}{entry.reversal ? ' reversal' : ''}{entry.reversed ? ' · reversed' : ''}
              </span></td>
              <td className="min-w-44 px-4 py-2.5 font-medium">{entry.counterpart}</td>
              <td className="w-full min-w-64 px-4 py-2.5">
                <div>{journal.description}</div>
                <div className="text-xs text-fg-3">{entry.moneyIn ? 'Into ' : 'From '}{entry.via}</div>
              </td>
              <td className="whitespace-nowrap px-4 py-2.5 text-right text-[var(--erp-success)]">{entry.moneyIn ? formatPKR(entry.moneyIn) : ''}</td>
              <td className="whitespace-nowrap px-4 py-2.5 text-right">{entry.moneyOut ? formatPKR(entry.moneyOut) : ''}</td>
              <td className="w-12 px-2 py-1.5">{editable && <IconAction icon={Pencil} label={`Correct entry ${journal.sourceRef}`} hint="Correct entry" onClick={() => setForm({ kind: 'cash', mode: editMode(journal), journal })} />}</td>
            </tr>;
          })}
        </tbody>
        <tfoot className="border-t border-line-strong bg-surface-2 font-semibold"><tr>
          <td colSpan={5} className="px-4 py-2.5">{rows.length} {rows.length === 1 ? 'entry' : 'entries'}</td>
          <td className="whitespace-nowrap px-4 py-2.5 text-right">{formatPKR(totalIn)}</td>
          <td className="whitespace-nowrap px-4 py-2.5 text-right">{formatPKR(totalOut)}</td>
          <td />
        </tr></tfoot>
      </table></div> : <EmptyState title={search || type || accountCode ? 'No matching entries' : 'No money recorded in these dates'}
        description={search || type || accountCode ? 'Try another type, account or search.' : 'Choose other dates, or record an expense, receipt or payment.'} />}
    </Card>

    {form?.kind === 'cash' && canManage && <CashEntryDialog mode={form.mode} journal={form.journal} close={() => setForm(null)} />}
    {form?.kind === 'customer' && canManage && <CustomerPaymentForm onClose={() => setForm(null)} />}
    {form?.kind === 'supplier' && canManage && <SupplierPaymentDialog close={() => setForm(null)} />}
    {form?.kind === 'direct' && canManage && <DirectPaymentDialog side="customer" onClose={() => setForm(null)} />}
  </div>;
}

function ActionCard({ icon: Icon, title, text, children }: { icon: typeof Wallet; title: string; text: string; children: ReactNode }) {
  return <Card className="flex flex-col gap-3 p-4">
    <div className="flex items-start gap-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-fg-2"><Icon className="size-4" aria-hidden="true" /></span>
      <div className="min-w-0"><h2 className="text-[14px] font-semibold">{title}</h2><p className="text-[12.5px] leading-5 text-fg-3">{text}</p></div>
    </div>
    <div className="mt-auto flex flex-wrap gap-2">{children}</div>
  </Card>;
}

const MODE_COPY: Record<EntryMode, { title: string; offset: string; pick: string; note: string }> = {
  expense: { title: 'Record expense', offset: 'Expense head', pick: 'Choose expense head',
    note: 'Posts the expense to Profit & Loss and reduces the selected cash or bank account.' },
  receipt: { title: 'Record other receipt', offset: 'Received from (account)', pick: 'Choose capital or loan account',
    note: 'Use for owner capital, loans or other money received. Customer payments go through “From a customer”.' },
  payment: { title: 'Record other payment', offset: 'Paid against (account)', pick: 'Choose loan, owner or other account',
    note: 'Use for loan repayments, owner drawings and similar. Supplier bills go through “To a supplier”.' },
};

function CashEntryDialog({ mode, journal, close }: { mode: EntryMode; journal?: JournalEntry; close: () => void }) {
  const { data, saveFinanceEntry } = useErp();
  const id = useId();
  const today = factoryDate();
  const kind = mode === 'receipt' ? 'receipt' : 'payment';
  const copy = MODE_COPY[mode];
  const funds = data.accounts.filter(account => cashbookKind(account));
  const offsets = cashbookOffsets(data.accounts, kind).filter(account => mode !== 'payment' ? mode === 'receipt' || account.type === 'Expense' : account.type !== 'Expense');
  const [cashCode, setCash] = useState(journal?.cashbook?.cashCode ?? funds[0]?.code ?? '');
  const [offsetCode, setOffset] = useState(journal?.cashbook?.offsetCode ?? '');
  const [date, setDate] = useState(journal?.date ?? today);
  const [memo, setMemo] = useState(journal?.cashbook?.memo ?? '');
  const [amount, setAmount] = useState(journal ? String(journal.lines.reduce((total, line) => total + line.debit, 0)) : '');
  const [error, setError] = useState('');
  const fund = funds.find(account => account.code === cashCode);
  const offset = offsets.find(account => account.code === offsetCode);
  const out = kind === 'payment';
  const projected = fund && date ? cashbookDay(data, date, [fund.code]).closing +
    (journal && journal.date <= date ? journal.lines.filter(line => line.accountCode === fund.code)
      .reduce((total, line) => total - line.debit + line.credit, 0) : 0) + (out ? -1 : 1) * (Number(amount) || 0) : undefined;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = saveFinanceEntry({ kind, cashCode, offsetCode, date, amount: Number(amount), memo, editId: journal?.id });
    if (result) setError(result.error); else close();
  }

  return <PayrollConfigDialog formId={id} title={journal ? 'Correct entry' : copy.title} subtitle={journal?.sourceRef}
    saveLabel={journal ? 'Update entry' : 'Post entry'} error={error} onClose={close} onSubmit={save}
    preview={<PayrollPreview title="Posting preview">
      <p className="text-2xl font-semibold tabular-nums">{amount ? formatPKR(Number(amount)) : '—'}</p>
      <dl className="mt-3 divide-y divide-[var(--erp-card-border)]">
        <PayrollPreviewRow label="Debit">{(out ? offset : fund)?.name ?? '—'}</PayrollPreviewRow>
        <PayrollPreviewRow label="Credit">{(out ? fund : offset)?.name ?? '—'}</PayrollPreviewRow>
        <PayrollPreviewRow label="Balance after">{projected === undefined ? '—' : formatPKR(projected)}</PayrollPreviewRow>
      </dl>
      <p className="mt-3 text-sm text-[var(--erp-chart-caption)]">{journal ? 'The original entry is reversed and this one is posted in its place.' : copy.note}</p>
    </PayrollPreview>}>
    <PayrollFormSection title={mode === 'expense' ? 'Expense details' : mode === 'receipt' ? 'Receipt details' : 'Payment details'}
      icon={out ? ArrowUpRight : ArrowDownLeft}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm font-medium">Date
          <DateField value={date} max={today} onChange={event => setDate(event.target.value)} className={inputClass} required />
        </label>
        <label className="block space-y-1 text-sm font-medium">Amount (PKR)
          <input type="number" min="0.01" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} className={inputClass} required />
        </label>
      </div>
      <div className="space-y-1 text-sm font-medium"><span>{copy.offset}</span>
        <SearchableDropdown aria-label={copy.offset} value={offsetCode} onChange={setOffset} placeholder={copy.pick}
          options={offsets.map(account => ({ value: account.code, label: account.name, detail: account.type === 'Expense' ? undefined : account.type }))} />
      </div>
      <div className="space-y-1 text-sm font-medium"><span>{out ? 'Paid from' : 'Received into'}</span>
        <SearchableDropdown aria-label={out ? 'Paid from' : 'Received into'} value={cashCode} onChange={setCash} placeholder="Choose cash or bank account"
          options={funds.map(account => ({ value: account.code, label: account.name, detail: formatPKR(account.balance) }))} />
      </div>
      <label className="block space-y-1 text-sm font-medium">Description
        <textarea value={memo} onChange={event => setMemo(event.target.value)} className={inputClass} rows={3} required
          placeholder={mode === 'expense' ? 'e.g. WAPDA bill for November' : mode === 'receipt' ? 'e.g. Capital introduced by owner' : 'e.g. Loan instalment to bank'} />
      </label>
    </PayrollFormSection>
  </PayrollConfigDialog>;
}

const METHODS: PaymentVoucher['method'][] = ['Bank Transfer', 'Cheque', 'Cash'];

export function SupplierPaymentDialog({ close }: { close: () => void }) {
  const { data, recordSupplierPayment } = useErp();
  const [direct, setDirect] = useState(false);
  const id = useId();
  const today = factoryDate();
  const [supplierId, setSupplier] = useState('');
  const [documentId, setDocument] = useState('');
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentVoucher['method']>('Bank Transfer');
  const [error, setError] = useState('');
  const documents = [
    ...data.purchaseInvoices.filter(invoice => !invoice.reversal).map(invoice => ({ id: invoice.id, supplierId: invoice.supplierId,
      number: invoice.invoiceNumber, date: invoice.date, detail: 'Bill', balance: supplierInvoiceBalance(data, invoice) })),
    ...(data.partyOpenings ?? []).filter(row => row.side === 'ap' && row.amount > 0).map(opening => ({ id: opening.id, supplierId: opening.partyId,
      number: opening.number, date: opening.date, detail: 'Opening balance', balance: openingBalanceDue(data, opening) })),
  ].filter(row => row.balance > 0);
  const suppliers = data.suppliers.filter(supplier => documents.some(row => row.supplierId === supplier.id));
  const open = documents.filter(row => row.supplierId === supplierId);
  const picked = open.find(row => row.id === documentId);
  const supplier = data.suppliers.find(row => row.id === supplierId);
  const entered = Number(amount) || 0;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!picked) { setError('Choose the bill to pay.'); return; }
    const result = recordSupplierPayment({ invoiceId: picked.id, amount: Number(amount), method, date });
    if ('error' in result) setError(result.error); else close();
  }

  if (direct) return <DirectPaymentDialog side="supplier" onBack={() => setDirect(false)} onClose={close}
    preset={{ supplierId, supplierBillId: documentId, amount }} />;

  return <PayrollConfigDialog formId={id} title="Pay a supplier" saveLabel="Post payment" error={error} onClose={close} onSubmit={save}
    preview={<PayrollPreview title="Payment preview">
      <p className="text-2xl font-semibold tabular-nums">{amount ? formatPKR(entered) : '—'}</p>
      <dl className="mt-3 divide-y divide-[var(--erp-card-border)]">
        <PayrollPreviewRow label="Supplier">{supplier?.name ?? '—'}</PayrollPreviewRow>
        <PayrollPreviewRow label="Bill">{picked?.number ?? '—'}</PayrollPreviewRow>
        <PayrollPreviewRow label="Due now">{picked ? formatPKR(picked.balance) : '—'}</PayrollPreviewRow>
        <PayrollPreviewRow label="Due after">{picked ? formatPKR(Math.max(picked.balance - entered, 0)) : '—'}</PayrollPreviewRow>
        <PayrollPreviewRow label="Paid from">{method === 'Cash' ? 'Cash in hand' : 'Bank'}</PayrollPreviewRow>
      </dl>
      <p className="mt-3 text-sm text-[var(--erp-chart-caption)]">Reduces what you owe the supplier and the cash or bank balance.</p>
    </PayrollPreview>}>
    <MoneyRoute side="supplier" direct={false} onChange={setDirect} />
    <PayrollFormSection title="Supplier and bill" icon={Receipt}>
      {!documents.length && <p className="text-sm text-fg-3">No supplier bills are waiting for payment.</p>}
      <div className="space-y-1 text-sm font-medium"><span>Supplier</span>
        <SearchableDropdown aria-label="Supplier" value={supplierId} placeholder="Choose a supplier" searchable
          onChange={value => { setSupplier(value); const first = documents.filter(row => row.supplierId === value); setDocument(first.length === 1 ? first[0].id : ''); setError(''); }}
          options={suppliers.map(row => ({ value: row.id, label: row.name,
            detail: formatPKR(documents.filter(doc => doc.supplierId === row.id).reduce((total, doc) => total + doc.balance, 0)) + ' due' }))} />
      </div>
      <div className="space-y-1 text-sm font-medium"><span>Bill</span>
        <SearchableDropdown aria-label="Bill" value={documentId} placeholder={supplierId ? 'Choose a bill' : 'Choose a supplier first'} disabled={!supplierId}
          onChange={value => { setDocument(value); setError(''); }}
          options={open.map(row => ({ value: row.id, label: row.number, detail: row.detail + ' · ' + formatPKR(row.balance) + ' due' }))} />
      </div>
    </PayrollFormSection>
    <PayrollFormSection title="Payment details" icon={Banknote}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm font-medium">Date
          <DateField value={date} min={picked?.date} max={today} onChange={event => setDate(event.target.value)} className={inputClass} required />
        </label>
        <label className="block space-y-1 text-sm font-medium">Amount (PKR)
          <input type="number" min="0.01" step="0.01" max={picked?.balance} value={amount} onChange={event => setAmount(event.target.value)} className={inputClass} required />
          {picked && <button type="button" className="text-xs font-medium text-fg-3 underline underline-offset-2 hover:text-fg"
            onClick={() => setAmount(String(picked.balance))}>Pay full {formatPKR(picked.balance)}</button>}
        </label>
      </div>
      <div className="space-y-1 text-sm font-medium"><span>Method</span>
        <SearchableDropdown aria-label="Payment method" value={method} onChange={value => setMethod(value as PaymentVoucher['method'])}
          options={METHODS.map(value => ({ value, label: value }))} />
      </div>
    </PayrollFormSection>
  </PayrollConfigDialog>;
}
