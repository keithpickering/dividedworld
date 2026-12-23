-- The builder's own cases for migration 0531 (the acceptance file, 0531-link-signals.acceptance.sql, holds the plan's): what the Spec leaves to the build.
-- A burst of flags across two settlement runs while the first alert is unsent is one email an admin; a vote's direction; a flag with no row inserted queues
-- nothing; a close with an unknown word is refused; the helper behind the page is no API role's.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
declare h text;
begin
  execute stmt;
  return null;
exception when others then
  get stacked diagnostics h = pg_exception_hint;
  return sqlstate || '|' || coalesce(h, '');
end $$;
create function pg_temp.player(label text) returns uuid language plpgsql as $$
declare made uuid := tests.account('lo-' || label);
begin
  perform tests.character(made, 'Lo ' || label);
  return made;
end $$;
create function pg_temp.char_of(acct uuid) returns uuid language sql as $$ select id from characters where owner = acct order by created_at, id limit 1 $$;
create function pg_temp.vote(reactor uuid, author uuid, n integer) returns void language plpgsql as $$
declare t uuid := tests.thread('Lo thread ' || gen_random_uuid()); act uuid; i integer;
begin
  for i in 1..n loop
    act := tests.post(pg_temp.char_of(author), t, 'Lo post ' || i);
    insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at)
      values (act, pg_temp.char_of(reactor), reactor, 'up', 1, now() - interval '1 day');
  end loop;
end $$;

-- ---- two sign-ins on one network at once (first, so the rows it commits wait on nothing this file has written) ----
-- Each racer writes its row and reads the other's under READ COMMITTED; without the network's lock both miss the other and no flag is raised.
do $$
declare
  round integer;
  x uuid; y uuid; said text[];
begin
  for round in 1 .. 10 loop
    x := gen_random_uuid(); y := gen_random_uuid();
    perform tests.commit(format($sql$
      insert into auth.users (id, email) values (%1$L, 'lo-race-x' || %3$L || '@test.invalid'), (%2$L, 'lo-race-y' || %3$L || '@test.invalid');
      insert into accounts (id) values (%1$L), (%2$L);
    $sql$, x, y, round));
    said := tests.race_service(format('select note_network(%L, %L)', x, 'lo-race-' || round), format('select note_network(%L, %L)', y, 'lo-race-' || round));
    if said[1] is not null or said[2] is not null then raise exception 'two sign-ins at once, round %: %', round, said; end if;
    if (select count(*) from link_flags where signal = 'network' and a = least(x, y) and b = greatest(x, y)) is distinct from 1::bigint then
      raise exception 'two sign-ins on one network at once, round %: % network flags, not one', round, (select count(*) from link_flags where signal = 'network' and a = least(x, y) and b = greatest(x, y));
    end if;
  end loop;
end $$;

-- ---- two vote checks at once ----
-- Each round is a pair with ten committed votes (fan to fav); two settlement runs at once must raise the pair's flag once. Without the signals' lock both read no open flag and insert.
do $$
declare
  round integer;
  fan uuid; fav uuid; said text[];
begin
  for round in 1 .. 10 loop
    fan := gen_random_uuid(); fav := gen_random_uuid();
    perform tests.commit(format($sql$
      do $d$
      declare t uuid := tests.thread('Lo race thread %3$s'); fc uuid; vc uuid; act uuid; i integer;
      begin
        insert into auth.users (id, email) values (%1$L, 'lo-vrace-fan%3$s@test.invalid'), (%2$L, 'lo-vrace-fav%3$s@test.invalid');
        insert into accounts (id, created_at) values (%1$L, '2000-01-01T00:00:00Z'), (%2$L, '2000-01-01T00:00:00Z');
        fc := tests.character(%1$L, 'Lo VR Fan %3$s'); vc := tests.character(%2$L, 'Lo VR Fav %3$s');
        for i in 1..10 loop
          act := tests.post(vc, t, 'Lo race post ' || i);
          insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at) values (act, fc, %1$L, 'up', 1, now() - interval '1 day');
        end loop;
      end $d$;
    $sql$, fan, fav, round));
    said := tests.race_service('select flag_vote_feeding(now())', 'select flag_vote_feeding(now())');
    if said[1] is not null or said[2] is not null then raise exception 'two vote checks at once, round %: %', round, said; end if;
    if (select count(*) from link_flags where signal = 'votes' and a = fan and b = fav) is distinct from 1::bigint then
      raise exception 'two vote checks at once, round %: % votes flags for the pair, not one', round, (select count(*) from link_flags where signal = 'votes' and a = fan and b = fav);
    end if;
  end loop;
