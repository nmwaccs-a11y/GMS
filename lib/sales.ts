import { applyJournalDelta } from './journal-balances';
import { computeWeightedAverageCost } from './erp-engine';
import type { ErpSeedData } from './erp-seed';
import { availableStock } from './item-master';
import type { JournalLine, ManualReturnReference, SalesInvoice, SalesInvoiceDetails, SalesOrder, SalesOrderLine, UserRole } from './erp-types';
import { checkDate, documentNumber, orderLineKey, shiftDate } from './procurement';
import { postReturnLines, validateManualReturn } from './return-notes';

export const salesAmount = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
type SaleLines = { dealerId: string } & ({ lines: SalesOrderLine[] } | SalesOrderLine);

export type SaleAction =
  | ({ kind: 'order'; date: string; deliveryDate?: string; editOrderId?: string } & SaleLines)
  | ({ kind: 'invoice'; date: string; orderId?: string; discount: number; draft?: boolean; draftId?: string;
      notes?: string; vehicleNumber?: string; driverName?: string; externalOrderReference?: string } & SaleLines)
  | ({ kind: 'return'; date: string } & (SalesReturnInput | { lines: SalesReturnInput[] }))
  | { kind: 'correct_invoice_details'; date: string; invoiceId: string; details: SalesInvoiceDetails; discount?: number; lines?: { quantity: number; unitPrice: number }[]; reason: string }
  | { kind: 'delete_invoice_draft'; date: string; invoiceId: string };

export type SalesReturnInput = { quantity: number; reason: string } & ({ invoiceId: string; lineIndex: number } | { manual: ManualReturnReference });

export function salesInvoiceDetails(data: ErpSeedData, invoice: SalesInvoice): SalesInvoiceDetails {
  const dispatch = data.dispatches.find(entry => entry.invoiceNumber === invoice.invoiceNumber);
  return {
    notes: invoice.notes ?? '',
    vehicleNumber: (dispatch?.vehicleNumber === 'Pending Loading' ? invoice.vehicleNumber : dispatch?.vehicleNumber ?? invoice.vehicleNumber) ?? '',
    driverName: dispatch?.driverName ?? invoice.driverName ?? '',
  };
}

export function invoiceDiscountJournal(data: ErpSeedData, invoice: SalesInvoice, role: UserRole) {
  if (role !== 'owner_admin' && role !== 'accounts_officer') return;
  if (data.salesReturns?.some(ret => ret.invoiceId === invoice.id)) return;
  const journals = data.journalEntries.filter(entry => entry.sourceRef === invoice.invoiceNumber && entry.category === 'sales');
  if (journals.length !== 1) return;
  const journal = journals[0];
  if (journal.lines.filter(line => line.accountCode === '1100' && line.debit === invoice.totalAmount && !line.credit).length !== 1 ||
      journal.lines.filter(line => line.accountCode === '4010' && line.credit === invoice.totalAmount && !line.debit).length !== 1) return;
  return journal;
}

export function invoiceQuantityPosting(data: ErpSeedData, invoice: SalesInvoice, role: UserRole) {
  const journal = invoiceDiscountJournal(data, invoice, role);
  if (!journal || dispatchDate(data, invoice) ||
      journal.lines.filter(line => line.accountCode === '5010' && line.debit === invoice.totalCogs && !line.credit).length !== 1 ||
      journal.lines.filter(line => line.accountCode === '1230' && line.credit === invoice.totalCogs && !line.debit).length !== 1) return;
  const moves = data.stockMovements.filter(move => move.sourceType === 'sales_invoice' && move.sourceRef === invoice.invoiceNumber);
  const remaining = [...moves];
  const matched = invoice.lines.map(line => {
    const index = remaining.findIndex(move => move.itemId === line.itemId && move.direction === 'out' &&
      move.quantity === line.qty && move.unitCost === line.unitCogs && move.totalValue === line.lineCogs);
    return index === -1 ? undefined : remaining.splice(index, 1)[0];
  });
  if (matched.some(move => !move) || remaining.length) return;
  return { moves, matched };
}

