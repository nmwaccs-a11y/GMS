'use client';


import { useState, type ComponentProps, type ReactNode } from 'react';
import { IconAction } from '@/components/ui/IconAction';
import { ClipboardList, FileText, Pencil, Plus, Printer, RotateCcw, Trash2, Truck } from '@/components/ui/icons';
import { Card, EmptyState, Modal, PageHeader, PageTabs, RegisterSearch, RegisterToolbar, StatusLabel, inputClass, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { OrderCard, orderGridClass } from '@/components/ui/OrderCard';
import { ProcurementDate } from './ProcurementControls';
import { ReversePostingButton } from './ReversePostingButton';
import { SalesEntryForm, type SalesFormState } from './SalesEntryForm';
import { PurchasePrintPreview } from './PurchasePrintPreview';
import { DispatchNotesModal } from './DispatchNotesModal';
import { useErp } from '@/lib/erp-store';
import { DEFAULT_FACTORY_DETAILS } from '@/lib/erp-seed';
import { formatQty, getRolePermissions } from '@/lib/erp-engine';
import { factoryDate, shiftDate } from '@/lib/procurement';
import { customerDispatches, dispatchDate, invoiceBalance, invoiceOrderReferences, orderInvoiced, returnAmounts, salesAmount, salesOrderLines } from '@/lib/sales';
import { purchaseMoney as money, type PurchaseDocument } from '@/lib/print-purchase';
import { salesInvoiceDocument, salesOrderDocument, salesReturnDocument } from '@/lib/print-sales';
import { cn } from '@/lib/utils';
import type { SalesInvoice } from '@/lib/erp-types';
import { groupReturnNotes } from '@/lib/return-notes';

const tabs = [
  { id: 'sales_orders', label: 'Sales orders', description: 'Record customer orders and track the products still to invoice.' },
  { id: 'sales_invoices', label: 'Sales invoices', description: 'Post invoices and review balances, costs, and dispatch status.' },
  { id: 'sales_returns', label: 'Sales returns', description: 'Review returned products and the linked customer credit notes.' },
  { id: 'finished_goods_to_customers', label: 'Products sent to customers', description: 'Review products dispatched and returned by customer and date.' },
] as const;

type SalesTab = (typeof tabs)[number]['id'];
type TableRow = { id: string; cells: ReactNode[] };

const invoiceActionColors = {
  edit: 'text-indigo-700 hover:text-indigo-900 dark:text-indigo-300 dark:hover:text-indigo-100',
  print: 'text-teal-800 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-950',
  dispatch: 'text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950',
  return: 'text-amber-800 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950',
  delete: 'text-[var(--erp-danger)] hover:bg-[var(--erp-danger-soft)]',
};

function InvoiceAction({ action, ...props }: Omit<ComponentProps<typeof IconAction>, 'className'> & { action: keyof typeof invoiceActionColors }) {
  return <IconAction {...props} className={invoiceActionColors[action]}
    iconClassName={action === 'edit' ? 'motion-safe:transition-transform motion-safe:duration-150 motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:scale-110' : undefined} />;
}

function SalesTable({ headers, rows, empty }: { headers: string[]; rows: TableRow[]; empty: string }) {
  return <Card className="overflow-hidden">
      {rows.length ? <div className="overflow-x-auto">
        <table className="w-full text-left tabular-nums">
          <thead className="border-b border-line bg-surface-2 text-fg-3 dark:border-line dark:bg-surface dark:text-fg-3">
            <tr>{headers.map(header => <th key={header} scope="col" className="whitespace-nowrap px-4 py-3 font-medium">{header}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line dark:divide-line">
            {rows.map(row => <tr key={row.id}>{row.cells.map((cell, index) => <td key={headers[index]} className="px-4 py-3 align-middle">{cell}</td>)}</tr>)}
          </tbody>
        </table>
      </div> : <EmptyState title={empty} description="New records appear here after posting. Clear any filters to see more results." />}
    </Card>;
}

export function SalesWorkspace() {
  const { data, navigate, route, role, saveSale } = useErp();
  const today = factoryDate();
  const monthStart = today.slice(0, 7) + '-01';
  const [form, setForm] = useState<SalesFormState | null>(null);
  const [preview, setPreview] = useState<PurchaseDocument | null>(null);
  const [dispatchNoteId, setDispatchNoteId] = useState<string | null>(null);
  const [draftToDelete, setDraftToDelete] = useState<SalesInvoice | null>(null);
  const [voidInvoice, setVoidInvoice] = useState<SalesInvoice | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [invoiceFilter, setInvoiceFilter] = useState('all');
  const [searches, setSearches] = useState<Partial<Record<SalesTab, string>>>({});
  const [range, setRange] = useState({ from: monthStart, to: today });
  const tab = tabs.find(entry => entry.id === route.subpage)?.id ?? 'sales_orders';
  const search = searches[tab] ?? '';
  const query = search.trim().toLowerCase();
  const matches = (...values: (string | undefined)[]) => values.join(' ').toLowerCase().includes(query);
  const items = new Map(data.items.map(item => [item.id, item]));
  const dealers = new Map(data.dealers.map(dealer => [dealer.id, dealer]));
  const invoices = new Map(data.salesInvoices.map(invoice => [invoice.id, invoice]));
  const customer = (id: string) => dealers.get(id)?.name ?? '—';
  const orders = (data.salesOrders ?? []).map(order => {
    const lines = salesOrderLines(order);
    return { order, lines, quantity: lines.reduce((sum, line) => sum + line.quantity, 0), invoiced: orderInvoiced(data, order) };
  });
  const posted = data.salesInvoices.filter(invoice => invoice.status === 'posted');
  const openInvoices = posted.filter(invoice => invoiceBalance(data, invoice) > 0).length;
  const monthlyFans = customerDispatches(data, monthStart, today).reduce((sum, entry) => sum + entry.sent, 0);
  const canViewCost = getRolePermissions(role).canViewAccountsCogs;
  const link = (next: SalesTab) => navigate('sales', next);

  let content: ReactNode;
  if (tab === 'sales_orders') {
    const matching = orders.filter(({ order, lines }) => matches(order.number, customer(order.dealerId), order.date, order.deliveryDate, ...lines.map(line => items.get(line.itemId)?.name)));
    content = <section className="space-y-3">
      <h2 className="text-base font-semibold">Customer orders <span className="ml-1 text-sm font-normal text-fg-3 dark:text-fg-3">({matching.length})</span></h2>
      {matching.length ? <div className={orderGridClass}>
      {matching.map(({ order, lines, quantity, invoiced }) => {
        const remaining = quantity - invoiced;
        const percent = remaining > 0 ? Math.min(99, Math.round(invoiced / quantity * 100)) : 100;
        return <OrderCard key={order.id} reference={order.number} party={customer(order.dealerId)}
          status={{ status: remaining <= 0 ? 'posted' : invoiced ? 'pending_approval' : 'open',
            label: remaining <= 0 ? 'Fully invoiced' : invoiced ? 'Partially invoiced' : 'Awaiting invoice' }}
          dates={<><span>Ordered {order.date}</span>{order.deliveryDate && <span>Expected {order.deliveryDate}</span>}</>}
          lines={lines.map(line => ({ id: line.itemId, name: items.get(line.itemId)?.name ?? line.itemId, quantity: formatQty(line.quantity) + ' units' }))}
          progress={{ label: 'Invoiced', accessibleLabel: order.number + ' invoiced', value: invoiced, max: quantity, percent,
            detail: formatQty(invoiced) + ' units invoiced · ' + formatQty(remaining) + ' still to invoice' }}
          total={money(lines.reduce((sum, line) => sum + salesAmount(line.quantity * line.unitPrice), 0))}
          actions={<>
              <InvoiceAction icon={Printer} action="print" label={'Print ' + order.number} hint="Print sales order" onClick={() => setPreview(salesOrderDocument(data, order))} />
              <InvoiceAction icon={Pencil} action="edit" label={'Edit ' + order.number} hint="Edit sales order" onClick={() => setForm({ kind: 'order', editOrder: order })} />
              {remaining > 0 && <button type="button" className={secondaryBtnClass} onClick={() => setForm({ kind: 'invoice', order })}>Create invoice</button>}
          </>} />;
      })}
      </div> : <Card><EmptyState title={query ? 'No matching sales orders' : 'No sales orders yet'} description={query ? 'Try a different search.' : 'Create a sales order to record what a customer requested.'} /></Card>}
    </section>;
  } else if (tab === 'sales_invoices') {
    const matchingInvoices = data.salesInvoices.filter(invoice => {
      return (invoiceFilter === 'all' || invoice.status === invoiceFilter)
        && matches(invoice.invoiceNumber, customer(invoice.dealerId), invoice.date, ...invoiceOrderReferences(data, invoice), ...invoice.lines.map(line => items.get(line.itemId)?.name));
    });
    content = <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Invoice register <span className="ml-1 text-sm font-normal text-fg-3 dark:text-fg-3">({matchingInvoices.length})</span></h2>
        <PageTabs label="Invoice status filter" active={invoiceFilter} onChange={setInvoiceFilter}
          tabs={[{ id: 'all', label: 'All invoices' }, { id: 'draft', label: 'Drafts' }, { id: 'posted', label: 'Posted' }]} />
      </div>
      <SalesTable headers={['Invoice number', 'Customer', 'Sales order', 'Invoice total', ...(canViewCost ? ['Cost of goods sold'] : []), 'Balance', 'Status', 'Actions']}
      empty="No matching sales invoices" rows={matchingInvoices.map(invoice => {
        const order = orders.find(entry => entry.order.id === invoice.salesOrderId)?.order;
        const due = invoiceBalance(data, invoice);
        const canReturn = dispatchDate(data, invoice) && invoice.lines.some((line, index) => items.get(line.itemId)?.role === 'finished_good' && returnAmounts(data, invoice, index, 0).remaining > 0);
        return { id: invoice.id, cells: [
          <div key="ref"><strong>{invoice.invoiceNumber}</strong><div className="text-xs text-fg-3 dark:text-fg-3">{invoice.date}</div></div>,
          customer(invoice.dealerId), invoiceOrderReferences(data, invoice).join(', ') || 'Direct invoice', <div key="total">{money(invoice.totalAmount)}{data.salesPriceNotes?.filter(note => note.invoiceId === invoice.id).map(note =>
            <div key={note.id} className="text-xs">{note.number} · {money(note.amount)} · {note.reason}</div>)}</div>,
          ...(canViewCost ? [invoice.status === 'draft' ? '—' : money(invoice.totalCogs)] : []),
          invoice.status === 'draft' ? '—' : due < 0 ? money(-due) + ' customer credit' : money(due),
          <StatusLabel key="status" status={invoice.status === 'draft' ? 'draft' : invoice.dispatchStatus} label={invoice.voidedDate ? 'Reversed' : undefined} />,
          <div key="actions" className="flex items-center gap-0.5" role="group" aria-label={'Actions for ' + invoice.invoiceNumber}>
            {!invoice.voidedDate && <InvoiceAction icon={Pencil} action="edit" label={'Edit ' + invoice.invoiceNumber} hint="Edit sales invoice"
              onClick={() => setForm(invoice.status === 'draft' ? { kind: 'invoice', draft: invoice, order } : { kind: 'invoice', posted: invoice, order })} />}
            {invoice.status === 'draft' ? <>
              <InvoiceAction icon={Trash2} action="delete" label="Delete draft" hint="Delete invoice draft" onClick={() => { setDeleteError(''); setDraftToDelete(invoice); }} />
            </> : <>
              <InvoiceAction icon={Printer} action="print" label="Print invoice" hint="Open invoice print preview" onClick={() => setPreview(salesInvoiceDocument(data, invoice))} />
              {!invoice.voidedDate && !dispatchDate(data, invoice) && canViewCost &&
                <InvoiceAction icon={RotateCcw} action="return" label="Reverse unshipped invoice" hint="Reverse unshipped invoice" onClick={() => {
                  setDeleteError(''); setVoidReason(''); setVoidInvoice(invoice);
                }} />}
              <InvoiceAction icon={Truck} action="dispatch" label="Dispatch note" hint="Dispatch note and duplicates" onClick={() => setDispatchNoteId(invoice.id)} />
              {canReturn && <InvoiceAction icon={RotateCcw} action="return" label="Return products" hint="Record a sales return" onClick={() => setForm({ kind: 'return', invoiceId: invoice.id })} />}
            </>}
          </div>,
        ] };
      })} />
    </section>;
  } else if (tab === 'sales_returns') {
    content = <section className="space-y-3"><h2 className="text-base font-semibold">Return register</h2>
      <SalesTable headers={['Return number', 'Original invoice', 'Customer', 'Product', 'Units returned', 'Customer credit', 'Reason', 'Actions']}
      empty="No matching sales returns" rows={groupReturnNotes(data.salesReturns ?? []).flatMap(note => {
        const rows = note.flatMap(entry => {
          const invoice = entry.invoiceId ? invoices.get(entry.invoiceId) : undefined;
          const itemId = entry.manual?.itemId ?? invoice?.lines[entry.lineIndex ?? -1]?.itemId;
          return invoice || entry.manual ? [{ entry, invoice, name: items.get(itemId ?? '')?.name ?? '—' }] : [];
        });
        if (!rows.length) return [];
        const { entry, invoice } = rows[0];
        const dealer = customer(entry.manual?.partyId ?? invoice?.dealerId ?? '');
        const references = [...new Set(rows.map(row => row.entry.manual?.reference ?? row.invoice?.invoiceNumber))].join(', ');
        const models = rows.map(row => row.name).join(', ');
        const reasons = rows.map(row => row.entry.reason).join(' · ');
        if (!matches(entry.number, references, dealer, models, reasons, entry.date)) return [];
        return [{ id: entry.number, cells: [
          <div key="ref"><strong>{entry.number}</strong><div className="text-xs text-fg-3 dark:text-fg-3">{entry.date}</div></div>,
          references, dealer, models, formatQty(rows.reduce((sum, row) => sum + row.entry.quantity, 0)),
          money(rows.reduce((sum, row) => sum + row.entry.credit, 0)), reasons,
          <div key="actions" className="flex items-center gap-0.5">
            <InvoiceAction icon={Printer} action="print" label={'Print ' + entry.number} hint="Print sales return" onClick={() => setPreview(salesReturnDocument(data, rows))} />
            <InvoiceAction icon={Pencil} action="edit" label={'Edit ' + entry.number} hint="Edit sales return notes" onClick={() => setForm({ kind: 'return', edit: rows.map(row => row.entry) })} />
            {entry.reversal ? <span>{entry.reversal.number}</span> : <ReversePostingButton kind="sales_return" reference={entry.number} />}
          </div>,
        ] }];
      })} /></section>;
  } else {
    const validDates = Boolean(range.from && range.to && range.from <= range.to);
    const history = validDates ? customerDispatches(data, range.from, range.to)
      .filter(entry => matches(customer(entry.customerId), dealers.get(entry.customerId)?.city)) : [];
    const net = history.reduce((sum, entry) => sum + entry.sent - entry.returned, 0);
    content = <div className="space-y-3">
      <Card className="space-y-4 p-4">
        <div>
          <h2 className="font-semibold">Finished products sent to customers</h2>
          <p className="text-sm text-fg-3 dark:text-fg-3">Dispatches and returns are counted on the dates they happened.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={secondaryBtnClass} onClick={() => setRange({ from: monthStart, to: today })}>This month</button>
          <button type="button" className={secondaryBtnClass} onClick={() => {
            const lastDay = shiftDate(monthStart, -1);
            setRange({ from: lastDay.slice(0, 7) + '-01', to: lastDay });
          }}>Last month</button>
          <button type="button" className={secondaryBtnClass} onClick={() => setRange({ from: shiftDate(today, -6), to: today })}>Last 7 days</button>
        </div>
        <div className="grid max-w-md grid-cols-2 gap-3">
          <label className="space-y-1"><span>From</span><ProcurementDate value={range.from} onChange={event => setRange({ ...range, from: event.target.value })} /></label>
          <label className="space-y-1"><span>To</span><ProcurementDate value={range.to} onChange={event => setRange({ ...range, to: event.target.value })} /></label>
        </div>
        {validDates ? <dl className="grid grid-cols-2 gap-3 border-t border-line pt-3 text-sm sm:grid-cols-4 dark:border-line">
          {[
            ['Customers served', history.filter(entry => entry.sent > 0).length], ['Units dispatched', history.reduce((sum, entry) => sum + entry.sent, 0)],
            ['Net units returned', history.reduce((sum, entry) => sum + entry.returned, 0)], ['Net units sent', net],
          ].map(([label, value]) => <div key={label}><dt className="text-fg-3 dark:text-fg-3">{label}</dt><dd className="text-lg font-semibold tabular-nums">{formatQty(Number(value))}</dd></div>)}
        </dl> :
          <p role="alert" className="text-sm text-[var(--erp-danger)]">Choose a start date on or before the end date.</p>}
      </Card>
      <SalesTable headers={['Customer', 'Units sent', 'Net units returned', 'Net units', 'Sales invoices', 'Last dispatch']} empty="No finished goods activity in this date range"
        rows={history.map(entry => ({ id: entry.customerId, cells: [
          customer(entry.customerId), formatQty(entry.sent), formatQty(entry.returned), formatQty(entry.sent - entry.returned), formatQty(entry.invoices), entry.lastDispatch || '—',
        ] }))} />
    </div>;
  }

  const currentView = tabs.find(view => view.id === tab) ?? tabs[0];

  return <div className="space-y-5">
    <PageHeader title={currentView.label} subtitle={currentView.description}
      actions={<div className="grid min-h-9 md:min-w-56">
        <div className={cn('col-start-1 row-start-1 flex flex-wrap gap-2 md:justify-end', tab !== 'sales_invoices' && 'opacity-0')}
          inert={tab !== 'sales_invoices'} aria-hidden={tab !== 'sales_invoices'}>
          <button type="button" className={secondaryBtnClass} onClick={() => setForm({ kind: 'invoice', sample: true })}>Use sample invoice</button>
          <button type="button" className={primaryBtnClass} onClick={() => setForm({ kind: 'invoice' })}><Plus className="size-4" /> New direct invoice</button>
        </div>
        {tab === 'sales_orders' && <div className="col-start-1 row-start-1 flex items-start md:justify-end">
          <button type="button" className={primaryBtnClass} onClick={() => setForm({ kind: 'order' })}><Plus className="size-4" /> New sales order</button>
        </div>}
        {tab === 'sales_returns' && <div className="col-start-1 row-start-1 flex items-start md:justify-end">
          <button type="button" className={primaryBtnClass} onClick={() => setForm({ kind: 'return' })}><Plus className="size-4" /> New sales return</button>
        </div>}
      </div>} />
    <section aria-label="Sales summary" className="grid gap-3 sm:grid-cols-3">
      {[
        { label: 'Pending sales orders', value: formatQty(orders.filter(entry => entry.invoiced < entry.quantity).length), note: 'Orders still to invoice', icon: ClipboardList, tab: 'sales_orders' },
        { label: 'Open sales invoices', value: formatQty(openInvoices), note: 'Posted invoices with a balance due', icon: FileText, tab: 'sales_invoices' },
        { label: 'Finished goods dispatched this month', value: formatQty(monthlyFans) + ' units', note: 'Products that left the factory', icon: Truck, tab: 'finished_goods_to_customers' },
      ].map(({ label, value, note, icon: Icon, tab: target }) => <Card key={label} interactive>
        <button type="button" onClick={() => {
          if (target === 'finished_goods_to_customers') setRange({ from: monthStart, to: today });
          link(target as SalesTab);
        }} className="flex h-full w-full flex-col items-start rounded-2xl p-3 text-left sm:p-4">
          <span className="flex items-center gap-2 text-sm font-medium"><Icon className="size-4 shrink-0" aria-hidden="true" />{label}</span>
          <strong className="mt-2 text-xl tabular-nums">{value}</strong>
          <span className="mt-1 text-xs text-fg-3 dark:text-fg-3">{note}</span>
        </button>
      </Card>)}
    </section>
    <RegisterToolbar label="Sales filters">
      <PageTabs label="Sales views" tabs={[...tabs]} active={tab} onChange={value => link(value as SalesTab)} />
      <RegisterSearch label="Search sales" placeholder="Search customer, number, or product" value={search}
        onChange={value => setSearches(previous => ({ ...previous, [tab]: value }))} />
    </RegisterToolbar>
    {content}
    {form && <SalesEntryForm form={form} onClose={() => setForm(null)} />}
    {preview && <PurchasePrintPreview record={preview} company={data.factoryDetails ?? DEFAULT_FACTORY_DETAILS} onClose={() => setPreview(null)} />}
    {dispatchNoteId && invoices.get(dispatchNoteId) && <DispatchNotesModal invoice={invoices.get(dispatchNoteId)!} onClose={() => setDispatchNoteId(null)} />}
    {voidInvoice && <Modal open compact title="Reverse unshipped invoice" subtitle={voidInvoice.invoiceNumber} onClose={() => setVoidInvoice(null)}
      footer={<button type="button" className={primaryBtnClass} disabled={!voidReason.trim()} onClick={() => {
        const result = saveSale({ kind: 'void_invoice', date: today, invoiceId: voidInvoice.id, reason: voidReason });
        if ('error' in result) setDeleteError(result.error);
        else setVoidInvoice(null);
      }}>Post reversal</button>}>
      <p className="mb-3 text-sm">Cancel the sale and restore the issued stock at its recorded cost. Any prior payment becomes customer credit.</p>
      <label>Reason<textarea className={inputClass} value={voidReason} onChange={event => setVoidReason(event.target.value)} required /></label>
      {deleteError && <p role="alert" className="mt-2 text-sm text-[var(--erp-danger)]">{deleteError}</p>}
    </Modal>}
    {draftToDelete && <Modal open compact title="Delete invoice draft" subtitle={draftToDelete.invoiceNumber} onClose={() => setDraftToDelete(null)}
      footer={<div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={secondaryBtnClass} onClick={() => setDraftToDelete(null)}>Cancel</button>
        <button type="button" className={cn(primaryBtnClass, 'bg-red-700 text-white hover:bg-red-800 dark:bg-red-700 dark:text-white dark:hover:bg-red-600')}
          onClick={() => {
            const result = saveSale({ kind: 'delete_invoice_draft', date: factoryDate(), invoiceId: draftToDelete.id });
            if ('error' in result) setDeleteError(result.error);
            else setDraftToDelete(null);
          }}>Delete draft</button>
      </div>}>
      <p className="text-sm">This permanently removes the unposted draft.</p>
      {deleteError && <p role="alert" className="mt-2 text-sm text-[var(--erp-danger)]">{deleteError}</p>}
    </Modal>}
  </div>;
}
