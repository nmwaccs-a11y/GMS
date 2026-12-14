-- GMS Fans ERP · 7/8 · Payroll, general ledger, payments, period close, audit, derived balances.

-- ---------------------------------------------------------------- payroll
-- One row per employee per day (the app nested days/times maps inside one record per employee).
create table public.attendance (
  employee_id uuid not null references public.employees (id) on delete cascade,
  work_date date not null,
  code public.attendance_code not null,
  check_in time,
  check_out time,
  check_out_next_day boolean not null default false,
  scheduled_minutes smallint check (scheduled_minutes between 0 and 1440),
  primary key (employee_id, work_date)
);
create index attendance_date_idx on public.attendance (work_date);

create table public.leave_requests (
  id uuid primary key default public.uuid_v7(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  from_date date not null,
  to_date date not null,
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (to_date >= from_date)
);
create index leave_requests_employee_idx on public.leave_requests (employee_id, from_date desc);
create index leave_requests_pending_idx on public.leave_requests (from_date) where status = 'pending';

-- Weekly (Thursday) theka pay per crew and operation.
create table public.theka_lines (
  id uuid primary key default public.uuid_v7(),
  crew_id uuid not null references public.crews (id) on delete restrict,
  operation text not null check (operation in ('Motor Winding', 'Fan Assembly', 'Final Packing')),
  pay_date date not null,
  approved_units numeric(14,3) not null default 0 check (approved_units >= 0),
  rate numeric(12,2) not null check (rate >= 0),
  gross_earnings numeric(14,2) not null default 0 check (gross_earnings >= 0),
  adjustments numeric(14,2) not null default 0,
  adjustment_reason text,
  adjustment_baseline numeric(14,2),
  net_pay numeric(14,2) generated always as (gross_earnings + adjustments) stored,
  approval_status text not null default 'pending' check (approval_status in ('pending', 'approved')),
  approved_at timestamptz,
  approved_by uuid,
  reopen_reason text,
  adjustment_journal_ref text,
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'paid_cash', 'paid_bank')),
  paid_on date,
  payment_ref text,
  created_at timestamptz not null default now(),
  check (gross_earnings + adjustments >= 0),
  check ((approval_status = 'approved') = (approved_at is not null)),
  check ((payment_status = 'unpaid') = (paid_on is null)),
  check (payment_status = 'unpaid' or approval_status = 'approved')
);
create index theka_lines_crew_date_idx on public.theka_lines (crew_id, pay_date desc);
create index theka_lines_unpaid_idx on public.theka_lines (pay_date) where payment_status = 'unpaid';

-- Batches a pay line covers. A production run can be paid once only.
create table public.theka_line_runs (
  theka_line_id uuid not null references public.theka_lines (id) on delete cascade,
  production_run_id uuid not null unique references public.production_runs (id) on delete restrict,
  primary key (theka_line_id, production_run_id)
);

create table public.theka_line_splits (
  theka_line_id uuid not null references public.theka_lines (id) on delete cascade,
  employee_id uuid not null references public.employees (id) on delete restrict,
  split_pct numeric(5,2) not null check (split_pct > 0 and split_pct <= 100),
  gross_share numeric(14,2) not null,
  net_share numeric(14,2) not null,
  primary key (theka_line_id, employee_id)
);
create index theka_line_splits_employee_idx on public.theka_line_splits (employee_id);

