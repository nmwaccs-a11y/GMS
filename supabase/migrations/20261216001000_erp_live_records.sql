-- Live ERP records: the app's ledger, stored one record per row and shared by every signed-in user.
--
-- The app posts each business action (invoice, receipt, production batch, ...) as a set of record
-- changes. commit_erp_changes() applies a set atomically and only if the caller had seen the latest
-- revision, so two people can never overwrite each other's balances. Every insert, update and delete
-- is copied to erp_record_history with who made it and when; that table is append-only.

create table public.erp_revision (
  id smallint primary key default 1 check (id = 1),
  revision bigint not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.erp_revision default values;

create table public.erp_records (
  collection text not null check (collection ~ '^[A-Za-z_][A-Za-z0-9_]{0,63}$'),
  record_key text not null check (length(record_key) between 1 and 200),
  data jsonb,
  position double precision not null default 0,
  deleted boolean not null default false,
  revision bigint not null,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (collection, record_key),
  check (deleted = (data is null))
);
-- Incremental sync reads "everything changed after revision N".
create index erp_records_revision_idx on public.erp_records (revision);

create table public.erp_record_history (
  id uuid primary key default public.uuid_v7(),
  revision bigint not null,
  at timestamptz not null default now(),
  user_id uuid,
  user_email text,
  user_role public.app_role,
  action text not null check (action in ('insert', 'update', 'delete')),
  collection text not null,
  record_key text not null,
  before jsonb,
  after jsonb
);
create index erp_record_history_at_idx on public.erp_record_history (at desc);
create index erp_record_history_record_idx on public.erp_record_history (collection, record_key, at desc);
create trigger erp_record_history_append_only before update or delete on public.erp_record_history
  for each row execute function private.forbid_ledger_change();

-- ---------------------------------------------------------------- write path
create or replace function public.commit_erp_changes(p_base bigint, p_changes jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current bigint;
  v_next bigint;
  v_user uuid := auth.uid();
  v_email text;
  v_role public.app_role;
  v_change jsonb;
  v_collection text;
  v_key text;
  v_data jsonb;
  v_old public.erp_records%rowtype;
  v_live boolean;
begin
  select s.email, s.role into v_email, v_role from public.staff s where s.user_id = v_user and s.active;
  if v_role is null then
    raise exception 'Only active staff can save ERP records.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' then
    raise exception 'Changes must be a list.' using errcode = '22023';
  end if;

  -- One row lock serialises every commit, so the revision check below cannot race.
  select revision into v_current from public.erp_revision where id = 1 for update;
  if v_current <> p_base then
    raise exception 'stale_revision' using errcode = 'P0001', detail = v_current::text;
  end if;
  v_next := v_current + 1;

  for v_change in select value from jsonb_array_elements(p_changes) loop
    v_collection := v_change ->> 'c';
    v_key := v_change ->> 'k';
    v_data := case when jsonb_typeof(v_change -> 'd') = 'null' then null else v_change -> 'd' end;
    select * into v_old from public.erp_records r where r.collection = v_collection and r.record_key = v_key;
    v_live := found and not v_old.deleted;

    if v_data is null then
      if v_live then
        update public.erp_records set data = null, deleted = true, revision = v_next, updated_at = now(), updated_by = v_user
          where collection = v_collection and record_key = v_key;
        insert into public.erp_record_history (revision, user_id, user_email, user_role, action, collection, record_key, before, after)
          values (v_next, v_user, v_email, v_role, 'delete', v_collection, v_key, v_old.data, null);
      end if;
    else
      insert into public.erp_records as r (collection, record_key, data, position, deleted, revision, updated_by)
        values (v_collection, v_key, v_data, coalesce((v_change ->> 'p')::double precision, 0), false, v_next, v_user)
        on conflict (collection, record_key) do update
          set data = excluded.data, position = excluded.position, deleted = false,
              revision = excluded.revision, updated_at = now(), updated_by = excluded.updated_by;
      -- A move within the list changes only the position: that is not worth a history line.
      if not v_live or v_old.data is distinct from v_data then
        insert into public.erp_record_history (revision, user_id, user_email, user_role, action, collection, record_key, before, after)
          values (v_next, v_user, v_email, v_role,
            case when v_live then 'update' else 'insert' end,
            v_collection, v_key, case when v_live then v_old.data end, v_data);
      end if;
    end if;
  end loop;

  update public.erp_revision set revision = v_next, updated_at = now(), updated_by = v_user where id = 1;
  return v_next;
end;
$$;

-- ---------------------------------------------------------------- read path
-- One statement, so the records and the revision come from the same snapshot.
create or replace function public.erp_snapshot(p_since bigint default 0)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'revision', (select revision from public.erp_revision where id = 1),
    'records', coalesce((
      select jsonb_agg(jsonb_build_array(r.collection, r.record_key, r.data, r.position))
      from public.erp_records r
      where r.revision > p_since and (p_since > 0 or not r.deleted)
    ), '[]'::jsonb)
  );
$$;

-- ---------------------------------------------------------------- access
alter table public.erp_revision enable row level security;
alter table public.erp_records enable row level security;
alter table public.erp_record_history enable row level security;
revoke all on public.erp_revision, public.erp_records, public.erp_record_history from anon, authenticated;
grant select on public.erp_revision, public.erp_records, public.erp_record_history to authenticated;

create policy erp_revision_read on public.erp_revision for select to authenticated using ((select private.is_staff()));
create policy erp_records_read on public.erp_records for select to authenticated using ((select private.is_staff()));
create policy erp_record_history_read on public.erp_record_history for select to authenticated
  using ((select private.has_role('owner_admin')));

revoke all on function public.commit_erp_changes(bigint, jsonb), public.erp_snapshot(bigint) from public, anon;
grant execute on function public.commit_erp_changes(bigint, jsonb), public.erp_snapshot(bigint) to authenticated;

-- Open browsers hear about each new revision and fetch just what changed.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.erp_revision;
  end if;
end $$;
