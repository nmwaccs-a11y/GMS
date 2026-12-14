-- GMS Fans ERP · 1/8 · Foundation: schemas, id generator, enums, staff roles, helpers, numbering.
--
-- Conventions used across the schema
--   * Primary keys are time-ordered UUIDv7 (public.uuid_v7()): globally unique, safe to generate on the
--     client for offline/optimistic writes, and they append to the right edge of B-tree indexes like a
--     bigint identity would (random v4 UUIDs scatter inserts across the index).
--   * Money in PKR is numeric(14,2) (exact, up to 999 billion). Inventory cost splits are integer paise
--     (bigint), matching lib/inventory-cost.ts. Quantities are numeric(14,3).
--   * Ledgers (journal lines, stock movements) are append-only; a correction is a reversing entry.
--     Balances, on-hand stock and amounts due are derived from the ledgers (see 7_finance views)
--     instead of being stored as cached columns that can drift.
--   * Every foreign key has a covering index. Every table in public has RLS enabled (8_security).

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- Time-ordered UUID (RFC 9562 version 7). Postgres 17 has no built-in uuidv7(); Postgres 18 does.
create or replace function public.uuid_v7()
returns uuid
language sql
volatile
set search_path = ''
as $$
  -- 48-bit Unix milliseconds, then random bits; version nibble set to 0111 (bits 52-53 on top of v4's 0100).
  select encode(
    set_bit(set_bit(
      overlay(uuid_send(gen_random_uuid())
        placing substring(int8send((extract(epoch from clock_timestamp()) * 1000)::bigint) from 3)
        from 1 for 6),
      52, 1), 53, 1),
    'hex')::uuid;
$$;
comment on function public.uuid_v7() is 'Time-ordered UUIDv7 used as the default primary key.';

-- ---------------------------------------------------------------- enums (stable value sets only)
create type public.app_role as enum ('owner_admin', 'production_supervisor', 'accounts_officer', 'dispatch_clerk');
create type public.base_unit as enum ('kg', 'pcs', 'unit', 'set', 'm', 'L');
create type public.item_role as enum ('raw_material', 'subassembly', 'finished_good', 'recoverable_scrap');
create type public.item_kind as enum ('fan', 'motor', 'wire', 'component', 'consumable', 'packaging', 'scrap');
create type public.record_status as enum ('active', 'inactive', 'draft');
create type public.account_type as enum ('Asset', 'Liability', 'Equity', 'Revenue', 'COGS', 'Expense');
create type public.payment_method as enum ('Cash', 'Bank Transfer', 'Cheque');
create type public.party_side as enum ('ar', 'ap');
create type public.stock_direction as enum ('in', 'out');
create type public.movement_source as enum (
  'opening_balance', 'goods_receipt', 'purchase_return', 'motor_winding', 'fan_assembly',
  'sales_invoice', 'sales_return', 'quality_hold', 'quality_release', 'scrap_adjustment', 'stock_adjustment');
create type public.journal_category as enum (
  'opening', 'sales', 'cogs', 'production', 'purchasing', 'payroll', 'expense', 'receipt', 'payment', 'adjustment');
create type public.production_stage as enum ('winding', 'assembly');
create type public.production_status as enum ('draft', 'pending_approval', 'posted', 'reversed');
create type public.dispatch_status as enum ('ready_to_ship', 'dispatched', 'delivered');
create type public.attendance_code as enum ('P', 'A', 'H', 'L', 'OT');
create type public.earning_method as enum ('monthly_salary', 'daily_wage', 'fixed_weekly', 'theka_piece_rate');
create type public.pay_schedule as enum ('monthly', 'weekly_thursday', 'bi_weekly');

-- ---------------------------------------------------------------- company & staff
create table public.company_settings (
  id boolean primary key default true check (id),          -- single row
  name text not null,
  address text not null default '',
  ntn text,
  strn text,
  copper_tolerance_pct numeric(5,2) not null default 2.5 check (copper_tolerance_pct between 0 and 100),
  fiscal_year_start_month smallint not null default 7 check (fiscal_year_start_month between 1 and 12),
  timezone text not null default 'Asia/Karachi',
  updated_at timestamptz not null default now()
);
comment on table public.company_settings is 'Single-row factory details (DEFAULT_FACTORY_DETAILS in the app).';

create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  role public.app_role not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
comment on table public.staff is 'Signed-in users who may use the ERP, one role each. No row (or inactive) = no access.';
create index staff_role_idx on public.staff (role) where active;

-- Role of the signed-in user. SECURITY DEFINER so RLS on staff does not recurse; STABLE so policies
-- that call it as (select private.current_app_role()) evaluate it once per statement (initPlan).
create or replace function private.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select s.role from public.staff s where s.user_id = (select auth.uid()) and s.active;
$$;

create or replace function private.has_role(variadic roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.current_app_role()) = any (roles), false);
$$;

create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.current_app_role()) is not null;
$$;

revoke all on function private.current_app_role(), private.has_role(public.app_role[]), private.is_staff() from public;
grant execute on function private.current_app_role(), private.has_role(public.app_role[]), private.is_staff() to authenticated, service_role;

-- Keeps updated_at current on mutable master records.
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Rejects UPDATE/DELETE on append-only ledgers. Corrections are posted as reversing rows.
create or replace function private.forbid_ledger_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is append-only; post a reversal instead', tg_table_name using errcode = 'P0001';
end;
$$;

-- ---------------------------------------------------------------- document numbering
-- Gap-free per prefix and year (e.g. INV-2026-001). The upsert row-locks the counter, so concurrent
-- callers serialise on that one row only and never receive the same number.
create table public.document_sequences (
  prefix text not null check (prefix ~ '^[A-Z]{2,5}$'),
  year smallint not null,
  last_value integer not null default 0,
  primary key (prefix, year)
);

create or replace function public.next_document_number(p_prefix text, p_date date default current_date)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_year smallint := extract(year from p_date);
  v_next integer;
begin
  if not (select private.is_staff()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  insert into public.document_sequences as s (prefix, year, last_value)
  values (upper(p_prefix), v_year, 1)
  on conflict (prefix, year) do update set last_value = s.last_value + 1
  returning last_value into v_next;
  return upper(p_prefix) || '-' || v_year || '-' || lpad(v_next::text, 3, '0');
end;
$$;
revoke all on function public.next_document_number(text, date) from public, anon;
grant execute on function public.next_document_number(text, date) to authenticated;
