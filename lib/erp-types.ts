export type UserRole =
  | 'owner_admin'
  | 'production_supervisor'
  | 'accounts_officer'
  | 'dispatch_clerk';


export type NavSectionId =
  | 'dashboard'
  | 'master_data'
  | 'catalog'
  | 'purchasing'
  | 'inventory'
  | 'production'
  | 'sales'
  | 'hr_payroll'
  | 'finance'
  | 'reports'
  | 'settings';

export type SubPageId =
  // Dashboard
  | 'overview'
  // Catalog
  | 'items'
  | 'units_categories'
  | 'product_categories'
  | 'departments_operations'
  | 'boms'
  // Purchasing & Inventory
  | 'suppliers'
  | 'purchase_orders'
  | 'goods_receipts'
  | 'purchase_invoices'
  | 'debit_notes'
  | 'supplier_materials'
  | 'stock'
  | 'stock_movements'
  | 'scrap_adjustments'
  // Production
  | 'production_runs'
  | 'motor_winding'
  | 'fan_assembly'
  | 'quality_wastage'
  // Sales
  | 'customers_dealers'
  | 'sales_orders'
  | 'sales_invoices'
  | 'sales_returns'
  | 'price_lists'
  | 'finished_goods_to_customers'
  | 'dispatch'
  | 'customer_receipts'
  | 'payment_collections'
  | 'damage_claims'
  // HR & Payroll
  | 'employees'
  | 'attendance'
  | 'shifts_leave'
  | 'pay_agreements'
  | 'piece_rates'
  | 'crews'
  | 'thursday_theka'
  | 'other_payroll'
  // Finance & Reports
  | 'accounts'
  | 'expenses'
  | 'payments'
  | 'general_ledger'
  | 'profit_loss'
  | 'inventory_valuation'
  | 'cogs'
  | 'receivables_payables'
  // Settings
  | 'factory_setup'
  | 'users_roles'
  | 'approval_rules'
  | 'accounting_periods'
  | 'change_history'
  // Parchi
  | 'parchi'
  | 'parchi_report'
  // Reports
  | 'report_library'
  | 'financial_reports'
  | 'sales_reports'
  | 'purchase_reports'
  | 'expense_reports'
  | 'party_reports'
  | 'inventory_reports'
  | 'production_reports'
  | 'payroll_reports';

export type BaseUnit = 'kg' | 'pcs' | 'unit' | 'set' | 'm' | 'L';

export type ItemKind = 'fan' | 'motor' | 'wire' | 'component' | 'consumable' | 'packaging' | 'scrap';
export type FanFamily = 'ceiling' | 'bracket' | 'pedestal' | 'table' | 'exhaust' | 'box_louver' | 'false_ceiling' | 'circomatic';

export interface ItemProfile {
  kind: ItemKind;
  subtype: string;
  fanFamily?: FanFamily;
  tracking: 'none' | 'lot' | 'spool' | 'serial';
  location: string;
  specs: Record<string, string>;
  purchasePack?: { name: string; quantity: number };
  supplierReference?: string;
  barcode?: string;
  compatibleFanIds?: string[];
  /** Finished products: the product category that sets the item's fields and code prefix. */
  categoryId?: string;
}

export type CategoryFieldType = 'text' | 'number' | 'choice';
export interface CategoryField {
  key: string;
  label: string;
  type: CategoryFieldType;
  required: boolean;
  choices?: string[];
}

/** A kind of finished product the factory makes (ceiling fan, washing machine, heater ...), set up by the owner. */
export interface ProductCategory {
  id: string;
  name: string;
  /** Item code prefix, e.g. FAN or WM. Codes run per prefix and never change once issued. */
  prefix: string;
  unit: 'pcs' | 'set';
  location: string;
  /** Recipes for this category must include a motor or other sub-assembly. */
  needsMotor: boolean;
  status: 'active' | 'inactive';
  fields: CategoryField[];
  /** Built-in fan categories map the older fan families onto categories. */
  fanFamily?: FanFamily;
}

export type ItemRole =
  | 'raw_material'
  | 'subassembly'
  | 'finished_good'
  | 'recoverable_scrap';

export type ItemStatus = 'active' | 'inactive' | 'draft';

