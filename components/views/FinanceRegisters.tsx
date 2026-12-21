'use client';

import { useId, useState, type FormEvent } from 'react';
import { FolderPlus, Pencil, Plus, Wallet } from '@/components/ui/icons';
import { Card, EmptyState, PageHeader, inputClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { PrimaryButton } from '@/components/ui/Glass';
import { IconAction } from '@/components/ui/IconAction';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { useErp } from '@/lib/erp-store';
import { formatPayRate } from '@/lib/employee-records';
import { ACCOUNT_TYPES, accountCategories, accountCategoryId, canManageFinance, type AccountSetup } from '@/lib/finance-registers';
import type { AccountCategory, AccountHead } from '@/lib/erp-types';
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
        <PrimaryButton type="button" onClick={() => setForm({ kind: 'account' })}>
          <Plus className="size-4" /> New account
        </PrimaryButton>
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
