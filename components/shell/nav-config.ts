import {
  LayoutGrid,
  Package,
  Truck,
  Factory,
  Receipt,
  Users,
  BarChart3,
  Settings,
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
    id: 'catalog',
    label: 'Catalog',
    icon: Package,
    defaultSubpage: 'items',
    children: [
      { id: 'items', label: 'Item catalog', description: 'Create materials, motors, fans, and scrap items by SKU' },
      { id: 'units_categories', label: 'Units & Categories', description: 'kg, pcs, unit, set definitions & item groups' },
      { id: 'boms', label: 'Product recipes', description: 'Bill of materials (BOM) for winding motors and assembling fans' },
    ],
  },
  {
    id: 'purchasing',
    label: 'Purchasing',
    icon: Truck,
    defaultSubpage: 'purchase_orders',
    children: [
      { id: 'suppliers', label: 'Suppliers', description: 'Copper mills, lamination & blade vendors' },
      { id: 'purchase_orders', label: 'Purchase Orders', description: 'Open & received raw material orders' },
      { id: 'goods_receipts', label: 'Goods receipts', description: 'Receive a purchase order and record its supplier invoice' },
      { id: 'debit_notes', label: 'Purchase returns', description: 'Return material to a supplier' },
      { id: 'supplier_materials', label: 'Material deliveries', description: 'Browse raw material deliveries by date' },
      { id: 'purchase_invoices', label: 'Supplier invoices', description: 'Match bills against orders and deliveries' },
    ],
  },
  {
    id: 'sales',
    label: 'Sales',
    icon: Receipt,
    defaultSubpage: 'sales_orders',
    children: [
      { id: 'sales_orders', label: 'Sales orders', description: 'Create customer orders and track what remains to invoice' },
      { id: 'sales_invoices', label: 'Sales invoices', description: 'Post direct invoices and review customer balances' },
      { id: 'sales_returns', label: 'Sales returns', description: 'Restock returned fans and credit their original invoice' },
      { id: 'finished_goods_to_customers', label: 'Finished goods to customers', description: 'Review fans dispatched and returned by customer and date' },
      { id: 'customers_dealers', label: 'Customers and dealers', description: 'Wholesale dealers, credit limits and balances' },
      { id: 'dispatch', label: 'Dispatch', description: 'Ready-to-ship queue, gate passes & bilty tracking' },
      { id: 'customer_receipts', label: 'Customer payments', description: 'Record incoming payments from dealers' },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory',
    icon: Package,
    defaultSubpage: 'stock',
    flat: true,
    children: [
      { id: 'stock', label: 'Stock on hand', description: 'Available quantities, low stock, and average cost' },
      { id: 'stock_movements', label: 'Stock Movements', description: 'Traceable ledger across receipts, floor & sales' },
      { id: 'scrap_adjustments', label: 'Stock adjustments', description: 'Correct counted stock and review posted adjustments' },
    ],
  },
  {
    id: 'production',
    label: 'Production',
    icon: Factory,
    defaultSubpage: 'production_runs',
    children: [
      { id: 'production_runs', label: 'Production batches', description: 'Find winding and assembly batches and review approvals' },
      { id: 'motor_winding', label: 'Motor Winding', description: 'Copper issue in kg, good motors, rejects & scrap' },
      { id: 'fan_assembly', label: 'Fan Assembly', description: 'BOM revision assembly, shortages & extra parts' },
      { id: 'quality_wastage', label: 'Rejects & scrap', description: 'Review rejected output and collect reusable scrap' },
    ],
  },
  {
    id: 'hr_payroll',
    label: 'People & Payroll',
    icon: Users,
    defaultSubpage: 'employees',
    children: [
      { id: 'employees', label: 'Employees', description: 'Worker directory & role-protected profiles' },
      { id: 'attendance', label: 'Attendance', description: 'Daily shift attendance & overtime register' },
      { id: 'shifts_leave', label: 'Shifts', description: 'Manage employee shift schedules' },
      { id: 'pay_agreements', label: 'Pay Agreements', description: 'Earning method separate from payout schedule' },
      { id: 'piece_rates', label: 'Piece Rates', description: 'Per-unit winding, assembly & packing theka rates' },
      { id: 'thursday_theka', label: 'Thursday piecework pay', description: 'Review, approve, and record Thursday theka wages' },
      { id: 'other_payroll', label: 'Salary & wage payroll', description: 'Monthly, daily, and fixed weekly wages' },
    ],
  },
  {
    id: 'finance',
    label: 'Finance & Reports',
    icon: BarChart3,
    defaultSubpage: 'profit_loss',
    children: [
      { id: 'accounts', label: 'Accounts', description: 'Chart of accounts & live ledger balances' },
      { id: 'expenses', label: 'Cashbook', description: 'Daily cash and bank balances, receipts, and expenses' },
      { id: 'payments', label: 'Payments', description: 'Supplier & Thursday Theka payroll reconciliation' },
      { id: 'general_ledger', label: 'General Ledger', description: 'Auto-posted double-entry journals' },
      { id: 'profit_loss', label: 'Profit & Loss', description: 'Net sales to COGS, gross profit & net income' },
      { id: 'inventory_valuation', label: 'Stock value', description: 'Current value of materials, motors, fans, and scrap' },
      { id: 'cogs', label: 'Cost of fans sold', description: 'Cost of goods sold (COGS) by dealer invoice' },
      { id: 'receivables_payables', label: 'Receivables and payables', description: 'Outstanding dealer balances and supplier bills' },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: Settings,
    defaultSubpage: 'factory_setup',
    children: [
      { id: 'factory_setup', label: 'Factory Setup', description: 'Plant profile, PKR currency & copper tolerances' },
      { id: 'users_roles', label: 'Users & permissions', description: 'What each demo role can view and approve' },
      { id: 'approval_rules', label: 'Approval Rules', description: 'Production sign-off & Thursday payroll gates' },
      { id: 'accounting_periods', label: 'Accounting Periods', description: 'Fiscal months & closing controls' },
    ],
  },
];
