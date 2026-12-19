/** What each stored list is called on screen, one record at a time. */
export const COLLECTION_LABELS: Record<string, string> = {
  items: 'Item', boms: 'Recipe', suppliers: 'Supplier', dealers: 'Customer', employees: 'Employee',
  accounts: 'Account', accountCategories: 'Account category', purchaseOrders: 'Purchase order',
  goodsReceipts: 'Goods receipt', purchaseInvoices: 'Supplier invoice', purchaseReturns: 'Purchase return',
  stockMovements: 'Stock movement', productionRuns: 'Production batch', workShifts: 'Shift', attendance: 'Attendance',
  leaveRequests: 'Leave request', pieceRates: 'Piece rate', thekaLines: 'Theka line', thekaExceptions: 'Theka exception',
  salesOrders: 'Sales order', salesInvoices: 'Sales invoice', salesReturns: 'Sales return', dispatches: 'Dispatch',
  customerReceipts: 'Customer receipt', customerRefunds: 'Customer refund', salesPriceNotes: 'Price note',
  costAdjustments: 'Cost adjustment', expenses: 'Expense', payments: 'Payment', journalEntries: 'Journal entry',
  parchis: 'Parchi', partyOpenings: 'Opening balance', entryCorrections: 'Entry correction', _settings: 'Setting',
  duplicateDispatchNotes: 'Duplicate dispatch note', priceLists: 'Price list', damageClaims: 'Damage claim', productCategories: 'Product category',
};

export const collectionLabel = (collection: string) =>
  COLLECTION_LABELS[collection] ?? collection.replace(/([A-Z])/g, ' $1').replace(/^./, letter => letter.toUpperCase());

/** Lists that change as a side effect of another record: named only when nothing else changed. */
const FOLLOW_ON = new Set(['journalEntries', 'stockMovements', 'accounts', '_settings']);

/** The notice shown when another user's save arrives, such as "Ahmed saved changes · Attendance, Theka line". */
export function remoteChangeNotice(change: { name: string | null; collections: string[] }) {
  const main = change.collections.filter(collection => !FOLLOW_ON.has(collection));
  const shown = (main.length ? main : change.collections).map(collectionLabel);
  const detail = shown.length > 3 ? shown.slice(0, 3).join(', ') + ' and ' + (shown.length - 3) + ' more' : shown.join(', ');
  return { title: (change.name?.trim() || 'Another user') + ' saved changes', detail: detail ? 'Updated here: ' + detail : 'Updated here.' };
}
