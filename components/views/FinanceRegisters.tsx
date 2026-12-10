'use client';

import { useId, useState, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowUpRight, FolderPlus, Pencil, Plus, Wallet } from '@/components/ui/icons';
import { Card, EmptyState, PageHeader, inputClass, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { IconAction } from '@/components/ui/IconAction';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { useErp } from '@/lib/erp-store';
import { formatPayRate } from '@/lib/employee-records';
import { factoryDate } from '@/lib/procurement';
import { ACCOUNT_TYPES, accountCategories, accountCategoryId, canManageFinance, cashbookDay, cashbookKind,
  cashbookOffsets, type AccountSetup } from '@/lib/finance-registers';
import type { AccountCategory, AccountHead, JournalEntry } from '@/lib/erp-types';
import { PayrollConfigDialog, PayrollFormSection, PayrollPreview, PayrollPreviewRow } from './PayrollConfigDialog';

type AccountDialogState = { kind: 'category'; category?: AccountCategory } |
  { kind: 'account'; account?: AccountHead; categoryId?: string };

export function AccountsView() {
  const { data, role } = useErp();
  const [form, setForm] = useState<AccountDialogState | null>(null);
  const [query, setQuery] = useState('');
  const canManage = canManageFinance(role);
  const search = query.trim().toLowerCase();
  const groups = accountCategories(data).map(category => ({
    category, accounts: data.accounts.filter(account => accountCategoryId(account) === category.id &&
      (!search || [category.name, account.name].some(text => text.toLowerCase().includes(search))))
      .sort((a, b) => a.name.localeCompare(b.name)),
  })).filter(group => !search || group.accounts.length || group.category.name.toLowerCase().includes(search));

  return <div className="space-y-5">
    <PageHeader title="Chart of accounts" subtitle="Organize ledger accounts into categories and review their balances."
      actions={canManage && <>
        <button type="button" className={secondaryBtnClass} onClick={() => setForm({ kind: 'category' })}>
          <FolderPlus className="size-4" /> New category
        </button>
        <button type="button" className={primaryBtnClass} onClick={() => setForm({ kind: 'account' })}>
          <Plus className="size-4" /> New account
        </button>
      </>} />
    <input type="search" aria-label="Search accounts" placeholder="Search by category or account name" value={query}
      onChange={event => setQuery(event.target.value)} className={inputClass + ' sm:max-w-md'} />
    {!groups.length && <Card><EmptyState title="No matching accounts" description="Try a different category or account name." /></Card>}
    {groups.map(({ category, accounts }) => <Card key={category.id} className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--erp-card-border)] bg-[var(--field-surface-muted)] px-5 py-3">
        <div><h2 className="font-semibold">{category.name}</h2>
          <p className="text-xs text-[var(--erp-chart-caption)]">{category.type} · {accounts.length} {accounts.length === 1 ? 'account' : 'accounts'}</p></div>
        {canManage && <div className="flex items-center gap-2">
          <button type="button" className={secondaryBtnClass} onClick={() => setForm({ kind: 'account', categoryId: category.id })}
            aria-label={`Add account to ${category.name}`}><Plus className="size-4" /> Add account</button>
          {!category.id.startsWith('type-') && <IconAction icon={Pencil} label={`Edit category ${category.name}`}
            hint="Edit category" className="hover:bg-[var(--accent-soft)]" onClick={() => setForm({ kind: 'category', category })} />}
        </div>}
      </div>
      {accounts.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="text-xs text-[var(--erp-chart-caption)]"><tr>
          <th scope="col" className="px-5 py-2 font-medium">Account</th>
          <th scope="col" className="px-5 py-2 text-right font-medium">Balance</th>
          {canManage && <th scope="col" className="px-5 py-2 text-right font-medium">Actions</th>}
        </tr></thead>
        <tbody className="divide-y divide-[var(--erp-card-border)] border-t border-[var(--erp-card-border)]">
          {accounts.map(account => <tr key={account.code}>
            <th scope="row" className="px-5 py-3 font-medium">{account.name}</th>
            <td className="whitespace-nowrap px-5 py-3 text-right font-medium tabular-nums">{formatPayRate(account.balance)}</td>
            {canManage && <td className="px-5 py-3"><div className="flex justify-end">
              <IconAction icon={Pencil} label={`Edit account ${account.name}`} hint="Edit account"
                className="hover:bg-[var(--accent-soft)]" onClick={() => setForm({ kind: 'account', account })} />
            </div></td>}
          </tr>)}
        </tbody>
      </table></div> : <p className="p-5 text-sm text-[var(--erp-chart-caption)]">{search ? 'No matching accounts in this category.' : 'No accounts in this category yet.'}</p>}
    </Card>)}
    {form && canManage && <AccountDialog form={form} close={() => setForm(null)} />}
  </div>;
}

