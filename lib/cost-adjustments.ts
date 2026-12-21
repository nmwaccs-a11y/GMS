import { appendJournal, requireOpenDate } from './accounting-controls';
import type { ErpSeedData } from './erp-seed';
import type { CostAdjustment, InventoryCost, JournalLine, ProductionRun, StockMovement, UserRole } from './erp-types';
import { addCost, allocateCost, costIn, costTotal, itemCost, paise, scaleCost, withInventoryCost, zeroCost } from './inventory-cost';
import { stockAsset } from './item-master';
import { checkDate, documentNumber, receiptInvoice } from './procurement';
import { lockedThekaBatch } from './theka-payroll';

const empty = (cost: InventoryCost) => Object.values(cost).every(value => value === 0);

export function adjustedMovementCost(data: ErpSeedData, move: StockMovement) {
  return (data.costAdjustments ?? []).reduce((cost, note) => {
    const change = note.movementChanges.find(line => line.movementId === move.id);
    return change ? addCost(cost, change.cost) : cost;
  }, move.cost ?? costIn('unclassified', paise(move.totalValue)));
}

export function receiptCostTerms(data: ErpSeedData, receiptId: string) {
  const revised = data.costAdjustments?.find(note => note.receiptId === receiptId);
  const receipt = data.goodsReceipts.find(entry => entry.id === receiptId);
  return { rate: revised?.rate ?? receipt?.unitPrice ?? 0, landedCost: revised?.landedCost ?? receipt?.landedCost ?? 0 };
}

/** An inward entry priced at the running average of the stock already in hand, rather than at its own document's cost. */
function averageCostedIn(move: StockMovement) {
  if (move.direction !== 'in' || move.reversesMovementId || move.costSourceMovementId || !move.stockBefore || move.stockBefore.quantity <= 0) return false;
  return move.sourceType === 'scrap_adjustment' || move.sourceType === 'sales_return';
}

export function adjustReceiptCost(data: ErpSeedData, input: {
  receiptId: string; rate: number; landedCost: number; reason: string; date: string; role: UserRole;
}, id: string) {
  const { receiptId, rate, landedCost, date, role } = input;
  const reason = input.reason.trim();
  if (role !== 'owner_admin' && role !== 'accounts_officer') throw new Error('An accounts approver must post purchase cost adjustments.');
  if (!reason || rate < 0 || landedCost < 0 || paise(rate) / 100 !== rate || paise(landedCost) / 100 !== landedCost) {
    throw new Error('Enter a reason and valid rates and freight in PKR.');
  }
  checkDate(date);
  requireOpenDate(data, date);
  const receipt = data.goodsReceipts.find(entry => entry.id === receiptId && entry.status === 'posted' && !entry.reversedDate);
  if (!receipt) throw new Error('Choose a posted receipt.');
  const invoice = receiptInvoice(data, receipt);
  const last = data.costAdjustments?.find(entry => entry.receiptId === receiptId);
  if (date < receipt.date || (invoice && date < invoice.date) || (last && date < last.date)) throw new Error('Use a posting date on or after the original document and its corrections.');
  if (data.purchaseReturns?.some(entry => entry.receiptId === receiptId && !entry.reversal)) {
    throw new Error('This receipt has a supplier return. Review the supplier credit before adjusting its acquisition cost.');
  }
  const source = data.stockMovements.find(move => move.sourceRef === receipt.grnNumber && move.itemId === receipt.itemId && move.sourceType === 'goods_receipt');
  if (!source?.stockBefore || !source.stockAfter || !source.cost) throw new Error('The legacy receipt has no verified cost trace. Reconcile its opening inventory before revaluing it.');
  const acquired = paise(receipt.receivedQty * rate) + paise(landedCost);
  const delta = acquired - costTotal(adjustedMovementCost(data, source));
  if (!delta) throw new Error('The revised purchase cost equals the recorded cost.');

  return postCostChange(data, source, costIn('materials', delta), {
    id, receiptId, invoiceId: invoice?.id, date, rate, landedCost, amount: delta / 100, reason,
  }, {
    code: invoice ? '2010' : '2025', name: invoice ? 'Accounts Payable — Suppliers' : 'Goods Received Not Invoiced',
    label: 'Purchase cost correction', relatedRef: invoice?.invoiceNumber ?? receipt.grnNumber, supplierId: invoice ? receipt.supplierId : undefined,
    ledgerDate: invoice?.date,
  });
}