export interface CatalogItem {
  id: string;
  sku: string;
  name: string;
  role: ItemRole;
  category: string;
  baseUnit: BaseUnit;
  status: ItemStatus;
  onHand: number;
  heldQty?: number;
  weightedAvgCost: number; // PKR per baseUnit
  inventoryCost?: InventoryCost;
  reorderLevel: number;
  specNote?: string;
  profile?: ItemProfile;
}

/** Integer paise, split by the source of cost. */
export type InventoryCost = Record<'materials' | 'winding' | 'assembly' | 'overhead' | 'scrap' | 'unclassified', number>;

export type ConsumptionMode = 'measured_weight' | 'actual_issue' | 'auto_backflush';

export interface BomLine {
  id: string;
  componentItemId: string;
  qtyPerParent: number;
  unit: BaseUnit;
  consumptionMode: ConsumptionMode;
  allowancePct: number;
}

export interface BomRevision {
  id: string;
  code: string;
  parentItemId: string;
  level: 1 | 2; // 1 = Winding (Materials -> Wound Motor), 2 = Assembly (Wound Motor + Parts -> Finished Fan)
  revision: string;
  status: 'active' | 'draft' | 'archived';
  effectiveDate: string;
  notes: string;
  lines: BomLine[];
}

/** Contact, tax and status details shared by customers and suppliers. All optional so older records stay valid. */
export interface PartyDetails {
  /** The name written in Urdu, read out by spoken reminders. */
  urduName?: string;
  contactPerson?: string;
  mobile?: string;
  email?: string;
  address?: string;
  province?: string;
  /** National Tax Number (FBR), 7 digits plus check digit. */
  ntn?: string;
  /** Sales Tax Registration Number (FBR), 13 digits. */
  strn?: string;
  /** Computerised National Identity Card, 00000-0000000-0. */
  cnic?: string;
  status?: 'active' | 'inactive';
  notes?: string;
}

export interface Supplier extends PartyDetails {
  id: string;
  code: string;
  name: string;
  city: string;
  specialty: string;
  phone: string;
  payableBalance: number;
  paymentTermsDays: number;
  bankName?: string;
  bankAccountTitle?: string;
  iban?: string;
}

/** Balance carried in from before the ERP. Positive = normal side (customer owes us / we owe the supplier); negative = advance. */
export interface PartyOpening {
  id: string;
  number: string;
  side: 'ar' | 'ap';
  partyId: string;
  date: string;
  dueDate: string;
  amount: number;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  supplierId: string;
  date: string;
  expectedDate: string;
  status: 'open' | 'partially_received' | 'received';
  itemId: string;
  orderedQty: number;
  unitPrice: number;
}

export interface GoodsReceipt {
  id: string;
  deliveryId?: string;
  grnNumber: string;
  poNumber: string;
  supplierId: string;
  date: string;
  itemId: string;
  orderedQty: number;
  receivedQty: number;
  grossWeightKg?: number;
  tareWeightKg?: number;
  measuredNetWeightKg?: number;
  supplierLot?: string;
  spoolCount?: number;
  vehicleNumber?: string;
  driverName?: string;
  unitPrice: number;
  landedCost: number;
  status: 'draft' | 'posted';
  reversedDate?: string;
  notes: string;
}

export interface PurchaseInvoice {
  id: string;
  invoiceNumber: string;
  supplierReference?: string;
  receiptNumbers?: string[];
  vehicleNumber?: string;
  driverName?: string;
  notes?: string;
  supplierId: string;
  poNumber: string;
  grnNumber: string;
  date: string;
  dueDate: string;
  subtotal: number;
  landedCost: number;
  totalAmount: number;
  paidAmount: number;
  matchStatus: 'matched' | 'variance_review' | 'pending';
  status: 'unpaid' | 'partial' | 'paid';
  reversal?: { number: string; date: string };
}

export type ManualReturnReference = { partyId: string; itemId: string; reference: string; rate: number };

export type PurchaseReturn = {
  id: string;
  number: string;
  date: string;
  quantity: number;
  credit: number;
  reason: string;
  reversal?: { number: string; date: string };
} & ({ receiptId: string; invoiceId?: string; manual?: never } | { manual: ManualReturnReference; receiptId?: never; invoiceId?: never });

