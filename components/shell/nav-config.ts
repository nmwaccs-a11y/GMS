import {
  LayoutGrid,
  Package,
  Truck,
  Factory,
  Receipt,
  Users,
  BarChart3,
  Settings,
  Database,
  PieChart,
  Wallet,
  Boxes,
  type LucideIcon,
} from '@/components/ui/icons';
import type { NavSectionId, SubPageId } from '@/lib/erp-types';

export interface NavChildItem {
  id: SubPageId;
  label: string;
  description: string;
  /** Reachable by link and search, but not listed in the sidebar. */
  hidden?: boolean;
  /** The sidebar entry to highlight while a hidden page is open. */
  parent?: SubPageId;
  /** A tab of another page: the sidebar highlights that page while this one is open. */
  tabOf?: SubPageId;
  /** Sidebar wording when the entry opens a page with tabs for its hidden sibling pages. */
  navLabel?: string;
}

export interface NavGroupConfig {
  id: NavSectionId;
  label: string;
  icon: LucideIcon;
  defaultSubpage: SubPageId;
  flat?: boolean;
  children: NavChildItem[];
}

export const ERP_NAVIGATION: NavGroupConfig[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutGrid,
    defaultSubpage: 'overview',
    children: [],
  },
  {
    id: 'purchasing',
    label: 'Purchasing',
    icon: Truck,
    defaultSubpage: 'purchase_orders',
    children: [
      { id: 'purchase_orders', label: 'Purchase orders', description: 'Open and received raw material orders', hidden: true },
      { id: 'goods_receipts', label: 'Goods receipts', description: 'Receive a purchase order and record its supplier invoice', hidden: true },
      { id: 'purchase_invoices', label: 'Supplier invoices', description: 'Match bills against orders and deliveries', hidden: true },
      { id: 'debit_notes', label: 'Purchase returns', description: 'Return material to a supplier', hidden: true },
      { id: 'supplier_materials', label: 'Material deliveries', description: 'Browse raw material deliveries by date', hidden: true },
    ],
  },
  {
    id: 'production',
    label: 'Production',
    icon: Factory,
    defaultSubpage: 'production_runs',
    children: [
      { id: 'production_runs', label: 'Production batches', description: 'Find sub-assembly and final assembly batches and review approvals' },
      { id: 'motor_winding', label: 'Sub-assembly', description: 'Motor winding and other sub-assemblies: materials, good units, rejects and scrap' },
      { id: 'fan_assembly', label: 'Final assembly', description: 'Finished products from sub-assemblies and parts, shortages and extra parts' },
      { id: 'quality_wastage', label: 'Rejects & scrap', description: 'Review rejected output and collect reusable scrap' },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory',
    icon: Boxes,
    defaultSubpage: 'stock',
    children: [
      { id: 'stock', label: 'Stock on hand', navLabel: 'Stock & movements', description: 'Available quantities, low stock, and average cost' },
      { id: 'stock_movements', label: 'Stock movements', description: 'Traceable ledger across receipts, floor and sales', hidden: true, tabOf: 'stock' },
      { id: 'scrap_adjustments', label: 'Stock adjustments', description: 'Correct counted stock and review posted adjustments' },
    ],
  },
  {
    id: 'sales',
    label: 'Sales',
    icon: Receipt,
    defaultSubpage: 'sales_orders',
    children: [
      { id: 'sales_orders', label: 'Sales orders', navLabel: 'Orders, invoices & returns', description: 'Create customer orders and track what remains to invoice' },
      { id: 'dispatch', label: 'Dispatch', description: 'Ready-to-ship queue, gate passes and bilty tracking' },
      { id: 'sales_invoices', label: 'Sales invoices', description: 'Post direct invoices and review customer balances', hidden: true, tabOf: 'sales_orders' },
      { id: 'payment_collections', label: 'Payment collections', description: 'Money still to collect from customers, by invoice and due date' },
      { id: 'customer_receipts', label: 'Customer payments', description: 'Record incoming payments from dealers' },
      { id: 'sales_returns', label: 'Sales returns', description: 'Restock returned products and credit their original invoice', hidden: true, tabOf: 'sales_orders' },
      { id: 'damage_claims', label: 'Damage claims', description: 'Damaged fans and motors sent back: inspect, repair or replace, and bill the customer when it was their fault' },
      { id: 'price_lists', label: 'Price lists', description: 'Dealer and retail price lists in Urdu with terms, printed or sent as PDF' },
      { id: 'finished_goods_to_customers', label: 'Products sent to customers', description: 'Review products dispatched and returned by customer and date', hidden: true, tabOf: 'sales_orders' },
    ],
  },
  {
    id: 'hr_payroll',
    label: 'People & payroll',
    icon: Users,
    defaultSubpage: 'attendance',
    children: [
      { id: 'attendance', label: 'Attendance', description: 'Daily shift attendance and overtime register' },
      { id: 'shifts_leave', label: 'Shifts', description: 'Manage employee shift schedules' },
      { id: 'crews', label: 'Crews', description: 'Piecework crews, their people and the units each person makes' },
      { id: 'thursday_theka', label: 'Thursday piecework pay', description: 'Review, approve, and record Thursday theka wages' },
      { id: 'other_payroll', label: 'Salary & wage payroll', description: 'Monthly, daily, and fixed weekly wages' },
      { id: 'pay_agreements', label: 'Pay agreements', description: 'Earning method separate from payout schedule' },
      { id: 'piece_rates', label: 'Piece rates', description: 'Per-unit winding, assembly and packing theka rates' },
    ],
  },
  {
    id: 'finance',
    label: 'Finance',
    icon: Wallet,
    defaultSubpage: 'expenses',
    children: [
      { id: 'expenses', label: 'Money in & out', description: 'Record expenses, money received and payments made' },
      { id: 'parchi', label: 'Parchi register', description: 'Payment slips issued to or received from customers and suppliers, with settlements' },
      { id: 'payments', label: 'Supplier & payroll payments', navLabel: 'Outgoing payments', description: 'Money paid to suppliers and Thursday piecework crews, with reconciliation' },
      { id: 'general_ledger', label: 'General ledger', description: 'Auto-posted double-entry journals' },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: PieChart,
    defaultSubpage: 'report_library',
    children: [
      { id: 'report_library', label: 'All reports', description: 'Every report in one place, with search' },
      { id: 'financial_reports', label: 'Financial statements', description: 'Profit and loss, balance sheet, trial balance and cash flow' },
      { id: 'sales_reports', label: 'Sales', description: 'Sales by customer, product, category and city, margins, orders and dispatch' },
      { id: 'purchase_reports', label: 'Purchases', description: 'Purchases by supplier and material, rate history and open orders' },
      { id: 'expense_reports', label: 'Expenses', description: 'Spending by expense head, monthly trend and payment vouchers' },
      { id: 'party_reports', label: 'Receivables & payables', description: 'Customer and supplier balances, aging, collections and parchis' },
      { id: 'inventory_reports', label: 'Stock', description: 'Stock value, stock summary, reorder list, slow-moving stock and ledger' },
      { id: 'production_reports', label: 'Production', description: 'Output and yield, copper usage, material variance, crews and wastage' },
      { id: 'payroll_reports', label: 'Payroll & HR', description: 'Thursday piecework pay, attendance and headcount' },
      { id: 'profit_loss', label: 'Profit & loss', description: 'Net sales to COGS, gross profit and net income', hidden: true, parent: 'financial_reports' },
      { id: 'cogs', label: 'Cost of goods sold', description: 'Cost of goods sold (COGS) by dealer invoice', hidden: true, parent: 'financial_reports' },
      { id: 'receivables_payables', label: 'Customer & supplier aging', description: 'Outstanding dealer balances, supplier bills and aging', hidden: true, parent: 'party_reports' },
      { id: 'parchi_report', label: 'Parchi report', description: 'Outstanding, overdue and settled parchis, aging and by party', hidden: true, parent: 'party_reports' },
      { id: 'inventory_valuation', label: 'Stock value', description: 'Current value of materials, sub-assemblies, finished products and scrap', hidden: true, parent: 'inventory_reports' },
    ],
  },
  {
    id: 'master_data',
    label: 'Master data',
    icon: Database,
    defaultSubpage: 'customers_dealers',
    children: [
      { id: 'customers_dealers', label: 'Customers', description: 'Add and edit dealers and customers, codes, credit terms and opening balances' },
      { id: 'suppliers', label: 'Suppliers', description: 'Add and edit suppliers, codes, payment terms, bank details and opening balances' },
      { id: 'items', label: 'Items', description: 'Materials, parts, sub-assemblies, finished products and scrap, with item codes and opening stock' },
      { id: 'product_categories', label: 'Product categories', description: 'Fans, washing machines, heaters and other products: their details and code prefixes' },
      { id: 'boms', label: 'Product recipes', description: 'Bill of materials (BOM) for sub-assemblies and finished products' },
      { id: 'units_categories', label: 'Units & categories', description: 'kg, pcs, unit, set definitions and item groups' },
      { id: 'employees', label: 'Employees', description: 'Worker directory and role-protected profiles' },
      { id: 'departments_operations', label: 'Departments & operations', description: 'Departments, piece-rate operations and the production stage each one belongs to' },
      { id: 'accounts', label: 'Chart of accounts', description: 'Account codes and live ledger balances' },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: Settings,
    defaultSubpage: 'factory_setup',
    children: [
      { id: 'factory_setup', label: 'Factory setup', description: 'Plant profile, PKR currency and copper tolerances' },
      { id: 'users_roles', label: 'Users & permissions', description: 'What each role can view and approve' },
      { id: 'approval_rules', label: 'Approval rules', description: 'Production sign-off and Thursday payroll gates' },
      { id: 'accounting_periods', label: 'Accounting periods', description: 'Fiscal months and closing controls' },
      { id: 'change_history', label: 'Change history', description: 'Every entry, edit and deletion, with who made it' },
    ],
  },
];

/** Sidebar group headings, shown above the first section of each group. */
export const NAV_HEADINGS: Partial<Record<NavSectionId, string>> = {
  master_data: 'Setup', purchasing: 'Daily work', finance: 'Money', settings: 'Administration',
};

/** The section a page lives under now, so older links and bookmarks still open. */
export function sectionForPage(section: NavSectionId, subpage: SubPageId): NavSectionId {
  const owner = ERP_NAVIGATION.find(group => group.children.some(child => child.id === subpage));
  return owner?.id ?? section;
}

/** Which module screen draws a page that was moved into Master data or Reports. */
export const PAGE_VIEW: Partial<Record<SubPageId, Exclude<NavSectionId, 'dashboard' | 'master_data'>>> = {
  customers_dealers: 'sales', suppliers: 'purchasing', items: 'catalog', product_categories: 'catalog', boms: 'catalog', units_categories: 'catalog',
  employees: 'hr_payroll', departments_operations: 'hr_payroll', accounts: 'finance',
  profit_loss: 'finance', receivables_payables: 'finance', inventory_valuation: 'finance', cogs: 'finance', parchi_report: 'finance',
};
