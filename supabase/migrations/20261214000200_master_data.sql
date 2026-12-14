-- GMS Fans ERP · 2/8 · Master data: chart of accounts, items, BOMs, customers, suppliers, people.

-- ---------------------------------------------------------------- chart of accounts
create table public.account_categories (
  id uuid primary key default public.uuid_v7(),
  name text not null unique check (length(btrim(name)) between 1 and 100),
  type public.account_type not null
);

-- The account code is the natural key: short, stable, and what every posting refers to.
create table public.accounts (
  code text primary key check (code ~ '^[0-9]{4,6}$'),
  name text not null unique check (length(btrim(name)) between 1 and 100),
  type public.account_type not null,
  category_id uuid references public.account_categories (id) on delete set null,
  liquidity text check (liquidity in ('cash', 'bank')),
  is_system boolean not null default false,
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint accounts_liquidity_is_asset check (liquidity is null or type = 'Asset')
);
comment on column public.accounts.is_system is 'Control accounts the posting engine relies on; cannot be removed.';
create index accounts_category_idx on public.accounts (category_id);
create index accounts_liquidity_idx on public.accounts (code) where liquidity is not null;
create trigger accounts_touch before update on public.accounts for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------- items & BOMs
create table public.items (
  id uuid primary key default public.uuid_v7(),
  sku text not null unique check (sku ~ '^[A-Z0-9][A-Z0-9-]{1,39}$'),
  name text not null check (length(btrim(name)) between 1 and 160),
  role public.item_role not null,
  kind public.item_kind,
  subtype text,
  fan_family text check (fan_family in ('ceiling', 'bracket', 'pedestal', 'table', 'exhaust', 'box_louver', 'false_ceiling', 'circomatic')),
  category text not null,
  base_unit public.base_unit not null,
  status public.record_status not null default 'active',
  tracking text not null default 'none' check (tracking in ('none', 'lot', 'spool', 'serial')),
  location text,
  reorder_level numeric(14,3) not null default 0 check (reorder_level >= 0),
  specs jsonb not null default '{}' check (jsonb_typeof(specs) = 'object'),
  spec_note text,
  purchase_pack_name text,
  purchase_pack_qty numeric(14,3) check (purchase_pack_qty > 0),
  supplier_reference text,
  barcode text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on column public.items.specs is 'Free-form specification pairs (e.g. {"Sweep":"56 in"}).';
create index items_role_status_idx on public.items (role, status);
create index items_category_idx on public.items (category);
create trigger items_touch before update on public.items for each row execute function private.touch_updated_at();

-- Spare parts that fit particular fan models (ItemProfile.compatibleFanIds).
create table public.item_compatibility (
  part_item_id uuid not null references public.items (id) on delete cascade,
  fan_item_id uuid not null references public.items (id) on delete cascade,
  primary key (part_item_id, fan_item_id),
  check (part_item_id <> fan_item_id)
);
create index item_compatibility_fan_idx on public.item_compatibility (fan_item_id);

create table public.boms (
  id uuid primary key default public.uuid_v7(),
  code text not null unique,
  parent_item_id uuid not null references public.items (id) on delete restrict,
  level smallint not null check (level in (1, 2)),
  revision text not null,
  status text not null default 'draft' check (status in ('active', 'draft', 'archived')),
  effective_date date not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (parent_item_id, revision)
);
comment on column public.boms.level is '1 = winding (materials -> wound motor), 2 = assembly (motor + parts -> fan).';
-- At most one active recipe per product.
create unique index boms_one_active_idx on public.boms (parent_item_id) where status = 'active';
create trigger boms_touch before update on public.boms for each row execute function private.touch_updated_at();

create table public.bom_lines (
  id uuid primary key default public.uuid_v7(),
  bom_id uuid not null references public.boms (id) on delete cascade,
  component_item_id uuid not null references public.items (id) on delete restrict,
  qty_per_parent numeric(14,5) not null check (qty_per_parent > 0),
  unit public.base_unit not null,
  consumption_mode text not null check (consumption_mode in ('measured_weight', 'actual_issue', 'auto_backflush')),
  allowance_pct numeric(5,2) not null default 0 check (allowance_pct between 0 and 100),
  unique (bom_id, component_item_id)
);
create index bom_lines_component_idx on public.bom_lines (component_item_id);

-- ---------------------------------------------------------------- parties
create table public.customers (
  id uuid primary key default public.uuid_v7(),
  code text not null unique,
  name text not null check (length(btrim(name)) between 1 and 160),
  customer_type text not null default 'dealer' check (customer_type in ('dealer', 'distributor', 'retailer', 'walk_in')),
  city text not null default '',
  territory text not null default '',
  province text,
  address text,
  phone text not null default '',
  mobile text,
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  contact_person text,
  ntn text check (ntn is null or ntn ~ '^[0-9]{7}-?[0-9]$'),
  strn text check (strn is null or strn ~ '^[0-9]{13}$'),
  cnic text check (cnic is null or cnic ~ '^[0-9]{5}-[0-9]{7}-[0-9]$'),
  credit_limit numeric(14,2) not null default 0 check (credit_limit >= 0),
  payment_terms_days smallint not null default 30 check (payment_terms_days between 0 and 365),
  status public.record_status not null default 'active',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.customers is 'Dealers, distributors, retailers and walk-in customers. Balances come from the ledger (customer_balances view).';
create index customers_city_idx on public.customers (city);
create trigger customers_touch before update on public.customers for each row execute function private.touch_updated_at();

create table public.suppliers (
  id uuid primary key default public.uuid_v7(),
  code text not null unique,
  name text not null check (length(btrim(name)) between 1 and 160),
  specialty text not null default '',
  city text not null default '',
  province text,
  address text,
  phone text not null default '',
  mobile text,
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  contact_person text,
  ntn text check (ntn is null or ntn ~ '^[0-9]{7}-?[0-9]$'),
  strn text check (strn is null or strn ~ '^[0-9]{13}$'),
  cnic text check (cnic is null or cnic ~ '^[0-9]{5}-[0-9]{7}-[0-9]$'),
  payment_terms_days smallint not null default 30 check (payment_terms_days between 0 and 365),
  bank_name text,
  bank_account_title text,
  iban text check (iban is null or iban ~ '^PK[0-9]{2}[A-Z]{4}[0-9A-Z]{16}$'),
  status public.record_status not null default 'active',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger suppliers_touch before update on public.suppliers for each row execute function private.touch_updated_at();

-- Balances brought forward from before the ERP. Positive = normal side (customer owes us / we owe the
-- supplier); negative = advance. Exactly one party column is set, matching the side.
create table public.party_openings (
  id uuid primary key default public.uuid_v7(),
  number text not null unique,
  side public.party_side not null,
  customer_id uuid references public.customers (id) on delete restrict,
  supplier_id uuid references public.suppliers (id) on delete restrict,
  opening_date date not null,
  due_date date not null,
  amount numeric(14,2) not null check (amount <> 0),
  created_at timestamptz not null default now(),
  constraint party_openings_one_party check (
    (side = 'ar' and customer_id is not null and supplier_id is null) or
    (side = 'ap' and supplier_id is not null and customer_id is null)),
  check (due_date >= opening_date)
);
create index party_openings_customer_idx on public.party_openings (customer_id) where customer_id is not null;
create index party_openings_supplier_idx on public.party_openings (supplier_id) where supplier_id is not null;

-- ---------------------------------------------------------------- people
create table public.work_shifts (
  id uuid primary key default public.uuid_v7(),
  name text not null unique,
  start_time time not null,
  end_time time not null
);

create table public.crews (
  id uuid primary key default public.uuid_v7(),
  code text not null unique,
  name text not null,
  department text not null,
  active boolean not null default true
);
comment on table public.crews is 'Theka (piece-rate) crews. The app stored crewId/crewName on every record; here they are one row.';

create table public.employees (
  id uuid primary key default public.uuid_v7(),
  code text not null unique,
  name text not null,
  department text not null check (department in ('Motor Winding', 'Fan Assembly', 'Quality & Packing', 'Store & Dispatch', 'Accounts & Admin')),
  designation text not null,
  crew_id uuid references public.crews (id) on delete set null,
  crew_split_pct numeric(5,2) check (crew_split_pct between 0 and 100),
  earning_method public.earning_method not null,
  pay_schedule public.pay_schedule not null,
  shift_id uuid references public.work_shifts (id) on delete set null,
  phone text not null default '',
  start_date date,
  status text not null default 'active' check (status in ('active', 'on_leave', 'left')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index employees_crew_idx on public.employees (crew_id) where crew_id is not null;
create index employees_shift_idx on public.employees (shift_id) where shift_id is not null;
create trigger employees_touch before update on public.employees for each row execute function private.touch_updated_at();

-- Pay and identity details live in their own table so RLS can hide them from floor roles
-- (canViewIndividualWages / canViewBankDetails) without hiding the employee list.
create table public.employee_private (
  employee_id uuid primary key references public.employees (id) on delete cascade,
  base_rate numeric(14,2) not null default 0 check (base_rate >= 0),
  cnic text check (cnic is null or cnic ~ '^[0-9]{5}-[0-9]{7}-[0-9]$'),
  bank_name text,
  bank_account text,
  updated_at timestamptz not null default now()
);
comment on column public.employee_private.base_rate is 'Monthly salary, daily wage, weekly wage or piece-rate reference, per earning_method.';
create trigger employee_private_touch before update on public.employee_private for each row execute function private.touch_updated_at();

create table public.piece_rates (
  id uuid primary key default public.uuid_v7(),
  operation text not null check (operation in ('Motor Winding', 'Fan Assembly', 'Stator Varnishing', 'Blade Balancing', 'Final Packing')),
  item_id uuid not null references public.items (id) on delete restrict,
  rate_per_good_unit numeric(12,2) not null check (rate_per_good_unit >= 0),
  effective_from date not null,
  unique (operation, item_id, effective_from)
);
comment on table public.piece_rates is 'Rate history; the rate in force is the latest effective_from on or before the work date.';
create index piece_rates_item_idx on public.piece_rates (item_id);
