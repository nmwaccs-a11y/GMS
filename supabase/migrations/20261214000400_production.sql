-- GMS Fans ERP · 4/8 · Production: winding and assembly runs, material consumption, scrap.

create table public.production_runs (
  id uuid primary key default public.uuid_v7(),
  batch_number text not null unique,
  stage public.production_stage not null,
  run_date date not null,
  output_item_id uuid not null references public.items (id) on delete restrict,
  bom_id uuid not null references public.boms (id) on delete restrict,
  crew_id uuid references public.crews (id) on delete restrict,
  planned_qty numeric(14,3) not null check (planned_qty > 0),
  good_qty numeric(14,3) not null default 0 check (good_qty >= 0),
  reject_qty numeric(14,3) not null default 0 check (reject_qty >= 0),
  planned_copper_kg numeric(12,3) check (planned_copper_kg >= 0),
  actual_copper_kg numeric(12,3) check (actual_copper_kg >= 0),
  recoverable_scrap_kg numeric(12,3) check (recoverable_scrap_kg >= 0),
  piece_rate numeric(12,2) not null default 0 check (piece_rate >= 0),
  direct_labor_cost numeric(14,2) not null default 0,
  material_cost numeric(14,2) not null default 0,
  scrap_credit numeric(14,2) not null default 0,
  unit_output_cost numeric(14,4) not null default 0,
  status public.production_status not null default 'draft',
  notes text,
  variance_reason text,
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  check (status not in ('posted', 'reversed') or approved_at is not null)
);
create index production_runs_date_idx on public.production_runs (run_date desc);
create index production_runs_output_idx on public.production_runs (output_item_id, run_date desc);
create index production_runs_bom_idx on public.production_runs (bom_id);
create index production_runs_crew_idx on public.production_runs (crew_id, run_date desc);
create index production_runs_open_idx on public.production_runs (status) where status in ('draft', 'pending_approval');
create trigger production_runs_touch before update on public.production_runs for each row execute function private.touch_updated_at();

create table public.production_consumption (
  id uuid primary key default public.uuid_v7(),
  production_run_id uuid not null references public.production_runs (id) on delete cascade,
  item_id uuid not null references public.items (id) on delete restrict,
  unit public.base_unit not null,
  proposed_qty numeric(14,4) not null default 0 check (proposed_qty >= 0),
  actual_qty numeric(14,4) not null default 0 check (actual_qty >= 0),
  extra_rejected_qty numeric(14,4) not null default 0 check (extra_rejected_qty >= 0),
  issued_qty numeric(14,4) check (issued_qty >= 0),
  returned_qty numeric(14,4) check (returned_qty >= 0),
  unit_cost numeric(14,4) not null default 0,
  posted_value numeric(14,2),
  receipt_ref text,
  unique (production_run_id, item_id)
);
create index production_consumption_item_idx on public.production_consumption (item_id);

create table public.production_scrap (
  id uuid primary key default public.uuid_v7(),
  production_run_id uuid not null references public.production_runs (id) on delete cascade,
  item_id uuid not null references public.items (id) on delete restrict,
  quantity numeric(14,4) not null check (quantity > 0),
  unit public.base_unit not null,
  unit_cost numeric(14,4) not null default 0,
  unique (production_run_id, item_id)
);
create index production_scrap_item_idx on public.production_scrap (item_id);
