-- Lock RSVPs at the end of April 1, 2027: from 12:00 AM on April 2 (Waterloo
-- time), so "respond by April 1" includes the whole day.
--
-- The RSVP page locks itself at that moment (RSVP_LOCK in src/lib/Deadlines.js),
-- but a guest's session can write to rsvps through the REST API directly, so
-- the database is what actually enforces it. Keep the two dates in step.
--
-- Only guests are locked out: the API runs their requests as the
-- `authenticated` role. The Supabase SQL editor and table editor run as
-- `postgres`, so the couple can still make late changes by hand when a guest
-- gets in touch.
--
-- The page recognises the error by its hint ('rsvps_closed') and shows the
-- locked view instead of "Couldn't save", in case a guest's clock is behind.
--
-- Run manually in the Supabase SQL editor (like 0002-0012). It changes nothing
-- until the deadline, so it can go in any time before then. One transaction;
-- idempotent: safe to re-run.

begin;

create or replace function public.rsvps_enforce_deadline()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- 2027-04-02 00:00 EDT (UTC-4): the end of April 1
  if current_user in ('authenticated', 'anon')
     and now() >= timestamptz '2027-04-02 00:00:00-04' then
    raise exception 'RSVPs are closed'
      using errcode = 'P0001', hint = 'rsvps_closed';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists rsvps_deadline on public.rsvps;
create trigger rsvps_deadline
  before insert or update or delete on public.rsvps
  for each row execute function public.rsvps_enforce_deadline();

commit;

-- ============================================================
-- AUDIT QUERIES (eyeball after running)
-- ============================================================
-- (a) the trigger is in place and enabled (tgenabled = 'O'):
--   select tgname, tgenabled from pg_trigger
--   where tgrelid = 'public.rsvps'::regclass and tgname = 'rsvps_deadline';
-- (b) the moment it locks, shown in Waterloo time (should be 2027-04-02 00:00):
--   select timestamptz '2027-04-02 00:00:00-04' at time zone 'America/Toronto';
