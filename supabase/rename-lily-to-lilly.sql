-- Renames "Lily" to "Lilly" everywhere the name is stored:
--   guests.first_name / last_name   the guest's name (RSVP cards, greetings)
--   households.display_name         the household name (anna-lily -> anna-lilly)
--   auth.users.email                the login's username, before the @
--                                   (annalily@wedding.local -> annalilly@...)
-- The login is renamed in place, as rename-gurt-to-gert.sql does: it keeps the
-- same password, household and RSVPs, and anyone signed in stays signed in.
-- The password is never touched. Anything that shows the old username (a
-- printed card, a browser's saved password, "Remember Me") needs the new one.
--
-- Only the whole name counts, in any case, keeping its capitals (Lily ->
-- Lilly, lily -> lilly, LILY -> LILLY). Longer names such as Lilyana are listed
-- as "skipped" and left alone. Usernames run names together, so one is renamed
-- only if its household has a guest called Lily (or Lilly, already renamed).
-- Not touched: households.email (guests' real inboxes) and RSVP dietary notes
-- (the guests' own words).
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
create or replace function pg_temp.lilly(s text) returns text
language sql immutable
as $$
  select regexp_replace(regexp_replace(regexp_replace(s,
    '\mlily\M', 'lilly', 'g'), '\mLily\M', 'Lilly', 'g'), '\mLILY\M', 'LILLY', 'g')
$$;

drop table if exists pg_temp.lilly_fix;
create temp table lilly_fix (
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
  insert into lilly_fix (what, id, old, new)
  select 'Guest first name', g.id, g.first_name, pg_temp.lilly(g.first_name)
  from public.guests g where g.first_name ilike '%lily%'
  union all
  select 'Guest last name', g.id, g.last_name, pg_temp.lilly(g.last_name)
  from public.guests g where g.last_name ilike '%lily%'
  union all
  select 'Household name', hh.id, hh.display_name, pg_temp.lilly(hh.display_name)
  from public.households hh where hh.display_name ilike '%lily%'
  union all
  select 'Username', u.id, split_part(u.email, '@', 1),
         case when exists (
           select 1
           from public.households hh
           join public.guests g on g.household_id = hh.id
           where hh.user_id = u.id
             and concat_ws(' ', g.first_name, g.last_name) ~* '\mlill?y\M'
         )
         then regexp_replace(split_part(u.email, '@', 1), 'lily', 'lilly')
         else split_part(u.email, '@', 1) end
  from auth.users u
  where u.email like '%@wedding.local' and split_part(u.email, '@', 1) ilike '%lily%';

  update lilly_fix f
  set status = case
    when f.new = f.old and f.what = 'Username' then 'skipped: no guest called Lily in its household'
    when f.new = f.old then 'skipped: a longer name, or odd capitals'
    when f.what = 'Username' and exists (select 1 from auth.users u where u.email = f.new || '@wedding.local')
      then 'clash: ' || f.new || ' is already a username'
    else 'will rename'
  end;

  if not apply then
    return;
  end if;

  if exists (select 1 from lilly_fix where status like 'clash%') then
    raise exception 'A new username is already taken, so nothing was changed. Run with apply = false to see which.';
  end if;

  update public.guests g set first_name = f.new
  from lilly_fix f where f.what = 'Guest first name' and f.id = g.id and f.status = 'will rename';

  update public.guests g set last_name = f.new
  from lilly_fix f where f.what = 'Guest last name' and f.id = g.id and f.status = 'will rename';

  update public.households hh set display_name = f.new
  from lilly_fix f where f.what = 'Household name' and f.id = hh.id and f.status = 'will rename';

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
  from lilly_fix f
  where f.what = 'Username' and f.id = u.id and f.status = 'will rename';

  -- the email identity carries its own copy of the address
  update auth.identities i
  set identity_data = jsonb_set(i.identity_data, '{email}', to_jsonb(f.new || '@wedding.local')),
      provider_id = case
        when i.provider_id = f.old || '@wedding.local' then f.new || '@wedding.local'
        else i.provider_id
      end,
      updated_at = now()
  from lilly_fix f
  where f.what = 'Username' and f.id = i.user_id and i.provider = 'email' and f.status = 'will rename';

  update lilly_fix set status = 'renamed' where status = 'will rename';
end $$;

-- Result: every match, old and new
select what   as "What",
       old    as "Old",
       new    as "New",
       status as "Status"
from lilly_fix
order by what, old;
