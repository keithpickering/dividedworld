-- The tick waits on nothing a judge, a give-up or an apology being written holds (supabase/migrations/0580_apology_return.sql, step 10). Each holder is a session of its
-- own (dblink) with its transaction open while this file's session ticks under a short lock_timeout. A wait inside step 10's block is caught there, so it shows as a count
-- in `failed`, which each case reads.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
-- Opens a session that runs the statement and keeps its transaction.
create function pg_temp.hold(statement text) returns void language plpgsql as $$
begin
  perform extensions.dblink_connect('holder', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('holder', 'begin');
  perform * from extensions.dblink('holder', statement) as r(said text);
end $$;
create function pg_temp.let_go() returns void language plpgsql as $$
begin
  perform extensions.dblink_exec('holder', 'rollback');
  perform extensions.dblink_disconnect('holder');
end $$;

do $$
declare
  ids bigint[]; owner uuid; mask uuid; move uuid; answer jsonb;
begin
  -- Two barred characters, each with a pending apology, committed: another session must see them to hold them.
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
        'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'lk-boss',
          'staff', jsonb_build_array(jsonb_build_object('key', 'lk-boss', 'name', 'Lk Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb)),
          'firstStaff', '[]'::jsonb,
          'moves', jsonb_build_array(jsonb_build_object('key', 'conferGroup', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod'), 'derived', jsonb_build_array('groupName'))),
          'demands', jsonb_build_array(jsonb_build_object('key', 'apologyAccepted')), 'predicates', '[]'::jsonb)));
      insert into boards (slug, name, description) values ('lk-board', 'Lk Board', 'Talk.') returning id into board;
      for i in 1..2 loop
        who := tests.account('lk-' || i);
        mask := tests.character(who, 'Lk ' || i, 'alpha', now() - interval '30 days');
        perform set_config('kayfabb.staff_writer', 'on', true);
        move := tests.act((select id from characters c where c.staff = 'lk-boss'), 'move', (select (s.value #>> '{}')::uuid from settings s where s.key = 'systemAnnouncements'),
          jsonb_build_object('kind', 'conferGroup', 'body', 'Moved.', 'office', 'boss', 'params', jsonb_build_object('character', mask::text, 'group', 'trialMembers', 'board', board::text),
            'demand', jsonb_build_object('kind', 'apologyAccepted', 'params', '{}'::jsonb), 'expires_at', now() + interval '30 days'));
        perform set_config('kayfabb.staff_writer', '', true);
        perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true);
        perform apologize(move, mask, 'Sorry', 'So sorry.');
        perform set_config('request.jwt.claims', '', true);
      end loop;
    end $world$;
  $sql$);
  ids := array(select x.id from apologies x join characters c on c.id = x.character where c.name like 'Lk %' order by c.name);
  perform tests.commit(format('update apologies set created_at = now() - interval ''49 hours'' where id = %s', ids[1]));
  select c.owner, c.id, x.move_act into owner, mask, move from apologies x join characters c on c.id = x.character where x.id = ids[1];
  set local lock_timeout = '2s';

  -- i. A judge is ruling it: the row is skipped and left to the judge.
  perform pg_temp.hold(format('select rule_apology(%s, ''accepted'', ''Fine.'')::text', ids[1]));
  answer := system_tick();
  perform pg_temp.expect(answer -> 'apologiesReturned' = '0'::jsonb and answer -> 'failed' = '0'::jsonb, 'with a judge holding the row: ' || answer::text);
  perform pg_temp.expect((select state from apologies where id = ids[1]) = 'pending', 'the tick settled a row a judge holds');
  perform pg_temp.let_go();

  -- ii. The player's account and mask held as give_up holds them, and the move's apology key as apologize holds it: the return goes through all the same.
  perform pg_temp.hold(format($q$select concat(
      (select id from accounts where id = %L for no key update),
      (select id from characters where id = %L for no key update),
      pg_advisory_xact_lock(hashtextextended('kayfabb.apology.' || %L, 0)))$q$, owner, mask, move));
  answer := system_tick();
  perform pg_temp.expect(answer -> 'apologiesReturned' = '1'::jsonb and answer -> 'failed' = '0'::jsonb, 'with a give-up''s and an apology''s locks held: ' || answer::text);
  perform pg_temp.expect((select count(*) from alerts where sub = 'apologyReturned' and character = mask) = 1, 'the player was not told');
  perform pg_temp.let_go();
end $$;