export type MovementSource =
  | 'goods_receipt'
  | 'purchase_return'
  | 'motor_winding'
  | 'fan_assembly'
  | 'sales_invoice'
  | 'sales_return'
  | 'quality_hold'
  | 'quality_release'
  | 'scrap_adjustment'
  /** Spare parts used, or a new unit given, to settle a damage claim. */
  | 'damage_repair';

export interface StockMovement {
  id: string;
  date: string;
  itemId: string;
  direction: 'in' | 'out';
  quantity: number;
  unit: BaseUnit;
  unitCost: number;
  totalValue: number;
  sourceType: MovementSource;
  sourceRef: string;
  notes: string;
  averageCostBefore?: number;
  productionRunId?: string;
  bomId?: string;
  lot?: string;
  stockBefore?: { quantity: number; cost: InventoryCost };
  stockAfter?: { quantity: number; cost: InventoryCost };
  cost?: InventoryCost;
  costSourceMovementId?: string;
  reversesMovementId?: string;
  /** A supplier return valued at what was paid for the goods (receipt cost or credited rate), not at the running average. */
  receiptCosted?: true;
}

export type ProductionStatus = 'draft' | 'pending_approval' | 'posted' | 'reversed';

export interface ProductionConsumptionLine {
  itemId: string;
  proposedQty: number;
  actualQty: number;
  extraRejectedQty: number;
  unit: BaseUnit;
  unitCost: number;
  issuedQty?: number;
  returnedQty?: number;
  receiptRef?: string;
  postedValue?: number;
}

export interface ProductionRun {
  id: string;
  batchNumber: string;
  stage: 'winding' | 'assembly';
  date: string;
  outputItemId: string;
  bomId: string;
  crewId: string;
  crewName: string;
  plannedQty: number;
  goodQty: number;
  rejectQty: number;
  plannedCopperKg?: number;
  actualCopperKg?: number;
  recoverableScrapKg?: number;
  scrapLines?: ProductionScrapLine[];
  consumptionLines: ProductionConsumptionLine[];
  pieceRate: number;
  directLaborCost: number;
  materialCost: number;
  scrapCredit: number;
  unitOutputCost: number;
  status: ProductionStatus;
  notes?: string;
  varianceReason?: string;
  /** Accepted units made by each person in the crew; each is paid for their own units. */
  workerOutput?: WorkerOutput[];
}

export interface WorkerOutput {
  employeeId: string;
  employeeName: string;
  goodQty: number;
}

export interface ProductionScrapLine {
  itemId: string;
  quantity: number;
  unit: BaseUnit;
  unitCost: number;
}

export type EarningMethod =
  | 'monthly_salary'
  | 'daily_wage'
  | 'fixed_weekly'
  | 'theka_piece_rate';

export type PaymentSchedule = 'monthly' | 'weekly_thursday' | 'bi_weekly';

export interface WorkShift {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
}

export interface Employee {
  id: string;
  code: string;
  name: string;
  department: string; // a name from the departments list
  designation: string;
  crewId?: string;
  crewName?: string;
  earningMethod: EarningMethod;
  paymentSchedule: PaymentSchedule;
  baseRate: number; // monthly salary, daily wage, weekly wage, or piece rate reference
  shift: string; // Shift ID or legacy shift label
  cnic: string;
  bankName: string;
  bankAccount: string;
  phone: string;
  startDate?: string;
  status: 'active' | 'on_leave';
}

export type AttendanceCode = 'P' | 'A' | 'H' | 'L' | 'OT';

export interface AttendanceTimes {
  checkIn?: string;
  checkOut?: string;
  checkOutNextDay?: boolean;
  scheduledMinutes?: number | null;
}

export interface AttendanceRecord {
  employeeId: string;
  days: Record<string, AttendanceCode>; // YYYY-MM-DD -> code
  times?: Record<string, AttendanceTimes>;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  fromDate: string;
  toDate: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
}

/** Production stage a department or piece-rate operation belongs to. */
export type WorkStage = 'winding' | 'assembly' | 'none';

export interface Department { id: string; name: string; stage: WorkStage; status: 'active' | 'inactive'; }
export interface WorkOperation { id: string; name: string; stage: WorkStage; status: 'active' | 'inactive'; }

