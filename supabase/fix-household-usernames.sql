-- Renames existing household logins to the current username rule (the one in
-- create-household-logins.sql), and their households (households.display_name)
-- to the household name rule (the one in fix-household-names.sql):
--   one guest       first name + surname                                 tomsmith
--   two guests      both first names, alphabetical                       annatom
--   three or more   everyone's first initials, then each surname's       delg, delgl
--                   initial (both alphabetical)
--   household name  every first name, alphabetical, joined by dashes     anna-tom
--
-- Renamed in place: each household keeps the same login, password and RSVPs,
-- and anyone already signed in stays signed in. Only the username and the
-- household name change. Guests never see the household name, but anything
-- that shows the old username (a printed card, a saved password) needs the
-- new one from the result table.
--
-- HOW TO RUN (Supabase SQL editor):
--   1. Run as-is. Nothing changes: the result lists every household login
--      with its old and new username and household name. Status "will rename"
--      means one of them, or both, would change.
--   2. Happy with it? Set `apply` below to true and run again. Status then
--      reads "renamed".
-- Re-running afterwards is safe: everything shows "unchanged".
--
-- Clashes get a number (tomsmith2), handed out in the order the households
-- were created, exactly as create-household-logins does. Households with a
-- guest missing a first or last name keep both old names (status "skipped");
-- fill the name in and run again. Usernames on the `keep` list below (the
-- `test` login) keep both, status "kept". Logins not linked to a household,
-- and any not on @wedding.local, are never touched. Households with no login
-- aren't covered here: fix-household-names.sql renames those too.

-- Same clean-up as the login form (normalizeUsername in src/pages/Login.jsx)
-- and create-household-logins.sql. pg_temp: gone after this run.
create or replace function pg_temp.slug(s text) returns text
language sql immutable
as $$ select regexp_replace(lower(normalize(coalesce(s, ''), NFD)), '[^a-z0-9]', '', 'g') $$;

-- The username rule: a copy of the one in create-household-logins.sql, which
-- explains it. Keep the two word for word the same.
create or replace function pg_temp.username_base(hh uuid) returns text
language sql stable
as $$
  with g as (
    select pg_temp.slug(g.first_name) as f, pg_temp.slug(g.last_name) as s
    from public.guests g
    where g.household_id = hh
  )
  select case
    when count(*) = 0 or bool_or(f = '' or s = '') then null
    when count(*) = 1 then min(f || s)
    when count(*) = 2 then string_agg(f, '' order by f collate "C")
    else string_agg(left(f, 1), '' order by left(f, 1) collate "C") || (select string_agg(left(d.s, 1), '' order by d.s collate "C") from (select distinct s from g) d)
  end
  from g
$$;

-- The household name rule: a copy of the one in fix-household-names.sql.
-- Keep the two word for word the same.
create or replace function pg_temp.household_name(hh uuid) returns text
language sql stable
as $$
  select case when count(*) = 0 or bool_or(pg_temp.slug(g.first_name) = '') then null
              else string_agg(pg_temp.slug(g.first_name), '-' order by pg_temp.slug(g.first_name) collate "C")
         end
  from public.guests g
  where g.household_id = hh
$$;

drop table if exists pg_temp.username_fix;
create temp table username_fix (
  household_id  uuid,
  old_household text,
  new_household text,
  guests       text,
  old_username text,
  new_username text,
  status       text,
  base         text,
  user_id      uuid primary key,
  created_at   timestamptz
);

do $$
declare
  apply boolean := false;  -- false: preview only. true: rename.
  keep  text[] := array['test'];  -- usernames that are never renamed
  taken text[];
  h     record;
  uname text;
  n     int;
begin
  -- ---------- 1. Every household login, with its names under the current rules ----------
  insert into username_fix (household_id, old_household, new_household, guests, old_username, status, base, user_id, created_at)
  select hh.id,
         hh.display_name,
         pg_temp.household_name(hh.id),
         (select string_agg(concat_ws(' ', g.first_name, g.last_name), ', ' order by g.first_name)
            from public.guests g where g.household_id = hh.id),
         split_part(u.email, '@', 1),
         null,
         pg_temp.username_base(hh.id),
         u.id,
         hh.created_at
  from public.households hh
  join auth.users u on u.id = hh.user_id
  where u.email like '%@wedding.local';

  -- the keep list: no new names, and (base null) their usernames count as taken below
  update username_fix
  set status = 'kept: on the keep list', new_username = old_username, new_household = old_household, base = null
  where old_username = any(keep);

  update username_fix
  set status = 'skipped: no guests, or a guest is missing a first or last name',
      new_username = old_username, new_household = old_household
  where base is null and status is null;

  -- ---------- 2. Hand out names in creation order, numbering clashes ----------
  -- Already taken: every @wedding.local username that isn't being renamed
  -- (logins with no household, households skipped above). The logins being
  -- renamed are left out, so re-running gives each the same name again.
  select coalesce(array_agg(split_part(u.email, '@', 1)), '{}') into taken
  from auth.users u
  where u.email like '%@wedding.local'
    and u.id not in (select user_id from username_fix where base is not null);

  for h in select * from username_fix where base is not null order by created_at, user_id loop
    uname := h.base;
    n := 1;
    while uname = any(taken) loop
      n := n + 1;
      uname := h.base || n;
    end loop;
    taken := taken || uname;

    update username_fix
    set new_username = uname,
        status = case
          when uname = h.old_username and h.new_household is not distinct from h.old_household then 'unchanged'
          else 'will rename'
        end
    where user_id = h.user_id;
  end loop;

  if not apply then
    return;
  end if;

  -- ---------- 3. Rename ----------
  update public.households hh
  set display_name = f.new_household
  from username_fix f
  where f.household_id = hh.id and f.status = 'will rename'
    and f.new_household is distinct from f.old_household;

  -- From here on, only logins whose username changes (new_username <>
  -- old_username): "will rename" may mean just the household name.
  -- Park every login being renamed on a unique placeholder first: if one
  -- household's new name is another's old one, renaming straight across would
  -- trip the unique email index halfway through.
  update auth.users u
  set email = u.id::text || '@renaming.local'
  from username_fix f
  where f.user_id = u.id and f.status = 'will rename' and f.new_username <> f.old_username;

  update auth.users u
  set email = f.new_username || '@wedding.local',
      -- some Supabase versions copy the email into user metadata too
      raw_user_meta_data = case
        when u.raw_user_meta_data ? 'email'
          then jsonb_set(u.raw_user_meta_data, '{email}', to_jsonb(f.new_username || '@wedding.local'))
        else u.raw_user_meta_data
      end,
      updated_at = now()
  from username_fix f
  where f.user_id = u.id and f.status = 'will rename' and f.new_username <> f.old_username;

  -- the email identity carries its own copy of the address
  update auth.identities i
  set identity_data = jsonb_set(i.identity_data, '{email}', to_jsonb(f.new_username || '@wedding.local')),
      provider_id = case
        when i.provider_id = f.old_username || '@wedding.local' then f.new_username || '@wedding.local'
        else i.provider_id
      end,
      updated_at = now()
  from username_fix f
  where f.user_id = i.user_id and i.provider = 'email' and f.status = 'will rename' and f.new_username <> f.old_username;

  update username_fix set status = 'renamed' where status = 'will rename';
end $$;

-- Result: every household login, old and new username and household name
select old_username  as "Username",
       new_username  as "New username",
       old_household as "Household name",
       new_household as "New household name",
       guests        as "Guests",
       status        as "Status"
from username_fix
order by new_username;
