-- À exécuter dans le SQL Editor du projet Supabase.
create schema if not exists volunteer_auth_private;
revoke all on schema volunteer_auth_private from public, anon, authenticated;

create unique index if not exists benevoles_prenom_actif_unique
  on public.benevoles (prenom) where actif is true;

create table if not exists volunteer_auth_private.volunteer_accounts (
  benevole_id bigint primary key references public.benevoles(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade
);
alter table volunteer_auth_private.volunteer_accounts enable row level security;
revoke all on volunteer_auth_private.volunteer_accounts from public, anon, authenticated;

create or replace function public.active_volunteer_names()
returns table (prenom text)
language sql
security definer
set search_path = ''
as $$
  select b.prenom
  from public.benevoles as b
  join volunteer_auth_private.volunteer_accounts as a on a.benevole_id = b.id
  where b.actif is true
  order by b.id;
$$;
revoke all on function public.active_volunteer_names() from public;
grant execute on function public.active_volunteer_names() to anon, authenticated;

create or replace function public.volunteer_login_email(volunteer_name text)
returns text
language sql
security definer
set search_path = ''
as $$
  select u.email::text
  from public.benevoles as b
  join volunteer_auth_private.volunteer_accounts as a on a.benevole_id = b.id
  join auth.users as u on u.id = a.user_id
  where b.actif is true and b.prenom = volunteer_name
  limit 1;
$$;
revoke all on function public.volunteer_login_email(text) from public, anon, authenticated;
grant execute on function public.volunteer_login_email(text) to service_role;