export interface PieceRateRule {
  id: string;
  operation: string; // a name from the operations list
  modelCode: string;
  modelName: string;
  ratePerGoodUnit: number;
  effectiveFrom: string;
  status: 'active' | 'missing_rate';
}

export interface ThekaException {
  id: string;
  crewId: string;
  crewName: string;
  type: 'missing_rate' | 'unapproved_output' | 'disputed_count';
  description: string;
  affectedBatch?: string;
  resolutionNote?: string;
  resolved: boolean;
}

export interface CrewSplitAllocation {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  designation: string;
  /** Accepted units this person made in the week. Missing on pay approved before pay by units. */
  units?: number;
  /** Share of the crew's pay in percent, for information. */
  splitPct: number;
  grossShare: number;
  netShare: number;
  bankAccount: string;
}

export interface ThekaPayrollLine {
  id: string;
  crewId: string;
  crewName: string;
  department: string;
  operation: string;
  approvedUnits: number;
  rate: number;
  grossEarnings: number;
  adjustments: number; // negative for deductions, positive for bonuses
  payDate?: string;
  adjustmentReason?: string;
  adjustmentBaseline?: number;
  approvedAt?: string;
  reopenReason?: string;
  adjustmentJournalRef?: string;
  crewSplits?: CrewSplitAllocation[];
  netPay: number;
  batchNumbers: string[];
  approvalStatus: 'pending' | 'approved';
  paymentStatus: 'unpaid' | 'paid_cash' | 'paid_bank';
  paidDate?: string;
  paymentRef?: string;
}

export type CustomerType = 'dealer' | 'distributor' | 'retailer' | 'walk_in';

export interface Dealer extends PartyDetails {
  id: string;
  code: string;
  name: string;
  city: string;
  territory: string;
  creditLimit: number;
  outstandingBalance: number;
  overdueAmount: number;
  phone: string;
  customerType?: CustomerType;
  paymentTermsDays?: number;
}

export interface OrderLineReference {
  orderId?: string;
  externalOrderReference?: string;
}

/** What a sales line can say about its product beyond the items list. */
export interface SaleLineText {
  /** The product name typed on the order or invoice, when it is not in the items list. `itemId` is then empty. */
  description?: string;
  /** Model or specification, printed under the product name. */
  specification?: string;
  /** The unit typed for a product that is not in the items list. */
  unit?: string;
  /** Billed without taking stock out, so the line has no stock movement and no cost. Always set on a posted typed product. */
  noStock?: boolean;
}

export interface SalesInvoiceLine extends OrderLineReference, SaleLineText {
  itemId: string;
  qty: number;
  unitPrice: number;
  unitCogs: number;
  lineTotal: number;
  lineCogs: number;
  stockMovementId?: string;
}

export interface SalesInvoiceDetails {
  notes: string;
  vehicleNumber: string;
  driverName: string;
}

export interface SalesInvoiceCorrection {
  id: string;
  at: string;
  role: UserRole;
  reason: string;
  before: SalesInvoiceDetails & { discount?: number; items?: string; previousBalance?: string };
  after: SalesInvoiceDetails & { discount?: number; items?: string; previousBalance?: string };
}

/**
 * What the customer owed before an invoice, printed on it with the new total. 'records' reads the customer's account;
 * 'typed' prints the amount entered and never changes the account.
 */
export type PreviousBalance = { source: 'records' } | { source: 'typed'; amount: number };

export interface SalesInvoice {
  id: string;
  invoiceNumber: string;
  dealerId: string;
  salesOrderId?: string;
  externalOrderReference?: string;
  notes?: string;
  vehicleNumber?: string;
  driverName?: string;
  detailCorrections?: SalesInvoiceCorrection[];
  date: string;
  dueDate: string;
  lines: SalesInvoiceLine[];
  subtotal: number;
  discount: number;
  /** Set when the discount was entered as a percentage of the subtotal. */
  discountPercent?: number;
  /** Sales tax rate in percent, charged on the subtotal after discount. */
  taxRate?: number;
  /** Sales tax amount; the total is subtotal − discount + tax. */
  tax?: number;
  totalAmount: number;
  paidAmount: number;
  totalCogs: number;
  stockIssueRef: string;
  dispatchStatus: 'ready_to_ship' | 'dispatched' | 'delivered';
  status: 'draft' | 'posted';
  /** Left out when no previous balance is printed. */
  previousBalance?: PreviousBalance;
  voidedDate?: string;
}