function AccountDialog({ form, close }: { form: AccountDialogState; close: () => void }) {
  const { data, saveFinanceEntry } = useErp();
  const id = useId();
  const account = form.kind === 'account' ? form.account : undefined;
  const group = form.kind === 'category' ? form.category : undefined;
  const groups = accountCategories(data);
  const [name, setName] = useState(account?.name ?? group?.name ?? '');
  const [type, setType] = useState<AccountHead['type'] | ''>(group?.type ?? '');
  const [categoryId, setCategory] = useState(account ? accountCategoryId(account) : form.kind === 'account' ? form.categoryId ?? '' : '');
  const [liquidity, setLiquidity] = useState('');
  const [error, setError] = useState('');
  const category = groups.find(entry => entry.id === categoryId);
  const isCategory = form.kind === 'category';
  const title = (account || group ? 'Edit ' : 'New ') + (isCategory ? 'category' : 'account');

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isCategory && !type) { setError('Choose an account type.'); return; }
    const input: AccountSetup = isCategory ? { kind: 'category', name, type: type as AccountHead['type'], editId: group?.id }
      : { kind: 'account', name, categoryId, editCode: account?.code, liquidity: category?.type === 'Asset' && liquidity ? liquidity as 'cash' | 'bank' : undefined };
    const result = saveFinanceEntry(input);
    if (result) setError(result.error); else close();
  }

  return <PayrollConfigDialog formId={id} title={title} saveLabel={isCategory ? 'Save category' : 'Save account'}
    error={error} onClose={close} onSubmit={save}
    preview={<PayrollPreview title={isCategory ? 'Category preview' : 'Account preview'}>
      <p className="break-words text-lg font-semibold">{name.trim() || (isCategory ? 'Category name' : 'Account name')}</p>
      <dl className="mt-3 divide-y divide-[var(--erp-card-border)]">
        <PayrollPreviewRow label="Accounting type">{isCategory ? type || '—' : category?.type ?? '—'}</PayrollPreviewRow>
        {!isCategory && <><PayrollPreviewRow label="Category">{category?.name ?? '—'}</PayrollPreviewRow>
          <PayrollPreviewRow label="Ledger balance">{formatPayRate(account?.balance ?? 0)}</PayrollPreviewRow></>}
      </dl>
      <p className="mt-3 text-sm text-[var(--erp-chart-caption)]">{isCategory
        ? 'Accounts added to this category use its accounting type.'
        : (account ? 'The account keeps its balance and linked postings.' : 'The account starts at zero and updates with journal postings.')}</p>
    </PayrollPreview>}>
    <PayrollFormSection title={isCategory ? 'Category details' : 'Account details'} icon={isCategory ? FolderPlus : Wallet}>
      <label className="block space-y-1 text-sm font-medium">{isCategory ? 'Category name' : 'Account name'}
        <input value={name} onChange={event => setName(event.target.value)} className={inputClass} maxLength={100} required />
      </label>
      {isCategory ? <SearchableDropdown aria-label="Account type" options={ACCOUNT_TYPES.map(label => ({ value: label, label }))}
        placeholder="Choose account type" value={type} disabled={Boolean(group)} onChange={value => setType(value as AccountHead['type'])} />
        : <>
          <SearchableDropdown aria-label="Account category" value={categoryId} placeholder="Choose account category"
            options={groups.filter(entry => !account || account.type === entry.type).map(entry => ({ value: entry.id, label: entry.name, detail: entry.type }))}
            onChange={value => { setCategory(value); setLiquidity(''); }} />
          {!account && category?.type === 'Asset' && <SearchableDropdown aria-label="Cashbook account type" value={liquidity}
            onChange={setLiquidity} options={[{ value: '', label: 'Regular asset account' }, { value: 'cash', label: 'Cash account' }, { value: 'bank', label: 'Bank account' }]} />}
        </>}
    </PayrollFormSection>
  </PayrollConfigDialog>;
}

