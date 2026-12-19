-- Erase the December 2026 sample data: restores erp_records to backup id 1 in private.erp_sample_data_backup
-- (the 64 records live before the sample data). Run as one statement batch with OWNER_UUID replaced by the
-- owner_admin user id. Any record added or changed after the backup, practice entries included, is reverted,
-- except price lists: they are the company's own rate lists, not sample data, and are kept as they are.
-- erp_record_history keeps every change; nothing there is deleted.
begin;
select set_config('erp.erase_changes', coalesce((
  with b as (
    select r->>0 c, r->>1 k, r->2 d, (r->>3)::float8 p
    from private.erp_sample_data_backup, jsonb_array_elements(rows) r where id = 1
  ), cur as (
    select collection c, record_key k, data d from public.erp_records where not deleted
  ), keep as (
    select 'priceLists'::text c
  )
  select jsonb_agg(x) from (
    select jsonb_build_object('c', cur.c, 'k', cur.k, 'd', null) x
      from cur left join b using (c, k) where b.k is null and cur.c not in (select c from keep)
    union all
    select jsonb_build_object('c', b.c, 'k', b.k, 'd', b.d, 'p', b.p)
      from b left join cur using (c, k) where cur.d is distinct from b.d and b.c not in (select c from keep)
  ) s), '[]'::jsonb)::text, true);
select set_config('erp.erase_base', (select revision::text from public.erp_revision where id = 1), true);
select set_config('request.jwt.claim.sub', 'OWNER_UUID', true);
set local role authenticated;
select jsonb_array_length(current_setting('erp.erase_changes')::jsonb) as changes,
       public.commit_erp_changes(current_setting('erp.erase_base')::bigint, current_setting('erp.erase_changes')::jsonb) as revision;
commit;