export function batchLaborCost(data: ErpSeedData, run: ProductionRun) {
  const changes = (data.costAdjustments ?? []).filter(note => note.productionRunId === run.id);
  return { rate: changes[0]?.rate ?? run.pieceRate, total: (paise(run.directLaborCost) + changes.reduce((sum, note) => sum + paise(note.amount), 0)) / 100 };
}

export function adjustProductionRate(data: ErpSeedData, input: { runId: string; rate: number; date: string; reason: string; role: UserRole }, id: string) {
  const { runId, rate, date, role } = input;
  const reason = input.reason.trim();
  if (role !== 'owner_admin' && role !== 'accounts_officer') throw new Error('An accounts approver must post production rate adjustments.');
  checkDate(date);
  requireOpenDate(data, date);
  const run = data.productionRuns.find(entry => entry.id === runId && entry.status === 'posted');
  if (!run || date < run.date || !reason || rate <= 0 || paise(rate) / 100 !== rate) throw new Error('Choose a posted batch, a valid rate and a reason.');
  if (lockedThekaBatch(data, run)) throw new Error('The batch payroll is approved or paid. Resolve the payroll adjustment with accounts first.');
  if (data.costAdjustments?.some(note => note.productionRunId === runId && note.date > date)) throw new Error('The posting date precedes a prior correction.');
  const output = data.stockMovements.find(move => move.productionRunId === runId && move.itemId === run.outputItemId &&
    move.direction === 'in' && move.sourceRef === run.batchNumber);
  if (!output?.cost || !output.stockBefore || !output.stockAfter) throw new Error('The original batch has no verified output cost trace.');
  const delta = paise(rate * run.goodQty) - paise(batchLaborCost(data, run).total);
  if (!delta) throw new Error('The revised labor cost equals the recorded cost.');
  return postCostChange(data, output, costIn(run.stage, delta), {
    id, productionRunId: runId, date, rate, landedCost: 0, amount: delta / 100, reason,
  }, { code: '2110', name: 'Thursday Theka Payroll Payable', label: 'Batch piece-rate adjustment', relatedRef: run.batchNumber });
}

