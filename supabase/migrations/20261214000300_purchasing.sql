-- GMS Fans ERP · 3/8 · Purchasing: orders, goods receipts, supplier bills, purchase returns.
-- Amounts paid and status (unpaid/partial/paid, received qty) are derived, not stored: see
-- purchase_invoice_balances and purchase_order_line_progress in 7_finance.

create table public.purchase_orders (
  id uuid primary key default public.uuid_v7(),
  po_number text not null unique,
  supplier_id uuid not null references public.suppliers (id) on delete restrict,
  order_date date not null,
  expected_date date,
  cancelled_on date,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (expected_date is null or expected_date >= order_date)
);
create index purchase_orders_supplier_date_idx on public.purchase_orders (supplier_id, order_date desc);
create index purchase_orders_date_idx on public.purchase_orders (order_date desc);

-- The app holds one item per order; lines make multi-item orders possible without a schema change.
create table public.purchase_order_lines (
  id uuid primary key default public.uuid_v7(),
  purchase_order_id uuid not null references public.purchase_orders (id) on delete cascade,
  item_id uuid not null references public.items (id) on delete restrict,
  ordered_qty numeric(14,3) not null check (ordered_qty > 0),
  unit_price numeric(14,4) not null check (unit_price >= 0),
  unique (purchase_order_id, item_id)
);
create index purchase_order_lines_item_idx on public.purchase_order_lines (item_id);

create table public.goods_receipts (
  id uuid primary key default public.uuid_v7(),
  grn_number text not null unique,
  supplier_id uuid not null references public.suppliers (id) on delete restrict,
  receipt_date date not null,
  delivery_ref text,
  vehicle_number text,
  driver_name text,
  status text not null default 'draft' check (status in ('draft', 'posted')),
  reversed_on date,
  notes text not null default '',
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (reversed_on is null or (status = 'posted' and reversed_on >= receipt_date))
);
create index goods_receipts_supplier_date_idx on public.goods_receipts (supplier_id, receipt_date desc);
create index goods_receipts_date_idx on public.goods_receipts (receipt_date desc);

create table public.goods_receipt_lines (
  id uuid primary key default public.uuid_v7(),
  goods_receipt_id uuid not null references public.goods_receipts (id) on delete cascade,
  purchase_order_line_id uuid references public.purchase_order_lines (id) on delete restrict,
  item_id uuid not null references public.items (id) on delete restrict,
  received_qty numeric(14,3) not null check (received_qty > 0),
  unit_price numeric(14,4) not null check (unit_price >= 0),
  landed_cost numeric(14,2) not null default 0 check (landed_cost >= 0),
  gross_weight_kg numeric(12,3) check (gross_weight_kg >= 0),
  tare_weight_kg numeric(12,3) check (tare_weight_kg >= 0),
  measured_net_weight_kg numeric(12,3) check (measured_net_weight_kg >= 0),
  supplier_lot text,
  spool_count integer check (spool_count >= 0),
  check (gross_weight_kg is null or tare_weight_kg is null or gross_weight_kg >= tare_weight_kg)
);
create index goods_receipt_lines_receipt_idx on public.goods_receipt_lines (goods_receipt_id);
create index goods_receipt_lines_po_line_idx on public.goods_receipt_lines (purchase_order_line_id) where purchase_order_line_id is not null;
create index goods_receipt_lines_item_idx on public.goods_receipt_lines (item_id);

create table public.purchase_invoices (
  id uuid primary key default public.uuid_v7(),
  invoice_number text not null unique,
  supplier_id uuid not null references public.suppliers (id) on delete restrict,
  supplier_reference text,
  invoice_date date not null,
  due_date date not null,
  subtotal numeric(14,2) not null check (subtotal >= 0),
  landed_cost numeric(14,2) not null default 0 check (landed_cost >= 0),
  total_amount numeric(14,2) generated always as (subtotal + landed_cost) stored,
  match_status text not null default 'pending' check (match_status in ('matched', 'variance_review', 'pending')),
  vehicle_number text,
  driver_name text,
  notes text,
  reversal_number text unique,
  reversed_on date,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (due_date >= invoice_date),
  check ((reversal_number is null) = (reversed_on is null))
);
-- The same supplier bill cannot be entered twice.
create unique index purchase_invoices_supplier_ref_idx on public.purchase_invoices (supplier_id, lower(supplier_reference))
  where supplier_reference is not null and reversed_on is null;
create index purchase_invoices_supplier_date_idx on public.purchase_invoices (supplier_id, invoice_date desc);
create index purchase_invoices_date_idx on public.purchase_invoices (invoice_date desc);

-- Which goods receipts a bill covers (PurchaseInvoice.receiptNumbers).
create table public.purchase_invoice_receipts (
  purchase_invoice_id uuid not null references public.purchase_invoices (id) on delete cascade,
  goods_receipt_id uuid not null references public.goods_receipts (id) on delete restrict,
  primary key (purchase_invoice_id, goods_receipt_id)
);
create index purchase_invoice_receipts_receipt_idx on public.purchase_invoice_receipts (goods_receipt_id);

create table public.purchase_returns (
  id uuid primary key default public.uuid_v7(),
  number text not null unique,
  return_date date not null,
  supplier_id uuid not null references public.suppliers (id) on delete restrict,
  item_id uuid not null references public.items (id) on delete restrict,
  goods_receipt_id uuid references public.goods_receipts (id) on delete restrict,
  purchase_invoice_id uuid references public.purchase_invoices (id) on delete restrict,
  manual_reference text,
  manual_rate numeric(14,4) check (manual_rate >= 0),
  quantity numeric(14,3) not null check (quantity > 0),
  credit numeric(14,2) not null check (credit >= 0),
  reason text not null check (length(btrim(reason)) > 0),
  reversal_number text unique,
  reversed_on date,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  -- Either against a recorded receipt, or a manual return against a paper reference with its rate.
  check ((goods_receipt_id is not null and manual_reference is null) or
         (goods_receipt_id is null and manual_reference is not null and manual_rate is not null)),
  check ((reversal_number is null) = (reversed_on is null))
);
create index purchase_returns_supplier_date_idx on public.purchase_returns (supplier_id, return_date desc);
create index purchase_returns_item_idx on public.purchase_returns (item_id);
create index purchase_returns_receipt_idx on public.purchase_returns (goods_receipt_id) where goods_receipt_id is not null;
create index purchase_returns_invoice_idx on public.purchase_returns (purchase_invoice_id) where purchase_invoice_id is not null;
