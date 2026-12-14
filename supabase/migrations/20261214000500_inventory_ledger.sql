-- GMS Fans ERP · 5/8 · Inventory ledger: stock movements and cost adjustments.
-- On-hand quantity and value per item are the running sum of this ledger (item_stock view), which
-- replaces the cached onHand / weightedAvgCost / inventoryCost columns the app kept on each item.

create table public.stock_movements (
  id uuid primary key default public.uuid_v7(),
  movement_date date not null,
  item_id uuid not null references public.items (id) on delete restrict,
  direction public.stock_direction not null,
  quantity numeric(14,4) not null check (quantity > 0),
  unit public.base_unit not null,
  unit_cost numeric(14,4) not null default 0 check (unit_cost >= 0),
  -- Cost split by source, integer paise (lib/inventory-cost.ts InventoryCost).
  cost_materials bigint not null default 0,
  cost_winding bigint not null default 0,
  cost_assembly bigint not null default 0,
  cost_overhead bigint not null default 0,
  cost_scrap bigint not null default 0,
  cost_unclassified bigint not null default 0,
  total_value_paise bigint generated always as
    (cost_materials + cost_winding + cost_assembly + cost_overhead + cost_scrap + cost_unclassified) stored,
  -- Signed copies so balances are a plain SUM that an index-only scan can answer.
  signed_qty numeric(14,4) generated always as (case direction when 'in' then quantity else -quantity end) stored,
  signed_value_paise bigint generated always as (case direction when 'in' then 1 else -1 end *
    (cost_materials + cost_winding + cost_assembly + cost_overhead + cost_scrap + cost_unclassified)) stored,
  source_type public.movement_source not null,
  source_ref text not null,
  source_id uuid,
  production_run_id uuid references public.production_runs (id) on delete restrict,
  bom_id uuid references public.boms (id) on delete restrict,
  lot text,
  cost_source_movement_id uuid references public.stock_movements (id) on delete restrict,
  reverses_movement_id uuid unique references public.stock_movements (id) on delete restrict,
  notes text not null default '',
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
comment on column public.stock_movements.source_id is 'Id of the originating document row (receipt line, invoice line, run...). Not a foreign key: the source table varies with source_type.';
-- Balance per item, as at any date: covering index so SUM(signed_qty/value) never reads the heap.
create index stock_movements_item_date_idx on public.stock_movements (item_id, movement_date)
  include (signed_qty, signed_value_paise);
create index stock_movements_date_idx on public.stock_movements (movement_date);
create index stock_movements_source_idx on public.stock_movements (source_type, source_id);
create index stock_movements_ref_idx on public.stock_movements (source_ref);
create index stock_movements_run_idx on public.stock_movements (production_run_id) where production_run_id is not null;
create index stock_movements_bom_idx on public.stock_movements (bom_id) where bom_id is not null;
create index stock_movements_cost_source_idx on public.stock_movements (cost_source_movement_id) where cost_source_movement_id is not null;
create trigger stock_movements_append_only before update or delete on public.stock_movements
  for each row execute function private.forbid_ledger_change();

-- Later revaluation of stock (landed cost, rate corrections). Each line moves cost on one movement
-- or one item's stock; the GL side is a journal entry with the same number.
create table public.cost_adjustments (
  id uuid primary key default public.uuid_v7(),
  number text not null unique,
  adjustment_date date not null,
  purchase_invoice_id uuid references public.purchase_invoices (id) on delete restrict,
  goods_receipt_id uuid references public.goods_receipts (id) on delete restrict,
  production_run_id uuid references public.production_runs (id) on delete restrict,
  rate numeric(14,4) not null default 0,
  landed_cost numeric(14,2) not null default 0,
  amount numeric(14,2) not null,
  reason text not null check (length(btrim(reason)) > 0),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index cost_adjustments_date_idx on public.cost_adjustments (adjustment_date);
create index cost_adjustments_invoice_idx on public.cost_adjustments (purchase_invoice_id) where purchase_invoice_id is not null;
create index cost_adjustments_receipt_idx on public.cost_adjustments (goods_receipt_id) where goods_receipt_id is not null;
create index cost_adjustments_run_idx on public.cost_adjustments (production_run_id) where production_run_id is not null;

create table public.cost_adjustment_lines (
  id uuid primary key default public.uuid_v7(),
  cost_adjustment_id uuid not null references public.cost_adjustments (id) on delete cascade,
  stock_movement_id uuid references public.stock_movements (id) on delete restrict,
  item_id uuid references public.items (id) on delete restrict,
  delta_materials bigint not null default 0,
  delta_winding bigint not null default 0,
  delta_assembly bigint not null default 0,
  delta_overhead bigint not null default 0,
  delta_scrap bigint not null default 0,
  delta_unclassified bigint not null default 0,
  check ((stock_movement_id is null) <> (item_id is null))
);
create index cost_adjustment_lines_adjustment_idx on public.cost_adjustment_lines (cost_adjustment_id);
create index cost_adjustment_lines_movement_idx on public.cost_adjustment_lines (stock_movement_id) where stock_movement_id is not null;
create index cost_adjustment_lines_item_idx on public.cost_adjustment_lines (item_id) where item_id is not null;
