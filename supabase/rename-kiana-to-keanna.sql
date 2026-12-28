-- Renames "Kiana" to "Keanna" everywhere the name is stored:
--   guests.first_name / last_name   the guest's name (RSVP cards, greetings)
--   households.display_name         the household name (anna-kiana -> anna-keanna)
--   auth.users.email                the login's username, before the @
--                                   (annakiana@wedding.local -> annakeanna@...)
-- The login is renamed in place, as rename-lily-to-lilly.sql does: it keeps the
-- same password, household and RSVPs, and anyone signed in stays signed in.
-- The password is never touched. Anything that shows the old username (a
-- printed card, a browser's saved password, "Remember Me") needs the new one.
--
-- Household names and two-guest usernames list the guests alphabetically, and
-- Keanna can sort differently from Kiana, so those are put back in order:
-- kevin-kiana -> keanna-kevin, kevinkiana -> keannakevin.
--
-- Only the whole name counts, in any case, keeping its capitals (Kiana ->
-- Keanna, kiana -> keanna, KIANA -> KEANNA). Longer names such as Kianah are
-- listed as "skipped" and left alone. Usernames run names together, so one is
-- renamed only if its household has a guest called Kiana (or Keanna, already
-- renamed). Not touched: households.email (guests' real inboxes) and RSVP
-- dietary notes (the guests' own words).
--
-- HOW TO RUN (Supabase SQL editor):
--   1. Run as-is. Nothing changes: the result lists every match with its old
--      and new value, status "will rename". Check it's only who you mean.
--   2. Set `apply` below to true and run again. Status then reads "renamed".
-- Re-running afterwards is safe: nothing is left to rename.
--
-- If the new username already belongs to another login, the status says
-- "clash" and an apply changes nothing at all.

-- Whole names only: \m and \M are the start and end of a word.
create or replace function pg_temp.keanna(s text) returns text
language sql immutable
as $$
  select regexp_replace(regexp_replace(regexp_replace(s,
    '\mkiana\M', 'keanna', 'g'), '\mKiana\M', 'Keanna', 'g'), '\mKIANA\M', 'KEANNA', 'g')
$$;

-- Same clean-up as the login form (normalizeUsername in src/pages/Login.jsx)
-- and the username scripts. pg_temp: gone after this run.
create or replace function pg_temp.slug(s text) returns text
language sql immutable
as $$ select regexp_replace(lower(normalize(coalesce(s, ''), NFD)), '[^a-z0-9]', '', 'g') $$;

-- A household name: renamed, then, if it's in the usual dashed form
-- (anna-kiana), put back in alphabetical order.
create or replace function pg_temp.keanna_household(s text) returns text
language sql immutable
as $$
  select case
    when s ~ '\mkiana\M' and s ~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
      (select string_agg(p, '-' order by p collate "C")
       from unnest(string_to_array(pg_temp.keanna(s), '-')) p)
    else pg_temp.keanna(s)
  end
$$;

-- A username: renamed, then, if it's two guests' first names now in the wrong
-- order (kevinkeanna), swapped round, keeping any clash number on the end.
create or replace function pg_temp.keanna_username(uname text, login uuid) returns text
language sql stable
as $$
  with g as (
    select pg_temp.slug(pg_temp.keanna(g.first_name)) as f
    from public.guests g
    join public.households hh on hh.id = g.household_id
    where hh.user_id = login
  ),
  o as (
    select count(*) as n,
           string_agg(f, '' order by f collate "C")      as in_order,
           string_agg(f, '' order by f collate "C" desc) as reversed
    from g
  ),
  r as (select replace(uname, 'kiana', 'keanna') as name)
  select case
    when o.n = 2 and r.name ~ ('^' || o.reversed || '[0-9]*$')
      then o.in_order || substr(r.name, length(o.reversed) + 1)
    else r.name
  end
  from o, r
$$;

drop table if exists pg_temp.keanna_fix;
create temp table keanna_fix (
  what   text,
  id     uuid,
  old    text,
  new    text,
  status text
);

do $$
declare
  apply boolean := false;  -- false: preview only. true: rename.
begin
  insert into keanna_fix (what, id, old, new)
  select 'Guest first name', g.id, g.first_name, pg_temp.keanna(g.first_name)
  from public.guests g where g.first_name ilike '%kiana%'
  union all
  select 'Guest last name', g.id, g.last_name, pg_temp.keanna(g.last_name)
  from public.guests g where g.last_name ilike '%kiana%'
  union all
  select 'Household name', hh.id, hh.display_name, pg_temp.keanna_household(hh.display_name)
  from public.households hh where hh.display_name ilike '%kiana%'
  union all
  select 'Username', u.id, split_part(u.email, '@', 1),
         case when exists (
           select 1
           from public.households hh
           join public.guests g on g.household_id = hh.id
           where hh.user_id = u.id
             and concat_ws(' ', g.first_name, g.last_name) ~* '\m(kiana|keanna)\M'
         )
         then pg_temp.keanna_username(split_part(u.email, '@', 1), u.id)
         else split_part(u.email, '@', 1) end
  from auth.users u
  where u.email like '%@wedding.local' and split_part(u.email, '@', 1) ilike '%kiana%';

  update keanna_fix f
  set status = case
    when f.new = f.old and f.what = 'Username' then 'skipped: no guest called Kiana in its household'
    when f.new = f.old then 'skipped: a longer name, or odd capitals'
    when f.what = 'Username' and exists (select 1 from auth.users u where u.email = f.new || '@wedding.local')
      then 'clash: ' || f.new || ' is already a username'
    else 'will rename'
  end;

  if not apply then
    return;
  end if;

  if exists (select 1 from keanna_fix where status like 'clash%') then
    raise exception 'A new username is already taken, so nothing was changed. Run with apply = false to see which.';
  end if;

  update public.guests g set first_name = f.new
  from keanna_fix f where f.what = 'Guest first name' and f.id = g.id and f.status = 'will rename';

  update public.guests g set last_name = f.new
  from keanna_fix f where f.what = 'Guest last name' and f.id = g.id and f.status = 'will rename';

  update public.households hh set display_name = f.new
  from keanna_fix f where f.what = 'Household name' and f.id = hh.id and f.status = 'will rename';

  -- The username. Only the email changes: encrypted_password stays as it is.
  update auth.users u
  set email = f.new || '@wedding.local',
      -- some Supabase versions copy the email into user metadata too
      raw_user_meta_data = case
        when u.raw_user_meta_data ? 'email'
          then jsonb_set(u.raw_user_meta_data, '{email}', to_jsonb(f.new || '@wedding.local'))
        else u.raw_user_meta_data
      end,
      updated_at = now()
  from keanna_fix f
  where f.what = 'Username' and f.id = u.id and f.status = 'will rename';

  -- the email identity carries its own copy of the address
  update auth.identities i
  set identity_data = jsonb_set(i.identity_data, '{email}', to_jsonb(f.new || '@wedding.local')),
      provider_id = case
        when i.provider_id = f.old || '@wedding.local' then f.new || '@wedding.local'
        else i.provider_id
      end,
      updated_at = now()
  from keanna_fix f
  where f.what = 'Username' and f.id = i.user_id and i.provider = 'email' and f.status = 'will rename';

  update keanna_fix set status = 'renamed' where status = 'will rename';
end $$;

-- Result: every match, old and new
select what   as "What",
       old    as "Old",
       new    as "New",
       status as "Status"
from keanna_fix
order by what, old;