end $$;

-- ---- the alert across two settlement runs ----
do $$
declare
  adm uuid := tests.account('lo-alert-admin');
  fan uuid := pg_temp.player('alert-fan');
  one uuid := pg_temp.player('alert-one');
  two uuid := pg_temp.player('alert-two');
  first_mail bigint;
begin
  insert into admins (account) values (adm);
  perform pg_temp.vote(fan, one, 10);
  perform pg_temp.expect(flag_vote_feeding(now()) = 1, 'the first run raised other than one flag');
  perform pg_temp.expect((select count(*) from mail_outbox where account = adm and template = 'linkFlags') = 1, 'the first run did not queue one alert');
  perform pg_temp.vote(fan, two, 20);
  perform pg_temp.expect(flag_vote_feeding(now()) >= 1, 'the second run raised none');
  perform pg_temp.expect((select count(*) from mail_outbox where account = adm and template = 'linkFlags') = 1, 'two runs while the alert was unsent queued more than one email');
  select id into first_mail from mail_outbox where account = adm and template = 'linkFlags';
  insert into mail_attempts (outbox, kind, provider_id) values (first_mail, 'sent', 'p');
  insert into link_flags (a, signal) values (one, 'door');
  perform pg_temp.expect((select count(*) from mail_outbox where account = adm and template = 'linkFlags') = 2, 'a flag after the alert was sent queued none');
  -- No row inserted, no mail: with every alert sent, so an unsent one is not what stops a new row.
  insert into mail_attempts (outbox, kind, provider_id) select o.id, 'sent', 'p2' from mail_outbox o where o.account = adm and o.template = 'linkFlags'
    and not exists (select 1 from mail_attempts t where t.outbox = o.id and t.kind in ('sent', 'refused'));
  insert into link_flags (a, signal) select one, 'door' where false;
  perform pg_temp.expect((select count(*) from mail_outbox where account = adm and template = 'linkFlags') = 2, 'an insert of no rows queued an alert');
  insert into link_flags (a, signal) values (one, 'door');
  perform pg_temp.expect((select count(*) from mail_outbox where account = adm and template = 'linkFlags') = 3, 'a flag after every alert was sent queued none');
end $$;

-- ---- direction, staff Acts, a bad word ----
do $$
declare
  fan uuid := pg_temp.player('dir-fan');
  fav uuid := pg_temp.player('dir-fav');
  adm uuid := tests.account('lo-dir-admin');
  fid bigint;
  said text;
begin
  insert into admins (account) values (adm);
  perform pg_temp.vote(fan, fav, 10);
  perform pg_temp.vote(fav, fan, 10);
  perform pg_temp.expect(flag_vote_feeding(now()) = 2, 'votes each way were not two flags');
  perform pg_temp.expect(exists (select 1 from link_flags where signal = 'votes' and a = fan and b = fav) and exists (select 1 from link_flags where signal = 'votes' and a = fav and b = fan), 'a flag does not name the reactor first');
  select id into fid from link_flags where signal = 'votes' and a = fan and b = fav;
  perform tests.become(adm);
  said := pg_temp.refusal(format('select close_link_flag(%s, %L)', fid, 'forgiven'));
  perform tests.unbecome();
  perform pg_temp.expect(said like '%|kayfabb.refusal', format('an unknown close word was taken: %s', coalesce(said, 'no refusal')));
  -- Closed as known, the other direction's flag of the pair closes too and neither is raised again.
  perform tests.become(adm);
  perform close_link_flag(fid, 'known');
  perform tests.unbecome();
  perform pg_temp.expect((select count(*) from link_flag_closes c join link_flags f on f.id = c.flag where f.a in (fan, fav) and f.signal = 'votes') = 2, 'a known close left the reverse flag open');
  perform pg_temp.expect(flag_vote_feeding(now()) = 0, 'a known pair was flagged again');