function postCostChange(data: ErpSeedData, source: StockMovement, adjustment: InventoryCost,
  details: Omit<CostAdjustment, 'number' | 'movementChanges' | 'stockChanges'>,
  offset: { code: string; name: string; label: string; relatedRef: string; supplierId?: string; ledgerDate?: string }) {
  const { id, date, reason } = details;
  const delta = costTotal(adjustment);
  // Traverse the same posting sequence used by the original moving average. Each production input
  // sends its share to the original output. Returns and reversals use their linked issue or receipt.
  const sequence = data.stockMovements.slice(0, data.stockMovements.indexOf(source) + 1).reverse();
  const pools = new Map<string, InventoryCost>();
  const batches = new Map<string, InventoryCost>();
  const changes = new Map<string, CostAdjustment['movementChanges'][number]>();
  const originals = new Map(data.stockMovements.map(move => [move.id, move]));
  const previous = new Map<string, InventoryCost>();
  for (const note of data.costAdjustments ?? []) {
    for (const change of note.movementChanges) {
      if (change.before) previous.set(change.movementId, addCost(previous.get(change.movementId) ?? zeroCost(), change.before));
    }
  }
  const returned = new Map<string, { quantity: number; correction: InventoryCost }>();
  for (const move of sequence) {
    const pool = pools.get(move.itemId) ?? zeroCost();
    const linkedId = move.reversesMovementId ?? move.costSourceMovementId;
    const linked = linkedId ? changes.get(linkedId) : undefined;
    const batch = move.productionRunId ? data.productionRuns.find(run => run.id === move.productionRunId) : undefined;
    const pending = batch ? batches.get(batch.id) : undefined;
    if (move === source || linked || (pending && !empty(pending)) || !empty(pool)) {
      if (date < move.date) throw new Error('Use a posting date on or after the affected stock entries.');
    }
    if (move.sourceType === 'quality_hold' || move.sourceType === 'quality_release') continue;
    let correction = zeroCost();
    if (move === source) correction = adjustment;
    else if (linked && linkedId) {
      if (move.reversesMovementId) {
        correction = linked.cost;
        const reversed = originals.get(move.reversesMovementId);
        if (reversed?.costSourceMovementId) {
          const applied = returned.get(reversed.costSourceMovementId);
          // With no allocation the sale was not repriced, so the return took no correction and its reversal undoes none.
          if (applied) {
            returned.set(reversed.costSourceMovementId, { quantity: applied.quantity - move.quantity,
              correction: addCost(applied.correction, correction, -1) });
          } else if (!empty(correction)) throw new Error('The return reversal has no traced return allocation.');
        }
      }
      else {
        const original = originals.get(linkedId)!;
        const applied = returned.get(linkedId) ?? { quantity: 0, correction: zeroCost() };
        const quantity = applied.quantity + move.quantity;
        const priorCost = adjustedMovementCost(data, original);
        const total = addCost(allocateCost(addCost(priorCost, linked.cost), quantity, original.quantity),
          allocateCost(priorCost, quantity, original.quantity), -1);
        correction = addCost(total, applied.correction, -1);
        returned.set(linkedId, { quantity, correction: total });
      }
    } else if (move.receiptCosted) {
      // A purchase return left at its own receipt's cost, so repricing other stock does not move it.
    } else if (!move.reversesMovementId && move.direction === 'out' && !empty(pool)) {
      if (!move.stockBefore || !move.stockAfter || !move.cost) throw new Error('The affected issue ' + move.sourceRef + ' has incomplete valuation history.');
      const before = addCost(move.stockBefore.cost, previous.get(move.id) ?? zeroCost());
      const revised = addCost(before, pool);
      if (costTotal(revised) < 0) throw new Error('This adjustment would make historical inventory value negative.');
      const previousIssue = allocateCost(before, move.quantity, move.stockBefore.quantity);
      if (!empty(addCost(previousIssue, adjustedMovementCost(data, move), -1))) {
        throw new Error('The posted issue ' + move.sourceRef + ' differs from its moving-average cost trace. Reconcile it before repricing.');
      }
      correction = addCost(allocateCost(revised, move.quantity, move.stockBefore.quantity), previousIssue, -1);
    } else if (!empty(pool) && averageCostedIn(move)) {
      // A count gain or an untraced customer return came in at the running average: it follows the revised average.
      const before = addCost(move.stockBefore!.cost, previous.get(move.id) ?? zeroCost());
      const revised = addCost(before, pool);
      const value = paise(costTotal(revised) / 100 / move.stockBefore!.quantity * move.quantity);
      if (value < 0) throw new Error('This adjustment would make historical inventory value negative.');
      correction = addCost(scaleCost(revised, value), adjustedMovementCost(data, move), -1);
    } else if (pending && !move.reversesMovementId && move.direction === 'in' && batch?.outputItemId === move.itemId) {
      correction = pending;
      batches.delete(batch.id);
    }
    if (!empty(pool) || !empty(correction)) {
      if (!move.stockBefore || !move.stockAfter || !move.cost) throw new Error('The affected movement ' + move.sourceRef + ' has incomplete valuation history.');
      const nextPool = addCost(pool, correction, move.direction === 'in' ? 1 : -1);
      const revisedMove = addCost(adjustedMovementCost(data, move), correction);
      if (costTotal(revisedMove) < 0) throw new Error('This adjustment would make ' + move.sourceRef + ' negative.');
      pools.set(move.itemId, nextPool);
      changes.set(move.id, { movementId: move.id, cost: correction, before: pool });
    }
    if (empty(correction)) continue;
    if (batch && move.direction === 'out' && !move.reversesMovementId) batches.set(batch.id, addCost(pending ?? zeroCost(), correction));
    else if (move.direction === 'out' && !move.reversesMovementId && !['sales_invoice', 'sales_return', 'purchase_return', 'scrap_adjustment', 'damage_repair'].includes(move.sourceType)) {
      throw new Error('Review the cost destination for ' + move.sourceRef + '.');
    }
  }
  if ([...batches.values()].some(cost => !empty(cost))) throw new Error('A dependent batch has no costed output.');
  if (data.costAdjustments?.some(note => note.date > date && (note.stockChanges.some(line => pools.has(line.itemId)) ||
    note.movementChanges.some(line => changes.has(line.movementId))))) {
    throw new Error('This adjustment would precede a later correction in the same cost trace.');
  }
  const stockChanges: CostAdjustment['stockChanges'] = [];
  const items = data.items.map(item => {
    const cost = pools.get(item.id);
    if (!cost || empty(cost)) return item;
    stockChanges.push({ itemId: item.id, cost });
    return withInventoryCost(item, item.onHand, addCost(itemCost(item), cost));
  });
  // Restate: book each changed stock entry on its own date, so every month shows what it would have shown had the
  // rate been right first time. The supplier or payroll side lands on the receipt, bill or batch date.
  const byDate = new Map<string, Map<string, { name: string; value: number }>>();
  function account(day: string, code: string, name: string, value: number) {
    if (!value) return;
    const amounts = byDate.get(day) ?? new Map<string, { name: string; value: number }>();
    amounts.set(code, { name, value: (amounts.get(code)?.value ?? 0) + value });
    byDate.set(day, amounts);
  }
  const itemsById = new Map(data.items.map(item => [item.id, item]));
  for (const change of changes.values()) {
    const move = originals.get(change.movementId)!;
    const value = costTotal(change.cost);
    if (!value) continue;
    const asset = stockAsset(itemsById.get(move.itemId)!);
    account(move.date, asset.accountCode, asset.accountName, move.direction === 'in' ? value : -value);
    const batch = move.productionRunId ? data.productionRuns.find(run => run.id === move.productionRunId) : undefined;
    if (batch && move.direction === 'out' && !move.reversesMovementId) continue;
    const expense = move.sourceType === 'sales_invoice' || move.sourceType === 'sales_return' ? ['5010', 'Cost of Goods Sold']
      : move.sourceType === 'purchase_return' ? ['5130', 'Purchase Return Variance']
        : move.sourceType === 'scrap_adjustment' ? ['5140', 'Inventory Count Variance']
          : move.sourceType === 'damage_repair' ? ['5150', 'Warranty & Repair Cost'] : undefined;
    if (expense) account(move.date, expense[0], expense[1], move.direction === 'out' ? value : -value);
  }
  const ledgerDate = offset.ledgerDate && offset.ledgerDate > source.date ? offset.ledgerDate : source.date;
  if (ledgerDate !== source.date) {
    // Received first and billed later: goods received not invoiced carries the change until the bill date.
    account(source.date, '2025', 'Goods Received Not Invoiced', -delta);
    account(ledgerDate, '2025', 'Goods Received Not Invoiced', delta);
  }
  account(ledgerDate, offset.code, offset.name, -delta);
  for (const [day, amounts] of byDate) {
    if ([...amounts.values()].reduce((total, entry) => total + entry.value, 0) !== 0) {
      throw new Error('The correction does not balance on ' + day + '. Review the stock entries posted that day before repricing.');
    }
  }
  const number = documentNumber(details.productionRunId ? 'LCA' : 'PCA', date, (data.costAdjustments ?? []).map(note => note.number));
  const note: CostAdjustment = { ...details, number, stockChanges, movementChanges: [...changes.values()], restated: true, ledgerDate };
  const accounts = [...data.accounts];
  for (const amounts of byDate.values()) {
    for (const code of ['5130', '5140', '5150']) {
      if (amounts.get(code)?.value && !accounts.some(entry => entry.code === code)) {
        accounts.push({ code, name: amounts.get(code)!.name, type: 'COGS', balance: 0 });
      }
    }
  }
  let next: ErpSeedData = { ...data, accounts, items, costAdjustments: [note, ...(data.costAdjustments ?? [])],
    suppliers: data.suppliers.map(supplier => offset.supplierId && supplier.id === offset.supplierId
      ? { ...supplier, payableBalance: (paise(supplier.payableBalance) + delta) / 100 } : supplier) };
  const days = [...byDate.keys()].sort();
  const closed = days.find(day => data.accountingClosedThrough && day <= data.accountingClosedThrough);
  if (closed) throw new Error('This correction restates ' + closed + ', but accounting is closed through ' + data.accountingClosedThrough + '. Reopen that period first.');
  days.forEach((day, index) => {
    const amounts = byDate.get(day)!;
    const lines: JournalLine[] = [...amounts].filter(([, entry]) => entry.value).map(([accountCode, entry]) => ({
      accountCode, accountName: next.accounts.find(account => account.code === accountCode)?.name ?? entry.name,
      debit: Math.max(0, entry.value) / 100, credit: Math.max(0, -entry.value) / 100,
    }));
    if (!lines.length) return;
    next = appendJournal(next, {
      id: 'je-' + id + (index ? '-' + index : ''), entryNo: documentNumber('JV', day, next.journalEntries.map(entry => entry.entryNo)), date: day,
      sourceRef: number, relatedRef: offset.relatedRef, supplierId: amounts.has(offset.code) ? offset.supplierId : undefined,
      category: 'adjustment', description: offset.label + ' · ' + source.sourceRef + ' · ' + reason + (day !== date ? ' · restated to ' + day : ''), lines,
    });
  });
  return { reference: number, data: next };
}
