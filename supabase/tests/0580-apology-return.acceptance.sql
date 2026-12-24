-- Task 1: an apology nobody ruled on is returned by system_tick() once it is `apologyStaleHours` old (48 where the setting leaves it out), its player is told, and a
-- second ruling on a settled apology changes nothing. now() does not move within this file, so an apology is aged by moving its row's created_at back.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.as_(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when who is null then '' else jsonb_build_object('sub', who, 'role', 'authenticated')::text end, true) $$;
create function pg_temp.board() returns uuid language sql as $$ select id from boards where slug = 'ar-board' $$;
create function pg_temp.player(label text) returns uuid language plpgsql as $$
declare who uuid := tests.account('ar-' || label);
begin
  insert into wallets (account, balance) values (who, 600) on conflict (account) do update set balance = 600;
  return who;
end $$;
-- A landed group move that bars `who`, its demand an apology.
create function pg_temp.bar(who uuid) returns uuid language plpgsql as $$
declare made uuid;
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  made := tests.act((select id from characters c where c.staff = 'ar-boss'), 'move', (select (s.value #>> '{}')::uuid from settings s where s.key = 'systemAnnouncements'),
    jsonb_build_object('kind', 'conferGroup', 'body', 'Moved.', 'office', 'boss', 'params', jsonb_build_object('character', who::text, 'group', 'trialMembers', 'board', pg_temp.board()::text),
      'demand', jsonb_build_object('kind', 'apologyAccepted', 'params', '{}'::jsonb), 'expires_at', now() + interval '30 days'));
  perform set_config('kayfabb.staff_writer', '', true);
  return made;
end $$;
create function pg_temp.apologize(who uuid, mask uuid, move uuid) returns bigint language plpgsql as $$
declare made jsonb;
begin
  perform pg_temp.as_(who);
  made := apologize(move, mask, 'Sorry', 'So sorry.');
  perform pg_temp.as_(null);
  return (select x.id from apologies x where x.apology_act = (made -> 'act' ->> 'id')::uuid);
end $$;
-- A player of their own with a barred character and a pending apology.
create type pg_temp.scene as (owner uuid, mask uuid, move uuid, apology bigint, act uuid);
create function pg_temp.scene(label text) returns pg_temp.scene language plpgsql as $$
declare s pg_temp.scene;
begin
  s.owner := pg_temp.player(label);
  s.mask := tests.character(s.owner, 'Ar ' || label, 'alpha', now() - interval '30 days');
  s.move := pg_temp.bar(s.mask);
  s.apology := pg_temp.apologize(s.owner, s.mask, s.move);
  s.act := (select apology_act from apologies where id = s.apology);
  return s;
end $$;
create function pg_temp.age(apology bigint, old interval) returns void language sql as $$
  update apologies set created_at = now() - old where id = apology $$;
create function pg_temp.state(apology bigint) returns text language sql as $$ select state from apologies where id = apology $$;
create function pg_temp.told(act uuid) returns integer language sql as $$
  select count(*)::integer from alerts where alerts.sub = 'apologyReturned' and alerts.act = told.act $$;
create function pg_temp.listed(apology bigint) returns boolean language sql as $$
  select exists (select 1 from pending_apologies() p where p.apology = listed.apology) $$;
-- Null when the value is taken, else the SQLSTATE and message.
create function pg_temp.writes(v jsonb) returns text language plpgsql as $$
begin
  insert into settings (key, value) values ('apology', v) on conflict (key) do update set value = excluded.value;
  return null;
exception when others then return sqlstate || ' ' || sqlerrm;
end $$;
create function pg_temp.setting(k text, v jsonb) returns void language sql as $$
  insert into settings (key, value) values (k, v) on conflict (key) do update set value = excluded.value $$;
create function pg_temp.ruling(apology bigint, verdict text, words text) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  answer := rule_apology(apology, verdict, words);
  return answer;
exception when others then raise exception 'rule_apology(%, %, %) on a % row raised: %', apology, verdict, quote_literal(words), pg_temp.state(apology), sqlerrm;
end $$;
-- What rule_apology raised; null where it was taken.
create function pg_temp.refused(apology bigint, verdict text) returns text language plpgsql as $$
begin
  perform rule_apology(apology, verdict, 'Words.');
  return null;
exception when others then return sqlerrm;
end $$;

do $$
begin
  perform seed_instance(jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24, 'moveExpiryMostDays', 90,
      'apology', jsonb_build_object('apologyEveryHours', 24, 'apologyJudgeBatch', 100, 'apologyRulingMaxWords', 80),
      'systemLines', jsonb_build_object('moveLanded', jsonb_build_array('It is done: {move}.'), 'moveMet', jsonb_build_array('Met, {move}.')),
      'systemMoveWords', jsonb_build_object('conferGroup', 'moving a member into "{groupName}"')),
    'groups', jsonb_build_array(jsonb_build_object('key', 'members', 'name', 'Members', 'color', '#7a7a7a', 'source', 'ladder', 'rung', 0, 'condition', 'default'),
      jsonb_build_object('key', 'trialMembers', 'name', 'Trial Members', 'color', '#d2691e', 'source', 'conferred', 'tone', 'punishment')),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'ar-boss',
      'staff', jsonb_build_array(jsonb_build_object('key', 'ar-boss', 'name', 'Ar Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb)),
      'firstStaff', '[]'::jsonb,
      'moves', jsonb_build_array(jsonb_build_object('key', 'conferGroup', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod'), 'derived', jsonb_build_array('groupName'))),
      'demands', jsonb_build_array(jsonb_build_object('key', 'apologyAccepted')), 'predicates', '[]'::jsonb)));
  perform pg_temp.setting('pound', '{"letterPrice": 30, "fileHours": 5, "staleHours": 48, "lettersMost": 3, "rulingsPerDay": 20}');
  perform pg_temp.setting('charactersPerPlayer', '30');
  insert into boards (slug, name, description) values ('ar-board', 'Ar Board', 'Talk.');
  insert into characters (name, staff, staff_kind, debuted_at) values ('Ar Agency', 'ar-agency', 'persona', now());
end $$;

-- ---- The line with no apologyStaleHours in the row: 48 hours ----
do $$
declare
  young pg_temp.scene; old pg_temp.scene; yes pg_temp.scene; no pg_temp.scene;
  answer jsonb; acts_before bigint; act_before jsonb; thread_before jsonb; kept jsonb; again bigint; enabled boolean; label text;
begin
  foreach enabled in array array[true, false] loop
    perform pg_temp.setting('systemEnabled', to_jsonb(enabled));
    label := 'systemEnabled ' || enabled || ': ';
    young := pg_temp.scene('young-' || enabled);
    old := pg_temp.scene('old-' || enabled);
    perform pg_temp.age(young.apology, interval '47 hours');
    perform pg_temp.age(old.apology, interval '48 hours');

    perform pg_temp.expect(pg_temp.listed(young.apology), label || 'the judge''s list leaves out an apology 47 hours old');
    perform pg_temp.expect(not pg_temp.listed(old.apology), label || 'the judge''s list still holds an apology 48 hours old');

    acts_before := (select count(*) from acts);
    act_before := (select to_jsonb(a) from acts a where a.id = old.act);
    thread_before := (select to_jsonb(t) from threads t join acts a on a.thread = t.id where a.id = old.act);
    answer := system_tick();
    perform pg_temp.expect(pg_temp.state(old.apology) = 'returned', label || 'a tick left an apology 48 hours old ' || pg_temp.state(old.apology));
    perform pg_temp.expect(pg_temp.state(young.apology) = 'pending', label || 'a tick left an apology 47 hours old ' || pg_temp.state(young.apology));
    perform pg_temp.expect(answer -> 'apologiesReturned' = '1'::jsonb, label || 'the tick''s answer does not count the one it returned: ' || answer::text);

    -- The return writes no Act and leaves the move in force.
    perform pg_temp.expect((select count(*) from acts) = acts_before, label || 'the tick wrote an Act on returning an apology');
    perform pg_temp.expect((select to_jsonb(a) from acts a where a.id = old.act) = act_before, label || 'the apology''s Act changed');
    perform pg_temp.expect((select to_jsonb(t) from threads t join acts a on a.thread = t.id where a.id = old.act) = thread_before, label || 'the apology''s thread changed');
    perform pg_temp.expect((select ruling_act is null from apologies where id = old.apology), label || 'a returned apology has a ruling_act');
    perform pg_temp.expect(barred(old.mask, pg_temp.board()), label || 'the character is no longer barred');

    -- The player is told, once, and only for the returned one.
    perform pg_temp.expect((select count(*) from alerts x where x.sub = 'apologyReturned' and x.act = old.act and x.account = old.owner and x.kind = 'ruling' and x.character = old.mask) = 1
      and pg_temp.told(old.act) = 1, label || 'the alerts for the returned apology: ' || coalesce((select jsonb_agg(to_jsonb(x))::text from alerts x where x.act = old.act), 'none'));
    perform pg_temp.expect(pg_temp.told(young.act) = 0, label || 'an alert for an apology still pending');

    answer := system_tick();
    perform pg_temp.expect(answer -> 'apologiesReturned' = '0'::jsonb, label || 'a second tick''s count: ' || answer::text);
    perform pg_temp.expect(pg_temp.told(old.act) = 1, label || 'a second tick told the player again');

    -- The character apologizes again at once, and the next tick leaves it alone.
    again := pg_temp.apologize(old.owner, old.mask, old.move);
    perform pg_temp.expect(again <> old.apology and pg_temp.state(again) = 'pending', label || 'no new pending apology after a return');
    perform system_tick();
    perform pg_temp.expect(pg_temp.state(again) = 'pending', label || 'the new apology did not stay pending: ' || pg_temp.state(again));
  end loop;
  perform pg_temp.setting('systemEnabled', 'true');

  -- An accepted or rejected apology of any age is never touched.
  yes := pg_temp.scene('yes');
  no := pg_temp.scene('no');
  perform rule_apology(yes.apology, 'accepted', 'Fine.');
  perform rule_apology(no.apology, 'rejected', 'No.');
  perform pg_temp.age(yes.apology, interval '1000 hours');
  perform pg_temp.age(no.apology, interval '1000 hours');
  kept := (select jsonb_agg(to_jsonb(x) order by x.id) from apologies x where x.id in (yes.apology, no.apology));
  perform system_tick();
  perform pg_temp.expect((select jsonb_agg(to_jsonb(x) order by x.id) from apologies x where x.id in (yes.apology, no.apology)) = kept, 'a tick touched a ruled apology');
  perform pg_temp.expect(pg_temp.told(yes.act) = 0 and pg_temp.told(no.act) = 0, 'accepted or rejected wrote an apologyReturned alert');
end $$;

-- ---- The setting in the database, and the line at 2 hours ----
do $$
declare
  base jsonb := '{"apologyEveryHours": 24, "apologyJudgeBatch": 100, "apologyRulingMaxWords": 80}';
  v jsonb; why text; young pg_temp.scene; old pg_temp.scene;
begin
  foreach v in array array['1'::jsonb, '2', '48', '720'] loop
    why := pg_temp.writes(base || jsonb_build_object('apologyStaleHours', v));
    perform pg_temp.expect(why is null, 'apologyStaleHours ' || v::text || ' was refused: ' || why);
  end loop;
  perform pg_temp.expect(pg_temp.writes(base) is null, 'the setting without apologyStaleHours was refused');
  foreach v in array array['0'::jsonb, '721', '1.5', '"48"', 'null'] loop
    why := pg_temp.writes(base || jsonb_build_object('apologyStaleHours', v));
    perform pg_temp.expect(why like '23514 %', 'apologyStaleHours ' || v::text || ': ' || coalesce(why, 'it was taken'));
    perform pg_temp.expect((select value from settings where key = 'apology') = base, 'a refused setting changed the row');
  end loop;

  perform pg_temp.expect(pg_temp.writes(base || '{"apologyStaleHours": 2}') is null, 'a line of 2 hours was refused');
  young := pg_temp.scene('two-young');
  old := pg_temp.scene('two-old');
  perform pg_temp.age(young.apology, interval '119 minutes');
  perform pg_temp.age(old.apology, interval '2 hours');
  perform pg_temp.expect(pg_temp.listed(young.apology) and not pg_temp.listed(old.apology), 'the judge''s list with the line at 2 hours');
  perform system_tick();
  perform pg_temp.expect(pg_temp.state(young.apology) = 'pending' and pg_temp.state(old.apology) = 'returned',
    'with the line at 2 hours: 119 minutes is ' || pg_temp.state(young.apology) || ', 2 hours is ' || pg_temp.state(old.apology));
  perform pg_temp.writes(base);
end $$;

-- ---- Who is told, by the tick and by rule_apology(id, 'returned', '') ----
do $$
declare
  cases constant text[] := array['plain', 'ended', 'expired', 'retired', 'pounded', 'moved'];
  path text; c text; s pg_temp.scene; scenes jsonb; other uuid; f uuid; admin_ uuid; answer jsonb;
begin
  admin_ := pg_temp.player('admin');
  insert into admins (account) values (admin_);
  foreach path in array array['tick', 'rule'] loop
    scenes := '{}';
    foreach c in array cases loop
      s := pg_temp.scene(path || '-' || c);
      perform pg_temp.age(s.apology, case path when 'tick' then interval '48 hours' else interval '1 hour' end);
      if c = 'ended' then
        perform end_move(s.move, 'reversed', 'test');
      elsif c = 'expired' then
        alter table acts disable trigger user;
        update acts set payload = payload || jsonb_build_object('expires_at', now() - interval '1 minute') where id = s.move;
        alter table acts enable trigger user;
      elsif c = 'retired' then
        perform pg_temp.as_(admin_);
        perform retire_character(s.mask);
      elsif c = 'pounded' then
        perform pg_temp.as_(s.owner);
        perform give_up(s.mask);
      elsif c = 'moved' then
        other := pg_temp.player(path || '-taker');
        perform pg_temp.as_(s.owner);
        perform give_up(s.mask);
        perform pg_temp.as_(other);
        perform write_letter(s.mask, 'beta', 'Please.');
        f := open_file_of(s.mask);
        alter table adoption_files disable trigger user;
        update adoption_files set closes_at = now() - interval '1 minute' where id = f;
        alter table adoption_files enable trigger user;
        perform close_file(f, 'placed', (select l.id from adoption_letters l where l.file = f and l.account = other), 'x', 'ar-agency');
        perform pg_temp.expect((select owner from characters where id = s.mask) = other, 'the character did not move to another account');
      end if;
      perform pg_temp.as_(null);
      scenes := scenes || jsonb_build_object(c, to_jsonb(s));
    end loop;

    if path = 'tick' then
      perform system_tick();
    else
      foreach c in array cases loop
        answer := pg_temp.ruling((scenes -> c ->> 'apology')::bigint, 'returned', '');
        perform pg_temp.expect(not answer ? 'already', 'a first ruling answered already: ' || answer::text);
      end loop;
    end if;

    foreach c in array cases loop
      perform pg_temp.expect(pg_temp.state((scenes -> c ->> 'apology')::bigint) = 'returned', path || ', ' || c || ': the row is ' || pg_temp.state((scenes -> c ->> 'apology')::bigint));
      if c = 'plain' then
        perform pg_temp.expect((select count(*) from alerts x where x.sub = 'apologyReturned' and x.act = (scenes -> c ->> 'act')::uuid and x.kind = 'ruling'
          and x.account = (scenes -> c ->> 'owner')::uuid and x.character = (scenes -> c ->> 'mask')::uuid) = 1 and pg_temp.told((scenes -> c ->> 'act')::uuid) = 1,
          path || ': the player was not told exactly once');
      else
        perform pg_temp.expect(pg_temp.told((scenes -> c ->> 'act')::uuid) = 0, path || ', ' || c || ': an alert was written');
      end if;
    end loop;
    perform system_tick();
    perform pg_temp.expect(pg_temp.told((scenes -> 'plain' ->> 'act')::uuid) = 1, path || ': a later tick told the player again');
  end loop;
end $$;

-- ---- A second ruling, and what still raises ----
do $$
declare
  r record; s pg_temp.scene; answer jsonb; first_ jsonb; row_before jsonb; acts_before bigint; alerts_before bigint; why text; v text;
begin
  -- Each way an apology is settled, then every verdict against it.
  for r in select * from (values ('returned', 'returned', ''), ('accepted', 'accepted', 'Fine.'), ('rejected', 'rejected', 'No.'), ('ticked', 'returned', null)) t(label, state, words) loop
    s := pg_temp.scene('second-' || r.label);
    if r.words is null then
      perform pg_temp.age(s.apology, interval '48 hours');
      perform system_tick();
      perform pg_temp.expect(pg_temp.state(s.apology) = 'returned', 'the tick did not return the apology');
    else
      first_ := pg_temp.ruling(s.apology, r.state, r.words);
      perform pg_temp.expect(not first_ ? 'already', 'a first ruling answered already: ' || first_::text);
    end if;
    row_before := (select to_jsonb(x) from apologies x where x.id = s.apology);
    acts_before := (select count(*) from acts);
    alerts_before := (select count(*) from alerts);
    foreach v in array array['accepted', 'rejected', 'returned'] loop
      answer := pg_temp.ruling(s.apology, v, case when v = 'returned' then '' else 'Again.' end);
      perform pg_temp.expect(answer -> 'already' = 'true'::jsonb and answer ->> 'state' = r.state, 'a ' || v || ' ruling on a ' || r.label || ' row answered ' || answer::text);
    end loop;
    perform pg_temp.expect((select to_jsonb(x) from apologies x where x.id = s.apology) = row_before, 'a second ruling changed the ' || r.label || ' row');
    perform pg_temp.expect((select count(*) from acts) = acts_before, 'a second ruling on a ' || r.label || ' row wrote an Act');
    perform pg_temp.expect((select count(*) from alerts) = alerts_before, 'a second ruling on a ' || r.label || ' row wrote an alert');
    why := pg_temp.refused(s.apology, 'maybe');
    perform pg_temp.expect(why is not null, 'a verdict outside the three was taken on a settled row');
  end loop;
  s := pg_temp.scene('bad-verdict');
  perform pg_temp.expect(pg_temp.refused(s.apology, 'maybe') is not null and pg_temp.state(s.apology) = 'pending', 'a verdict outside the three on a pending row');
  perform pg_temp.expect(pg_temp.refused(-1, 'accepted') is not null, 'a ruling on no apology was taken');
  perform pg_temp.expect(pg_temp.refused(-1, 'returned') is not null, 'a return of no apology was taken');
end $$;