end $$;

-- ---- a mask that moved: each vote goes to who held the mask when the post was made (held_by, 0514) ----
do $$
declare
  fan uuid := pg_temp.player('moved-fan');
  was uuid := pg_temp.player('moved-was');
  now_holds uuid := tests.account('lo-moved-now');
  mask uuid;
begin
  mask := pg_temp.char_of(was);
  perform tests.character(now_holds, 'Lo moved-now');
  perform pg_temp.vote(fan, was, 10);
  -- The account the mask moves to voted on its posts too, before the move: those were votes for someone else, and count.
  perform pg_temp.vote(now_holds, was, 10);
  perform move_mask(mask, now_holds, null, clock_timestamp());
  perform pg_temp.expect(flag_vote_feeding(now()) = 2, 'votes on a moved mask''s old posts raised other than two flags');
  perform pg_temp.expect(exists (select 1 from link_flags where signal = 'votes' and a = now_holds and b = was),
    'votes the mask''s next holder left on its old posts before the move were dropped');
  perform pg_temp.expect(exists (select 1 from link_flags where signal = 'votes' and a = fan and b = was),
    'votes on posts made before a mask moved did not name the account that held it then');
  perform pg_temp.expect(not exists (select 1 from link_flags where signal = 'votes' and b = now_holds),
    'votes on posts made before a mask moved named the account that holds it now');
end $$;

-- ---- a mask that moved, posts on both sides of the move, every vote cast after it ----
-- A vote is for who held the mask when the post was made: not when the vote was cast, nor now (both would name the next holder for the old posts), and
-- the newest stretch from before the post, not the first (which would name the first holder for the new ones).
do $$
declare
  was uuid := pg_temp.player('sides-was');
  now_holds uuid := tests.account('lo-sides-now');
  old_fan uuid := pg_temp.player('sides-old-fan');
  new_fan uuid := pg_temp.player('sides-new-fan');
  t uuid := tests.thread('Lo sides thread');
  mask uuid;
  post uuid;
  i integer;
begin
  mask := pg_temp.char_of(was);
  perform tests.character(now_holds, 'Lo sides-now');
  for i in 1..10 loop
    post := tests.post(mask, t, 'Lo sides old ' || i, now() - interval '3 days');
    insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at)
      values (post, pg_temp.char_of(old_fan), old_fan, 'up', 1, now() - interval '1 day');
  end loop;
  perform move_mask(mask, now_holds, null, now() - interval '2 days');
  for i in 1..10 loop
    post := tests.post(mask, t, 'Lo sides new ' || i, now() - interval '1 day');
    insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at)
      values (post, pg_temp.char_of(new_fan), new_fan, 'up', 1, now() - interval '1 day');
  end loop;
  perform flag_vote_feeding(now());
  perform pg_temp.expect(exists (select 1 from link_flags where signal = 'votes' and a = old_fan and b = was),
    'votes cast after a move on posts made before it did not name the account that held the mask when they were made');
  perform pg_temp.expect(not exists (select 1 from link_flags where signal = 'votes' and a = old_fan and b = now_holds),
    'votes cast after a move on posts made before it named the account that holds the mask now');
  perform pg_temp.expect(exists (select 1 from link_flags where signal = 'votes' and a = new_fan and b = now_holds),
    'votes on posts made after a move did not name the account that held the mask when they were made');
  perform pg_temp.expect(not exists (select 1 from link_flags where signal = 'votes' and a = new_fan and b = was),
    'votes on posts made after a move named the mask''s first holder');
end $$;

