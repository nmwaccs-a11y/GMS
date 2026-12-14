-- GMS Fans ERP · 6/8 · Sales: orders, invoices, price notes, returns, dispatch, receipts, refunds, parchis.
-- Paid amounts, balance due and dispatch status are derived (sales_invoice_balances view, dispatches).

create table public.sales_orders (
  id uuid primary key default public.uuid_v7(),
  number text not null unique,
  customer_id uuid not null references public.customers (id) on delete restrict,
  order_date date not null,
  delivery_date date,
  cancelled_on date,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (delivery_date is null or delivery_date >= order_date)
);
create index sales_orders_customer_date_idx on public.sales_orders (customer_id, order_date desc);
create index sales_orders_date_idx on public.sales_orders (order_date desc);

create table public.sales_order_lines (
  id uuid primary key default public.uuid_v7(),
  sales_order_id uuid not null references public.sales_orders (id) on delete cascade,
  item_id uuid not null references public.items (id) on delete restrict,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  external_order_reference text,
  unique (sales_order_id, item_id)
);
create index sales_order_lines_item_idx on public.sales_order_lines (item_id);

create table public.sales_invoices (
  id uuid primary key default public.uuid_v7(),
  invoice_number text not null unique,
  customer_id uuid not null references public.customers (id) on delete restrict,
  sales_order_id uuid references public.sales_orders (id) on delete restrict,
  external_order_reference text,
  invoice_date date not null,
  due_date date not null,
  subtotal numeric(14,2) not null default 0 check (subtotal >= 0),
  discount numeric(14,2) not null default 0 check (discount >= 0),
  total_amount numeric(14,2) generated always as (subtotal - discount) stored,
  status text not null default 'draft' check (status in ('draft', 'posted')),
  voided_on date,
  stock_issue_ref text,
  notes text,
  vehicle_number text,
  driver_name text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (discount <= subtotal),
  check (due_date >= invoice_date),
  check (voided_on is null or status = 'posted')
);
create index sales_invoices_customer_date_idx on public.sales_invoices (customer_id, invoice_date desc);
create index sales_invoices_date_idx on public.sales_invoices (invoice_date desc);
create index sales_invoices_order_idx on public.sales_invoices (sales_order_id) where sales_order_id is not null;

-- Cost of goods sold is not repeated here: it is the value of the linked stock movement, which keeps
-- unit costs out of reach of roles that may see invoices but not costs (dispatch clerk).
create table public.sales_invoice_lines (
  id uuid primary key default public.uuid_v7(),
  sales_invoice_id uuid not null references public.sales_invoices (id) on delete cascade,
  line_no smallint not null check (line_no >= 0),
  item_id uuid not null references public.items (id) on delete restrict,
  sales_order_line_id uuid references public.sales_order_lines (id) on delete restrict,
  external_order_reference text,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  line_total numeric(14,2) generated always as (round(quantity * unit_price, 2)) stored,
  stock_movement_id uuid unique references public.stock_movements (id) on delete restrict,
  unique (sales_invoice_id, line_no),
  unique (sales_invoice_id, item_id)
);
create index sales_invoice_lines_item_idx on public.sales_invoice_lines (item_id);
create index sales_invoice_lines_order_line_idx on public.sales_invoice_lines (sales_order_line_id) where sales_order_line_id is not null;

