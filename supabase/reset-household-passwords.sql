-- Gives every household login a new random password and lists them all:
-- username, password, guests. Run the whole file in the Supabase SQL editor.
--
-- PASSWORDS: the result table is the only place they are ever shown (the
-- database keeps only a hash). Export it to CSV right away (Export -> CSV
-- above the results), and never commit that file: the repo is public.
--
-- Every old password stops working, so a printed card, or a password a guest
-- saved with "Remember my password", needs the new one. Usernames don't
-- change. Run fix-household-usernames.sql first if the usernames are about to
-- change too, so this list has the final ones.
--
-- Covered: every @wedding.local login that belongs to a household, except
-- the usernames on the keep list below (the `test` login). Logins with no
-- household are left alone. One statement, so if anything fails nothing
-- changes. Running it again issues another new set.

-- xxxx-xxxx, the same as scripts/create-household-logins.mjs: no 0/o or
-- 1/l/i, because guests read it off a printed card. Bytes >= 248 (8 * 31) are
-- skipped so every character is equally likely.
create or replace function pg_temp.new_password() returns text
language plpgsql volatile
as $$
declare
  alphabet text := 'abcdefghjkmnpqrstuvwxyz23456789';
  pw       text := '';
  b        int;
begin
  while length(pw) < 8 loop
    b := get_byte(extensions.gen_random_bytes(1), 0);
    if b < 248 then
      pw := pw || substr(alphabet, b % 31 + 1, 1);
    end if;
  end loop;
  return left(pw, 4) || '-' || right(pw, 4);
end $$;

-- `picked` calls a volatile function, so Postgres works it out exactly once:
-- the password hashed into auth.users is the one in the result.
with picked as (
  select h.id as household_id, u.id as user_id, pg_temp.new_password() as password
  from public.households h
  join auth.users u on u.id = h.user_id
  where u.email like '%@wedding.local'
    and split_part(u.email, '@', 1) <> all (array['test'])  -- keep list
),
changed as (
  update auth.users u
     set encrypted_password = extensions.crypt(p.password, extensions.gen_salt('bf', 10)),  -- cost 10, as Supabase's own sign-up uses
         updated_at = now()
    from picked p
   where u.id = p.user_id
  returning u.id, u.email
)
select split_part(c.email, '@', 1) as "Username",
       p.password                  as "Password",
       (select string_agg(concat_ws(' ', g.first_name, g.last_name), ', ' order by g.first_name)
          from public.guests g where g.household_id = p.household_id) as "Guests"
from changed c
join picked p on p.user_id = c.id
order by 1;
