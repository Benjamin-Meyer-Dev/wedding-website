-- Renames every household (households.display_name) to its guests' first
-- names in alphabetical order, the same order the usernames use and the site
-- lists guests in:
--   Chetan & Arpinder   household arpinder-chetan   username arpinderchetan
-- display_name is never shown to guests; it's the name in the households
-- table. Only display_name changes: logins, passwords, guests and RSVPs stay
-- as they are.
--
-- HOW TO RUN (Supabase SQL editor):
--   1. Run as-is. Nothing changes: the result lists every household with its
--      old and new name, status "will rename".
--   2. Happy with it? Set `apply` below to true and run again. Status then
--      reads "renamed".
-- Safe to re-run at any time, e.g. after a script adds or renames guests:
-- households that already fit show "unchanged".
--
-- Households with no guests, or a guest whose first name has no letters, are
-- skipped. The household of a login on the `keep` list (the `test` login)
-- keeps its name.

-- Same clean-up as the login form (normalizeUsername in src/pages/Login.jsx)
-- and the username scripts. pg_temp: gone after this run.
create or replace function pg_temp.slug(s text) returns text
language sql immutable
as $$ select regexp_replace(lower(normalize(coalesce(s, ''), NFD)), '[^a-z0-9]', '', 'g') $$;

-- The household name rule. fix-household-usernames.sql has a copy: keep the
-- two word for word the same.
create or replace function pg_temp.household_name(hh uuid) returns text
language sql stable
as $$
  select case when count(*) = 0 or bool_or(pg_temp.slug(g.first_name) = '') then null
              else string_agg(pg_temp.slug(g.first_name), '-' order by pg_temp.slug(g.first_name) collate "C")
         end
  from public.guests g
  where g.household_id = hh
$$;

drop table if exists pg_temp.household_name_fix;
create temp table household_name_fix (
  household_id uuid primary key,
  username     text,
  guests       text,
  old_name     text,
  new_name     text,
  status       text
);

do $$
declare
  apply boolean := false;  -- false: preview only. true: rename.
  keep  text[] := array['test'];  -- logins whose household keeps its name
begin
  insert into household_name_fix (household_id, username, guests, old_name, new_name)
  select h.id,
         split_part(u.email, '@', 1),
         (select string_agg(concat_ws(' ', g.first_name, g.last_name), ', '
                            order by pg_temp.slug(g.first_name) collate "C")
            from public.guests g where g.household_id = h.id),
         h.display_name,
         pg_temp.household_name(h.id)
  from public.households h
  left join auth.users u on u.id = h.user_id;

  -- (both SETs read the row as it was, so the status sees the computed name)
  update household_name_fix
  set status = case
        when username = any(keep) then 'kept: login on the keep list'
        when new_name is null     then 'skipped: no guests, or a first name with no letters'
        when new_name = old_name  then 'unchanged'
        else 'will rename'
      end,
      new_name = case when username = any(keep) or new_name is null then old_name else new_name end;

  if not apply then
    return;
  end if;

  update public.households h
  set display_name = f.new_name
  from household_name_fix f
  where f.household_id = h.id and f.status = 'will rename';

  update household_name_fix set status = 'renamed' where status = 'will rename';
end $$;

-- Result: every household, old and new name
select old_name as "Household name",
       new_name as "New name",
       username as "Username",
       guests   as "Guests",
       status   as "Status"
from household_name_fix
order by new_name;