export function canCorrectInvoiceQuantity(data: ErpSeedData, invoice: SalesInvoice, role: UserRole, index: number) {
  const posting = invoiceQuantityPosting(data, invoice, role);
  if (!posting) return false;
  const itemId = invoice.lines[index]?.itemId;
  const latest = data.stockMovements.find(move => move.itemId === itemId);
  return !!latest && posting.moves.includes(latest) &&
    !data.stockMovements.some(move => move.itemId === itemId && move.date > invoice.date);
}

export function salesOrderLines(order: SalesOrder): SalesOrderLine[] {
  return 'lines' in order ? order.lines : [{ itemId: order.itemId, quantity: order.quantity, unitPrice: order.unitPrice }];
}

export function orderInvoiced(data: ErpSeedData, order: SalesOrder, itemId?: string) {
  return data.salesInvoices.filter(invoice => invoice.status === 'posted')
    .reduce((sum, invoice) => sum + invoice.lines.reduce((quantity, line) => quantity +
      ((line.orderId ?? invoice.salesOrderId) === order.id && (!itemId || line.itemId === itemId) ? line.qty : 0), 0), 0);
}

export function invoiceOrderReferences(data: ErpSeedData, invoice: SalesInvoice) {
  return [...new Set(invoice.lines.flatMap(line => {
    const orderId = line.orderId ?? invoice.salesOrderId;
    const reference = orderId ? data.salesOrders?.find(order => order.id === orderId)?.number
      : line.externalOrderReference ?? invoice.externalOrderReference;
    return reference ? [reference] : [];
  }))];
}

export function invoiceBalance(data: ErpSeedData, invoice: SalesInvoice) {
  const credits = (data.salesReturns ?? []).filter(entry => entry.invoiceId === invoice.id).reduce((sum, entry) => sum + entry.credit, 0);
  return salesAmount(invoice.totalAmount - invoice.paidAmount - credits);
}

export function dispatchDate(data: ErpSeedData, invoice: SalesInvoice) {
  const dispatch = data.dispatches.find(entry => entry.invoiceNumber === invoice.invoiceNumber);
  const status = dispatch?.status ?? invoice.dispatchStatus;
  if (invoice.status !== 'posted' || status === 'ready_to_ship') return undefined;
  return dispatch?.dispatchedDate ?? dispatch?.date ?? invoice.date;
}

export function returnAmounts(data: ErpSeedData, invoice: SalesInvoice, lineIndex: number, quantity: number) {
  const line = invoice.lines[lineIndex];
  const prior = (data.salesReturns ?? []).filter(entry => entry.invoiceId === invoice.id && entry.lineIndex === lineIndex);
  const returned = prior.reduce((sum, entry) => sum + entry.quantity, 0);
  const precedingGross = invoice.lines.slice(0, lineIndex).reduce((sum, entry) => sum + entry.lineTotal, 0);
  const nextGross = precedingGross + line.lineTotal;
  const lineNet = invoice.subtotal > 0
    ? salesAmount(invoice.totalAmount * nextGross / invoice.subtotal) - salesAmount(invoice.totalAmount * precedingGross / invoice.subtotal)
    : 0;
  return {
    remaining: line.qty - returned,
    credit: salesAmount(salesAmount(lineNet * (returned + quantity) / line.qty) - prior.reduce((sum, entry) => sum + entry.credit, 0)),
    recoveredCost: salesAmount(salesAmount(line.lineCogs * (returned + quantity) / line.qty) - prior.reduce((sum, entry) => sum + entry.recoveredCost, 0)),
  };
}

export function applySale(data: ErpSeedData, action: SaleAction, id: string, actor?: { at: string; role: UserRole }): { data: ErpSeedData; reference: string } {
  return applySaleLine(data, action, id, actor);
}

