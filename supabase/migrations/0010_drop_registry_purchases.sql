-- Retire the self-reported registry purchases (0004, 0005, 0008).
--
-- The Gifts page now only links out to registries hosted on other sites
-- (Amazon, a honeymoon fund), and those sites track what has been bought.
-- Nothing in the app reads or writes registry_purchases any more, so this
-- removes the table and everything attached to it:
--   * its RLS policies and grants           (dropped with the table)
--   * its foreign key to households         (the constraint lives on this
--                                            table; households is untouched)
--   * its entry in the supabase_realtime publication (added in 0005)
--
-- Any marks guests made are deleted with the table. To keep a copy, run
--   select * from public.registry_purchases;
-- first and export the result.
--
-- Guarded, because the live schema has drifted from the repo before (see the
-- ROADMAP notes):
--   * Postgres doesn't record a function that mentions the table in its body
--     as a dependency, so a plain DROP would succeed and leave that function
--     to fail the next time it runs. Step 1 looks for one and stops if found.
--   * The table is dropped WITHOUT cascade: a view or foreign key that still
--     depends on it makes the drop fail rather than being removed along with
--     it.
-- Either way the transaction rolls back and nothing changes.
--
-- Run manually in the Supabase SQL editor (like 0002-0009). Idempotent: safe
-- to re-run once the table is gone.

begin;

-- ---------- 1. Stop if any function still uses the table ----------
do $$
declare
  fns text;
begin
  select string_agg(format('%I.%I', n.nspname, p.proname), ', ')
    into fns
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname not in ('pg_catalog', 'information_schema')
    and p.prosrc ilike '%registry_purchases%';

  if fns is not null then
    raise exception 'registry_purchases is still used by function(s): %. Update or drop them first.', fns;
  end if;
end $$;

-- ---------- 2. Stop broadcasting it over Realtime (0005) ----------
-- Dropping the table would also remove it from the publication; doing it
-- explicitly keeps this the mirror image of 0005.
do $$
begin
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'registry_purchases'
  ) then
    alter publication supabase_realtime drop table public.registry_purchases;
  end if;
end $$;

-- ---------- 3. Drop the table (policies, grants, keys go with it) ----------
drop table if exists public.registry_purchases;

commit;

-- ============================================================
-- AUDIT QUERIES (eyeball after running)
-- ============================================================
-- (a) the table is gone (should return null):
--   select to_regclass('public.registry_purchases');
-- (b) no policies or grants left behind (both should return zero rows):
--   select policyname from pg_policies where tablename = 'registry_purchases';
--   select grantee, privilege_type from information_schema.role_table_grants
--   where table_name = 'registry_purchases';
-- (c) no longer in the realtime publication (should return zero rows):
--   select * from pg_publication_tables where tablename = 'registry_purchases';