export function CashbookView() {
  const { data, role } = useErp();
  const today = factoryDate();
  const [date, setDate] = useState(today);
  const [accountCode, setAccount] = useState('');
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<{ kind: 'receipt' | 'payment'; journal?: JournalEntry } | null>(null);
  const canManage = canManageFinance(role);
  const funds = data.accounts.filter(account => cashbookKind(account));
  const day = cashbookDay(data, date, accountCode ? [accountCode] : funds.map(account => account.code));
  const search = query.trim().toLowerCase();
  const rows = day.rows.filter(({ journal, accounts }) => [journal.sourceRef, journal.description, accounts]
    .some(field => field.toLowerCase().includes(search)));

  return <div className="space-y-5">
    <PageHeader title="Cashbook" subtitle="Review daily cash and bank movements and record operating expenses."
      actions={canManage && <>
        <button type="button" className={secondaryBtnClass} onClick={() => setForm({ kind: 'receipt' })}><ArrowDownLeft className="size-4" /> Record funding receipt</button>
        <button type="button" className={primaryBtnClass} onClick={() => setForm({ kind: 'payment' })}><Plus className="size-4" /> Record expense</button>
      </>} />
    <Card className="flex flex-wrap items-end gap-3 p-4">
      <label className="space-y-1 text-sm font-medium">Ledger date
        <input type="date" className={inputClass} value={date} max={today}
          onChange={event => { if (event.target.value && event.target.value <= today) setDate(event.target.value); }} />
      </label>
      <button type="button" className={secondaryBtnClass} onClick={() => setDate(today)}>Today</button>
      <SearchableDropdown className="w-full sm:w-64" aria-label="Cash or bank account" value={accountCode} onChange={setAccount}
        options={[{ value: '', label: 'All cash and bank accounts' }, ...funds.map(account => ({ value: account.code, label: account.name }))]} />
      <input type="search" aria-label="Search cashbook entries" placeholder="Search reference or description" value={query}
        onChange={event => setQuery(event.target.value)} className={inputClass + ' sm:ml-auto sm:max-w-xs'} />
    </Card>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {([
        ['Opening balance', day.opening, ''], ['Received', day.received, 'text-[var(--erp-success)]'],
        ['Paid', day.paid, 'text-[var(--erp-danger)]'], ['Closing balance', day.closing, ''],
      ] as const).map(([label, amount, color]) => <Card key={label} className="p-4">
        <h2 className="text-sm text-[var(--erp-chart-caption)]">{label}</h2>
        <p className={'mt-1 text-lg font-semibold tabular-nums ' + color}>{formatPayRate(amount)}</p>
      </Card>)}
    </div>
    <Card className="overflow-hidden">
      {rows.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="bg-[var(--field-surface-muted)] text-[var(--erp-chart-caption)]"><tr>
          {['Reference', 'Description', 'Cash or bank account', 'Received', 'Paid', 'Actions'].map(label =>
            <th key={label} scope="col" className="whitespace-nowrap px-4 py-3 font-medium">{label}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-[var(--erp-card-border)]">
          {rows.map(({ journal, accounts, received, paid }) => <tr key={journal.id}>
            <th scope="row" className="whitespace-nowrap px-4 py-3 font-medium">{journal.sourceRef}</th>
            <td className="px-4 py-3">{journal.description}</td><td className="px-4 py-3">{accounts}</td>
            <td className="whitespace-nowrap px-4 py-3 tabular-nums">{received ? formatPayRate(received) : '—'}</td>
            <td className="whitespace-nowrap px-4 py-3 tabular-nums">{paid ? formatPayRate(paid) : '—'}</td>
            <td className="px-4 py-3">{canManage && journal.cashbook && !data.journalEntries.some(entry => entry.reversesEntryId === journal.id) && <div className="flex justify-end">
              <IconAction icon={Pencil} label={`Edit entry ${journal.sourceRef}`} hint="Edit cashbook entry" className="hover:bg-[var(--accent-soft)]"
                onClick={() => setForm({ kind: journal.cashbook!.kind, journal })} />
            </div>}</td>
          </tr>)}
        </tbody>
      </table></div> : <EmptyState title={search ? 'No matching entries' : 'No cashbook entries for this date'}
        description={search ? 'Try another reference or description.' : 'The opening balance carries forward to the closing balance.'} />}
    </Card>
    {form && canManage && <CashbookDialog kind={form.kind} journal={form.journal} initialDate={date}
      initialAccount={accountCode} close={() => setForm(null)} />}
  </div>;
}

function CashbookDialog({ kind, journal, initialDate, initialAccount, close }: {
  kind: 'receipt' | 'payment'; journal?: JournalEntry; initialDate: string; initialAccount: string; close: () => void;
}) {
  const { data, saveFinanceEntry } = useErp();
  const id = useId();
  const funds = data.accounts.filter(account => cashbookKind(account));
  const offsets = cashbookOffsets(data.accounts, kind);
  const [cashCode, setCash] = useState(journal?.cashbook?.cashCode ?? (initialAccount || funds[0]?.code || ''));
  const [offsetCode, setOffset] = useState(journal?.cashbook?.offsetCode ?? '');
  const [date, setDate] = useState(journal?.date ?? initialDate);
  const [memo, setMemo] = useState(journal?.cashbook?.memo ?? '');
  const [amount, setAmount] = useState(journal ? String(journal.lines.reduce((sum, line) => sum + line.debit, 0)) : '');
  const [error, setError] = useState('');
  const fund = funds.find(account => account.code === cashCode);
  const offset = offsets.find(account => account.code === offsetCode);
  const payment = kind === 'payment';
  const projected = fund && date ? cashbookDay(data, date, [fund.code]).closing +
    (journal && journal.date <= date ? journal.lines.filter(line => line.accountCode === fund.code)
      .reduce((sum, line) => sum - line.debit + line.credit, 0) : 0) + (payment ? -1 : 1) * (Number(amount) || 0) : undefined;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = saveFinanceEntry({ kind, cashCode, offsetCode, date, amount: Number(amount), memo, editId: journal?.id });
    if (result) setError(result.error); else close();
  }

  return <PayrollConfigDialog formId={id} title={journal ? 'Correct cashbook entry' : payment ? 'Record expense' : 'Record funding receipt'}
    subtitle={journal?.sourceRef} saveLabel={journal ? 'Update entry' : 'Post entry'} error={error} onClose={close} onSubmit={save}
    preview={<PayrollPreview title="Posting preview">
      <p className="text-2xl font-semibold tabular-nums">{amount ? formatPayRate(Number(amount)) : '—'}</p>
      <dl className="mt-3 divide-y divide-[var(--erp-card-border)]">
        <PayrollPreviewRow label="Debit">{(payment ? offset : fund)?.name ?? '—'}</PayrollPreviewRow>
        <PayrollPreviewRow label="Credit">{(payment ? fund : offset)?.name ?? '—'}</PayrollPreviewRow>
        <PayrollPreviewRow label="Projected closing">{projected === undefined ? '—' : formatPayRate(projected)}</PayrollPreviewRow>
      </dl>
      <p className="mt-3 text-sm text-[var(--erp-chart-caption)]">{payment
        ? 'Posts the expense to Profit & Loss and adjusts the selected cash or bank account.'
        : 'Use for capital or funding receipts. Record customer collections in Customer Payments.'}</p>
    </PayrollPreview>}>
    <PayrollFormSection title={payment ? 'Expense details' : 'Receipt details'} icon={payment ? ArrowUpRight : ArrowDownLeft}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm font-medium">Date
          <input type="date" value={date} max={factoryDate()} onChange={event => setDate(event.target.value)} className={inputClass} required />
        </label>
        <label className="block space-y-1 text-sm font-medium">Amount (PKR)
          <input type="number" min="0.01" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} className={inputClass} required />
        </label>
      </div>
      <SearchableDropdown aria-label="Cash or bank account" value={cashCode} onChange={setCash} placeholder="Choose cash or bank account"
        options={funds.map(account => ({ value: account.code, label: account.name }))} />
      <SearchableDropdown aria-label={payment ? 'Expense account' : 'Funding account'} value={offsetCode} onChange={setOffset}
        placeholder={payment ? 'Choose expense account' : 'Choose funding account'}
        options={offsets.map(account => ({ value: account.code, label: account.name }))} />
      <label className="block space-y-1 text-sm font-medium">Description
        <textarea value={memo} onChange={event => setMemo(event.target.value)} className={inputClass} rows={3} required />
      </label>
    </PayrollFormSection>
  </PayrollConfigDialog>;
}
