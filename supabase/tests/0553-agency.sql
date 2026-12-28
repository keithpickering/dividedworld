-- The agency and what the staff run reads of it (supabase/migrations/0553_agency.sql; docs/plans/2026-12-21-the-pound-plan.md, Task 11), beside 0522-agency.acceptance.sql, which holds the seed, the judge, the
-- shapes of the two reads, the call count and the grants. This file holds what it leaves open: the views and the pool's signals that leave the agency out, the seed's refusals, the Acts the agency may not write, what
-- a character's record may and may not tell, the ways a letter can spell a name, and a refund sweep that passes over a file that raises. The accounts and masks are this file's own (az..., Az ...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.said(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.as_(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
create function pg_temp.writer(label text, balance integer default 500) returns uuid language plpgsql as $$
declare who uuid := tests.account(label);
begin insert into wallets (account, balance) values (who, balance); return who; end $$;
create function pg_temp.letter(who uuid, mask uuid, body text) returns void language plpgsql as $$
begin perform pg_temp.as_(who); perform write_letter(mask, 'alpha', body); end $$;
create function pg_temp.seed(agency jsonb) returns void language plpgsql as $$
begin
  perform seed_instance(jsonb_build_object('settings', '{}'::jsonb, 'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'staff', '[]'::jsonb) || case when agency is null then '{}'::jsonb else jsonb_build_object('agency', agency) end));
end $$;
-- A post by a staff character, which only the service writes.
create function pg_temp.staff_post(who uuid, thread uuid, body text, target uuid default null) returns uuid language plpgsql as $$
declare made uuid;
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  made := tests.act(who, 'post', thread, jsonb_build_object('body', body), target, now());
  perform set_config('kayfabb.staff_writer', '', true);
  return made;
end $$;
-- A waiting mask of a fresh giver's and the file one letter opens on it.
create function pg_temp.file_with(label text, variadic bodies text[]) returns uuid language plpgsql as $$
declare g uuid := pg_temp.writer(label || '-giver'); m uuid; i integer;
begin
  m := tests.character(g, label, 'alpha', now() - interval '10 days');
  perform pg_temp.as_(g);
  perform give_up(m);
  for i in 1 .. coalesce(array_length(bodies, 1), 0) loop
    perform pg_temp.letter(pg_temp.writer(label || '-w' || i), m, bodies[i]);
  end loop;
  return (select f.id from adoption_files f join pound_stays s on s.id = f.stay where s."character" = m);
end $$;
create function pg_temp.names(file uuid) returns text language sql as $$
  select coalesce((select string_agg(x, ',' order by x collate "C") from jsonb_array_elements_text(adoption_names(file)) x), '') $$;
create function pg_temp.named(label text, bodies text[], want text) returns void language plpgsql as $$
declare file uuid := pg_temp.file_with(label, variadic bodies);
begin
  if pg_temp.names(file) is distinct from want then raise exception 'adoption_names of %: wanted "%", got "%"', bodies, want, pg_temp.names(file); end if;
end $$;

do $$
declare
  agency jsonb := '{"key": "az-agency", "name": "Zq Pound", "tagline": "Every mask finds a home, and every home finds a mask"}';
  boss uuid; ag uuid; dev uuid; persona uuid; g uuid; c uuid; player uuid; t uuid; hot uuid; root uuid; mine uuid; reply uuid; got jsonb; m uuid; other uuid;
  k text; why text; n bigint; day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  posts uuid[] := '{}'; p uuid; play uuid; admin uuid; old_season bigint; zone text; i integer;
begin
  insert into settings (key, value) values ('systemEnabled', 'true') on conflict (key) do update set value = excluded.value;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Az Boss', 'az-boss', 'persona', now()) returning id into boss;
  update seasons set boss = 'az-boss' where ends_at is null;

  -- ---- The seed: refusals, the tagline, and nothing changed without an agency ----
  perform pg_temp.seed(agency);
  select id into ag from characters where staff = 'az-agency';
  perform pg_temp.expect((select title from character_profiles where "character" = ag) = left(agency ->> 'tagline', 40), 'the tagline is not the profile''s title, cut to 40');
  perform pg_temp.expect((select staff_kind from characters where id = ag) = 'agency', 'the agency''s kind');
  update character_profiles set title = 'An admin wrote this' where "character" = ag;
  perform pg_temp.seed(agency || '{"tagline": "Another"}');
  perform pg_temp.expect((select title from character_profiles where "character" = ag) = 'An admin wrote this', 'a reseed rewrote the agency''s profile');
  why := pg_temp.said(format('select pg_temp.seed(%L)', agency || '{"key": "az-other"}'));
  perform pg_temp.expect(why like '22023 %key%', 'a changed key was not refused plainly: ' || coalesce(why, 'taken'));
  perform pg_temp.expect(not exists (select 1 from characters where staff = 'az-other'), 'a changed key made a second agency');
  foreach k in array array['{"key": "", "name": "A"}', '{"name": "A"}', '{"key": "az-agency"}', '{"key": "az-agency", "name": "   "}'] loop
    why := pg_temp.said(format('select pg_temp.seed(%L)', k));
    perform pg_temp.expect(why like '22023 the agency%', 'a seed with ' || k || ' was not refused plainly: ' || coalesce(why, 'taken'));
  end loop;
  perform pg_temp.seed(null);
  perform pg_temp.expect((select count(*) from characters where staff_kind = 'agency') = 1 and (select name from characters where id = ag) = 'Zq Pound', 'a seed with no agency changed one');
  why := pg_temp.said(format('select pg_temp.seed(%L)', agency || '{"name": "Az Boss"}'));
  perform pg_temp.expect(why like '23505 %', 'a rename to a taken name was not refused: ' || coalesce(why, 'taken'));
  -- A first seed whose key or name another character holds fails, and makes none.
  delete from character_profiles where "character" = ag;
  delete from characters where id = ag;
  foreach k in array array['{"key": "az-boss", "name": "Zq Pound"}', '{"key": "az-agency", "name": "Az Boss"}'] loop
    why := pg_temp.said(format('select pg_temp.seed(%L)', k));
    perform pg_temp.expect(why like '23505 %', 'a seed with a taken ' || k || ' did not fail loudly: ' || coalesce(why, 'taken'));
  end loop;
  perform pg_temp.expect(not exists (select 1 from characters where staff_kind = 'agency'), 'a refused seed left an agency');
  perform pg_temp.seed(agency);
  select id into ag from characters where staff = 'az-agency';
  why := pg_temp.said('insert into characters (name, staff, staff_kind, debuted_at) values (''Zq Second'', ''az-second'', ''agency'', now())');
  perform pg_temp.expect(why like '23505 %characters_one_agency%', 'a second agency was taken: ' || coalesce(why, 'taken'));

  -- ---- The agency writes a placement and nothing else ----
  t := tests.thread('Az');
  foreach k in array array['post', 'spin', 'card', 'edit', 'move', 'move_keep', 'visit', 'visit_join', 'report_verdict', 'appeal_ruling', null] loop
    why := pg_temp.said(format('select write_staff_act(%L, %L, %L, null, %L)', 'az-agency', k, t, '{"body": "Hello."}'));
    perform pg_temp.expect(why = '42501 the agency writes only a placement', 'the agency and a ' || coalesce(k, 'null') || ': ' || coalesce(why, 'written'));
  end loop;

  why := pg_temp.said(format('select record_staff_call(%L, %L, %L, %L)', pg_temp.staff_post(boss, t, 'A cause.'), 'adoption', 'az-agency', '{}'));
  perform pg_temp.expect(why is null, 'a call of duty adoption was not recorded: ' || coalesce(why, ''));

  -- ---- A retired agency does not judge ----
  perform pg_temp.expect(adoption_judge() = 'az-agency', 'the agency does not judge');
  update characters set retired_at = now() where id = ag;
  perform pg_temp.expect(adoption_judge() = 'az-boss', 'a retired agency judges');
  update characters set retired_at = null where id = ag;

  -- ---- The views: the developer's place for it ----
  -- A ladder with the staff rung over the default one, as an instance seeds it.
  delete from group_kinds where source = 'ladder';
  insert into group_kinds (key, name, color, source, rung, condition) values ('azMembers', 'Az Members', '#000000', 'ladder', 0, 'default'), ('azStaff', 'Az Staff', '#111111', 'ladder', 1, 'staff');
  select id into dev from characters where staff_kind = 'developer';
  if dev is null then
    insert into characters (name, staff, staff_kind, debuted_at) values ('Az Developer', 'developer', 'developer', now()) returning id into dev;
  end if;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Zq Persona', 'az-persona', 'persona', now()) returning id into persona;
  perform pg_temp.expect((select office from characters_public where id = ag) = 'agency', 'the agency''s office');
  perform pg_temp.expect(group_now(ag) is not distinct from group_now(dev) and group_now(ag) = 'azStaff', 'the agency''s group is not the developer''s');
  root := pg_temp.staff_post(ag, t, 'The agency spoke.');
  perform pg_temp.staff_post(persona, t, 'The persona spoke.');
  perform pg_temp.expect(exists (select 1 from presence_listed where id = persona), 'the persona is not listed, so the next check proves nothing');
  perform pg_temp.expect(not exists (select 1 from presence_listed where id = ag), 'the agency is listed online');

  -- ---- The pool's signals: a post that says the agency's name hands it no turn ----
  g := pg_temp.writer('az-signal'); player := tests.character(g, 'Az Signal');
  perform tests.post(player, t, 'I saw Zq Pound with Zq Persona.');
  got := pool_named(now() - interval '1 hour', now() + interval '1 hour');
  perform pg_temp.expect(got @> '[{"staff": "az-persona"}]' and not got @> '[{"staff": "az-agency"}]', 'pool_named: ' || got::text);
  -- Quoted: a reply to each. Hot: a thread each of them opened. Tallies: each of their posts.
  hot := tests.thread('Az Hot');
  root := pg_temp.staff_post(ag, hot, 'The agency opened this.');
  perform tests.act(player, 'post', hot, '{"body": "Re: agency"}', root);
  perform tests.act(player, 'post', t, '{"body": "Re: persona"}', (select a.id from acts a where a."character" = persona and a.kind = 'post' limit 1));
  insert into settings (key, value) values ('digestThreads', '20'), ('pool', '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8, "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2}, "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}}, "turns": {"waitHours": 48, "perThread": 2, "perSession": 4}, "charsPerDay": 780000, "readMost": 40000, "chatterCron": "37 17 * * *"}') on conflict (key) do update set value = excluded.value;
  got := pool_signals(now() - interval '1 hour', now() + interval '1 hour');
  perform pg_temp.expect(got -> 'quoted' @> '[{"staff": "az-persona"}]' and not got -> 'quoted' @> '[{"staff": "az-agency"}]', 'pool_signals quoted: ' || (got -> 'quoted')::text);
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(got -> 'hot') h where h ->> 'thread' = hot::text and h ->> 'starterStaff' is null), 'pool_signals hot names the agency as a starter: ' || (got -> 'hot')::text);
  perform pg_temp.expect(got -> 'tallies' @> '[{"staff": "az-persona"}]' and not got -> 'tallies' @> '[{"staff": "az-agency"}]', 'pool_signals tallies: ' || (got -> 'tallies')::text);
  perform pg_temp.expect(got -> 'named' = pool_named(now() - interval '1 hour', now() + interval '1 hour'), 'pool_signals named');

  -- ---- adoption_calls_today: from the start of the UTC day ----
  insert into model_calls (at, duty, provider, model, cost_microdollars, outcome)
  values (day_start, 'adoption', 'fake', 'fake', 0, 'ok'), (day_start - interval '1 microsecond', 'adoption', 'fake', 'fake', 0, 'ok'), (now(), 'filing', 'fake', 'fake', 0, 'ok');
  perform pg_temp.expect(adoption_calls_today() = 1, 'adoption_calls_today at the day''s edge: ' || adoption_calls_today());
  -- The day is UTC's whatever zone the session keeps.
  zone := current_setting('timezone');
  perform set_config('timezone', 'Pacific/Kiritimati', true);
  perform pg_temp.expect(adoption_calls_today() = 1, 'adoption_calls_today in a session fourteen hours ahead: ' || adoption_calls_today());
  perform set_config('timezone', zone, true);

  -- ---- adoption_character ----
  c := pg_temp.writer('az-subject'); m := tests.character(c, 'Az Subject', 'beta', now() - interval '10 days'); other := tests.character(c, 'Az Elsewhere');
  delete from character_profiles where "character" = m;
  got := adoption_character(m);
  perform pg_temp.expect(got = jsonb_build_object('name', 'Az Subject', 'pronouns', new_pronouns(), 'tagline', '', 'signature', '', 'standing', 0, 'revealed', '[]'::jsonb, 'posts', '[]'::jsonb), 'a character with nothing: ' || got::text);
  perform pg_temp.expect(adoption_character(gen_random_uuid()) is null, 'a character that is not one');
  for i in 1 .. 14 loop
    posts := posts || tests.post(m, t, 'Az post ' || i, now() - make_interval(hours => 40 - i));
  end loop;
  perform tests.post(other, t, 'Az not mine', now());
  -- The newest post hidden, the next under an author veil, the next edited, the next with blank words.
  admin := tests.account('az-admin');
  insert into admins (account) values (admin);
  insert into conduct_decisions (version_act, post, admin, outcome) values (posts[14], posts[14], admin, 'hide');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('azveil', 'Az Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  play := tests.act(other, 'card', t, jsonb_build_object('card', 'azveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '1 day'), posts[13]);
  if not exists (select 1 from characters where staff_kind = 'anonymous') then
    insert into characters (name, staff, staff_kind, debuted_at) values ('Az Nobody', 'anonymous', 'anonymous', now());
  end if;
  insert into post_veils (play, post, veil, author, ends_at) values (play, posts[13], 'author', m, now() + interval '1 day');
  perform tests.act(m, 'edit', t, '{"body": "Az post 12, edited"}', posts[12]);
  perform tests.post(m, t, '   ', now() - interval '27 hours' + interval '1 minute');
  -- Words of its own that are not a post's.
  perform tests.act(m, 'spin', t, '{"title": "Az spun", "body": "Az spun words"}', posts[1], now());
  got := adoption_character(m) -> 'posts';
  perform pg_temp.expect(got = (select jsonb_agg(case when k.n = 12 then 'Az post 12, edited' else 'Az post ' || k.n end order by k.n desc) from generate_series(3, 12) k(n)), 'the posts: ' || got::text);
  -- The open season's standing, whatever an older one held.
  insert into seasons (number, starts_at, ends_at) values (9901, '1999-01-01', '1999-02-01') returning id into old_season;
  insert into standings (season, "character", amount, name) values (old_season, m, 77, 'Az Subject'), ((select x.id from seasons x where x.ends_at is null order by x.starts_at desc limit 1), m, 4321, 'Az Subject')
    on conflict on constraint standings_pkey do update set amount = excluded.amount;
  perform pg_temp.expect(adoption_character(m) -> 'standing' = '4321'::jsonb, 'the standing: ' || (adoption_character(m) ->> 'standing'));
  -- A class made public is told once, with its latest day; a class held and never shown is not; an announced Turn is told once it lands.
  perform tests.act(m, 'unmask', t, '{"class": "beta", "via": "act"}', null, now() - interval '5 days');
  perform tests.act(m, 'unmask', t, '{"class": "beta", "via": "act"}', null, now() - interval '2 days');
  insert into pending_turns ("character", class_key, loudness, show_to) values (m, 'alpha', 'announced', true);
  perform set_config('kayfabb.staff_writer', '', true);
  p := tests.act(m, 'announce', t, '{"what": "turn", "class": "alpha", "ahead": "true"}');
  got := adoption_character(m) -> 'revealed';
  perform pg_temp.expect(got = jsonb_build_array(jsonb_build_object('class', (select name from class_kinds where key = 'beta'), 'on', to_char((now() - interval '2 days') at time zone 'UTC', 'YYYY-MM-DD'))), 'the classes made public before the Turn lands: ' || got::text);
  insert into class_history ("character", class_key, started_at, announce_act) values (m, 'alpha', now() - interval '1 second', p);
  got := adoption_character(m) -> 'revealed';
  perform pg_temp.expect(jsonb_array_length(got) = 2 and got -> 1 ->> 'class' = (select name from class_kinds where key = 'alpha') and got -> 0 ->> 'on' = to_char((now() - interval '2 days') at time zone 'UTC', 'YYYY-MM-DD'), 'the classes made public after it lands: ' || got::text);
end $$;

-- ---- adoption_names ----
do $$
declare n text;
begin
  foreach n in array array['Grubba', 'Az O''Hara', 'Mr. T.', 'Az Two Words', 'Biscuit', 'Azsquare²', '[Az]', 'Az Unborn', 'Az The Fortieth Letter Of This Name Is Z', 'A.Z.B.Y.C.X.D.W.E.V.F.U.G.T.H.S.I.R.J.Q.'] loop
    perform tests.character(pg_temp.writer('az-names-' || n), n);
  end loop;
  update characters set debuted_at = null where name = 'Az Unborn';
  perform pg_temp.named('Az N1', array['I love Grub[i]ba[/i].'], 'Grubba');
  perform pg_temp.named('Az N2', array['Ｇｒｕｂｂａ is loud'], 'Grubba');
  perform pg_temp.named('Az N3', array[E'Gru­bb​a!'], 'Grubba');
  perform pg_temp.named('Az N4', array['az o’hara, mr. t. and AZ  TWO' || E'\n' || 'words'], 'Az O''Hara,Az Two Words,Mr. T.');
  perform pg_temp.named('Az N5', array['Grubbas and aGrubba and Grubba2'], '');
  perform pg_temp.named('Az N6', array['Azsquare2 and az unborn', 'the [az] one'], 'Az Unborn,Azsquare²,[Az]');
  perform pg_temp.named('Az N7', array['Grubba', 'grubba again'], 'Grubba');
  -- The longest name there can be, from its first letter to its last, in words and as forty pieces.
  perform pg_temp.named('Az N10', array['So, a.z.b.y.c.x.d.w.e.v.f.u.g.t.h.s.i.r.j.q.'], 'A.Z.B.Y.C.X.D.W.E.V.F.U.G.T.H.S.I.R.J.Q.');
  perform pg_temp.named('Az N9', array['So, az the fortieth letter of this name is z.'], 'Az The Fortieth Letter Of This Name Is Z');
  -- Only the composed-and-folded reading spells this one: a circled letter is a piece of its own, and no fold of it is its plain letter.
  perform pg_temp.named('Az N8', array['Gⓡubba'], 'Grubba');
  -- Marks inside a word that are no tag the forum draws (0575): emphasis, and a tag's shape with a figure in it. A name that holds an underscore is still read with it, though a tag breaks it.
  perform tests.character(pg_temp.writer('az-names-mark'), 'Az_Mark');
  perform pg_temp.named('Az N11', array['Ask Grub**ba** now.'], 'Grubba');
  perform pg_temp.named('Az N12', array['Ask Grub__ba__ now.'], 'Grubba');
  perform pg_temp.named('Az N13', array['Ask Grub~~ba~~ or Bis`cuit`.'], 'Biscuit,Grubba');
  perform pg_temp.named('Az N14', array['Ask [b]Grub**ba**[/b] now.'], 'Grubba');
  perform pg_temp.named('Az N15', array['Ask Grub[h1]ba[/h1] now.'], 'Grubba');
  perform pg_temp.named('Az N16', array['Ask Az_M[b]ark[/b] now.'], 'Az_Mark');
end $$;
-- A name inside the waiting character's own name is not a second character.
do $$
declare g uuid := pg_temp.writer('az-old'); m uuid; file uuid;
begin
  m := tests.character(g, 'Old Biscuit', 'alpha', now() - interval '10 days');
  perform pg_temp.as_(g);
  perform give_up(m);
  perform pg_temp.letter(pg_temp.writer('az-old-w1'), m, 'Old Biscuit, old  biscuit and OLD BISCUIT.');
  select f.id into file from adoption_files f join pound_stays s on s.id = f.stay where s."character" = m;
  perform pg_temp.expect(pg_temp.names(file) = '', 'the waiting character''s own name lists another: ' || pg_temp.names(file));
  perform pg_temp.letter(pg_temp.writer('az-old-w2'), m, 'Old Biscuit knows Biscuit.');
  perform pg_temp.expect(pg_temp.names(file) = 'Biscuit', 'a name said elsewhere: ' || pg_temp.names(file));
end $$;
-- A file with no letter left, and the reads it makes: the names by their key, never the whole cast.
do $$
declare file uuid; before bigint; after bigint;
begin
  file := pg_temp.file_with('Az Empty', variadic '{}'::text[]);
  perform pg_temp.expect(file is null and adoption_names(gen_random_uuid()) = '[]'::jsonb, 'names of no letter');
  -- A cast large enough that a scan is never the cheaper plan. Only the name asked for is keyed by the trigger: folding twenty thousand would take minutes, and the others need only be there.
  insert into characters (name, staff, staff_kind, debuted_at) values ('Az Crowd 17', 'az-crowd-17', 'persona', now());
  set constraints all immediate;
  set constraints all deferred;
  alter table characters disable trigger characters_name_key;
  insert into characters (name, name_key, name_look, staff, staff_kind, debuted_at)
  select 'Az Crowd ' || i, 'az-filler-' || i, 'az-filler-' || i, 'az-crowd-' || i, 'persona', now() from generate_series(100, 20100) i;
  set constraints all immediate;
  set constraints all deferred;
  alter table characters enable trigger characters_name_key;
  analyze characters;
  file := pg_temp.file_with('Az Plan', 'I know Az Crowd 17 well.');
  select seq_scan into before from pg_stat_xact_user_tables where relname = 'characters';
  perform pg_temp.expect(pg_temp.names(file) = 'Az Crowd 17', 'a name in a crowd: ' || pg_temp.names(file));
  select seq_scan into after from pg_stat_xact_user_tables where relname = 'characters';
  perform pg_temp.expect(after = before, 'adoption_names scanned characters');
end $$;

-- ---- refund_stale_files passes over a file that raises ----
create function pg_temp.poisoned() returns trigger language plpgsql as $$
begin
  if exists (select 1 from adoption_letters l where l.id = new.letter and l.body = 'poison') then raise exception 'a poisoned file'; end if;
  return new;
end $$;
do $$
declare files uuid[] := '{}'; f uuid; i integer; got integer;
begin
  -- Nothing else in this file is stale.
  perform refund_stale_files(100);
  for i in 1 .. 6 loop
    f := pg_temp.file_with('Az Stale ' || i, case when i in (1, 6) then 'poison' else 'fine' end);
    files := files || f;
  end loop;
  set constraints all immediate;
  set constraints all deferred;
  alter table adoption_files disable trigger user;
  for i in 1 .. 6 loop
    update adoption_files set closes_at = now() - make_interval(hours => 200 - i) where id = files[i];
  end loop;
  alter table adoption_files enable trigger user;
  execute 'create trigger az_poison before insert on letter_refunds for each row execute function pg_temp.poisoned()';
  perform pg_temp.expect(refund_stale_files(0) = 0 and refund_stale_files(null) = 0, 'most 0 or null closed a file');
  got := refund_stale_files(1);
  perform pg_temp.expect(got = 1 and (select array_agg(r.file) from adoption_rulings r where r.file = any (files)) = array[files[2]], 'most 1 behind a poisoned file: ' || got);
  -- The poisoned one, then the third; the next round asks for the one still wanted and no more.
  got := refund_stale_files(2);
  perform pg_temp.expect(got = 2 and (select count(*) from adoption_rulings r where r.file = any (files[2:4])) = 3 and (select count(*) from adoption_rulings r where r.file = any (files)) = 3,
    'most 2 behind a poisoned file: ' || got);
  got := refund_stale_files(100);
  perform pg_temp.expect(got = 1 and exists (select 1 from adoption_rulings r where r.file = files[5]) and not exists (select 1 from adoption_rulings r where r.file in (files[1], files[6])),
    'most 100 over poisoned files: ' || got);
  -- Fifty that raise end the sweep, before the one behind them: the two above and these.
  for i in 1 .. 49 loop
    f := pg_temp.file_with('Az Stuck ' || i, case when i = 49 then 'fine' else 'poison' end);
    files := files || f;
  end loop;
  set constraints all immediate;
  set constraints all deferred;
  alter table adoption_files disable trigger user;
  for i in 7 .. 55 loop
    update adoption_files set closes_at = now() - make_interval(hours => 200 - i) where id = files[i];
  end loop;
  alter table adoption_files enable trigger user;
  got := refund_stale_files(100);
  perform pg_temp.expect(got = 0 and not exists (select 1 from adoption_rulings r where r.file = files[55]), 'a sweep went on past fifty files that raise: ' || got);
  drop trigger az_poison on letter_refunds;
  perform pg_temp.expect(refund_stale_files(100) = 51, 'the poisoned files, once they can close');
end $$;