function applySaleLine(data: ErpSeedData, action: SaleAction, id: string, actor?: { at: string; role: UserRole }, returnReference?: string): { data: ErpSeedData; reference: string } {
  const { date } = action;
  checkDate(date);

  if (action.kind === 'delete_invoice_draft') {
    const invoice = data.salesInvoices.find(entry => entry.id === action.invoiceId);
    if (!invoice || invoice.status !== 'draft') throw new Error('Only draft invoices can be deleted.');
    return { reference: invoice.invoiceNumber, data: {
      ...data,
      salesInvoices: data.salesInvoices.filter(entry => entry.id !== invoice.id),
      deletedSalesDraftNumbers: [...(data.deletedSalesDraftNumbers ?? []), invoice.invoiceNumber],
    } };
  }

  if (action.kind === 'correct_invoice_details') {
    const invoice = data.salesInvoices.find(entry => entry.id === action.invoiceId && entry.status === 'posted');
    if (!invoice || !actor) throw new Error('Choose a posted invoice to correct.');
    const reason = action.reason.trim();
    if (!reason) throw new Error('Enter a reason for the correction.');
    const before = { ...salesInvoiceDetails(data, invoice), discount: invoice.discount };
    const discount = action.discount ?? invoice.discount;
    const after = {
      notes: action.details.notes.trim(),
      vehicleNumber: action.details.vehicleNumber.trim(),
      driverName: action.details.driverName.trim(), discount,
    };
    const requested = action.lines ?? invoice.lines.map(line => ({ quantity: line.qty, unitPrice: line.unitPrice }));
    if (requested.length !== invoice.lines.length) throw new Error('Keep the existing invoice lines when correcting a posted invoice.');
    const hasLineChanges = requested.some((line, index) => line.quantity !== invoice.lines[index].qty || line.unitPrice !== invoice.lines[index].unitPrice);
    const journal = hasLineChanges || discount !== invoice.discount ? invoiceDiscountJournal(data, invoice, actor.role) : undefined;
    if (hasLineChanges && !journal) throw new Error('The posted invoice has a linked return or its accounting history is unavailable.');
    const stockDeltas = new Map<string, number>();
    const lines = hasLineChanges ? invoice.lines.map((line, index) => {
      const { quantity, unitPrice } = requested[index];
      if (!Number.isSafeInteger(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice <= 0 ||
          salesAmount(unitPrice) !== unitPrice || !Number.isFinite(salesAmount(quantity * unitPrice))) throw new Error('Enter a valid quantity and unit price.');
      if (quantity !== line.qty) {
        if (!canCorrectInvoiceQuantity(data, invoice, actor.role, index)) throw new Error('This quantity is locked by dispatch or later stock activity.');
        const orderId = line.orderId ?? invoice.salesOrderId;
        if (orderId) {
          const order = data.salesOrders?.find(entry => entry.id === orderId);
          const ordered = order && salesOrderLines(order).find(entry => entry.itemId === line.itemId);
          const newOrderQuantity = invoice.lines.reduce((sum, other, otherIndex) => sum +
            ((other.orderId ?? invoice.salesOrderId) === orderId && other.itemId === line.itemId ? requested[otherIndex].quantity - other.qty : 0), 0);
          if (!order || !ordered || orderInvoiced(data, order, line.itemId) + newOrderQuantity > ordered.quantity) {
            throw new Error('The corrected quantity exceeds the quantity on the linked sales order.');
          }
        }
        stockDeltas.set(line.itemId, (stockDeltas.get(line.itemId) ?? 0) + quantity - line.qty);
      }
      if (line.qty === quantity && line.unitPrice === unitPrice) return line;
      return { ...line, qty: quantity, unitPrice, lineTotal: salesAmount(quantity * unitPrice),
        lineCogs: quantity === line.qty ? line.lineCogs : salesAmount(quantity * line.unitCogs) };
    }) : invoice.lines;
    for (const [itemId, delta] of stockDeltas) {
      const item = data.items.find(entry => entry.id === itemId);
      if (!item || delta > availableStock(item)) throw new Error('There are not enough fans in stock for the corrected quantity.');
    }
    const subtotal = hasLineChanges ? salesAmount(lines.reduce((sum, line) => sum + line.lineTotal, 0)) : invoice.subtotal;
    const totalAmount = journal ? salesAmount(subtotal - discount) : invoice.totalAmount;
    if ((hasLineChanges || discount !== invoice.discount) && (!journal || !Number.isFinite(discount) || discount < 0 ||
        salesAmount(discount) !== discount || totalAmount < Math.max(0, invoice.paidAmount))) {
      throw new Error('The invoice total must cover recorded payments. Check the line amounts and discount.');
    }
    const delta = salesAmount(totalAmount - invoice.totalAmount);
    if (before.notes === after.notes && before.vehicleNumber === after.vehicleNumber && before.driverName === after.driverName &&
      discount === invoice.discount && !hasLineChanges) throw new Error('Change at least one invoice detail.');
    if (dispatchDate(data, invoice) && before.vehicleNumber && !after.vehicleNumber) {
      throw new Error('Keep a vehicle number on a shipment that has already left the factory.');
    }
    const totalCogs = stockDeltas.size ? salesAmount(lines.reduce((sum, line) => sum + line.lineCogs, 0)) : invoice.totalCogs;
    const correctedLines = journal?.lines.map(line => {
      if (line.accountCode === '1100' && line.debit === invoice.totalAmount && !line.credit) return { ...line, debit: totalAmount };
      if (line.accountCode === '4010' && line.credit === invoice.totalAmount && !line.debit) return { ...line, credit: totalAmount };
      if (stockDeltas.size && line.accountCode === '5010' && line.debit === invoice.totalCogs && !line.credit) return { ...line, debit: totalCogs };
      if (stockDeltas.size && line.accountCode === '1230' && line.credit === invoice.totalCogs && !line.debit) return { ...line, credit: totalCogs };
      return line;
    });
    const posting = stockDeltas.size ? invoiceQuantityPosting(data, invoice, actor.role) : undefined;
    const movementChanges = new Map(posting?.matched.flatMap((move, index) => move && lines[index].qty !== invoice.lines[index].qty
      ? [[move.id, { quantity: lines[index].qty, totalValue: lines[index].lineCogs }] as const] : []) ?? []);
    const describeLines = (entries: SalesInvoice['lines']) => entries.map(line =>
      (data.items.find(item => item.id === line.itemId)?.name ?? line.itemId) + ' · ' + line.qty + ' × PKR ' + line.unitPrice).join('\n');
    const correction = { id, ...actor, reason,
      before: { ...before, ...(hasLineChanges && { items: describeLines(invoice.lines) }) },
      after: { ...after, ...(hasLineChanges && { items: describeLines(lines) }) },
    };
    return { reference: invoice.invoiceNumber, data: {
      ...data,
      salesInvoices: data.salesInvoices.map(entry => entry.id === invoice.id ? {
        ...entry, ...after, lines, subtotal, totalAmount, totalCogs, detailCorrections: [correction, ...(entry.detailCorrections ?? [])],
      } : entry),
      ...(stockDeltas.size && {
        items: data.items.map(item => stockDeltas.has(item.id) ? { ...item, onHand: salesAmount(item.onHand - (stockDeltas.get(item.id) ?? 0)) } : item),
        stockMovements: data.stockMovements.map(move => movementChanges.has(move.id) ? { ...move, ...movementChanges.get(move.id)! } : move),
      }),
      ...(journal && correctedLines && {
        accounts: applyJournalDelta(data.accounts, journal.lines, correctedLines),
        dealers: data.dealers.map(dealer => dealer.id === invoice.dealerId ? {
          ...dealer, outstandingBalance: salesAmount(dealer.outstandingBalance + delta),
          ...(invoice.dueDate < action.date && { overdueAmount: Math.max(0, salesAmount(dealer.overdueAmount + delta)) }),
        } : dealer),
        journalEntries: data.journalEntries.map(entry => entry.id === journal.id ? {
          ...entry, lines: correctedLines,
        } : entry),
      }),
      dispatches: data.dispatches.map(entry => entry.invoiceNumber === invoice.invoiceNumber ? {
        ...entry, vehicleNumber: after.vehicleNumber || 'Pending Loading', driverName: after.driverName,
        ...(stockDeltas.size && { cartons: lines.reduce((sum, line) => sum + line.qty, 0) }),
      } : entry),
    } };
  }

  function post(reference: string, description: string, lines: JournalLine[]) {
    const accounts = data.accounts.map(account => {
      const line = lines.find(entry => entry.accountCode === account.code);
      if (!line) return account;
      const delta = account.type === 'Revenue' ? line.credit - line.debit : line.debit - line.credit;
      return { ...account, balance: salesAmount(account.balance + delta) };
    });
    return {
      accounts,
      journalEntries: [{
        id: 'je-' + id, entryNo: documentNumber('JV', date, data.journalEntries.map(entry => entry.entryNo)),
        date, sourceRef: reference, description, category: 'sales' as const, lines,
      }, ...data.journalEntries],
    };
  }

  function updateDealer(dealerId: string, amount: number) {
    return data.dealers.map(dealer => dealer.id === dealerId ? {
      ...dealer,
      outstandingBalance: salesAmount(dealer.outstandingBalance + amount),
    } : dealer);
  }

  if (action.kind === 'return') {
    if ('lines' in action) {
      const parties = new Set(action.lines.map(line => 'manual' in line ? line.manual.partyId : data.salesInvoices.find(invoice => invoice.id === line.invoiceId)?.dealerId));
      if (parties.size > 1) throw new Error('Use invoices from the same customer on one return.');
      const reference = documentNumber('SR', date, (data.salesReturns ?? []).map(entry => entry.number));
      return postReturnLines(data, action.lines, id, reference, 'Sales return ' + reference,
        (current, line, lineId) => applySaleLine(current, { ...line, kind: 'return', date }, lineId, actor, reference).data);
    }
    const { quantity } = action;
    if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('Enter a positive whole number of fans.');
    const manual = 'manual' in action ? validateManualReturn(action.manual, data.salesInvoices.map(invoice => invoice.invoiceNumber)) : undefined;
    const invoice = 'invoiceId' in action ? data.salesInvoices.find(entry => entry.id === action.invoiceId) : undefined;
    const lineIndex = 'lineIndex' in action ? action.lineIndex : -1;
    const line = invoice?.lines[lineIndex];
    const item = data.items.find(entry => entry.id === (manual?.itemId ?? line?.itemId));
    const dealerId = manual?.partyId ?? invoice?.dealerId;
    if (!dealerId || !data.dealers.some(entry => entry.id === dealerId) || !item || item.role !== 'finished_good') throw new Error('Choose a customer and a finished fan.');
    const source = manual?.reference ?? invoice?.invoiceNumber ?? '';
    const reason = action.reason.trim();
    if (!reason) throw new Error('Enter a reason for the return.');
    let credit = salesAmount((manual?.rate ?? 0) * quantity);
    let recoveredCost = salesAmount(item.weightedAvgCost * quantity);
    if (!manual) {
      const dispatched = invoice && dispatchDate(data, invoice);
      if (!invoice || !line || !dispatched) throw new Error('Choose a finished fan from a dispatched invoice.');
      if (date < dispatched || date < invoice.date) throw new Error('The return date cannot precede the sale or dispatch.');
      const amounts = returnAmounts(data, invoice, lineIndex, quantity);
      if (quantity > amounts.remaining) throw new Error('This quantity exceeds the fans still eligible for return.');
      ({ credit, recoveredCost } = amounts);
    }
    if (!Number.isFinite(credit) || !Number.isFinite(recoveredCost)) throw new Error('The return amount is too large.');
    const returns = data.salesReturns ?? [];
    const reference = returnReference ?? documentNumber('SR', date, returns.map(entry => entry.number));
    const cost = computeWeightedAverageCost({ existingQty: item.onHand, existingWac: item.weightedAvgCost, receivedQty: quantity, unitPrice: recoveredCost / quantity, landedCost: 0 });
    return { reference, data: {
      ...data,
      salesReturns: [{ id, number: reference, date, quantity, credit, recoveredCost, reason,
        ...(manual ? { manual } : { invoiceId: invoice!.id, lineIndex }) }, ...returns],
      items: data.items.map(entry => entry.id === item.id ? { ...entry, onHand: cost.newQty, weightedAvgCost: cost.newWac } : entry),
      dealers: updateDealer(dealerId, -credit),
      stockMovements: [{
        id: 'mv-' + id, date, itemId: item.id, direction: 'in', unit: item.baseUnit, quantity,
        unitCost: recoveredCost / quantity, totalValue: recoveredCost, averageCostBefore: item.weightedAvgCost, sourceType: 'sales_return', sourceRef: reference, notes: source + ' · ' + reason,
      }, ...data.stockMovements],
      ...post(reference, 'Sales return against ' + source, [
        { accountCode: '4010', accountName: 'Fan Wholesale Sales Revenue', debit: credit, credit: 0 },
        { accountCode: '1100', accountName: 'Accounts Receivable — Dealers', debit: 0, credit },
        { accountCode: '1230', accountName: 'Finished Goods Inventory (Fans)', debit: recoveredCost, credit: 0 },
        { accountCode: '5010', accountName: 'Cost of Goods Sold — Finished Fans', debit: 0, credit: recoveredCost },
      ]),
    } };
  }

  const dealer = data.dealers.find(entry => entry.id === action.dealerId);
  if (!dealer) throw new Error('Choose a customer.');
  const requested: SalesOrderLine[] = 'lines' in action ? action.lines : [{ itemId: action.itemId, quantity: action.quantity, unitPrice: action.unitPrice }];
  const sourced = requested.map(line => action.kind === 'invoice' ? { ...line, orderId: line.orderId ?? action.orderId,
    externalOrderReference: (line.externalOrderReference ?? action.externalOrderReference)?.trim() } : line);
  if (!sourced.length || new Set(sourced.map(line => action.kind === 'invoice' ? orderLineKey(line) : line.itemId)).size !== sourced.length) {
    throw new Error('Add each fan model once per order reference.');
  }
  const quantities = new Map<string, number>();
  const lines = sourced.map(({ itemId, quantity, unitPrice, orderId, externalOrderReference }) => {
    const item = data.items.find(entry => entry.id === itemId && entry.role === 'finished_good' && entry.status === 'active');
    if (!item) throw new Error('Choose an active finished fan model.');
    const lineTotal = salesAmount(quantity * unitPrice);
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || !Number.isFinite(lineTotal) || unitPrice <= 0 || salesAmount(unitPrice) !== unitPrice) {
      throw new Error('Enter a positive whole quantity and a valid unit price for ' + item.name + '.');
    }
    const totalQuantity = (quantities.get(itemId) ?? 0) + quantity;
    quantities.set(itemId, totalQuantity);
    if (action.kind === 'invoice' && !action.draft && totalQuantity > availableStock(item)) throw new Error('There are only ' + availableStock(item) + ' fans in stock that are available for ' + item.name + '.');
    return { item, itemId, orderId, externalOrderReference, qty: quantity, unitPrice, unitCogs: item.weightedAvgCost, lineTotal, lineCogs: salesAmount(quantity * item.weightedAvgCost) };
  });
  if (action.kind === 'order') {
    if (action.deliveryDate) {
      checkDate(action.deliveryDate);
      if (action.deliveryDate < date) throw new Error('Delivery cannot precede the order date.');
    }
    const orders = data.salesOrders ?? [];
    const previous = action.editOrderId ? orders.find(order => order.id === action.editOrderId) : undefined;
    if (action.editOrderId && !previous) throw new Error('This sales order could not be found.');
    if (previous) {
      const linked = data.salesInvoices.flatMap(invoice => invoice.lines
        .filter(line => (line.orderId ?? invoice.salesOrderId) === previous.id).map(line => ({ invoice, line })));
      if (linked.some(({ invoice, line }) => invoice.dealerId !== dealer.id || invoice.date < date ||
          !requested.some(item => item.itemId === line.itemId && item.unitPrice === line.unitPrice &&
            item.quantity >= Math.max(line.qty, orderInvoiced(data, previous, line.itemId))))) {
        throw new Error('Keep the customer, rates, and quantities already used on linked invoices.');
      }
    }
    const reference = previous?.number ?? documentNumber('SO', date, orders.map(entry => entry.number));
    const order: SalesOrder = { id: previous?.id ?? id, number: reference, dealerId: dealer.id, date,
      deliveryDate: action.deliveryDate, lines: requested };
    return { reference, data: { ...data, salesOrders: previous
      ? orders.map(entry => entry.id === previous.id ? order : entry) : [order, ...orders] } };
  }

  for (const line of lines) {
    const external = line.externalOrderReference;
    if (external && (line.orderId || data.salesOrders?.some(order => order.dealerId === dealer.id && order.number.toLowerCase() === external.toLowerCase()))) {
      throw new Error('This sales order is already recorded. Select it from the list.');
    }
    if (action.orderId && line.orderId !== action.orderId) throw new Error('This invoice is linked to a different sales order.');
    if (!line.orderId) continue;
    const order = data.salesOrders?.find(entry => entry.id === line.orderId);
    if (!order || order.dealerId !== dealer.id || date < order.date) throw new Error('The invoice must match the sales order and its date.');
    const ordered = salesOrderLines(order).find(entry => entry.itemId === line.itemId);
    if (!ordered || ordered.unitPrice !== line.unitPrice || line.qty > ordered.quantity - orderInvoiced(data, order, line.itemId)) {
      throw new Error('Check the quantity still to invoice for ' + line.item.name + '.');
    }
  }
  const subtotal = salesAmount(lines.reduce((sum, line) => sum + line.lineTotal, 0));
  if (!Number.isFinite(action.discount) || action.discount < 0 || action.discount > subtotal || salesAmount(action.discount) !== action.discount) throw new Error('Enter a discount between zero and the invoice subtotal.');
  const draft = action.draftId ? data.salesInvoices.find(entry => entry.id === action.draftId) : undefined;
  if (action.draftId && (!draft || draft.status !== 'draft' || draft.salesOrderId !== action.orderId)) throw new Error('Only draft invoices can be edited.');
  const reference = draft?.invoiceNumber ?? documentNumber('INV', date, [
    ...data.salesInvoices.map(entry => entry.invoiceNumber), ...(data.deletedSalesDraftNumbers ?? []),
  ]);
  const issue = documentNumber('ISS', date, data.salesInvoices.map(entry => entry.stockIssueRef));
  const shipment = documentNumber('DSP', date, data.dispatches.map(entry => entry.dispatchNumber));
  const total = salesAmount(subtotal - action.discount);
  const cost = salesAmount(lines.reduce((sum, line) => sum + line.lineCogs, 0));
  const invoice: SalesInvoice = {
    id: draft?.id ?? id, invoiceNumber: reference, dealerId: dealer.id, salesOrderId: action.orderId, date, dueDate: shiftDate(date, 30),
    notes: action.notes?.trim(), vehicleNumber: action.vehicleNumber?.trim(), driverName: action.driverName?.trim(),
    externalOrderReference: action.externalOrderReference?.trim(),
    lines: lines.map(({ itemId, orderId, externalOrderReference, qty, unitPrice, unitCogs, lineTotal, lineCogs }) =>
      ({ itemId, orderId, externalOrderReference, qty, unitPrice, unitCogs, lineTotal, lineCogs })),
    subtotal, discount: action.discount, totalAmount: total, paidAmount: 0, totalCogs: action.draft ? 0 : cost, stockIssueRef: action.draft ? '' : issue,
    dispatchStatus: 'ready_to_ship', status: action.draft ? 'draft' : 'posted',
  };
  const salesInvoices = [invoice, ...data.salesInvoices.filter(entry => entry.id !== draft?.id)];
  if (action.draft) return { reference, data: { ...data, salesInvoices } };
  return { reference, data: {
    ...data,
    salesInvoices,
    dispatches: [{
      id: 'dispatch-' + id, dispatchNumber: shipment, invoiceNumber: reference, dealerId: dealer.id, date,
      vehicleNumber: invoice.vehicleNumber || 'Pending Loading', driverName: invoice.driverName, biltyNumber: 'Pending Gate Pass',
      cartons: lines.reduce((sum, line) => sum + line.qty, 0), status: 'ready_to_ship',
    }, ...data.dispatches],
    items: data.items.map(entry => quantities.has(entry.id) ? { ...entry, onHand: salesAmount(entry.onHand - (quantities.get(entry.id) ?? 0)) } : entry),
    dealers: updateDealer(dealer.id, total),
    stockMovements: [...lines.map((line, index) => ({
      id: 'mv-' + id + '-' + index, date, itemId: line.itemId, direction: 'out' as const, unit: line.item.baseUnit, quantity: line.qty,
      unitCost: line.unitCogs, totalValue: line.lineCogs, sourceType: 'sales_invoice' as const, sourceRef: reference, notes: dealer.name + ' · ' + issue,
    })), ...data.stockMovements],
    ...post(reference, 'Sales invoice for ' + dealer.name, [
      { accountCode: '1100', accountName: 'Accounts Receivable — Dealers', debit: total, credit: 0 },
      { accountCode: '4010', accountName: 'Fan Wholesale Sales Revenue', debit: 0, credit: total },
      { accountCode: '5010', accountName: 'Cost of Goods Sold — Finished Fans', debit: cost, credit: 0 },
      { accountCode: '1230', accountName: 'Finished Goods Inventory (Fans)', debit: 0, credit: cost },
    ]),
  } };
}

