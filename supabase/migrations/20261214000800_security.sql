-- GMS Fans ERP · 8/8 · Access control.
--
-- Nothing is public: the anon role has no table rights. A signed-in user needs an active row in
-- public.staff; their role then decides what they can read and write, mirroring
-- getRolePermissions() in lib/erp-engine.ts:
--   * everyone on staff        reads master data, purchasing, sales documents, attendance
--   * all but dispatch clerk   read costs (stock ledger, production runs, cost adjustments)
--   * owner + accounts officer read the ledger, payments, receipts, payroll pay and bank details
-- Writes are granted per module. Ledgers accept INSERT only (UPDATE/DELETE are also blocked by
-- triggers); only the owner may delete other records, and foreign keys stop deletes of anything in use.
-- Policies call the role helpers as (select ...) so Postgres evaluates them once per statement.

revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on functions from anon;
alter default privileges in schema public revoke all on sequences from anon;
-- Future tables get no automatic rights for signed-in users either; each migration grants explicitly.
alter default privileges in schema public revoke all on tables from authenticated;

do $$
declare
  t text;
  all_staff constant text := '(select private.is_staff())';
  costs constant text := $p$(select private.has_role('owner_admin','production_supervisor','accounts_officer'))$p$;
  finance constant text := $p$(select private.has_role('owner_admin','accounts_officer'))$p$;
  owner constant text := $p$(select private.has_role('owner_admin'))$p$;
  floor_ constant text := $p$(select private.has_role('owner_admin','accounts_officer','production_supervisor'))$p$;
  sales constant text := $p$(select private.has_role('owner_admin','accounts_officer','dispatch_clerk'))$p$;
  read_rule text;
  write_rule text;
  r record;
begin
  -- (table, who may read, who may write, append-only ledger?)
  for r in select * from (values
      ('company_settings', 'all', 'owner', false),
      ('account_categories', 'all', 'finance', false),
      ('accounts', 'all', 'finance', false),
      ('items', 'all', 'floor', false),
      ('item_compatibility', 'all', 'floor', false),
      ('boms', 'all', 'floor', false),
      ('bom_lines', 'all', 'floor', false),
      ('customers', 'all', 'sales', false),
      ('suppliers', 'all', 'floor', false),
      ('party_openings', 'finance', 'finance', false),
      ('work_shifts', 'all', 'finance', false),
      ('crews', 'all', 'floor', false),
      ('employees', 'all', 'finance', false),
      ('employee_private', 'finance', 'finance', false),
      ('piece_rates', 'costs', 'finance', false),
      ('purchase_orders', 'all', 'floor', false),
      ('purchase_order_lines', 'all', 'floor', false),
      ('goods_receipts', 'all', 'floor', false),
      ('goods_receipt_lines', 'all', 'floor', false),
      ('purchase_invoices', 'finance', 'finance', false),
      ('purchase_invoice_receipts', 'finance', 'finance', false),
      ('purchase_returns', 'costs', 'finance', false),
      ('production_runs', 'costs', 'floor', false),
      ('production_consumption', 'costs', 'floor', false),
      ('production_scrap', 'costs', 'floor', false),
      ('stock_movements', 'costs', 'all', true),
      ('cost_adjustments', 'costs', 'finance', false),
      ('cost_adjustment_lines', 'costs', 'finance', false),
      ('sales_orders', 'all', 'sales', false),
      ('sales_order_lines', 'all', 'sales', false),
      ('sales_invoices', 'all', 'sales', false),
      ('sales_invoice_lines', 'all', 'sales', false),
      ('sales_price_notes', 'finance', 'finance', false),
      ('sales_price_note_lines', 'finance', 'finance', false),
      ('sales_returns', 'all', 'sales', false),
      ('dispatches', 'all', 'sales', false),
      ('customer_receipts', 'finance', 'finance', false),
      ('customer_refunds', 'finance', 'finance', false),
      ('parchis', 'finance', 'finance', false),
      ('parchi_settlements', 'finance', 'finance', false),
      ('attendance', 'all', 'floor', false),
      ('leave_requests', 'all', 'floor', false),
      ('theka_lines', 'finance', 'finance', false),
      ('theka_line_runs', 'finance', 'finance', false),
      ('theka_line_splits', 'finance', 'finance', false),
      ('theka_exceptions', 'costs', 'floor', false),
      ('accounting_closes', 'finance', 'owner', true),
      ('journal_entries', 'finance', 'all', true),
      ('journal_lines', 'finance', 'all', true),
      ('payment_vouchers', 'finance', 'finance', false),
      ('audit_log', 'finance', 'all', true)
    ) as v (tbl, reads, writes, append_only)
  loop
    t := r.tbl;
    read_rule := case r.reads when 'all' then all_staff when 'costs' then costs when 'finance' then finance end;
    write_rule := case r.writes when 'all' then all_staff when 'finance' then finance when 'owner' then owner
      when 'floor' then floor_ when 'sales' then sales end;

    execute format('alter table public.%I enable row level security', t);
    -- Supabase grants ALL (incl. TRUNCATE, which ignores RLS) by default; start from nothing.
    execute format('revoke all on public.%I from authenticated', t);
    execute format('grant select, insert%s on public.%I to authenticated', case when r.append_only then '' else ', update, delete' end, t);
    execute format('create policy %I on public.%I for select to authenticated using (%s)', t || '_read', t, read_rule);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || '_insert', t, write_rule);
    if not r.append_only then
      execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || '_update', t, write_rule, write_rule);
      execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || '_delete', t, owner);
    end if;
  end loop;
end;
$$;

-- Staff: everyone reads their own row (to learn their role); the owner manages all rows.
alter table public.staff enable row level security;
revoke all on public.staff from authenticated;
grant select, insert, update, delete on public.staff to authenticated;
create policy staff_read on public.staff for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_role('owner_admin')));
create policy staff_insert on public.staff for insert to authenticated with check ((select private.has_role('owner_admin')));
create policy staff_update on public.staff for update to authenticated
  using ((select private.has_role('owner_admin'))) with check ((select private.has_role('owner_admin')));
create policy staff_delete on public.staff for delete to authenticated
  using ((select private.has_role('owner_admin')) and user_id <> (select auth.uid()));

-- Counters are only advanced through next_document_number(); nobody reads or writes them directly.
alter table public.document_sequences enable row level security;
revoke all on public.document_sequences from authenticated;

-- Views run as the caller (security_invoker) and inherit the table rules above.
revoke all on public.account_balances, public.item_stock, public.sales_invoice_balances, public.purchase_invoice_balances,
  public.customer_balances, public.supplier_balances, public.purchase_order_line_progress, public.expenses from authenticated;
grant select on public.account_balances, public.item_stock, public.sales_invoice_balances, public.purchase_invoice_balances,
  public.customer_balances, public.supplier_balances, public.purchase_order_line_progress, public.expenses to authenticated;

revoke execute on function public.uuid_v7() from public;
grant execute on function public.uuid_v7() to authenticated, service_role;
