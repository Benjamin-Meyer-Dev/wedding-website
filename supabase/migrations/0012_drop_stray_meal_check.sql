-- Drop the leftover meal whitelist that still blocks "pasta".
--
-- The live rsvps table carries a second meal constraint the repo never
-- created: rsvps_meal_choice_check, the name Postgres gives an inline
-- `meal_choice text check (...)` from when the table was first made (0001 is
-- stale). It still holds the old meal list, so after 0011 every save with
-- meal_choice = 'pasta' fails with 23514. 0011's rsvps_meal_choice_chk
-- (beef / chicken / pasta) stays as the one whitelist.
--
-- To see it before dropping:
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--   where conrelid = 'public.rsvps'::regclass and contype = 'c';
--
-- Run manually in the Supabase SQL editor, after 0011. Idempotent.

alter table public.rsvps drop constraint if exists rsvps_meal_choice_check;

-- ============================================================
-- AUDIT (eyeball after running)
-- ============================================================
-- Every check left on rsvps; meal_choice should appear only in
-- rsvps_meal_choice_chk:
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--   where conrelid = 'public.rsvps'::regclass and contype = 'c';
