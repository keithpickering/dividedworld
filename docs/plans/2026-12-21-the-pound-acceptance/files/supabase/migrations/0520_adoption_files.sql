-- Stub for the acceptance tests of The Pound, Task 8: the build writes the real migration here.
create table adoption_files (id uuid primary key default gen_random_uuid(), closes_at timestamptz);
create table adoption_letters (id uuid primary key default gen_random_uuid());
create table adoption_rulings (file uuid primary key);
create table letter_refunds (letter uuid primary key);
create table pound_reclaims (stay uuid primary key);
alter table adoption_files enable row level security;
alter table adoption_letters enable row level security;
alter table adoption_rulings enable row level security;
alter table letter_refunds enable row level security;
alter table pound_reclaims enable row level security;
revoke all on adoption_files, adoption_letters, adoption_rulings, letter_refunds, pound_reclaims from anon, authenticated;

create function write_letter(of_character uuid, as_class text, body text) returns jsonb language sql as $$ select null::jsonb $$;
create function files_due(most integer) returns table (file uuid, "character" uuid, act uuid, closes_at timestamptz) language sql stable as $$ select null::uuid, null::uuid, null::uuid, null::timestamptz where false $$;
create function file_letters(of_file uuid) returns table (letter uuid, body text) language sql stable as $$ select null::uuid, null::text where false $$;
create function close_file(of_file uuid, verdict text, chosen uuid, line text, by_staff text) returns jsonb language sql as $$ select null::jsonb $$;
create function refund_stale_files(most integer) returns integer language sql as $$ select 0 $$;
revoke all on function write_letter(uuid, text, text), files_due(integer), file_letters(uuid), close_file(uuid, text, uuid, text, text), refund_stale_files(integer) from public, anon, authenticated;
grant execute on function write_letter(uuid, text, text), files_due(integer), file_letters(uuid), close_file(uuid, text, uuid, text, text), refund_stale_files(integer) to service_role;