-- Rate corrections after posting (SalesPriceNote). Amount is signed: + customer owes more.
create table public.sales_price_notes (
  id uuid primary key default public.uuid_v7(),
  number text not null unique,
  sales_invoice_id uuid not null references public.sales_invoices (id) on delete restrict,
  note_date date not null,
  discount numeric(14,2) not null default 0 check (discount >= 0),
  amount numeric(14,2) not null,
  reason text not null check (length(btrim(reason)) > 0),
  voids_invoice boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index sales_price_notes_invoice_idx on public.sales_price_notes (sales_invoice_id);

create table public.sales_price_note_lines (
  sales_price_note_id uuid not null references public.sales_price_notes (id) on delete cascade,
  line_no smallint not null,
  unit_price numeric(14,2) not null check (unit_price >= 0),
  primary key (sales_price_note_id, line_no)
);

create table public.sales_returns (
  id uuid primary key default public.uuid_v7(),
  number text not null unique,
  return_date date not null,
  customer_id uuid not null references public.customers (id) on delete restrict,
  item_id uuid not null references public.items (id) on delete restrict,
  sales_invoice_line_id uuid references public.sales_invoice_lines (id) on delete restrict,
  manual_reference text,
  manual_rate numeric(14,2) check (manual_rate >= 0),
  quantity numeric(14,3) not null check (quantity > 0),
  credit numeric(14,2) not null check (credit >= 0),
  recovered_cost numeric(14,2) not null default 0 check (recovered_cost >= 0),
  condition text check (condition in ('saleable', 'quarantine')),
  reason text not null check (length(btrim(reason)) > 0),
  reversal_number text unique,
  reversed_on date,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check ((sales_invoice_line_id is not null and manual_reference is null) or
         (sales_invoice_line_id is null and manual_reference is not null and manual_rate is not null)),
  check ((reversal_number is null) = (reversed_on is null))
);
create index sales_returns_customer_date_idx on public.sales_returns (customer_id, return_date desc);
create index sales_returns_item_idx on public.sales_returns (item_id);
create index sales_returns_line_idx on public.sales_returns (sales_invoice_line_id) where sales_invoice_line_id is not null;

create table public.dispatches (
  id uuid primary key default public.uuid_v7(),
  dispatch_number text not null unique,
  sales_invoice_id uuid not null references public.sales_invoices (id) on delete restrict,
  prepared_on date not null,
  dispatched_on date,
  delivered_on date,
  vehicle_number text not null default '',
  driver_name text,
  bilty_number text not null default '',
  cartons integer not null default 0 check (cartons >= 0),
  status public.dispatch_status generated always as (
    case when delivered_on is not null then 'delivered'::public.dispatch_status
         when dispatched_on is not null then 'dispatched'::public.dispatch_status
         else 'ready_to_ship'::public.dispatch_status end) stored,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (dispatched_on is null or dispatched_on >= prepared_on),
  check (delivered_on is null or (dispatched_on is not null and delivered_on >= dispatched_on))
);
create index dispatches_invoice_idx on public.dispatches (sales_invoice_id);
create index dispatches_open_idx on public.dispatches (prepared_on) where delivered_on is null;

-- Money received from a customer, applied to one invoice, one opening balance, or a paper
-- invoice from before the ERP (manual_invoice_ref).
create table public.customer_receipts (
  id uuid primary key default public.uuid_v7(),
  receipt_number text not null unique,
  customer_id uuid not null references public.customers (id) on delete restrict,
  receipt_date date not null,
  amount numeric(14,2) not null check (amount > 0),
  method public.payment_method not null,
  reference text not null default '',
  sales_invoice_id uuid references public.sales_invoices (id) on delete restrict,
  party_opening_id uuid references public.party_openings (id) on delete restrict,
  manual_invoice_ref text,
  reversal_number text unique,
  reversed_on date,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (num_nonnulls(sales_invoice_id, party_opening_id, manual_invoice_ref) = 1),
  check ((reversal_number is null) = (reversed_on is null))
);
create index customer_receipts_customer_date_idx on public.customer_receipts (customer_id, receipt_date desc);
create index customer_receipts_invoice_idx on public.customer_receipts (sales_invoice_id) where sales_invoice_id is not null;
create index customer_receipts_opening_idx on public.customer_receipts (party_opening_id) where party_opening_id is not null;
create index customer_receipts_date_idx on public.customer_receipts (receipt_date desc);

create table public.customer_refunds (
  id uuid primary key default public.uuid_v7(),
  number text not null unique,
  sales_invoice_id uuid not null references public.sales_invoices (id) on delete restrict,
  refund_date date not null,
  method public.payment_method not null check (method <> 'Cheque'),
  amount numeric(14,2) not null check (amount > 0),
  reason text not null check (length(btrim(reason)) > 0),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index customer_refunds_invoice_idx on public.customer_refunds (sales_invoice_id);

-- A parchi records a promise to pay/receive; only its settlements move money.
create table public.parchis (
  id uuid primary key default public.uuid_v7(),
  number text not null unique,
  direction text not null check (direction in ('issued', 'received')),
  customer_id uuid references public.customers (id) on delete restrict,
  supplier_id uuid references public.suppliers (id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  issue_date date not null,
  due_date date not null,
  slip_number text,
  notes text,
  cancelled_on date,
  cancel_reason text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (num_nonnulls(customer_id, supplier_id) = 1),
  check (due_date >= issue_date),
  check ((cancelled_on is null) = (cancel_reason is null))
);
create index parchis_customer_idx on public.parchis (customer_id) where customer_id is not null;
create index parchis_supplier_idx on public.parchis (supplier_id) where supplier_id is not null;
create index parchis_open_due_idx on public.parchis (due_date) where cancelled_on is null;

create table public.parchi_settlements (
  id uuid primary key default public.uuid_v7(),
  number text not null unique,
  parchi_id uuid not null references public.parchis (id) on delete restrict,
  settlement_date date not null,
  amount numeric(14,2) not null check (amount > 0),
  method public.payment_method not null,
  reference text,
  reversal_number text unique,
  reversed_on date,
  reversal_reason text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check ((reversal_number is null) = (reversed_on is null))
);
create index parchi_settlements_parchi_idx on public.parchi_settlements (parchi_id);
