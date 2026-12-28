-- The Pound, Task 11 (docs/plans/2026-12-21-the-pound-plan.md): the agency the seed makes, the judge, what the staff run reads of a file and a character, and the
-- placement the agency may write. A file's closing time is moved back in adoption_files.closes_at, which stands for hours passing.
--
-- Not decided by the Spec, so not asserted: the agency's staff_kind, pronouns and office; how `pronouns` and a reveal's `on` are written; which posts
-- adoption_character gives beyond the mask's own, how many, and their order; the order of adoption_names' list.

create function pg_temp.err(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.as_(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
create function pg_temp.letter(who uuid, mask uuid, class text, body text) returns jsonb language plpgsql as $$
begin
  perform pg_temp.as_(who);
  return write_letter(mask, class, body);
end $$;
create function pg_temp.writer(label text, balance integer default 500) returns uuid language plpgsql as $$
declare who uuid := tests.account(label);
begin
  insert into wallets (account, balance) values (who, balance);
  return who;
end $$;
create function pg_temp.balance(who uuid) returns integer language sql as $$ select balance from wallets where account = who $$;
-- A mask of the giver's, given up. Its class began ten days ago.
create function pg_temp.waiting_mask(giver uuid, label text) returns uuid language plpgsql as $$
declare m uuid := tests.character(giver, label, 'alpha', now() - interval '10 days');
begin
  perform pg_temp.as_(giver);
  perform give_up(m);
  return m;
end $$;
create function pg_temp.fill(who uuid) returns void language plpgsql as $$
begin
  while (select count(*) from characters c where c.owner = who and c.retired_at is null and not waiting(c.id)) < 6 loop
    perform tests.character(who, 'Fill ' || substr(gen_random_uuid()::text, 1, 18));
  end loop;
end $$;
-- A file's closing time is made earlier, as if the hours had passed: now() does not move within this file.
create function pg_temp.lapse(hours integer) returns void language plpgsql as $$
begin
  set constraints all immediate;
  set constraints all deferred;
  alter table adoption_files disable trigger user;
  execute 'update adoption_files set closes_at = closes_at - make_interval(hours => $1) where true' using hours;
  alter table adoption_files enable trigger user;
end $$;
create function pg_temp.setting(k text, v jsonb) returns void language sql as $$
  insert into settings (key, value) values (k, v) on conflict (key) do update set value = excluded.value $$;
create function pg_temp.seed(agency jsonb) returns void language plpgsql as $$
begin
  perform seed_instance(jsonb_build_object('settings', '{}'::jsonb, 'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'staff', '[]'::jsonb) || case when agency is null then '{}'::jsonb else jsonb_build_object('agency', agency) end));
end $$;
create function pg_temp.names(file uuid) returns text language plpgsql as $$
declare got jsonb := adoption_names(file);
begin
  if jsonb_typeof(got) is distinct from 'array' then raise exception 'adoption_names answered %', got; end if;
  return coalesce((select string_agg(x, ',' order by x) from jsonb_array_elements_text(got) x), '');
end $$;

do $$
declare
  g uuid; c uuid; w uuid; boss uuid; m uuid; other uuid; m2 uuid; alice uuid; zorb uuid; t uuid := tests.thread('Ag');
  agency jsonb := '{"key": "ag-agency", "name": "Ag Agency", "tagline": "Homes found"}';
  made record; n bigint; got jsonb; file uuid; file2 uuid; give_act uuid; thr uuid; why text; keys text; i integer; f text;
  day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
begin
  perform pg_temp.setting('systemEnabled', 'true');
  insert into characters (name, staff, staff_kind, debuted_at) values ('Ag Boss', 'ag-boss', 'persona', now()) returning id into boss;
  update seasons set boss = 'ag-boss' where ends_at is null;

  -- ---- With no agency, the judge is the season's Boss ----
  n := (select count(*) from characters where staff is not null);
  perform pg_temp.seed(null);
  if (select count(*) from characters where staff is not null) is distinct from n then raise exception 'a seed with no agency made a staff character'; end if;
  if adoption_judge() is distinct from 'ag-boss' then raise exception 'adoption_judge with no agency is not the Boss: %', adoption_judge(); end if;

  -- ---- The seed makes the agency once, debuted, and renames it ----
  perform pg_temp.seed(agency);
  select * into made from characters where staff = 'ag-agency';
  if made.id is null or made.name is distinct from 'Ag Agency' or made.debuted_at is null or made.owner is not null then raise exception 'the seeded agency: %', to_jsonb(made); end if;
  perform pg_temp.seed(agency || '{"name": "Ag Renamed"}');
  if (select count(*) from characters where staff = 'ag-agency') is distinct from 1 or (select name from characters where id = made.id) is distinct from 'Ag Renamed' then raise exception 'a second seed did not rename the one agency'; end if;
  if adoption_judge() is distinct from 'ag-agency' then raise exception 'adoption_judge is not the agency: %', adoption_judge(); end if;

  -- ---- adoption_character ----
  g := pg_temp.writer('ag-giver'); c := pg_temp.writer('ag-c'); w := pg_temp.writer('ag-w');
  m := tests.character(g, 'Ag Subject', 'beta', now() - interval '10 days');
  insert into character_profiles (character, title, signature) values (m, 'Seeks a home', 'Yours, the Subject') on conflict (character) do update set title = excluded.title, signature = excluded.signature;
  insert into standings (character, season, amount, name) values (m, (select max(id) from seasons), 345, 'Ag Subject') on conflict (season, character) do update set amount = excluded.amount;
  other := tests.character(c, 'Ag Other');
  perform tests.post(m, t, 'I like long walks.');
  perform tests.post(other, t, 'Somebody else said this.');
  got := adoption_character(m);
  select string_agg(k, ',' order by k) into keys from jsonb_object_keys(got) k;
  if keys is distinct from 'name,posts,pronouns,revealed,signature,standing,tagline' then raise exception 'adoption_character''s keys: %', keys; end if;
  if got ->> 'name' is distinct from 'Ag Subject' or got ->> 'tagline' is distinct from 'Seeks a home' or got ->> 'signature' is distinct from 'Yours, the Subject' or got -> 'standing' is distinct from '345'::jsonb then
    raise exception 'adoption_character: %', got;
  end if;
  if got -> 'revealed' is distinct from '[]'::jsonb or position('beta' in got::text) > 0 or position(g::text in got::text) > 0 then raise exception 'adoption_character tells a hidden class or the player: %', got; end if;
  if not (got -> 'posts') ? 'I like long walks.' or (got -> 'posts') ? 'Somebody else said this.' then raise exception 'adoption_character''s posts: %', got -> 'posts'; end if;
  perform tests.act(m, 'unmask', t, '{"class": "beta", "via": "act"}');
  got := adoption_character(m);
  if jsonb_array_length(got -> 'revealed') <> 1 or position('"class"' in (got -> 'revealed')::text) = 0 or got -> 'revealed' -> 0 ->> 'class' not in ('beta', 'Beta') or got -> 'revealed' -> 0 ->> 'on' is null then raise exception 'a revealed class: %', got -> 'revealed'; end if;

  -- ---- adoption_names: the other characters some letter names as whole words ----
  alice := tests.character(c, 'Ag Alice');
  zorb := tests.character(c, 'Zorb');
  perform tests.character(c, 'Quill');
  perform pg_temp.as_(g);
  perform give_up(m);
  perform pg_temp.letter(c, m, 'alpha', 'I know ag alice, and ZORBLING is a word. Ag Subject would love it here.');
  perform pg_temp.letter(w, m, 'alpha', 'Nothing about anybody.');
  m2 := pg_temp.waiting_mask(g, 'Ag Second');
  perform pg_temp.letter(c, m2, 'alpha', 'Zorblings and prequill. Ag Second is fine.');
  delete from settlements where true;
  insert into settlements (starts_at, ends_at, season, applied_at) values (now() - interval '1 hour', now() + interval '1 hour', (select max(id) from seasons), now());
  perform pg_temp.lapse(100);
  select d.file into file from files_due(10) d where d.character = m;
  select d.file into file2 from files_due(10) d where d.character = m2;
  if pg_temp.names(file) <> 'Ag Alice' then raise exception 'adoption_names of a letter naming one character, one inside a longer word and the file''s own: %', adoption_names(file); end if;
  if adoption_names(file2) is distinct from '[]'::jsonb then raise exception 'adoption_names with no name as a whole word: %', adoption_names(file2); end if;
  perform pg_temp.letter(pg_temp.writer('ag-x'), pg_temp.waiting_mask(g, 'Ag Third'), 'alpha', 'QUILL, and zorb!');
  perform pg_temp.lapse(100);
  select d.file into file2 from files_due(10) d join characters ch on ch.id = d.character where ch.name = 'Ag Third';
  if pg_temp.names(file2) <> 'Quill,Zorb' then raise exception 'adoption_names in any case: %', adoption_names(file2); end if;

  -- Staff and retired characters count.
  other := tests.character(c, 'Ag Gone');
  update characters set retired_at = now() where id = other;
  perform pg_temp.letter(pg_temp.writer('ag-y'), pg_temp.waiting_mask(g, 'Ag Fourth'), 'alpha', 'Ag Boss knew Ag Gone.');
  perform pg_temp.lapse(100);
  select d.file into file2 from files_due(10) d join characters ch on ch.id = d.character where ch.name = 'Ag Fourth';
  if pg_temp.names(file2) <> 'Ag Boss,Ag Gone' then raise exception 'adoption_names of a staff and a retired character: %', adoption_names(file2); end if;

  -- ---- adoption_calls_today: the UTC day's model_calls of duty adoption ----
  n := adoption_calls_today();
  if n <> 0 then raise exception 'adoption_calls_today with no call: %', n; end if;
  insert into model_calls (at, duty, provider, model, cost_microdollars, outcome)
  select x.at, x.duty, 'fake', 'fake', 0, x.outcome
  from (values (day_start, 'adoption', 'ok'), (now(), 'adoption', 'failed'), (day_start - interval '1 second', 'adoption', 'ok'), (now(), 'appeal', 'ok')) x(at, duty, outcome);
  if adoption_calls_today() is distinct from 2 then raise exception 'adoption_calls_today: %', adoption_calls_today(); end if;

  -- ---- The agency writes a placement and no post; the run can record its call ----
  select a.id, a.thread into give_act, thr from acts a where a.kind = 'give_up' and a.character = m;
  why := pg_temp.err(format('select write_staff_act(%L, %L, %L, %L, %L)', 'ag-agency', 'placement', thr, give_act, '{"verdict": "nobody", "line": "Not yet."}'));
  if why is not null then raise exception 'the agency could not write a placement: %', why; end if;
  why := pg_temp.err(format('select write_staff_act(%L, %L, %L, null, %L)', 'ag-agency', 'post', t, '{"body": "Hello."}'));
  if why is null then raise exception 'the agency wrote a post'; end if;
  why := pg_temp.err(format('select record_staff_call(%L, %L, %L, %L)', give_act, 'adoption', 'ag-agency', '{}'));
  if why is not null then raise exception 'a call of duty adoption cannot be recorded: %', why; end if;

  -- ---- The service's alone ----
  foreach f in array array['adoption_judge()', 'adoption_character(uuid)', 'adoption_names(uuid)', 'adoption_calls_today()'] loop
    if to_regprocedure(f) is null then raise exception 'there is no %', f; end if;
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') then raise exception 'anon or authenticated can run %', f; end if;
    if not has_function_privilege('service_role', f, 'execute') then raise exception 'service_role cannot run %', f; end if;
  end loop;
end $$;
