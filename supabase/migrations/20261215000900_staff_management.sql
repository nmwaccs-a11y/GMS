-- GMS Fans ERP · 9 · In-app user management.
-- The owner creates staff accounts from Settings → Users (server routes call the Supabase Auth admin
-- API). staff keeps a copy of the login email so the owner can list users without admin API calls.

alter table public.staff add column email text;
update public.staff s set email = u.email from auth.users u where u.id = s.user_id;
alter table public.staff alter column email set not null;
create unique index staff_email_idx on public.staff (lower(email));

-- There must always be at least one active owner, or nobody could manage users again.
create or replace function private.keep_an_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.staff where role = 'owner_admin' and active) then
    raise exception 'At least one active owner is required' using errcode = 'P0001';
  end if;
  return null;
end;
$$;
create constraint trigger staff_keep_an_owner after update or delete on public.staff
  deferrable initially deferred for each row execute function private.keep_an_owner();