-- ---- votes on a staff character's posts are for no one ----
-- A staff character has no player and no stretch, so its posts have no author: however many votes they draw, no votes flag is raised, and none with no b.
do $$
declare
  fan uuid := pg_temp.player('staff-fan');
  bot uuid;
  t uuid := tests.thread('Lo staff thread');
  post uuid;
  i integer;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Lo Staff', 'lo-staff', 'persona', now()) returning id into bot;
  -- A staff character posts only as the game's own move (0435): the move's writer setting, as a Mod Bot's post sets it.
  perform set_config('kayfabb.staff_writer', 'on', true);
  for i in 1..10 loop
    post := tests.post(bot, t, 'Lo staff post ' || i);
    insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at)
      values (post, pg_temp.char_of(fan), fan, 'up', 1, now() - interval '1 day');
  end loop;
  perform set_config('kayfabb.staff_writer', '', true);
  perform flag_vote_feeding(now());
  perform pg_temp.expect(not exists (select 1 from link_flags where signal = 'votes' and a = fan), 'votes on a staff character''s posts raised a votes flag');
  perform pg_temp.expect(not exists (select 1 from link_flags where signal = 'votes' and b is null), 'a votes flag names no account');
end $$;

-- ---- the vote check asks who held the mask once per post voted on, never once per reaction ----
-- holder_at (0519) is a SQL function with a subquery, so the planner never inlines it: called in a per-reaction filter it scans character_owners for every
-- reaction in the window, under the lock a sign-in on a shared network waits for. Counted here by the function's own call count, so the plan cannot hide it.
do $$
declare
  author uuid := pg_temp.player('calls-author');
  t uuid := tests.thread('Lo calls thread');
  post uuid;
  before bigint;
  calls bigint;
  posts bigint;
  i integer;
begin
  post := tests.post(pg_temp.char_of(author), t, 'Lo calls post');
  for i in 1..8 loop
    insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at)
      select post, pg_temp.char_of(p), p, 'up', 1, now() - interval '1 day' from (select pg_temp.player('calls-fan-' || i) as p) f;
  end loop;
  set local track_functions = 'all';
  before := coalesce(pg_stat_get_xact_function_calls('public.holder_at(uuid, timestamptz)'::regprocedure), 0);
  perform flag_vote_feeding(now());
  calls := coalesce(pg_stat_get_xact_function_calls('public.holder_at(uuid, timestamptz)'::regprocedure), 0) - before;
  select count(distinct r.act) into posts from reactions r where r.created_at >= now() - interval '14 days' and r.created_at < now();
  perform pg_temp.expect(calls <= posts, format('the vote check asked holder_at %s times for %s posts voted on: once per reaction, not once per post', calls, posts));
end $$;

-- ---- who may reach what ----
do $$
begin
  perform pg_temp.expect(not has_function_privilege('authenticated', 'public.link_party(uuid)', 'execute') and not has_function_privilege('anon', 'public.link_party(uuid)', 'execute'), 'a player calls link_party');
  perform pg_temp.expect(not has_function_privilege('authenticated', 'public.link_flags_alert()', 'execute'), 'a player calls the alert trigger');
  perform pg_temp.expect(not has_function_privilege('service_role', 'public.link_party(uuid)', 'execute') and not has_function_privilege('service_role', 'public.link_flags_alert()', 'execute'), 'service_role calls a helper it was never granted');
  perform pg_temp.expect((select count(*) from pg_indexes where tablename = 'sign_in_networks') = 2, 'sign_in_networks lacks its two indexes');
  perform pg_temp.expect(not has_function_privilege('anon', 'public.admin_links()', 'execute'), 'anon calls admin_links');
end $$;

-- ---- a door flag beside an open network or votes flag ----
-- door_check's guard looks only at the account's own open `door` flags, so another signal's open flag never hides a variant ask.
do $$
declare
  holder uuid := tests.account('lo-door-holder');
  other uuid := pg_temp.player('door-other');
begin
  insert into link_flags (a, b, signal) values (least(holder, other), greatest(holder, other), 'network');
  insert into link_flags (a, b, signal) values (holder, other, 'votes');
  perform pg_temp.expect(door_check('lo-door-holder+again@test.invalid') = 'variant', 'a variant of the holder''s address was not a variant');
  perform pg_temp.expect((select count(*) from link_flags where a = holder and signal = 'door') = 1, 'an open network or votes flag stopped the door flag');
  perform pg_temp.expect(door_check('lo-door-holder+twice@test.invalid') = 'variant' and (select count(*) from link_flags where a = holder and signal = 'door') = 1, 'a second variant ask raised a second door flag while one is open');
