'use client';

import { useState } from 'react';
import { Card, EmptyState, PageHeader, RegisterSearch, RegisterToolbar, StatusLabel } from '@/components/ui/Primitives';
import { useErp } from '@/lib/erp-store';
import { formatPKR, getRolePermissions } from '@/lib/erp-engine';
import { IconAction } from '@/components/ui/IconAction';
import { FileText } from '@/components/ui/icons';
import { factoryDate } from '@/lib/procurement';
import { agedBalances, partyActivity } from '@/lib/party-ledger';
import { CUSTOMER_TYPES, partyOpening, type PartyKind } from '@/lib/party-master';
import type { Dealer, Supplier } from '@/lib/erp-types';
import { AddPartyButton, EditPartyButton, PartyFormDialog, canManageParties } from './AddPartyButton';
import { SecondaryButton } from '@/components/ui/Glass';

const th = 'whitespace-nowrap px-4 py-3 font-medium';
const td = 'px-4 py-3 align-middle';

/** Master data register for customers or suppliers. Each row carries its own Edit action. */
export function PartyRegister({ kind }: { kind: PartyKind }) {
  const { data, route, navigate, role } = useErp();
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState('');
  const customer = kind === 'customer';
  const side = customer ? 'ar' : 'ap';
  const all: (Dealer | Supplier)[] = customer ? data.dealers : data.suppliers;
  const term = query.trim().toLowerCase();
  const rows = all.filter(party => (!route.selectedId || party.id === route.selectedId)
    && (!term || [party.code, party.name, party.city, party.phone, party.ntn, party.cnic].some(value => value?.toLowerCase().includes(term))));
  const activity = partyActivity(data, side);
  const today = factoryDate();
  const canEdit = canManageParties(role);
  const canLedger = getRolePermissions(role).canViewAccountsCogs;
  const actions = canEdit || canLedger;
  const noun = customer ? 'customer' : 'supplier';

  return <div className="space-y-4">
    <PageHeader title={customer ? 'Customers' : 'Suppliers'}
      subtitle={customer ? 'Dealers and customers with their codes, credit terms, opening balances and what they owe.'
        : 'Suppliers with their codes, payment terms, bank details, opening balances and what we owe them.'}
      actions={<AddPartyButton kind={kind} />} />
    <RegisterToolbar label={noun + ' filters'}>
      <RegisterSearch label={'Search ' + noun + 's'} placeholder="Search by name, code, city, phone, NTN or CNIC" value={query} onChange={setQuery} />
      <p className="text-xs text-fg-3">{rows.length} of {all.length} {noun}s</p>
      {route.selectedId && <SecondaryButton type="button" onClick={() => navigate('master_data', customer ? 'customers_dealers' : 'suppliers')}>Show all {noun}s</SecondaryButton>}
    </RegisterToolbar>
    <Card className="overflow-hidden">
      {rows.length ? <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-line bg-surface-2 text-[11.5px] text-fg-3">
            <tr>
              <th scope="col" className={th}>Code</th>
              <th scope="col" className={th}>{customer ? 'Customer' : 'Supplier'}</th>
              <th scope="col" className={th}>{customer ? 'Type' : 'Materials'}</th>
              {customer && <th scope="col" className={th + ' text-right'}>Credit limit</th>}
              <th scope="col" className={th + ' text-right'}>Terms</th>
              <th scope="col" className={th + ' text-right'}>Opening</th>
              <th scope="col" className={th + ' text-right'}>{customer ? 'Balance due' : 'We owe'}</th>
              {customer && <th scope="col" className={th + ' text-right'}>Overdue</th>}
              <th scope="col" className={th}>Status</th>
              {actions && <th scope="col" className={th + ' relative w-20 text-right'}><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map(party => {
              const dealer = customer ? party as Dealer : undefined;
              const aging = dealer ? agedBalances(data.salesInvoices.filter(invoice => invoice.dealerId === dealer.id && invoice.status === 'posted'), activity.get(dealer.id) ?? [], today) : undefined;
              const overdue = aging ? aging.upTo30 + aging.over30 : 0;
              const opening = partyOpening(data, side, party.id);
              const balance = aging ? aging.total : (party as Supplier).payableBalance;
              return <tr key={party.id} className="transition-colors hover:bg-surface-2/60">
                <td className={td + ' whitespace-nowrap font-mono text-xs font-semibold'}>{party.code}</td>
                <td className={td + ' min-w-48'}>
                  <div className="font-medium text-fg">{party.name}</div>
                  <div className="text-[11.5px] text-fg-4">{[party.city, party.phone].filter(Boolean).join(' · ')}</div>
                </td>
                <td className={td + ' min-w-36 text-xs text-fg-2'}>{dealer ? CUSTOMER_TYPES[dealer.customerType ?? 'dealer'] : (party as Supplier).specialty || '—'}</td>
                {dealer && <td className={td + ' whitespace-nowrap text-right text-xs tabular-nums'}>{formatPKR(dealer.creditLimit)}</td>}
                <td className={td + ' whitespace-nowrap text-right text-xs tabular-nums'}>{party.paymentTermsDays != null ? party.paymentTermsDays + ' days' : '—'}</td>
                <td className={td + ' whitespace-nowrap text-right text-xs tabular-nums'}>
                  {opening ? <span title={opening.number}>{opening.amount < 0 ? 'Adv. ' : ''}{formatPKR(Math.abs(opening.amount))}</span> : <span className="text-fg-4">—</span>}
                </td>
                <td className={td + ' whitespace-nowrap text-right text-xs font-semibold tabular-nums'}>{formatPKR(balance)}</td>
                {dealer && <td className={td + ' whitespace-nowrap text-right text-xs tabular-nums'}>
                  {overdue > 0 ? <span className="font-semibold text-[var(--erp-danger)]">{formatPKR(overdue)}</span> : <span className="text-[var(--erp-success)]">Current</span>}
                </td>}
                <td className={td}><StatusLabel status={party.status ?? 'active'} /></td>
                {actions && <td className={td + ' whitespace-nowrap text-right'}>
                  {canLedger && <IconAction icon={FileText} label={'Ledger of ' + party.name} hint="Ledger"
                    onClick={() => navigate('reports', 'party_reports', { selectedId: 'party_ledger', filter: kind + ':' + party.id })} />}
                  {canEdit && <EditPartyButton party={party} onEdit={() => setEditingId(party.id)} />}
                </td>}
              </tr>;
            })}
          </tbody>
        </table>
      </div> : <EmptyState title={'No ' + noun + 's found'} description={term ? 'Try another name, code or city.' : 'Add your first ' + noun + ' to see it here.'} />}
    </Card>
    {editingId && all.some(party => party.id === editingId) && <PartyFormDialog kind={kind} party={all.find(party => party.id === editingId)} onClose={() => setEditingId('')} />}
  </div>;
}