create table public.theka_exceptions (
  id uuid primary key default public.uuid_v7(),
  crew_id uuid not null references public.crews (id) on delete restrict,
  type text not null check (type in ('missing_rate', 'unapproved_output', 'disputed_count')),
  description text not null,
  production_run_id uuid references public.production_runs (id) on delete set null,
  resolution_note text,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index theka_exceptions_crew_idx on public.theka_exceptions (crew_id);
create index theka_exceptions_run_idx on public.theka_exceptions (production_run_id) where production_run_id is not null;
create index theka_exceptions_open_idx on public.theka_exceptions (created_at) where resolved_at is null;

-- ---------------------------------------------------------------- period close
create table public.accounting_closes (
  id uuid primary key default public.uuid_v7(),
  closed_through date not null,
  reason text not null check (length(btrim(reason)) > 0),
  closed_at timestamptz not null default now(),
  closed_by uuid default auth.uid()
);
comment on table public.accounting_closes is 'History of period closes. The latest row is in force; a row with an earlier date reopens.';
create index accounting_closes_latest_idx on public.accounting_closes (closed_at desc);

create or replace function private.closed_through()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select c.closed_through from public.accounting_closes c order by c.closed_at desc limit 1;
$$;
revoke all on function private.closed_through() from public;
grant execute on function private.closed_through() to authenticated, service_role;

create or replace function private.require_open_period()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- tg_argv[0] names the date column, so one function serves every dated ledger.
  v_date date := (to_jsonb(new) ->> tg_argv[0])::date;
  v_closed date := private.closed_through();
begin
  if v_closed is not null and v_date <= v_closed then
    raise exception 'The books are closed through %; post on a later date', v_closed using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger stock_movements_open_period before insert on public.stock_movements
  for each row execute function private.require_open_period('movement_date');

-- ---------------------------------------------------------------- general ledger
create table public.journal_entries (
  id uuid primary key default public.uuid_v7(),
  entry_no text not null unique,
  entry_date date not null,
  category public.journal_category not null,
  source_ref text not null,
  related_ref text,
  description text not null,
  customer_id uuid references public.customers (id) on delete restrict,
  supplier_id uuid references public.suppliers (id) on delete restrict,
  reverses_entry_id uuid unique references public.journal_entries (id) on delete restrict,
  -- Set for entries made on the Money in & out page, so they can be corrected there.
  cashbook_kind text check (cashbook_kind in ('receipt', 'payment')),
  cash_account_code text references public.accounts (code) on delete restrict,
  offset_account_code text references public.accounts (code) on delete restrict,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check ((cashbook_kind is null) = (cash_account_code is null) and (cashbook_kind is null) = (offset_account_code is null)),
  check (customer_id is null or supplier_id is null)
);
create index journal_entries_date_idx on public.journal_entries (entry_date, entry_no);
create index journal_entries_source_idx on public.journal_entries (source_ref);
create index journal_entries_category_date_idx on public.journal_entries (category, entry_date);
create index journal_entries_customer_idx on public.journal_entries (customer_id, entry_date) where customer_id is not null;
create index journal_entries_supplier_idx on public.journal_entries (supplier_id, entry_date) where supplier_id is not null;
create index journal_entries_cash_account_idx on public.journal_entries (cash_account_code) where cash_account_code is not null;
create index journal_entries_offset_account_idx on public.journal_entries (offset_account_code) where offset_account_code is not null;
create trigger journal_entries_open_period before insert on public.journal_entries
  for each row execute function private.require_open_period('entry_date');
create trigger journal_entries_append_only before update or delete on public.journal_entries
  for each row execute function private.forbid_ledger_change();

-- Lines carry a copy of the entry date and party (filled by trigger, never typed) so account and
-- party statements are a single index range scan with no join.
create table public.journal_lines (
  journal_entry_id uuid not null references public.journal_entries (id) on delete restrict,
  line_no smallint not null check (line_no >= 0),
  account_code text not null references public.accounts (code) on delete restrict,
  debit numeric(14,2) not null default 0 check (debit >= 0),
  credit numeric(14,2) not null default 0 check (credit >= 0),
  entry_date date not null,
  customer_id uuid,
  supplier_id uuid,
  primary key (journal_entry_id, line_no),
  check ((debit = 0) <> (credit = 0))
);
create index journal_lines_account_date_idx on public.journal_lines (account_code, entry_date) include (debit, credit);
create index journal_lines_customer_idx on public.journal_lines (customer_id, entry_date) include (account_code, debit, credit) where customer_id is not null;
create index journal_lines_supplier_idx on public.journal_lines (supplier_id, entry_date) include (account_code, debit, credit) where supplier_id is not null;

-- SECURITY DEFINER: roles that may post but not read the ledger (dispatch clerk) must still see the header.
create or replace function private.fill_journal_line()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select e.entry_date, e.customer_id, e.supplier_id into new.entry_date, new.customer_id, new.supplier_id
  from public.journal_entries e where e.id = new.journal_entry_id;
  return new;
end;
$$;
create trigger journal_lines_fill before insert on public.journal_lines
  for each row execute function private.fill_journal_line();
create trigger journal_lines_append_only before update or delete on public.journal_lines
  for each row execute function private.forbid_ledger_change();

-- Debits must equal credits, checked at COMMIT so the header and its lines can be inserted in any
-- order within one transaction.
create or replace function private.check_journal_balanced()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
  v_lines integer;
  v_debit numeric;
  v_credit numeric;
begin
  select count(*), coalesce(sum(debit), 0), coalesce(sum(credit), 0) into v_lines, v_debit, v_credit
  from public.journal_lines where journal_entry_id = v_id;
  if v_lines < 2 or v_debit <> v_credit then
    raise exception 'Journal entry % is not balanced (% lines, debit %, credit %)', v_id, v_lines, v_debit, v_credit
      using errcode = '23514';
  end if;
  return null;
end;
$$;
create constraint trigger journal_entries_balanced after insert on public.journal_entries
  deferrable initially deferred for each row execute function private.check_journal_balanced('id');
create constraint trigger journal_lines_balanced after insert on public.journal_lines
  deferrable initially deferred for each row execute function private.check_journal_balanced('journal_entry_id');

-- Posts a balanced entry in one call: {entry_date, category, source_ref, description, ...} plus
-- [{account_code, debit, credit}, ...]. SECURITY INVOKER, so the caller's RLS rules apply.
create or replace function public.post_journal_entry(p_entry jsonb, p_lines jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := coalesce((p_entry->>'id')::uuid, public.uuid_v7());
  v_date date := (p_entry->>'entry_date')::date;
begin
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) < 2 then
    raise exception 'A journal entry needs at least two lines' using errcode = '22023';
  end if;
  insert into public.journal_entries (id, entry_no, entry_date, category, source_ref, related_ref, description,
    customer_id, supplier_id, reverses_entry_id, cashbook_kind, cash_account_code, offset_account_code)
  values (v_id, coalesce(p_entry->>'entry_no', public.next_document_number('JV', v_date)), v_date,
    (p_entry->>'category')::public.journal_category, p_entry->>'source_ref', p_entry->>'related_ref', p_entry->>'description',
    (p_entry->>'customer_id')::uuid, (p_entry->>'supplier_id')::uuid, (p_entry->>'reverses_entry_id')::uuid,
    p_entry->>'cashbook_kind', p_entry->>'cash_account_code', p_entry->>'offset_account_code');
  insert into public.journal_lines (journal_entry_id, line_no, account_code, debit, credit)
  select v_id, (l.ordinality - 1)::smallint, l.value->>'account_code',
    coalesce((l.value->>'debit')::numeric, 0), coalesce((l.value->>'credit')::numeric, 0)
  from jsonb_array_elements(p_lines) with ordinality as l;
  return v_id;
end;
$$;
revoke all on function public.post_journal_entry(jsonb, jsonb) from public, anon;
grant execute on function public.post_journal_entry(jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------- payments out
create table public.payment_vouchers (
  id uuid primary key default public.uuid_v7(),
  voucher_no text not null unique,
  voucher_date date not null,
  payee_type text not null check (payee_type in ('supplier', 'thursday_theka')),
  supplier_id uuid references public.suppliers (id) on delete restrict,
  crew_id uuid references public.crews (id) on delete restrict,
  purchase_invoice_id uuid references public.purchase_invoices (id) on delete restrict,
  party_opening_id uuid references public.party_openings (id) on delete restrict,
  theka_line_id uuid references public.theka_lines (id) on delete restrict,
  method public.payment_method not null,
  amount numeric(14,2) not null check (amount > 0),
  reconciled_on date,
  journal_entry_id uuid unique references public.journal_entries (id) on delete restrict,
  reversal_number text unique,
  reversed_on date,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check ((payee_type = 'supplier' and supplier_id is not null and crew_id is null
          and num_nonnulls(purchase_invoice_id, party_opening_id) = 1 and theka_line_id is null) or
         (payee_type = 'thursday_theka' and crew_id is not null and supplier_id is null and theka_line_id is not null)),
  check ((reversal_number is null) = (reversed_on is null))
);
create index payment_vouchers_supplier_idx on public.payment_vouchers (supplier_id, voucher_date desc) where supplier_id is not null;
create index payment_vouchers_crew_idx on public.payment_vouchers (crew_id) where crew_id is not null;
create index payment_vouchers_invoice_idx on public.payment_vouchers (purchase_invoice_id) where purchase_invoice_id is not null;
create index payment_vouchers_opening_idx on public.payment_vouchers (party_opening_id) where party_opening_id is not null;
create index payment_vouchers_theka_idx on public.payment_vouchers (theka_line_id) where theka_line_id is not null;
create index payment_vouchers_date_idx on public.payment_vouchers (voucher_date desc);

-- ---------------------------------------------------------------- audit trail
-- Replaces entryCorrections and per-invoice detailCorrections with one append-only log.
create table public.audit_log (
  id uuid primary key default public.uuid_v7(),
  at timestamptz not null default now(),
  user_id uuid default auth.uid(),
  role public.app_role,
  table_name text not null,
  record_id uuid not null,
  reason text not null check (length(btrim(reason)) > 0),
  before jsonb not null,
  after jsonb not null
);
create index audit_log_record_idx on public.audit_log (table_name, record_id, at desc);
create trigger audit_log_append_only before update or delete on public.audit_log
  for each row execute function private.forbid_ledger_change();

-- ---------------------------------------------------------------- derived balances (views)
-- security_invoker: a view runs with the caller's rights, so table RLS still applies.

create view public.account_balances with (security_invoker = true) as
select a.code, a.name, a.type, a.category_id, a.liquidity,
  coalesce(sum(l.debit), 0) as debit_total,
  coalesce(sum(l.credit), 0) as credit_total,
  case when a.type in ('Asset', 'COGS', 'Expense') then coalesce(sum(l.debit - l.credit), 0)
       else coalesce(sum(l.credit - l.debit), 0) end as balance
from public.accounts a
left join public.journal_lines l on l.account_code = a.code
group by a.code;
comment on view public.account_balances is 'Balance of every account on its normal side. For a date, filter journal_lines on entry_date instead.';

create view public.item_stock with (security_invoker = true) as
select i.id as item_id, i.sku, i.name, i.role, i.base_unit, i.reorder_level,
  coalesce(sum(m.signed_qty), 0) as on_hand,
  coalesce(sum(m.signed_value_paise), 0) as value_paise,
  case when coalesce(sum(m.signed_qty), 0) > 0
       then round(sum(m.signed_value_paise) / 100.0 / sum(m.signed_qty), 4) else 0 end as avg_unit_cost
from public.items i
left join public.stock_movements m on m.item_id = i.id
group by i.id;

create view public.sales_invoice_balances with (security_invoker = true) as
select si.id as sales_invoice_id, si.invoice_number, si.customer_id, si.invoice_date, si.due_date, si.total_amount,
  coalesce(r.received, 0) as received,
  coalesce(n.adjusted, 0) as price_adjustments,
  coalesce(sr.credited, 0) as return_credits,
  coalesce(f.refunded, 0) as refunded,
  si.total_amount + coalesce(n.adjusted, 0) - coalesce(sr.credited, 0) - coalesce(r.received, 0) + coalesce(f.refunded, 0) as balance_due
from public.sales_invoices si
left join lateral (select sum(amount) as received from public.customer_receipts x
  where x.sales_invoice_id = si.id and x.reversed_on is null) r on true
left join lateral (select sum(amount) as adjusted from public.sales_price_notes x where x.sales_invoice_id = si.id) n on true
left join lateral (select sum(x.credit) as credited from public.sales_returns x
  join public.sales_invoice_lines l on l.id = x.sales_invoice_line_id
  where l.sales_invoice_id = si.id and x.reversed_on is null) sr on true
left join lateral (select sum(amount) as refunded from public.customer_refunds x where x.sales_invoice_id = si.id) f on true
where si.status = 'posted';

create view public.purchase_invoice_balances with (security_invoker = true) as
select pi.id as purchase_invoice_id, pi.invoice_number, pi.supplier_id, pi.invoice_date, pi.due_date, pi.total_amount,
  coalesce(p.paid, 0) as paid,
  coalesce(rt.credited, 0) as return_credits,
  pi.total_amount - coalesce(p.paid, 0) - coalesce(rt.credited, 0) as balance_due,
  case when pi.total_amount - coalesce(p.paid, 0) - coalesce(rt.credited, 0) <= 0 then 'paid'
       when coalesce(p.paid, 0) > 0 then 'partial' else 'unpaid' end as payment_status
from public.purchase_invoices pi
left join lateral (select sum(amount) as paid from public.payment_vouchers v
  where v.purchase_invoice_id = pi.id and v.reversed_on is null) p on true
left join lateral (select sum(credit) as credited from public.purchase_returns x
  where x.purchase_invoice_id = pi.id and x.reversed_on is null) rt on true
where pi.reversed_on is null;

create view public.customer_balances with (security_invoker = true) as
select c.id as customer_id, c.code, c.name, c.credit_limit,
  coalesce(sum(l.debit - l.credit), 0) as balance
from public.customers c
left join public.journal_lines l on l.customer_id = c.id and l.account_code = '1100'
group by c.id;

create view public.supplier_balances with (security_invoker = true) as
select s.id as supplier_id, s.code, s.name,
  coalesce(sum(l.credit - l.debit), 0) as balance
from public.suppliers s
left join public.journal_lines l on l.supplier_id = s.id and l.account_code = '2010'
group by s.id;

create view public.purchase_order_line_progress with (security_invoker = true) as
select pol.id as purchase_order_line_id, pol.purchase_order_id, pol.item_id, pol.ordered_qty,
  coalesce(sum(grl.received_qty) filter (where gr.status = 'posted' and gr.reversed_on is null), 0) as received_qty
from public.purchase_order_lines pol
left join public.goods_receipt_lines grl on grl.purchase_order_line_id = pol.id
left join public.goods_receipts gr on gr.id = grl.goods_receipt_id
group by pol.id;

create view public.expenses with (security_invoker = true) as
select e.id as journal_entry_id, e.entry_no, e.source_ref as voucher_no, e.entry_date, e.description,
  a.name as category, l.debit as amount, e.reverses_entry_id is not null as is_reversal
from public.journal_entries e
join public.journal_lines l on l.journal_entry_id = e.id and l.debit > 0
join public.accounts a on a.code = l.account_code and a.type = 'Expense'
where e.category = 'expense';

-- ---------------------------------------------------------------- reference data
insert into public.company_settings (name, address, copper_tolerance_pct)
values ('GMS Fans Manufacturing (Pvt.) Ltd.', 'Plot 14-B, Small Industrial Estate, G.T. Road, Gujrat', 2.5);

insert into public.accounts (code, name, type, liquidity, is_system) values
  ('1010', 'Cash in Hand — Factory Counter', 'Asset', 'cash', true),
  ('1020', 'Meezan Bank — Main Operating A/C', 'Asset', 'bank', true),
  ('1100', 'Accounts Receivable — Dealers', 'Asset', null, true),
  ('1210', 'Raw Material Inventory', 'Asset', null, true),
  ('1220', 'WIP & Wound Motor Subassemblies', 'Asset', null, true),
  ('1230', 'Finished Goods Inventory (Fans)', 'Asset', null, true),
  ('1240', 'Recoverable Scrap Inventory', 'Asset', null, true),
  ('2010', 'Accounts Payable — Suppliers', 'Liability', null, true),
  ('2025', 'Goods Received Not Invoiced', 'Liability', null, true),
  ('2110', 'Thursday Theka Payroll Payable', 'Liability', null, true),
  ('2190', 'Payroll Deductions Clearing', 'Liability', null, true),
  ('3010', 'Owner Capital & Retained Earnings', 'Equity', null, true),
  ('3090', 'Opening Inventory Balance', 'Equity', null, true),
  ('3091', 'Opening Customer & Supplier Balances', 'Equity', null, true),
  ('4010', 'Fan Wholesale Sales Revenue', 'Revenue', null, true),
  ('5010', 'Cost of Goods Sold — Finished Fans', 'COGS', null, true),
  ('5110', 'Direct Winding Theka Labor', 'COGS', null, true),
  ('5120', 'Direct Assembly Theka Labor', 'COGS', null, true),
  ('5130', 'Purchase Return Valuation Difference', 'COGS', null, true),
  ('5140', 'Inventory Count Variance', 'COGS', null, true),
  ('6010', 'Factory Electricity & Utilities', 'Expense', null, false),
  ('6020', 'Factory Rent & Overheads', 'Expense', null, false),
  ('6030', 'Admin & Store Salaries', 'Expense', null, false),
  ('6040', 'Piecework Bonuses', 'Expense', null, true);