end $$;

-- ---- the window's edge ----
-- A row exactly networkDays old is not older than the window: it is kept by the prune and counts (now() is one instant in the transaction).
do $$
declare
  p uuid := pg_temp.player('edge-p');
  q uuid := pg_temp.player('edge-q');
begin
  insert into sign_in_networks (account, key, at) values (p, 'edge-k', now() - interval '30 days');
  perform pg_temp.expect(note_network(q, 'edge-k') = 1, 'a row exactly networkDays old did not count');
  perform pg_temp.expect(exists (select 1 from sign_in_networks where account = p and key = 'edge-k'), 'a row exactly networkDays old was pruned');
  insert into sign_in_networks (account, key, at) values (p, 'edge-j', now() - interval '30 days' - interval '1 second');
  perform pg_temp.expect(note_network(q, 'edge-j') = 0, 'a row a second past networkDays counted');
end $$;

-- ---- a network flag beside an open votes flag ----
-- note_network's guard looks only at an open 'network' flag of the pair, so another signal's open flag never hides the network flag.
do $$
declare
  p uuid := pg_temp.player('nv-p');
  q uuid := pg_temp.player('nv-q');
begin
  insert into link_flags (a, b, signal) values (least(p, q), greatest(p, q), 'votes');
  perform pg_temp.expect(note_network(p, 'nv-k') = 0, 'a first sign-in on a network raised a flag');
  perform pg_temp.expect(note_network(q, 'nv-k') = 1, 'an open votes flag of the pair stopped the network flag');
  perform pg_temp.expect((select count(*) from link_flags where signal = 'network' and a = least(p, q) and b = greatest(p, q)) = 1, 'the pair has not one network flag');
  perform pg_temp.expect(note_network(p, 'nv-k') = 0, 'a second sign-in raised a second network flag while one is open');
end $$;

-- ---- the open-flag guards read link_flags through an index ----
-- A table of flag history (flags are never deleted): each guard's predicate, planned with the sequential scan off (on a table this small the planner scans whatever the indexes are),
-- must find the index named before its bar. The guards' own statements are not read from the source here: these are their predicates.
do $$
declare
  ln record;
  plan text;
  guard text;
begin
  create temp table lo_pool as select gen_random_uuid() as id, g from generate_series(1, 100) g;
  insert into auth.users (id, email) select id, 'lo-pool' || g || '@test.invalid' from lo_pool;
  insert into accounts (id) select id from lo_pool;
  insert into link_flags (a, b, signal) select x.id, y.id, (array['network', 'votes'])[1 + (x.g + y.g) % 2] from lo_pool x cross join generate_series(1, 30) k join lo_pool y on y.g = 1 + (x.g * 7 + k) % 100;
  insert into link_flags (a, signal) select x.id, 'door' from lo_pool x cross join generate_series(1, 30) k;
  analyze link_flags;
  set local enable_seqscan = off;
  set local plan_cache_mode = force_generic_plan;
  foreach guard in array array[
    'link_flags_pair_signal|select 1 from link_flags f where f.signal = ''network'' and f.a = $1 and f.b = $2',
    'link_flags_pair_signal|select 1 from link_flags f where f.signal = ''votes'' and f.a = $1 and f.b = $2',
    'link_flags_pair_signal|select 1 from link_flags o where o.b is not null and ((o.a = $1 and o.b = $2) or (o.a = $2 and o.b = $1)) and o.id <> 0',
    'link_flags_door|select 1 from link_flags f where f.a = $1 and f.signal = ''door'''] loop
    plan := '';
    execute 'prepare guard_plan(uuid, uuid) as ' || split_part(guard, '|', 2);
    for ln in execute 'explain execute guard_plan(gen_random_uuid(), gen_random_uuid())' loop plan := plan || E'\n' || ln."QUERY PLAN"; end loop;
    deallocate guard_plan;
    perform pg_temp.expect(plan !~ 'Seq Scan on link_flags' and plan ~ split_part(guard, '|', 1), 'the guard reads link_flags without ' || split_part(guard, '|', 1) || ': ' || guard || plan);
  end loop;
end $$;
