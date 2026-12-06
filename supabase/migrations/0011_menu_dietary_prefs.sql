-- RSVP menu: three mains plus dietary checkboxes.
--
-- Before: meal_choice was one of chicken / beef / fish / vegetarian / vegan
--         (0002's rsvps_meal_choice_chk), and dietary needs went in the
--         free-text dietary_notes box.
-- After:  meal_choice is one of beef / chicken / pasta, and a new
--         dietary_prefs column holds whichever boxes the guest ticked
--         (vegetarian, gluten_free, dairy_free, vegan). dietary_notes stays,
--         for allergies and anything the boxes don't cover.
--
-- Existing answers are carried over where they map:
--   vegetarian / vegan meal  ->  that box ticked, meal cleared (guest picks a main)
--   fish                     ->  meal cleared (no longer offered)
-- To see who that affects, run this first:
--   select g.first_name, g.last_name, r.meal_choice
--   from public.rsvps r join public.guests g on g.id = r.guest_id
--   where r.meal_choice in ('fish', 'vegetarian', 'vegan');
--
-- Run manually in the Supabase SQL editor (like 0002-0010), BEFORE deploying
-- the site build that uses it: the new RSVP page saves dietary_prefs, and
-- every save fails until the column exists. The existing table-level grant to
-- authenticated (0008) covers the new column; RLS is unchanged.
--
-- One transaction, so if anything fails nothing changes. Idempotent: safe to
-- re-run.

begin;

-- ---------- 1. The checkbox column ----------
alter table public.rsvps
  add column if not exists dietary_prefs text[] not null default '{}';

-- ---------- 2. Carry the old meal choices over ----------
update public.rsvps
set dietary_prefs = array_append(dietary_prefs, meal_choice)
where meal_choice in ('vegetarian', 'vegan')
  and not (meal_choice = any (dietary_prefs));

update public.rsvps
set meal_choice = null
where meal_choice is not null
  and meal_choice not in ('beef', 'chicken', 'pasta');

-- ---------- 3. Swap the meal whitelist (replaces 0002's) ----------
alter table public.rsvps drop constraint if exists rsvps_meal_choice_chk;
alter table public.rsvps add constraint rsvps_meal_choice_chk
  check (meal_choice is null or meal_choice in ('beef', 'chicken', 'pasta'));

-- ---------- 4. Whitelist the boxes ----------
-- <@ means "every element is one of these"; the cardinality cap stops a
-- direct API call from stuffing the array with repeats.
alter table public.rsvps drop constraint if exists rsvps_dietary_prefs_chk;
alter table public.rsvps add constraint rsvps_dietary_prefs_chk
  check (
    dietary_prefs <@ array['vegetarian', 'gluten_free', 'dairy_free', 'vegan']::text[]
    and cardinality(dietary_prefs) <= 4
  );

commit;

-- ============================================================
-- AUDIT QUERIES (eyeball after running)
-- ============================================================
-- (a) only the new meals remain (should list beef / chicken / pasta / null):
--   select meal_choice, count(*) from public.rsvps group by 1;
-- (b) the dietary boxes in use:
--   select unnest(dietary_prefs) as pref, count(*) from public.rsvps group by 1;
-- (c) both constraints are in place:
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--   where conrelid = 'public.rsvps'::regclass
--     and conname in ('rsvps_meal_choice_chk', 'rsvps_dietary_prefs_chk');