export function customerDispatches(data: ErpSeedData, from: string, to: string) {
  const results = new Map<string, { customerId: string; sent: number; returned: number; invoices: number; lastDispatch: string }>();
  function customer(id: string) {
    const entry = results.get(id) ?? { customerId: id, sent: 0, returned: 0, invoices: 0, lastDispatch: '' };
    results.set(id, entry);
    return entry;
  }
  const fans = new Set(data.items.filter(entry => entry.role === 'finished_good').map(entry => entry.id));
  for (const invoice of data.salesInvoices) {
    const date = dispatchDate(data, invoice);
    if (!date || date < from || date > to) continue;
    const quantity = invoice.lines.reduce((sum, line) => fans.has(line.itemId) ? sum + line.qty : sum, 0);
    if (!quantity) continue;
    const row = customer(invoice.dealerId);
    row.sent += quantity;
    row.invoices++;
    if (row.lastDispatch < date) row.lastDispatch = date;
  }
  for (const entry of data.salesReturns ?? []) {
    const invoice = data.salesInvoices.find(record => record.id === entry.invoiceId);
    const dealerId = entry.manual?.partyId ?? invoice?.dealerId;
    if (dealerId && entry.date >= from && entry.date <= to) customer(dealerId).returned += entry.quantity;
  }
  return [...results.values()].sort((a, b) => b.lastDispatch.localeCompare(a.lastDispatch));
}