export interface SalesPriceNote {
  id: string;
  number: string;
  invoiceId: string;
  date: string;
  unitPrices: number[];
  discount: number;
  amount: number; // Signed amount payable by the customer
  reason: string;
  role: UserRole;
  at: string;
  voidsInvoice?: boolean;
  /** The revenue change per invoice line, excluding sales tax (PKR). Adds up to the note's revenue posting. */
  lineRevenue?: number[];
  /** Set when the correction is booked on the invoice's own date (restated) rather than on the day it was entered. */
  postedDate?: string;
}

export interface CostAdjustment {
  id: string;
  number: string;
  invoiceId?: string;
  receiptId?: string;
  productionRunId?: string;
  date: string;
  rate: number;
  landedCost: number;
  amount: number;
  reason: string;
  movementChanges: { movementId: string; cost: InventoryCost; before?: InventoryCost }[];
  stockChanges: { itemId: string; cost: InventoryCost }[];
  /**
   * Restated corrections are booked on the original dates: each changed stock entry on its own date, and the supplier
   * or payroll side on the receipt, bill or batch date (`ledgerDate`). Older corrections carry neither and sit on `date`.
   */
  restated?: boolean;
  ledgerDate?: string;
}

export interface DispatchRecord {
  id: string;
  dispatchNumber: string;
  invoiceNumber: string;
  dealerId: string;
  date: string;
  dispatchedDate?: string;
  vehicleNumber: string;
  driverName?: string;
  biltyNumber: string;
  cartons: number;
  status: 'ready_to_ship' | 'dispatched' | 'delivered';
}

export interface SalesOrderLine extends OrderLineReference, SaleLineText {
  itemId: string;
  quantity: number;
  unitPrice: number;
}

export type SalesOrder = {
  id: string;
  number: string;
  dealerId: string;
  date: string;
  deliveryDate?: string;
} & ({ lines: SalesOrderLine[] } | SalesOrderLine);

export type SalesReturn = {
  id: string;
  number: string;
  date: string;
  quantity: number;
  credit: number;
  /** Part of `credit` that reverses sales tax charged on the invoice. */
  tax?: number;
  recoveredCost: number;
  condition?: 'saleable' | 'quarantine';
  /** The line was billed without stock, so the return is a credit only and moves no stock. */
  noStock?: boolean;
  reason: string;
  reversal?: { number: string; date: string };
} & ({ invoiceId: string; lineIndex: number; manual?: never } | { manual: ManualReturnReference; invoiceId?: never; lineIndex?: never });

/** Whose fault the damage was, as decided at inspection. */
export type DamageFault = 'company' | 'customer';
/**
 * What the factory did. For the customer's own goods: repaired, replaced with a new unit, or sent back
 * unrepaired. For a unit taken back on a sales return (held in stock): repaired and put back into saleable
 * stock, or written off as scrap.
 */
export type DamageAction = 'repair' | 'replace' | 'no_repair' | 'restock' | 'scrap';

/** One line of a damage invoice billed to the customer. */
export interface DamageInvoiceLine {
  description: string;
  itemId?: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
}

/**
 * A damaged fan, motor or part a customer sends back. Sent for repair, it stays the customer's goods and
 * never enters stock. Taken back on a sales return held for inspection, it is already in stock on quality
 * hold and the claim decides what becomes of it. Parts used and new units given leave stock at their cost,
 * which falls on the company; when the customer caused the damage they are billed on a damage invoice.
 */
