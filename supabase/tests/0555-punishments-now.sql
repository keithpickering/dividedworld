-- punishments_now (0555; issue #2467): the punishments in force on a character, for whoever holds it now, so the next player may appeal a ban, or apologize for or appeal a bar, that the last one earned. The reads
-- here are made as the file's own role with the caller's claim set (0565 grants the call; 0565-pound-opens.sql makes it as the role); the appeals and apologies are made by the real functions.

create function pg_temp.as_(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', case when who is null then '' else jsonb_build_object('sub', who, 'role', 'authenticated')::text end, true) $$;
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
-- What a statement raised; null where it was taken.
create function pg_temp.said(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlerrm;
end $$;
create function pg_temp.read(who uuid, mask uuid) returns text language plpgsql as $$
begin
  perform pg_temp.as_(who);
  return punishments_now(mask)::text;
end $$;
create function pg_temp.player(label text) returns uuid language plpgsql as $$
declare who uuid := tests.account('pn-' || label);
begin
  insert into wallets (account, balance) values (who, 600) on conflict (account) do update set balance = 600;
  return who;
end $$;
create function pg_temp.mask(owner uuid, label text) returns uuid language sql as $$ select tests.character(owner, 'Pn ' || label, 'alpha', now() - interval '30 days') $$;
create function pg_temp.strike(c uuid) returns jsonb language plpgsql as $$
declare hit jsonb; i integer;
begin
  for i in 1..3 loop hit := infract(c, 'moderate', tests.post(c, tests.thread('Pn strike ' || i), 'bad'), 'pn-mod'); end loop;
  return hit;
end $$;
-- A group move that has landed, barring `who` from a board, its demand an apology.
create function pg_temp.bar(who uuid, expires timestamptz) returns uuid language plpgsql as $$
declare made uuid;
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  made := tests.act((select id from characters c where c.staff = 'pn-boss'), 'move', (select (s.value #>> '{}')::uuid from settings s where s.key = 'systemAnnouncements'),
    jsonb_build_object('kind', 'conferGroup', 'body', 'Moved.', 'office', 'boss', 'params', jsonb_build_object('character', who::text, 'group', 'trialMembers', 'board', (select id::text from boards where slug = 'pn-board')),
      'demand', jsonb_build_object('kind', 'apologyAccepted', 'params', '{}'::jsonb)) || case when expires is null then '{}'::jsonb else jsonb_build_object('expires_at', expires) end);
  perform set_config('kayfabb.staff_writer', '', true);
  return made;
end $$;
-- The file is one transaction, so a move is dated its start and would come before what infract dated by the clock. Put the punishments an hour back, as they are when a character moves.
create function pg_temp.earlier() returns void language plpgsql as $$
begin
  alter table acts disable trigger user;
  update acts set created_at = created_at - interval '1 hour' where kind in ('ban', 'infraction', 'move') and created_at >= now() - interval '2 minutes';
  alter table acts enable trigger user;
  update apologies set created_at = created_at - interval '1 hour' where created_at >= now() - interval '2 minutes';
end $$;
create function pg_temp.apology(who uuid, mask uuid, move uuid) returns text language plpgsql as $$
begin
  perform pg_temp.as_(who);
  return pg_temp.said(format('select apologize(%L, %L, ''Sorry'', ''So sorry.'')', move, mask));
end $$;
create function pg_temp.appeal(who uuid, mask uuid, punishment uuid) returns uuid language plpgsql as $$
begin
  perform pg_temp.as_(who);
  return (open_appeal(mask, punishment, 'No.') ->> 'appeal')::uuid;
end $$;

do $$
declare
  a uuid; b uuid; w uuid; m uuid; q uuid; r uuid; play uuid; hit jsonb; ban uuid; play_ban_id uuid; move uuid; endless uuid; ap uuid; th uuid;
  empty constant text := '{"bans": [], "bars": []}'; before text; after text; got jsonb; bar jsonb; f uuid; bot uuid; paid bigint; n integer;
begin
  perform seed_instance(jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24, 'moveExpiryMostDays', 90,
      'apology', jsonb_build_object('apologyEveryHours', 24, 'apologyJudgeBatch', 2, 'apologyRulingMaxWords', 80),
      'warnBar', jsonb_build_object('size', 10, 'bands', jsonb_build_object('minor', 2, 'moderate', 4, 'severe', 7), 'decay', jsonb_build_object('unit', 'day', 'count', 14), 'banDays', jsonb_build_array(2, 3, 7)),
      'modBots', jsonb_build_object('allowanceMost', 3, 'ruleDaysMost', 7, 'visitHours', jsonb_build_object('least', 3, 'most', 5), 'patrolsPerDay', 6, 'patrolSample', 5, 'patrolPool', 20,
        'reportPrice', 25, 'reportsPerDay', 3, 'judgmentsPerDay', 200, 'filingLinesPerDay', 60, 'appealPrice', 50, 'tailHours', 24,
        'cap', jsonb_build_object('punishments', 50, 'days', 7), 'filingCron', '*/5 * * * *', 'filingGraceMinutes', 10, 'quizQuestionsPerDay', 60, 'quizWriteMinutes', 15, 'concessionsPerDay', 60, 'concessionWriteMinutes', 15),
      'systemLines', jsonb_build_object('moveLanded', jsonb_build_array('It is done: {move}.'), 'appealUpheld', jsonb_build_array('{mod} turns {appellant} down.')),
      'systemMoveWords', jsonb_build_object('conferGroup', 'moving a member into "{groupName}"')),
    'groups', jsonb_build_array(jsonb_build_object('key', 'members', 'name', 'Members', 'color', '#7a7a7a', 'source', 'ladder', 'rung', 0, 'condition', 'default'),
      jsonb_build_object('key', 'trialMembers', 'name', 'Trial Members', 'color', '#d2691e', 'source', 'conferred', 'tone', 'punishment')),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'pn-boss',
      'staff', jsonb_build_array(jsonb_build_object('key', 'pn-boss', 'name', 'Pn Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb),
        jsonb_build_object('key', 'pn-mod', 'name', 'Pn Mod', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb, 'visitHours', jsonb_build_object('least', 3, 'most', 5))),
      'firstStaff', jsonb_build_array('pn-mod'),
      'moves', jsonb_build_array(jsonb_build_object('key', 'conferGroup', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod'), 'derived', jsonb_build_array('groupName'))),
      'demands', jsonb_build_array(jsonb_build_object('key', 'apologyAccepted')), 'predicates', '[]'::jsonb)));
  insert into settings (key, value) values ('pound', '{"letterPrice": 30, "fileHours": 5, "staleHours": 48, "lettersMost": 3, "rulingsPerDay": 20}'), ('charactersPerPlayer', '30')
    on conflict (key) do update set value = excluded.value;
  insert into boards (slug, name, description) values ('pn-board', 'Pn Board', 'Talk.');
  insert into characters (name, staff, staff_kind, debuted_at) values ('Pn Agency', 'pn-agency', 'persona', now()) returning id into bot;
  a := pg_temp.player('a'); b := pg_temp.player('b'); w := pg_temp.player('w');
  m := pg_temp.mask(a, 'M'); q := pg_temp.mask(a, 'Q'); r := pg_temp.mask(w, 'R');

  -- Nothing on it: the empty lists.
  perform pg_temp.expect(pg_temp.read(a, m) = empty, 'a clean character: ' || pg_temp.read(a, m));

  -- A bar with an apology of each state: rejected, accepted, returned, pending, oldest first; one bar with no end; one that has run out.
  move := pg_temp.bar(m, now() + interval '30 days');
  endless := pg_temp.bar(m, null);
  perform pg_temp.bar(m, now() - interval '1 minute');
  foreach before in array array['rejected', 'accepted', 'returned', 'pending'] loop
    update apologies set created_at = created_at - interval '2 days' where move_act = move;
    after := pg_temp.apology(a, m, move);
    perform pg_temp.expect(after is null, 'the ' || before || ' apology: ' || after);
    if before <> 'pending' then perform rule_apology((select id from apologies where move_act = move and state = 'pending'), before, 'Noted.'); end if;
  end loop;
  -- A ban a filing made, one that has run out, and a play's ban.
  hit := pg_temp.strike(m);
  ban := (hit ->> 'ban')::uuid;
  perform pg_temp.expect(ban is not null, 'three moderate infractions ban');
  perform set_config('kayfabb.warn_writer', 'on', true);
  insert into acts (character, kind, thread, payload, created_at)
  select null, 'ban', x.thread, x.payload || jsonb_build_object('until', now() - interval '1 day'), now() - interval '4 days' from acts x where x.id = ban;
  perform set_config('kayfabb.warn_writer', '', true);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('pn-duel', 'Pn Duel', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
  th := tests.thread('Pn duel');
  play := tests.act(r, 'card', th, jsonb_build_object('card', 'pn-duel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', m, 'targetName', 'Pn M', 'ends', now() + interval '1 day'), tests.post(m, th));
  play_ban_id := (play_ban(m, play, 1, 250, 100) ->> 'ban')::uuid;

  perform pg_temp.earlier();
  before := pg_temp.read(a, m);
  got := before::jsonb;
  perform pg_temp.expect((select array_agg(x ->> 'ban' order by ord) from jsonb_array_elements(got -> 'bans') with ordinality e(x, ord)) = array[ban::text, play_ban_id::text], 'the bans in force, latest-ending first: ' || before);
  perform pg_temp.expect((select string_agg(k, ',' order by k) from jsonb_object_keys(got -> 'bans' -> 0) k) = 'appealed,at,ban,days,rule,until', 'a ban''s keys: ' || before);
  perform pg_temp.expect((got -> 'bans' -> 0 ->> 'days')::int = 2 and got -> 'bans' -> 0 ->> 'rule' = punishment_words((select (x.payload ->> 'infraction_act')::uuid from acts x where x.id = ban))
    and (got -> 'bans' -> 0 ->> 'until')::timestamptz = ban_ends(ban) and (got -> 'bans' -> 0 ->> 'at')::timestamptz = (select created_at from acts where id = ban), 'the ban''s facts: ' || before);
  begin
    update settings set value = value || '{"banlistEntry": "{character} | {days} | {rule} | {post}"}' where key = 'copy';
    perform pg_temp.expect(split_part(ban_entry_head(ban), ' | ', 3) = got -> 'bans' -> 0 ->> 'rule', 'the rule''s words are not the public banlist entry''s: ' || coalesce(ban_entry_head(ban), 'none'));
    raise exception 'pn undo';
  exception when others then
    if sqlerrm is distinct from 'pn undo' then raise; end if;
  end;
  perform pg_temp.expect(got -> 'bans' -> 1 -> 'rule' = 'null'::jsonb and not (got -> 'bans' -> 1 ->> 'appealed')::boolean, 'a play''s ban has no rule: ' || before);
  perform pg_temp.expect(jsonb_array_length(got -> 'bars') = 2, 'the bars in force, not the one that ran out: ' || before);
  perform pg_temp.expect(got -> 'bars' -> 0 ->> 'move' = least(move, endless)::text and got -> 'bars' -> 1 ->> 'move' = greatest(move, endless)::text, 'bars of one board, by move: ' || before);
  select x into bar from jsonb_array_elements(got -> 'bars') x where x ->> 'move' = endless::text;
  perform pg_temp.expect(bar -> 'until' = 'null'::jsonb and bar -> 'apologies' = '[]'::jsonb and bar ->> 'group' = 'trialMembers' and bar ->> 'board' = (select id::text from boards where slug = 'pn-board'), 'the open-ended bar: ' || bar::text);
  select x into bar from jsonb_array_elements(got -> 'bars') x where x ->> 'move' = move::text;
  perform pg_temp.expect((select string_agg(k, ',' order by k) from jsonb_object_keys(bar) k) = 'apologies,appealed,board,group,move,until', 'a bar''s keys: ' || bar::text);
  perform pg_temp.expect((select string_agg(x ->> 'state', ',' order by ord) from jsonb_array_elements(bar -> 'apologies') with ordinality e(x, ord)) = 'pending,accepted,rejected', 'the apologies, newest first, none returned: ' || bar::text);
  perform pg_temp.expect((bar -> 'apologies' -> 0 ->> 'next_at')::timestamptz = (bar -> 'apologies' -> 0 ->> 'at')::timestamptz + interval '24 hours', 'next_at: ' || bar::text);

  -- Every value is public: each punishment's own Act answers it, as any signed-in reader reads acts_public.
  perform tests.become(w);
  select count(*) into n from jsonb_array_elements(got -> 'bans') x join acts_public p on p.id = (x ->> 'ban')::uuid
  where p.kind = 'ban' and p.created_at = (x ->> 'at')::timestamptz and p.payload ->> 'days' = x ->> 'days' and p.payload ->> 'character' = m::text and (p.payload ->> 'until')::timestamptz = (x ->> 'until')::timestamptz;
  perform pg_temp.expect(n = 2, 'the bans from acts_public: ' || n);
  select count(*) into n from jsonb_array_elements(got -> 'bars') x join acts_public p on p.id = (x ->> 'move')::uuid
  where p.kind = 'move' and p.payload #>> '{params,group}' = x ->> 'group' and p.payload #>> '{params,board}' = x ->> 'board' and (p.payload ->> 'expires_at')::timestamptz is not distinct from (x ->> 'until')::timestamptz;
  perform pg_temp.expect(n = 2, 'the bars from acts_public: ' || n);
  perform tests.unbecome();

  -- Nobody else: a stranger, no caller, a missing character.
  perform pg_temp.expect(pg_temp.read(b, m) = empty and pg_temp.read(null, m) = empty and pg_temp.read(a, gen_random_uuid()) = empty and pg_temp.read(a, null) = empty, 'someone else''s punishments were told');
  perform pg_temp.expect(has_function_privilege('service_role', 'punishments_now(uuid)', 'execute') and has_function_privilege('authenticated', 'punishments_now(uuid)', 'execute')
    and not has_function_privilege('anon', 'punishments_now(uuid)', 'execute'), 'who may run punishments_now');

  -- The move, by the real calls. The next player reads the same text the one who earned it read; the former player reads nothing.
  perform pg_temp.as_(a);
  perform give_up(m);
  perform pg_temp.expect(pg_temp.read(a, m) = before, 'while it waits it is still the giver''s');
  perform pg_temp.as_(b);
  perform write_letter(m, 'beta', 'Please.');
  f := open_file_of(m);
  alter table adoption_files disable trigger user;
  update adoption_files set closes_at = now() - interval '1 minute' where id = f;
  alter table adoption_files enable trigger user;
  perform close_file(f, 'placed', (select l.id from adoption_letters l where l.file = f and l.account = b), 'x', 'pn-agency');
  perform pg_temp.expect((select owner from characters where id = m) = b, 'the character did not move');
  perform pg_temp.expect(pg_temp.read(b, m) = before, 'the next player reads something else: ' || pg_temp.read(b, m) || ' / ' || before);
  perform pg_temp.expect(pg_temp.read(a, m) = empty, 'the former player still reads: ' || pg_temp.read(a, m));

  -- The next player appeals the ban at the usual price, once.
  select balance into paid from wallets where account = b;
  ap := pg_temp.appeal(b, m, ban);
  perform pg_temp.expect(paid - (select balance from wallets where account = b) = 50, 'the price of the next player''s appeal');
  after := pg_temp.said(format('select open_appeal(%L, %L, ''Again.'')', m, ban));
  perform pg_temp.expect(after like '%already been appealed%', 'a second appeal: ' || coalesce(after, 'it was taken'));
  got := pg_temp.read(b, m)::jsonb;
  perform pg_temp.expect((got -> 'bans' -> 0 ->> 'appealed')::boolean and not (got -> 'bans' -> 1 ->> 'appealed')::boolean, 'an open appeal: ' || got::text);
  -- A failed one, refunded, leaves the ban appealable.
  perform refund_appeal(ap, 'failed');
  perform pg_temp.expect(pg_temp.read(b, m) = before, 'after a failed refund: ' || pg_temp.read(b, m));
  ap := pg_temp.appeal(b, m, ban);
  perform close_appeal(ap, 'reduced', 'So be it.');
  got := pg_temp.read(b, m)::jsonb;
  select x into bar from jsonb_array_elements(got -> 'bans') x where x ->> 'ban' = ban::text;
  perform pg_temp.expect((bar ->> 'appealed')::boolean and (bar ->> 'until')::timestamptz = ban_ends(ban) and (bar ->> 'until')::timestamptz < (select (payload ->> 'until')::timestamptz from acts where id = ban), 'a reduced ban: ' || got::text);
  -- A play's ban, appealed by the next player too.
  ap := pg_temp.appeal(b, m, play_ban_id);
  got := pg_temp.read(b, m)::jsonb;
  perform pg_temp.expect((select (x ->> 'appealed')::boolean from jsonb_array_elements(got -> 'bans') x where x ->> 'ban' = play_ban_id::text), 'the play''s ban appealed: ' || got::text);

  -- The bar: a ban stops an apology, so it is read on the other character. A's apology stands in the next player's way exactly as the read says, and theirs is taken once it is past.
  move := pg_temp.bar(q, now() + interval '30 days');
  perform pg_temp.expect(pg_temp.apology(a, q, move) is null, 'the first apology on Q');
  perform pg_temp.earlier();
  perform pg_temp.as_(a);
  perform give_up(q);
  perform pg_temp.as_(b);
  perform write_letter(q, 'beta', 'Please.');
  f := open_file_of(q);
  alter table adoption_files disable trigger user;
  update adoption_files set closes_at = now() - interval '1 minute' where id = f;
  alter table adoption_files enable trigger user;
  perform close_file(f, 'placed', (select l.id from adoption_letters l where l.file = f and l.account = b), 'x', 'pn-agency');
  got := pg_temp.read(b, q)::jsonb;
  perform pg_temp.expect(got -> 'bars' -> 0 -> 'apologies' -> 0 ->> 'state' = 'pending', 'the last player''s apology: ' || got::text);
  perform pg_temp.expect(pg_temp.apology(b, q, move) like '%still waiting%', 'a pending apology did not block the next player');
  perform rule_apology((select id from apologies where move_act = move and state = 'pending'), 'rejected', 'No.');
  update apologies set created_at = created_at - interval '2 days' where move_act = move;
  perform pg_temp.expect(pg_temp.apology(b, q, move) is null, 'the next player''s apology');
  ap := pg_temp.appeal(b, q, move);
  got := pg_temp.read(b, q)::jsonb;
  perform pg_temp.expect((got -> 'bars' -> 0 ->> 'appealed')::boolean and jsonb_array_length(got -> 'bars' -> 0 -> 'apologies') = 2, 'the bar after the next player''s apology and appeal: ' || got::text);
  after := pg_temp.said(format('select open_appeal(%L, %L, ''Again.'')', q, move));
  perform pg_temp.expect(after like '%already been appealed%', 'a second appeal of a bar: ' || coalesce(after, 'it was taken'));
end $$;
