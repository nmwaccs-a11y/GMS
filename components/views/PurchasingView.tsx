'use client';

import { AddPartyButton, OpeningBalanceButton } from './AddPartyButton';

import { EditRegisterButton, type EditChoice } from './EditRegisterButton';

import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { CalendarDays, ClipboardList, FileText, Pencil, Plus, Printer, RotateCcw, Truck } from '@/components/ui/icons';
import { Card, EmptyState, Modal, PageHeader, PageTabs, RegisterSearch, RegisterToolbar, StatusLabel, inputClass, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { ProcurementForm, type PurchaseFormState } from '@/components/views/ProcurementForm';
import { PurchaseDeliveryEntry } from '@/components/views/PurchaseDeliveryEntry';
import { PurchasePrintPreview } from '@/components/views/PurchasePrintPreview';
import { IconAction } from '@/components/ui/IconAction';
import { OrderCard, orderGridClass } from '@/components/ui/OrderCard';
import { supplierInvoiceBalance } from '@/lib/party-ledger';
import { ReversePostingButton } from './ReversePostingButton';
import { useErp } from '@/lib/erp-store';
import { formatQty } from '@/lib/erp-engine';
import { DEFAULT_FACTORY_DETAILS } from '@/lib/erp-seed';
import { factoryDate, orderProgress, receiptAmount, receiptInvoice, receiptReturns, shiftDate } from '@/lib/procurement';
import { goodsReceiptDocument, purchaseInvoiceDocument, purchaseMoney as money, purchaseOrderDocument, purchaseReturnDocument, type PurchaseDocument } from '@/lib/print-purchase';
import type { BaseUnit, GoodsReceipt, PurchaseInvoice } from '@/lib/erp-types';
import { groupReturnNotes } from '@/lib/return-notes';

const tabs = [
  { id: 'purchase_orders', label: 'Purchase orders', description: 'Order materials and see what is still due from each supplier.' },
  { id: 'goods_receipts', label: 'Goods receipts', description: 'Receive materials into stock and see which deliveries still need a supplier invoice.' },
  { id: 'debit_notes', label: 'Purchase returns', description: 'Review returned materials and the linked supplier debit notes.' },
  { id: 'supplier_materials', label: 'Material deliveries', description: 'Review deliveries by supplier, material, and date.' },
  { id: 'purchase_invoices', label: 'Supplier invoices', description: 'Match bills to receipts and review supplier charges.' },
] as const;

type PurchaseTab = (typeof tabs)[number]['id'];
type DateFilter = 'all' | 'week' | 'month' | 'custom';

function PurchaseTable({ headers, rows, empty, editLabel }: {
  headers: string[]; rows: { id: string; cells: ReactNode[]; editChoices?: EditChoice[] }[]; empty: string; editLabel?: string;
}) {
  return (
    <div className="space-y-2">
      {editLabel && <EditRegisterButton label={editLabel} choices={rows.flatMap(row => row.editChoices ?? [])} />}
      <Card className="overflow-hidden">
        {rows.length ? <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-line bg-surface-2 text-fg-3 dark:border-line dark:bg-surface dark:text-fg-3">
              <tr>{headers.map(header => <th key={header} scope="col" className="whitespace-nowrap px-4 py-3 font-medium">{header}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line dark:divide-line">
              {rows.map(row => <tr key={row.id}>
                {row.cells.map((cell, index) => <td key={headers[index]} className="px-4 py-3 align-middle">{cell}</td>)}
              </tr>)}
            </tbody>
          </table>
        </div> : <EmptyState title={empty} description="Change the filters or add a purchase document to see it here." />}
      </Card>
    </div>
  );
}

export function PurchasingView() {
  const { data, route, navigate, savePurchase } = useErp();
  const today = factoryDate();
  const [form, setForm] = useState<PurchaseFormState | null>(null);
  const [searchState, setSearchState] = useState({ page: '', value: '' });
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [dateDialog, setDateDialog] = useState(false);
  const [range, setRange] = useState({ from: shiftDate(today, -6), to: today });
  const [dateError, setDateError] = useState('');
  const [actionError, setActionError] = useState('');
  const [preview, setPreview] = useState<PurchaseDocument | null>(null);
  const [invoiceEntry, setInvoiceEntry] = useState(false);
  const [receiptEntry, setReceiptEntry] = useState(false);
  const [deliveryEdit, setDeliveryEdit] = useState<{ mode: 'receipt'; edit: GoodsReceipt } | { mode: 'invoice'; edit: PurchaseInvoice } | null>(null);

  const tab = tabs.find(entry => entry.id === route.subpage)?.id ?? 'purchase_orders';
  const search = searchState.page === route.subpage ? searchState.value : route.selectedId ?? '';
  const query = search.trim().toLowerCase();
  const items = useMemo(() => new Map(data.items.map(item => [item.id, item])), [data.items]);
  const suppliers = new Map(data.suppliers.map(supplier => [supplier.id, supplier.name]));
  const supplierRecord = (id: string) => data.suppliers.find(supplier => supplier.id === id);
  const receipts = useMemo(() => data.goodsReceipts.filter(entry => entry.status === 'posted'), [data.goodsReceipts]);
  const returns = data.purchaseReturns ?? [];
  const returnNotes = useMemo(() => groupReturnNotes(data.purchaseReturns ?? []), [data.purchaseReturns]);
  const orders = useMemo(() => data.purchaseOrders.map(order => ({ order, progress: orderProgress(data, order) })), [data]);
  const needsInvoice = useCallback((receipt: GoodsReceipt) => !receipt.reversedDate && !receiptInvoice(data, receipt)
    && receiptAmount(receipt) > receiptReturns(data, receipt).credit, [data]);
  const matching = (...terms: (string | undefined)[]) => terms.join(' ').toLowerCase().includes(query);
  const link = useCallback((page: PurchaseTab, filter?: string) => navigate('purchasing', page, { filter }), [navigate]);
  const receiptSearch = (receipt: GoodsReceipt) => matching(receipt.grnNumber, receipt.poNumber, suppliers.get(receipt.supplierId), items.get(receipt.itemId)?.name, items.get(receipt.itemId)?.sku);
  const visibleReceipts = receipts.filter(receiptSearch).sort((a, b) => b.date.localeCompare(a.date));
  const receiptForInvoice = (number: string) => receipts.find(receipt => receipt.grnNumber === number);

  const summary = useMemo(() => {
    const monthlyReceipts = receipts.filter(receipt => receipt.date.startsWith(today.slice(0, 7)) && receipt.date <= today);
    const monthlyQuantities = new Map<BaseUnit, number>();
    for (const receipt of monthlyReceipts) {
      const unit = items.get(receipt.itemId)?.baseUnit;
      if (unit) monthlyQuantities.set(unit, (monthlyQuantities.get(unit) ?? 0) + receipt.receivedQty);
    }
    const monthlyUnits = [...monthlyQuantities].map(([unit, quantity]) => formatQty(quantity, unit)).join(' · ');
    const metrics = [
      { label: 'Open orders', value: formatQty(orders.filter(entry => entry.progress.remaining > 0).length), note: 'Orders with material still due', icon: ClipboardList, action: () => link('purchase_orders', 'open') },
      { label: 'Pending invoices', value: formatQty(receipts.filter(needsInvoice).length), note: 'Receipts awaiting a supplier invoice', icon: FileText, action: () => link('goods_receipts', 'pending_invoice') },
      { label: 'RM received this month', value: monthlyUnits || '0', note: formatQty(monthlyReceipts.length) + (monthlyReceipts.length === 1 ? ' receipt' : ' receipts'), icon: Truck, action: () => { setDateFilter('month'); link('supplier_materials'); } },
      { label: 'Purchase returns', value: formatQty(returnNotes.length), note: 'Returns posted to suppliers', icon: RotateCcw, action: () => link('debit_notes') },
    ];
    return <section aria-label="Purchasing summary" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {metrics.map(({ label, value, note, icon: Icon, action }) => <Card key={label} interactive>
        <button type="button" onClick={action} className="flex h-full w-full flex-col items-start rounded-2xl p-3 text-left sm:p-4">
          <span className="flex items-center gap-2 text-sm font-medium"><Icon className="size-4 shrink-0" aria-hidden="true" />{label}</span>
          <strong className="mt-2 text-xl tabular-nums">{value}</strong>
          <span className="mt-1 text-xs text-fg-3 dark:text-fg-3">{note}</span>
        </button>
      </Card>)}
    </section>;
  }, [items, link, needsInvoice, orders, receipts, returnNotes.length, setDateFilter, today]);

  function documentActions(reference: string, documentName: string, onEdit: () => void, getDocument: () => PurchaseDocument) {
    const iconMotion = 'motion-safe:transition-transform motion-safe:duration-150 motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:scale-110 motion-safe:group-active:scale-95';
    return <div key="document-actions" role="group" aria-label={reference + ' actions'} className="inline-flex shrink-0 items-center gap-0.5">
      <IconAction icon={Printer} label={'Print ' + reference} hint={'Print ' + documentName}
        className="text-teal-700 hover:text-teal-900 dark:text-teal-300 dark:hover:text-teal-100"
        iconClassName={iconMotion} onClick={() => setPreview(getDocument())} />
      <IconAction icon={Pencil} label={'Edit ' + reference} hint={'Edit ' + documentName}
        className="text-indigo-700 hover:text-indigo-900 dark:text-indigo-300 dark:hover:text-indigo-100"
        iconClassName={iconMotion} onClick={onEdit} />
    </div>;
  }

  function editReceipt(receipt: GoodsReceipt) {
    const order = data.purchaseOrders.find(order => order.poNumber === receipt.poNumber &&
      order.itemId === receipt.itemId && order.supplierId === receipt.supplierId);
    if (receipt.deliveryId || receipt.id.includes('-receipt-') || !order) setDeliveryEdit({ mode: 'receipt', edit: receipt });
    else setForm({ type: 'receive', edit: receipt });
  }

  function editInvoice(invoice: PurchaseInvoice) {
    const receipt = receiptForInvoice(invoice.grnNumber);
    if (receipt?.id.startsWith(invoice.id + '-receipt-')) setDeliveryEdit({ mode: 'invoice', edit: invoice });
    else setForm({ type: 'invoice', receipt, edit: invoice });
  }

  const printPreview = preview && <PurchasePrintPreview key={preview.reference} record={preview}
    company={data.factoryDetails ?? DEFAULT_FACTORY_DETAILS} onClose={() => setPreview(null)} />;

  if (route.subpage === 'suppliers') {
    return <div className="space-y-5">
      <PageHeader title="Suppliers" subtitle="Find supplier contacts, payment terms, and balances." actions={<button type="button" className={primaryBtnClass} onClick={() => setForm({ type: 'order' })}><Plus className="size-4" /> New order</button>} />
      <div className="flex flex-wrap gap-2"><AddPartyButton kind="supplier" /><OpeningBalanceButton kind="supplier" /></div>
      <PurchaseTable editLabel="Edit supplier" headers={['Code', 'Supplier', 'City', 'Materials', 'Phone', 'Terms', 'Balance']} empty="No suppliers" rows={data.suppliers.map(supplier => ({
        id: supplier.id, cells: [<span key="code" className="font-mono text-xs font-semibold">{supplier.code}</span>, <strong key="supplier">{supplier.name}</strong>, supplier.city, supplier.specialty, supplier.phone, supplier.paymentTermsDays + ' days', money(supplier.payableBalance)], editChoices: [{ collection: "suppliers", id: supplier.id, label: supplier.name, detail: supplier.code + " · " + supplier.city }],
      }))} />
      {actionError && <p role="alert" className="text-sm text-[var(--erp-danger)]">{actionError}</p>}
      {form && <ProcurementForm form={form} onClose={() => setForm(null)} onPreview={setPreview} />}
      {printPreview}
    </div>;
  }

  function loadSampleDelivery() {
    const sampleItem = data.items.find(item => item.sku === 'RM-CU-24G') ?? data.items.find(item => item.sku === 'RM-CU-26G');
    const supplier = data.suppliers.find(entry => entry.id === 'sup-makkah') ?? data.suppliers[0];
    if (!sampleItem || !supplier) { setActionError('Create the sample copper item before loading a delivery.'); return; }
    const existing = orders.find(entry => entry.order.itemId === sampleItem.id && entry.order.supplierId === supplier.id && entry.progress.remaining >= 198.5);
    if (existing) {
      setForm({ type: 'receive', orderId: existing.order.id, sample: true });
      return;
    }
    const result = savePurchase({ kind: 'order', date: today, expectedDate: today, supplierId: supplier.id, itemId: sampleItem.id, quantity: 200, rate: 3250 });
    if ('error' in result) setActionError(result.error);
    else setForm({ type: 'receive', orderId: result.id, sample: true });
  }

  let content: ReactNode;
  if (tab === 'purchase_orders') {
    const shown = orders.filter(({ order, progress }) => matching(order.poNumber, suppliers.get(order.supplierId), items.get(order.itemId)?.name) &&
      (route.filter !== 'open' || progress.remaining > 0));
    content = <div className="space-y-3">
      {route.filter === 'open' && <button type="button" onClick={() => link('purchase_orders')} className={secondaryBtnClass}>Show all orders</button>}
      {shown.length ? <div className={orderGridClass}>
        {shown.map(({ order, progress }) => {
          const item = items.get(order.itemId);
          const unit = item?.baseUnit;
          const percent = progress.remaining > 0 ? Math.min(99, Math.round(progress.netReceived / order.orderedQty * 100)) : 100;
          const status = !progress.remaining ? 'received' : progress.netReceived > 0 ? 'partially_received' : 'open';
          return <OrderCard key={order.id} reference={order.poNumber} party={suppliers.get(order.supplierId)}
            status={{ status, label: status === 'received' ? 'Fulfilled' : status === 'partially_received' ? 'Partially fulfilled' : 'Open' }}
            dates={<><span>Ordered {order.date}</span><span>Expected {order.expectedDate}</span></>}
            lines={[{ id: order.itemId, name: item?.name ?? 'Material', quantity: formatQty(order.orderedQty, unit) }]}
            progress={{ label: 'Fulfillment', accessibleLabel: order.poNumber + ' fulfillment', value: percent, max: 100, percent,
              detail: formatQty(progress.netReceived, unit) + ' received after returns · ' + formatQty(progress.remaining, unit) + ' still due' }}
            total={money(order.orderedQty * order.unitPrice)}
            actions={<>
                {progress.remaining > 0 && <button type="button" className={secondaryBtnClass} onClick={() => { link('goods_receipts'); setForm({ type: 'receive', orderId: order.id }); }}>Receive against PO</button>}
                {documentActions(order.poNumber, 'purchase order', () => setForm({ type: 'order', edit: order }),
                  () => purchaseOrderDocument({ ...order, status }, supplierRecord(order.supplierId), item))}
            </>} />;
        })}
      </div> : <Card><EmptyState title="No matching purchase orders" description="Create a purchase order or clear the search." /></Card>}
    </div>;
  } else if (tab === 'goods_receipts') {
    content = <div className="space-y-3">
      {route.filter === 'pending_invoice' && <button type="button" onClick={() => link('goods_receipts')} className={secondaryBtnClass}>Show all receipts</button>}
      <PurchaseTable headers={['Receipt / PO', 'Supplier and material', 'Date', 'Received', 'Value', 'Invoice', 'Actions']} empty="No matching inward receipts"
        rows={visibleReceipts.filter(entry => route.filter !== 'pending_invoice' || needsInvoice(entry)).map(receipt => {
          const invoice = receiptInvoice(data, receipt);
          const item = items.get(receipt.itemId);
          return { id: receipt.id, cells: [
            <div key="ref"><strong>{receipt.grnNumber}</strong><div className="text-xs">{receipt.poNumber}</div></div>,
            <div key="material">{suppliers.get(receipt.supplierId)}<div className="text-xs text-fg-3 dark:text-fg-3">{item?.name}</div></div>,
            receipt.date, formatQty(receipt.receivedQty, item?.baseUnit), money(receiptAmount(receipt)),
            invoice ? <button key="invoice" type="button" className="font-medium underline underline-offset-4" onClick={() => { setSearchState({ page: 'purchase_invoices', value: invoice.invoiceNumber }); link('purchase_invoices'); }}>{invoice.invoiceNumber}</button>
              : <StatusLabel key="pending" status={needsInvoice(receipt) ? 'pending' : 'received'} label={receipt.reversedDate ? 'Reversed' : needsInvoice(receipt) ? 'Awaiting invoice' : 'No balance to invoice'} />,
            <div key="actions" className="flex flex-wrap items-center gap-2">
              {needsInvoice(receipt) && <button type="button" className={secondaryBtnClass} onClick={() => setForm({ type: 'invoice', receipt })}>Create invoice</button>}
              {!!item && item.onHand > 0 && receipt.receivedQty > receiptReturns(data, receipt).quantity &&
                <button type="button" className={secondaryBtnClass} onClick={() => setForm({ type: 'return', receipt })}>Return materials</button>}
              {!receiptInvoice(data, receipt) && !receipt.reversedDate && <ReversePostingButton kind="goods_receipt" reference={receipt.grnNumber} />}
              {documentActions(receipt.grnNumber, 'receipt', () => editReceipt(receipt),
                () => goodsReceiptDocument(receipt, supplierRecord(receipt.supplierId), item))}
            </div>,
          ] };
        })} />
    </div>;
  } else if (tab === 'purchase_invoices') {
    content = <PurchaseTable headers={['Invoice', 'Supplier', 'PO / receipt', 'Date', 'Total', 'Return credits', 'Balance', 'Actions', 'Reversal']} empty="No matching supplier invoices"
      rows={data.purchaseInvoices.filter(invoice => matching(invoice.invoiceNumber, invoice.supplierReference, invoice.poNumber, (invoice.receiptNumbers ?? [invoice.grnNumber]).join(' '), suppliers.get(invoice.supplierId))).map(invoice => {
        const invoiceReceipts = (invoice.receiptNumbers ?? [invoice.grnNumber]).flatMap(number => {
          const receipt = receiptForInvoice(number);
          return receipt ? [{ receipt, item: items.get(receipt.itemId) }] : [];
        });
        const credits = returns.filter(entry => entry.invoiceId === invoice.id && !entry.reversal).reduce((sum, entry) => sum + entry.credit, 0);
        const balance = supplierInvoiceBalance(data, invoice);
        return { id: invoice.id, cells: [
          <div key="number"><strong>{invoice.invoiceNumber}</strong>{invoice.supplierReference && <div className="text-xs">{invoice.supplierReference}</div>}{data.costAdjustments?.filter(note => note.invoiceId === invoice.id).map(note =>
            <div key={note.id} className="text-xs">{note.number} · {money(note.amount)} · {note.reason}</div>)}</div>,
          suppliers.get(invoice.supplierId), <div key="linked">{invoice.poNumber}<div className="text-xs">{(invoice.receiptNumbers ?? [invoice.grnNumber]).join(', ')}</div></div>,
          invoice.date, money(invoice.totalAmount), credits ? money(credits) : '—', balance < 0 ? money(-balance) + ' supplier credit' : money(balance),
          documentActions(invoice.invoiceNumber, 'supplier invoice', () => editInvoice(invoice),
            () => purchaseInvoiceDocument(invoice, credits, invoiceReceipts, supplierRecord(invoice.supplierId))),
          invoice.reversal ? invoice.reversal.number : <ReversePostingButton key="reverse-invoice" kind="purchase_invoice" reference={invoice.invoiceNumber} />,
        ] };
      })} />;
  } else if (tab === 'debit_notes') {
    content = <PurchaseTable headers={['Return ID', 'Receipt / PO', 'Supplier and material', 'Date', 'Returned', 'Credit', 'Reason', 'Actions', 'Reversal']} empty="No matching purchase returns"
      rows={returnNotes.flatMap(note => {
        const rows = note.flatMap(entry => {
          const receipt = receipts.find(record => record.id === entry.receiptId);
          return receipt || entry.manual ? [{ entry, receipt, invoice: data.purchaseInvoices.find(invoice => invoice.id === entry.invoiceId),
            item: items.get(entry.manual?.itemId ?? receipt?.itemId ?? '') }] : [];
        });
        if (!rows.length) return [];
        const { entry, receipt } = rows[0];
        const partyId = entry.manual?.partyId ?? receipt?.supplierId ?? '';
        const names = rows.map(row => row.item?.name).filter(Boolean).join(', ');
        const references = [...new Set(rows.map(row => row.entry.manual?.reference ?? (row.receipt?.grnNumber + ' / ' + row.receipt?.poNumber)))].join(', ');
        const reasons = rows.map(row => row.entry.reason).join(' · ');
        if (!matching(entry.number, references, suppliers.get(partyId), names, reasons)) return [];
        return [{ id: entry.number, cells: [
          <strong key="number">{entry.number}</strong>, references,
          <div key="supplier">{suppliers.get(partyId)}<div className="text-xs">{names}</div></div>, entry.date,
          rows.map(row => formatQty(row.entry.quantity, row.item?.baseUnit)).join(' · '),
          money(rows.reduce((sum, row) => sum + row.entry.credit, 0)), reasons,
          documentActions(entry.number, 'purchase return', () => setForm({ type: 'return', edit: rows.map(row => row.entry) }),
            () => purchaseReturnDocument(rows, supplierRecord(partyId))),
          entry.reversal ? <span key="reversal">{entry.reversal.number}</span> : <ReversePostingButton key="reversal" kind="purchase_return" reference={entry.number} />,
        ] }];
      })} />;
  } else {
    const from = dateFilter === 'week' ? shiftDate(today, -6) : dateFilter === 'month' ? today.slice(0, 7) + '-01' : range.from;
    const to = dateFilter === 'custom' ? range.to : today;
    const history = visibleReceipts.filter(receipt => items.get(receipt.itemId)?.role === 'raw_material' &&
      (dateFilter === 'all' || (receipt.date >= from && receipt.date <= to)));
    content = <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <PageTabs active={dateFilter} tabs={[{ id: 'all', label: 'All dates' }, { id: 'week', label: 'Last 7 days' }, { id: 'month', label: 'This month' }, { id: 'custom', label: 'Custom dates' }]}
          onChange={value => {
            if (value === 'custom') { setDateError(''); setDateDialog(true); }
            else setDateFilter(value as DateFilter);
          }} />
        {dateFilter !== 'all' && <span className="text-sm text-fg-3 dark:text-fg-3">{from} to {to}</span>}
      </div>
      <p className="text-sm">{history.length} {history.length === 1 ? 'delivery' : 'deliveries'} · <strong>{money(history.reduce((sum, receipt) => sum + receiptAmount(receipt), 0))}</strong> received value</p>
      <PurchaseTable headers={['Date', 'Supplier', 'Material', 'Receipt', 'Purchase order', 'Quantity', 'Received value']} empty="No materials received in this date range"
        rows={history.map(receipt => ({ id: receipt.id, cells: [receipt.date, suppliers.get(receipt.supplierId), items.get(receipt.itemId)?.name,
          receipt.grnNumber, receipt.poNumber, formatQty(receipt.receivedQty, items.get(receipt.itemId)?.baseUnit), money(receiptAmount(receipt))] }))} />
    </div>;
  }

  const currentView = tabs.find(view => view.id === tab) ?? tabs[0];

  return (
    <div className="space-y-5">
      <PageHeader title={currentView.label} subtitle={currentView.description}
        actions={<div className="grid min-w-0">
          {/* Reserve space for the widest action group across tab changes. */}
          <div inert={tab !== 'goods_receipts'} aria-hidden={tab !== 'goods_receipts'}
            className={`col-start-1 row-start-1 flex flex-wrap items-center gap-2.5 md:justify-end ${tab === 'goods_receipts' ? '' : 'opacity-0'}`}>
            <button type="button" className={secondaryBtnClass} onClick={loadSampleDelivery}>Use sample delivery</button>
            <button type="button" className={primaryBtnClass} onClick={() => setReceiptEntry(true)}><Plus className="size-4" /> Receive materials</button>
          </div>
          {tab === 'purchase_orders' && <div className="col-start-1 row-start-1 flex items-start md:justify-end">
            <button type="button" className={primaryBtnClass} onClick={() => { setActionError(''); setForm({ type: 'order' }); }}><Plus className="size-4" /> New order</button>
          </div>}
          {tab === 'debit_notes' && <div className="col-start-1 row-start-1 flex items-start md:justify-end">
            <button type="button" className={primaryBtnClass} onClick={() => setForm({ type: 'return' })}><Plus className="size-4" /> New purchase return</button>
          </div>}
          {tab === 'purchase_invoices' && <div className="col-start-1 row-start-1 flex items-start md:justify-end">
            <button type="button" className={primaryBtnClass} onClick={() => setInvoiceEntry(true)}><Plus className="size-4" /> New purchase invoice</button>
          </div>}
        </div>} />
      {summary}
      <RegisterToolbar label="Purchasing filters">
        <PageTabs label="Purchasing views" tabs={[...tabs]} active={tab} onChange={value => link(value as PurchaseTab)} />
        <RegisterSearch label="Search purchase documents" placeholder="Search number, supplier, or material" value={search}
          onChange={value => setSearchState({ page: route.subpage, value })} />
      </RegisterToolbar>
      {actionError && <p role="alert" className="text-sm text-[var(--erp-danger)]">{actionError}</p>}
      {content}
      {deliveryEdit && <PurchaseDeliveryEntry key={deliveryEdit.edit.id} {...deliveryEdit} onClose={() => setDeliveryEdit(null)} />}
      {receiptEntry && <PurchaseDeliveryEntry mode="receipt" onClose={() => setReceiptEntry(false)} />}
      {invoiceEntry && <PurchaseDeliveryEntry mode="invoice" onClose={() => setInvoiceEntry(false)} onUseReceipt={receipt => {
        setInvoiceEntry(false);
        setForm({ type: 'invoice', receipt });
      }} />}
      {form && <ProcurementForm form={form} onClose={() => setForm(null)} onPreview={setPreview} />}
      {printPreview}
      <Modal open={dateDialog} onClose={() => setDateDialog(false)} title="Choose a date range">
        <form className="space-y-4" onSubmit={event => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const from = String(fields.get('from'));
          const to = String(fields.get('to'));
          if (from > to) { setDateError('The end date must be on or after the start date.'); return; }
          setRange({ from, to }); setDateFilter('custom'); setDateDialog(false);
        }}>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1"><span>From</span><input name="from" type="date" defaultValue={range.from} required className={inputClass} /></label>
            <label className="block space-y-1"><span>To</span><input name="to" type="date" defaultValue={range.to} required className={inputClass} /></label>
          </div>
          {dateError && <p role="alert" className="text-sm text-[var(--erp-danger)]">{dateError}</p>}
          <div className="flex justify-end"><button type="submit" className={primaryBtnClass}><CalendarDays className="size-4" /> Apply dates</button></div>
        </form>
      </Modal>
    </div>
  );
}
