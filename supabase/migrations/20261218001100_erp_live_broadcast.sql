-- Instant updates: every saved revision is announced on a private Realtime Broadcast topic that only
-- active staff can hear. Open browsers fetch just the rows that changed when they hear it.

create or replace function private.announce_erp_revision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_collections jsonb;
begin
  if new.revision is not distinct from old.revision then
    return new;
  end if;
  select s.full_name into v_name from public.staff s where s.user_id = new.updated_by;
  select coalesce(jsonb_agg(distinct r.collection), '[]'::jsonb) into v_collections
    from public.erp_records r where r.revision = new.revision;
  begin
    perform realtime.send(
      jsonb_build_object('revision', new.revision, 'by', new.updated_by, 'name', v_name, 'collections', v_collections),
      'revision', 'erp-ledger', true);
  exception when others then
    -- An announcement must never undo a save: browsers still catch up through their regular check.
    raise warning 'erp-ledger announcement failed: %', sqlerrm;
  end;
  return new;
end;
$$;

revoke all on function private.announce_erp_revision() from public, anon, authenticated;

drop trigger if exists erp_revision_announce on public.erp_revision;
create trigger erp_revision_announce
  after update of revision on public.erp_revision
  for each row execute function private.announce_erp_revision();

-- Only active staff may listen to the ledger topic.
drop policy if exists erp_ledger_broadcast_read on realtime.messages;
create policy erp_ledger_broadcast_read on realtime.messages
  for select to authenticated
  using (realtime.topic() = 'erp-ledger' and realtime.messages.extension = 'broadcast' and (select private.is_staff()));

create index if not exists erp_records_revision_idx on public.erp_records (revision);
