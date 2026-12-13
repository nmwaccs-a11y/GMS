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
    id: 'master_data',
    label: 'Master data',
    icon: Database,
    defaultSubpage: 'customers_dealers',
    children: [
      { id: 'customers_dealers', label: 'Customers', description: 'Add and edit dealers and customers, codes, credit terms and opening balances' },
      { id: 'suppliers', label: 'Suppliers', description: 'Add and edit suppliers, codes, payment terms, bank details and opening balances' },
      { id: 'items', label: 'Items', description: 'Materials, motors, fans and scrap, with item codes and opening stock' },
      { id: 'boms', label: 'Product recipes', description: 'Bill of materials (BOM) for winding motors and assembling fans' },
      { id: 'units_categories', label: 'Units & categories', description: 'kg, pcs, unit, set definitions and item groups' },
      { id: 'employees', label: 'Employees', description: 'Worker directory and role-protected profiles' },
      { id: 'accounts', label: 'Chart of accounts', description: 'Account codes and live ledger balances' },
    ],
  },
  {
    id: 'purchasing',
    label: 'Purchasing',
    icon: Truck,
    defaultSubpage: 'purchase_orders',
    children: [
      { id: 'purchase_orders', label: 'Purchase orders', description: 'Open and received raw material orders' },
      { id: 'goods_receipts', label: 'Goods receipts', description: 'Receive a purchase order and record its supplier invoice' },
      { id: 'purchase_invoices', label: 'Supplier invoices', description: 'Match bills against orders and deliveries' },
      { id: 'debit_notes', label: 'Purchase returns', description: 'Return material to a supplier' },
      { id: 'supplier_materials', label: 'Material deliveries', description: 'Browse raw material deliveries by date' },
    ],
  },
  {
    id: 'production',
    label: 'Production',
    icon: Factory,
    defaultSubpage: 'production_runs',
    children: [
      { id: 'production_runs', label: 'Production batches', description: 'Find winding and assembly batches and review approvals' },
      { id: 'motor_winding', label: 'Motor winding', description: 'Copper issue in kg, good motors, rejects and scrap' },
      { id: 'fan_assembly', label: 'Fan assembly', description: 'BOM revision assembly, shortages and extra parts' },
      { id: 'quality_wastage', label: 'Rejects & scrap', description: 'Review rejected output and collect reusable scrap' },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory',
    icon: Boxes,
    defaultSubpage: 'stock',
    children: [
      { id: 'stock', label: 'Stock on hand', description: 'Available quantities, low stock, and average cost' },
      { id: 'stock_movements', label: 'Stock movements', description: 'Traceable ledger across receipts, floor and sales' },
      { id: 'scrap_adjustments', label: 'Stock adjustments', description: 'Correct counted stock and review posted adjustments' },
    ],
  },
  {
    id: 'sales',
    label: 'Sales',
    icon: Receipt,
    defaultSubpage: 'sales_orders',
    children: [
      { id: 'sales_orders', label: 'Sales orders', description: 'Create customer orders and track what remains to invoice' },
      { id: 'dispatch', label: 'Dispatch', description: 'Ready-to-ship queue, gate passes and bilty tracking' },
      { id: 'sales_invoices', label: 'Sales invoices', description: 'Post direct invoices and review customer balances' },
      { id: 'customer_receipts', label: 'Customer payments', description: 'Record incoming payments from dealers' },
      { id: 'sales_returns', label: 'Sales returns', description: 'Restock returned fans and credit their original invoice' },
      { id: 'finished_goods_to_customers', label: 'Fans sent to customers', description: 'Review fans dispatched and returned by customer and date' },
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
      { id: 'expenses', label: 'Cashbook', description: 'Daily cash and bank balances, receipts, and expenses' },
      { id: 'parchi', label: 'Parchi register', description: 'Payment slips issued to or received from customers and suppliers, with settlements' },
      { id: 'payments', label: 'Payments', description: 'Supplier and Thursday theka payroll reconciliation' },
      { id: 'general_ledger', label: 'General ledger', description: 'Auto-posted double-entry journals' },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: PieChart,
    defaultSubpage: 'profit_loss',
    children: [
      { id: 'profit_loss', label: 'Profit & loss', description: 'Net sales to COGS, gross profit and net income' },
      { id: 'receivables_payables', label: 'Receivables & payables', description: 'Outstanding dealer balances, supplier bills and aging' },
      { id: 'inventory_valuation', label: 'Stock value', description: 'Current value of materials, motors, fans, and scrap' },
      { id: 'cogs', label: 'Cost of fans sold', description: 'Cost of goods sold (COGS) by dealer invoice' },
      { id: 'parchi_report', label: 'Parchi report', description: 'Outstanding, overdue and settled parchis, aging and by party' },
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
export const PAGE_VIEW: Partial<Record<SubPageId, Exclude<NavSectionId, 'dashboard' | 'master_data' | 'reports'>>> = {
  customers_dealers: 'sales', suppliers: 'purchasing', items: 'catalog', boms: 'catalog', units_categories: 'catalog',
  employees: 'hr_payroll', accounts: 'finance',
  profit_loss: 'finance', receivables_payables: 'finance', inventory_valuation: 'finance', cogs: 'finance', parchi_report: 'finance',
};
