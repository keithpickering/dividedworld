-- Task 1, races: system_tick() and rule_apology(id, 'accepted', 'Fine.') at once on one apology past the line. Neither raises, and what is left is either returned with one
-- alert and no ruling post, or accepted with one ruling post and no such alert. A racer is a session of its own (dblink), so the rows are committed (tests.commit). The row
-- `apology` leaves apologyStaleHours out, so the line is 48 hours.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
-- Ages one round's apology past the line, committed.
create function pg_temp.age(apology bigint) returns void language sql as $$
  select tests.commit(format('update apologies set created_at = now() - interval ''49 hours'' where id = %s', apology)) $$;
create function pg_temp.left_(apology bigint) returns text language sql as $$
  select concat_ws(' ', x.state,
    'posts=' || (select count(*) from acts p where p.kind = 'post' and p.payload ->> 'apology' = x.apology_act::text),
    'alerts=' || (select count(*) from alerts a where a.sub = 'apologyReturned' and a.act = x.apology_act))
  from apologies x where x.id = left_.apology $$;

do $$
declare
  ids bigint[]; said text[]; got text; n integer; tick constant text := 'select system_tick()';
begin
  -- Eight barred characters, each with a pending apology. The first is for the tick alone, the rest for one race each.
  perform tests.commit($sql$
    do $world$
    declare who uuid; mask uuid; move uuid; board uuid; i integer;
    begin
      perform seed_instance(jsonb_build_object(
        'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24, 'moveExpiryMostDays', 90,
          'apology', jsonb_build_object('apologyEveryHours', 24, 'apologyJudgeBatch', 100, 'apologyRulingMaxWords', 80),
          'systemLines', jsonb_build_object('moveLanded', jsonb_build_array('It is done: {move}.'), 'moveMet', jsonb_build_array('Met, {move}.')),
          'systemMoveWords', jsonb_build_object('conferGroup', 'moving a member into "{groupName}"')),
        'groups', jsonb_build_array(jsonb_build_object('key', 'members', 'name', 'Members', 'color', '#7a7a7a', 'source', 'ladder', 'rung', 0, 'condition', 'default'),
          jsonb_build_object('key', 'trialMembers', 'name', 'Trial Members', 'color', '#d2691e', 'source', 'conferred', 'tone', 'punishment')),
        'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
        'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'rr-boss',
          'staff', jsonb_build_array(jsonb_build_object('key', 'rr-boss', 'name', 'Rr Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb)),
          'firstStaff', '[]'::jsonb,
          'moves', jsonb_build_array(jsonb_build_object('key', 'conferGroup', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod'), 'derived', jsonb_build_array('groupName'))),
          'demands', jsonb_build_array(jsonb_build_object('key', 'apologyAccepted')), 'predicates', '[]'::jsonb)));
      insert into boards (slug, name, description) values ('rr-board', 'Rr Board', 'Talk.') returning id into board;
      for i in 1..8 loop
        who := tests.account('rr-' || i);
        mask := tests.character(who, 'Rr ' || i, 'alpha', now() - interval '30 days');
        perform set_config('kayfabb.staff_writer', 'on', true);
        move := tests.act((select id from characters c where c.staff = 'rr-boss'), 'move', (select (s.value #>> '{}')::uuid from settings s where s.key = 'systemAnnouncements'),
          jsonb_build_object('kind', 'conferGroup', 'body', 'Moved.', 'office', 'boss', 'params', jsonb_build_object('character', mask::text, 'group', 'trialMembers', 'board', board::text),
            'demand', jsonb_build_object('kind', 'apologyAccepted', 'params', '{}'::jsonb), 'expires_at', now() + interval '30 days'));
        perform set_config('kayfabb.staff_writer', '', true);
        perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true);
        perform apologize(move, mask, 'Sorry', 'So sorry.');
        perform set_config('request.jwt.claims', '', true);
      end loop;
    end $world$;
  $sql$);
  ids := array(select x.id from apologies x join characters c on c.id = x.character where c.name like 'Rr %' order by c.name);
  perform pg_temp.expect(cardinality(ids) = 8, 'the world has ' || cardinality(ids) || ' apologies');

  -- The tick alone settles one past the line, so the races below are races.
  perform pg_temp.age(ids[1]);
  perform tests.commit('do $t$ begin perform system_tick(); end $t$');
  got := pg_temp.left_(ids[1]);
  perform pg_temp.expect(got = 'returned posts=0 alerts=1', 'a tick alone, on an apology 49 hours old, left it: ' || got);

  for n in 2..8 loop
    perform pg_temp.age(ids[n]);
    -- Either racer first, turn about.
    if n % 2 = 0 then
      said := tests.race_service(tick, format('select rule_apology(%s, ''accepted'', ''Fine.'')', ids[n]));
    else
      said := tests.race_service(format('select rule_apology(%s, ''accepted'', ''Fine.'')', ids[n]), tick);
    end if;
    perform pg_temp.expect(said[1] is null and said[2] is null, 'round ' || n || ': a racer raised: ' || said::text);
    got := pg_temp.left_(ids[n]);
    perform pg_temp.expect(got in ('returned posts=0 alerts=1', 'accepted posts=1 alerts=0'), 'round ' || n || ': the race left: ' || got);
  end loop;
end $$;