export interface DamageClaim {
  id: string;
  number: string;
  dealerId: string;
  receivedDate: string;
  /** The product the damaged unit belongs to. */
  itemId: string;
  quantity: number;
  /** What came in: the motor only, the complete fan, or another part. */
  received: 'motor' | 'complete_fan' | 'other';
  /** The sale invoice, if known. */
  invoiceNumber?: string;
  complaint: string;
  recordedBy: UserRole;
  /** Set when the claim comes from a sales return held for inspection: the unit is in stock, on hold. */
  source?: { salesReturnId: string; salesReturnNumber: string; credit: number };
  inspection?: { date: string; finding: string; fault: DamageFault; by: UserRole };
  resolution?: {
    date: string;
    action: DamageAction;
    /** Spare parts taken from stock, at their cost on the day, and the rate billed for each when billed. */
    parts: { itemId: string; quantity: number; value: number; billRate?: number }[];
    /** Cost of new units given in place of the damaged ones. */
    replacementValue: number;
    /** Cost of returned units written off as scrap. */
    scrapValue?: number;
    /** Total billed to the customer (the damage invoice total). */
    charge: number;
    labour?: number;
    invoice?: { number: string; lines: DamageInvoiceLine[] };
    notes?: string;
    journalNumber?: string;
    by: UserRole;
  };
  /** When the repaired, replaced or unrepaired goods went back to the customer. */
  returned?: { date: string; reference?: string };
  cancelled?: { date: string; reason: string };
}

export interface CustomerReceipt {
  id: string;
  receiptNumber: string;
  dealerId: string;
  invoiceNumber: string;
  manualInvoice?: boolean;
  date: string;
  amount: number;
  method: 'Bank Transfer' | 'Cheque' | 'Cash' | 'Paid to supplier';
  reference: string;
  reversal?: { number: string; date: string };
  /** Not tied to any bill: it lowers the customer's balance, or stands as their advance. */
  onAccount?: boolean;
  /** The supplier who received the money, when the customer paid them instead of us. */
  direct?: { partyId: string; partyName: string };
}

export interface CustomerRefund {
  id: string;
  number: string;
  invoiceId: string;
  date: string;
  method: 'Cash' | 'Bank Transfer';
  amount: number;
  reason: string;
}

export interface AccountCategory {
  id: string;
  name: string;
  type: AccountHead['type'];
}

export interface AccountHead {
  categoryId?: string;
  liquidity?: 'cash' | 'bank';
  code: string;
  name: string;
  type: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'COGS' | 'Expense';
  balance: number;
}

export interface ExpenseRecord {
  id: string;
  voucherNo: string;
  date: string;
  category: string;
  description: string;
  amount: number;
  paymentStatus: 'paid' | 'payable';
}

/** A settlement (money actually received or paid) recorded against a parchi. */
export interface ParchiSettlement {
  id: string;
  number: string;
  date: string;
  amount: number;
  method: 'Cash' | 'Bank Transfer' | 'Cheque';
  reference?: string;
  reversal?: { number: string; date: string; reason: string };
}

/**
 * A parchi: a slip recording a payment or settlement commitment with a customer or supplier.
 * Issuing or receiving one posts nothing; only its settlements move cash and the party balance.
 */
export interface Parchi {
  id: string;
  number: string;
  /** issued: the company will pay the party. received: the party will pay the company. */
  direction: 'issued' | 'received';
  partyType: 'customer' | 'supplier';
  partyId: string;
  amount: number;
  issueDate: string;
  dueDate: string;
  /** The number written on the paper slip, if any. */
  slipNumber?: string;
  notes?: string;
  settlements: ParchiSettlement[];
  cancelled?: { date: string; reason: string };
}

export interface PaymentVoucher {
  id: string;
  voucherNo: string;
  date: string;
  payeeType: 'supplier' | 'thursday_theka' | 'expense';
  payeeName: string;
  linkedRef: string;
  method: 'Cash' | 'Bank Transfer' | 'Cheque' | 'Paid by customer';
  amount: number;
  reconciled: boolean;
  reversal?: { number: string; date: string };
  /** The supplier's id when the payment is not tied to any bill: it lowers what we owe them, or stands as our advance. */
  onAccount?: string;
  /** The customer who paid this supplier for us. No cash or bank account moved. */
  direct?: { partyId: string; partyName: string };
}

export interface JournalLine {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
}

export interface JournalEntry {
  cashbook?: { kind: 'receipt' | 'payment'; cashCode: string; offsetCode: string; memo: string };
  id: string;
  entryNo: string;
  date: string;
  sourceRef: string;
  relatedRef?: string;
  reversesEntryId?: string;
  dealerId?: string;
  supplierId?: string;
  description: string;
  category: 'sales' | 'cogs' | 'production' | 'purchasing' | 'payroll' | 'expense' | 'receipt' | 'adjustment';
  lines: JournalLine[];
}

