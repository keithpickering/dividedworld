-- STUB (docs/plans/2026-12-18-one-account-acceptance, Task 2): the table the Spec gives and the five functions with their names and signatures, whose bodies raise
-- 'not built', so the acceptance test fails on what it asserts and not on a missing function. No trigger, no policy and no grant is written here: the default privileges
-- of the test database leave the table and the functions open, so the cases about the doors and the alert fail too. The build replaces this file whole.

create table sign_in_networks (account uuid not null references accounts (id), key text not null, at timestamptz not null default now());

create function note_network(login uuid, key text) returns integer
language plpgsql as $$ begin raise exception 'not built'; end $$;

create function flag_vote_feeding("until" timestamptz) returns integer
language plpgsql as $$ begin raise exception 'not built'; end $$;

create function admin_links() returns jsonb
language plpgsql as $$ begin raise exception 'not built'; end $$;

create function close_link_flag(flag bigint, as_ text) returns void
language plpgsql as $$ begin raise exception 'not built'; end $$;

create function remove_known_link(a uuid, b uuid) returns void
language plpgsql as $$ begin raise exception 'not built'; end $$;
