/**
 * 0518_who_answers.sql changes nothing for a player whose masks never moved (docs/plans/2026-12-21-the-pound-plan.md, Task 4). On a database of its own, built from the migrations before 0518, one world is written
 * with masks that never move. Then, in one transaction (so `now()` is the same on both sides), one script calls every function the migration replaces, on the same data, records what each step answered or refused
 * and what it left (alerts, pokes, wallet and card ledger rows), and is rolled back; the migration is applied and the script runs again. The test holds:
 *   - every step is the same, ids and times made during the script aside;
 *   - every function in CHANGED was called during the second run, so a function no step reaches fails;
 *   - the new view my_effects_saved answers each account what my_posts_played_on answered it for saved rows;
 *   - in the catalog, only the listed functions differ, each with the same grants and settings. Two differ by design and are said here: act_self_characters now returns (character, at), and the type
 *     spring_facts loses setter_owner.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { databaseBefore } from './psql-db.ts';

const root = path.resolve(import.meta.dirname, '../../..');
/** psql's own words are thrown: a script it stops reading part way otherwise fails as a broken pipe. */
const psqlOn = (url: string, text: string) => {
  const ran = spawnSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (ran.status !== 0) throw new Error(`psql: ${ran.stderr.trim()}`);
  return ran.stdout.trim();
};

/** The functions 0518 replaces, and the new ones they call. A trigger function is called by the write it hangs on. */
const REPLACED = ['write_alert', 'conduct_author', 'conduct_decisions_well_formed', 'totals_withheld', 'spring_facts', 'spring_traps', 'fire_hint', 'close_appeal', 'refund_appeal', 'close_report', 'refund_report',
  'refund_card_write', 'decide', 'land_rows', 'reverse_card', 'open_report', 'intercept', 'take_back', 'acts_self', 'ban_lifts_self', 'warn_reliefs_self', 'log_page'];
const NEW = ['holder_at', 'play_payer', 'write_alert_to'];
const CHANGED = [...REPLACED, ...NEW, 'act_self_characters'];

/** The world, on the old schema. No mask here ever moves. */
const SEED = `
  create temp table wo_who (name text primary key, id uuid not null);
  create temp table k (name text primary key, id uuid not null);
  do $x$
  declare seed jsonb;
  begin
  seed := jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24,
      'warnBar', jsonb_build_object('size', 10, 'bands', jsonb_build_object('minor', 2, 'moderate', 4, 'severe', 7), 'decay', jsonb_build_object('unit', 'day', 'count', 14), 'banDays', jsonb_build_array(1, 3, 7)),
      'modBots', jsonb_build_object('allowanceMost', 3, 'ruleDaysMost', 7, 'visitHours', jsonb_build_object('least', 3, 'most', 5), 'patrolsPerDay', 6, 'patrolSample', 5, 'patrolPool', 20,
        'reportPrice', 25, 'reportsPerDay', 3, 'judgmentsPerDay', 200, 'filingLinesPerDay', 60, 'appealPrice', 50, 'tailHours', 24,
        'cap', jsonb_build_object('punishments', 50, 'days', 7), 'filingCron', '*/5 * * * *', 'filingGraceMinutes', 10, 'quizQuestionsPerDay', 60, 'quizWriteMinutes', 15, 'concessionsPerDay', 60, 'concessionWriteMinutes', 15),
      'systemLines', jsonb_build_object('moveLanded', jsonb_build_array('It is done: {move}.'), 'ruleSet', jsonb_build_array('On {board}: {rule}.'),
        'visitArrived', jsonb_build_array('{mod} is looking at this post under {rule}.'), 'visitFiled', jsonb_build_array('{mod} filed this post under {rule}.'),
        'appealUpheld', jsonb_build_array('{mod} turns {appellant} down.'), 'reportDismissed', jsonb_build_array('{mod} dismisses {reporter} with a sigh.')),
      'systemMoveWords', jsonb_build_object('setRule', 'a rule')),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'wo-boss',
      'staff', jsonb_build_array(
        jsonb_build_object('key', 'wo-boss', 'name', 'Wo Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb),
        jsonb_build_object('key', 'wo-m1', 'name', 'Wo Mod', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb,
          'visitHours', jsonb_build_object('least', 3, 'most', 5), 'challenge', jsonb_build_object('kind', 'quiz', 'questions', 2),
          'quiz', jsonb_build_array(
            jsonb_build_object('question', 'Which is the oldest?', 'choices', jsonb_build_array('Moss', 'Stone', 'Dust'), 'answer', 'Stone'),
            jsonb_build_object('question', 'Which is the loudest?', 'choices', jsonb_build_array('Drum', 'Mouse'), 'answer', 'Drum')))),
      'firstStaff', jsonb_build_array('wo-m1'),
      'moves', jsonb_build_array(jsonb_build_object('key', 'setRule', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod'))),
      'demands', jsonb_build_array(jsonb_build_object('key', 'postsOnBoard')),
      'predicates', jsonb_build_array(jsonb_build_object('key', 'noAllCaps', 'param', 'none', 'least', null, 'most', null, 'plain', 'no all-caps posts'))));
  perform seed_instance(seed);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('wo-veil', 'Wo Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'totals', 1);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack) values ('wo-plain', 'Wo Plain', 'salty', 'common', 'cast', '{post}', null, 9);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect, wraps) values ('wo-box', 'Wo Present', 'sweet', 'uncommon', 'cast', '{post}', null, 1, true, true);
  insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts) values ('wo-snare', 'Wo Snare', 'salty', 'uncommon', 'set', '{"trigger": {"on": "cast"}}', '{post}', null);
  end $x$;
  create function pg_temp.id(n text) returns uuid language sql security definer as $f$ select id from k where name = n union all select id from wo_who where name = n $f$;
  do $x$
  declare
    a uuid; b uuid; c uuid; adm uuid; t uuid := tests.thread('Same');
    m uuid; own uuid; bm uuid; host uuid; other uuid; p uuid; v uuid; bank jsonb; i integer; q uuid; veil uuid; spring uuid; lock_set uuid;
  begin
    insert into wo_who (name, id) values ('a', tests.account('same-a')), ('b', tests.account('same-b')), ('c', tests.account('same-c')), ('adm', tests.account('same-adm'));
    select id into a from wo_who where name = 'a'; select id into b from wo_who where name = 'b'; select id into c from wo_who where name = 'c'; select id into adm from wo_who where name = 'adm';
    insert into wallets (account, balance) select id, 500 from wo_who on conflict (account) do update set balance = 500;
    insert into admins (account) values (adm);
    m := tests.character(a, 'Same M', 'alpha', now() - interval '10 days'); own := tests.character(a, 'Same Own', 'alpha', now() - interval '10 days');
    bm := tests.character(b, 'Same B', 'alpha', now() - interval '10 days'); host := tests.character(c, 'Same Host', 'alpha', now() - interval '10 days');
    other := tests.character(c, 'Same Other', 'alpha', now() - interval '10 days');
    insert into k values ('t', t), ('m', m), ('own', own), ('bm', bm), ('host', host), ('other', other);
    foreach p in array array[m, own, host, bm] loop
      for i in 1 .. 12 loop
        insert into k values ((case p when m then 'm' when own then 'own' when host then 'host' else 'bm' end) || i, tests.post(p, t, 'post ' || i, now() - interval '2 hours' + i * interval '1 minute'));
      end loop;
    end loop;
    insert into card_ledger (account, card, kind, price) select a, x, 'bought', 0 from unnest(array['wo-veil', 'wo-veil', 'wo-veil', 'wo-plain', 'wo-plain', 'wo-plain', 'wo-plain', 'wo-plain', 'wo-plain', 'wo-box']) x;
    insert into card_ledger (account, card, kind, price) values (c, 'wo-plain', 'bought', 0), (b, 'wo-plain', 'bought', 0);
    -- A totals veil on a post, for the reads of it.
    veil := tests.act(host, 'card', t, '{"card": "wo-veil", "message": "", "config": {}, "layer": 1}', pg_temp.id('m1'));
    insert into post_veils (play, post, veil, author, ends_at) values (veil, pg_temp.id('m1'), 'totals', m, now() + interval '1 day');
    -- A written card whose write failed, to be refunded.
    q := tests.act(m, 'card', t, '{"card": "wo-plain", "message": "", "config": {}, "layer": 1}', pg_temp.id('host1'));
    insert into card_ledger (account, card, kind, act, price) values (a, 'wo-plain', 'played', q, 0);
    insert into card_writes (play, post, version) values (q, pg_temp.id('host1'), pg_temp.id('host1'));
    insert into k values ('written', q);
    -- A lockout A's mask set and sprang on C's, for reverse_card.
    lock_set := tests.act(m, 'set', t, '{}', pg_temp.id('m2'), now() - interval '1 hour');
    insert into face_down (play, account, card, post, thread, round, ends_at) values (lock_set, a, 'wo-snare', pg_temp.id('m2'), t, 1, now() + interval '3 days');
    spring := tests.act(m, 'spring', t, jsonb_build_object('set', lock_set::text, 'card', 'wo-snare', 'trigger', 'cast', 'did', 'lockedOut', 'locks', other::text, 'until', (now() + interval '1 day')::text), pg_temp.id('m2'));
    insert into k values ('lockSpring', spring);
    -- A lockout B's mask sprang on A's mask M, for the pokes; and a back of A's that ended.
    lock_set := tests.act(bm, 'set', t, '{}', pg_temp.id('bm2'), now() - interval '2 hours');
    insert into face_down (play, account, card, post, thread, round, ends_at) values (lock_set, b, 'wo-snare', pg_temp.id('bm2'), t, 1, now() + interval '1 day');
    spring := tests.act(bm, 'spring', t, jsonb_build_object('set', lock_set::text, 'card', 'wo-snare', 'trigger', 'cast', 'did', 'lockedOut', 'locks', tests.character(a, 'Same Shut', 'alpha', now() - interval '10 days')::text, 'until', (now() + interval '1 day')::text), pg_temp.id('bm2'), now() - interval '1 hour');
    insert into k values ('pokeSpring', spring);
    lock_set := tests.act(m, 'set', t, '{}', pg_temp.id('m3'), now() - interval '3 days');
    insert into face_down (play, account, card, post, thread, round, ends_at) values (lock_set, a, 'wo-plain', pg_temp.id('m3'), t, 2, now() - interval '1 day');
    insert into k values ('ended', lock_set);
    -- A visit with a bank quiz.
    v := (start_visit(pg_temp.id('host3'), 'wo-m1', jsonb_build_object('rule_number', 1, 'board', (select x.board from threads x where x.id = t), 'band', 'minor', 'cause', 'rule', 'about_act', pg_temp.id('host3'), 'rule', 'Rule 1')) ->> 'visit')::uuid;
    bank := bank_quiz_for(v);
    perform write_visit_quiz(v, 'bank', bank ->> 'question', bank -> 'choices', bank ->> 'answer');
    insert into k values ('visit', v);
    perform set_config('same.wrong', (select x from jsonb_array_elements_text(bank -> 'choices') x where x is distinct from bank ->> 'answer' limit 1), true);
    delete from alerts where true; delete from broadcasts_due where true;
  end $x$;`;

/** One script, run on both sides. Each step records what it answered or refused, and what it left. */
const SCRIPT = `
  create function pg_temp.say(expr text, who uuid default null) returns text language plpgsql as $f$
  declare got text;
  begin
    if who is not null then perform tests.become(who); end if;
    begin
      execute 'select (' || expr || ')::text' into got;
    exception when others then
      got := 'ERROR ' || sqlstate || ' ' || sqlerrm;
    end;
    if who is not null then perform tests.unbecome(); end if;
    return got;
  end $f$;
  create temp table obs (n serial, step text, said text, rows jsonb);
  create function pg_temp.saw(step text, said text default null) returns void language plpgsql security definer as $f$
  begin
    insert into obs (step, said, rows) values (step, said, jsonb_build_object(
      'alerts', (select coalesce(jsonb_agg(to_jsonb(x) - 'id' - 'at'), '[]') from alerts x),
      'broadcasts', (select coalesce(jsonb_agg(jsonb_build_array(x.topic, x.event, x.payload - 'id' - 'at')), '[]') from broadcasts_due x),
      'wallets', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from wallets x where x.account in (select id from wo_who)),
      'walletEvents', (select coalesce(jsonb_agg(to_jsonb(x) - 'id' - 'at'), '[]') from wallet_events x),
      'cardLedger', (select coalesce(jsonb_agg(to_jsonb(x) - 'id' - 'at'), '[]') from card_ledger x),
      'veils', (select coalesce(jsonb_agg(jsonb_build_array(x.post, x.veil, x.author, x.caster_account)), '[]') from post_veils x),
      'decisions', (select coalesce(jsonb_agg(jsonb_build_array(x.version_act, x.outcome, x.author_account)), '[]') from conduct_decisions x),
      'acts', (select count(*) from acts)));
    delete from alerts where true; delete from broadcasts_due where true;
  end $f$;
  do $x$
  declare
    a uuid := pg_temp.id('a'); b uuid := pg_temp.id('b'); c uuid := pg_temp.id('c'); adm uuid := pg_temp.id('adm'); t uuid := pg_temp.id('t');
    m uuid := pg_temp.id('m'); own uuid := pg_temp.id('own'); bm uuid := pg_temp.id('bm'); host uuid := pg_temp.id('host'); other uuid := pg_temp.id('other');
    wrong text := current_setting('same.wrong'); said text; who uuid; x uuid; sets uuid[] := '{}'; reps uuid[] := '{}'; plays uuid[] := '{}'; got jsonb; inf uuid; ban uuid; ap uuid; i integer; spring uuid;
  begin
    -- The reads of who wrote a version and who is withheld a total.
    perform pg_temp.saw('conduct_author', pg_temp.say(format('jsonb_build_array(conduct_author(%L), conduct_author(%L), conduct_author(gen_random_uuid()))', pg_temp.id('m1'), pg_temp.id('host1'))));
    insert into conduct_decisions (version_act, admin, outcome) values (pg_temp.id('m4'), adm, 'none');
    perform pg_temp.saw('conduct decision');
    foreach who in array array[a, b, c] loop
      perform pg_temp.saw('totals_withheld', pg_temp.say(format('totals_withheld(%L, %L)', pg_temp.id('m1'), who)));
    end loop;
    -- Sets, and the quotes that spring them: by another player, and by the setter's own other mask.
    for i in 5 .. 7 loop
      sets := sets || (set_card(a, 'wo-veil', m, pg_temp.id('m' || i), '{}', 0) ->> 'id')::uuid;
    end loop;
    perform pg_temp.saw('set');
    foreach who in array array[c, a] loop
      perform tests.become(who);
      got := post(t, case who when a then own else host end, 'quoting it', pg_temp.id(case who when a then 'm6' else 'm5' end));
      perform tests.unbecome();
      spring := (got -> 'sprung' ->> 'id')::uuid;
      if spring is null then raise exception 'no spring'; end if;
      plays := plays || (got -> 'sprung' -> 'struck' ->> 'id')::uuid || spring;
      perform pg_temp.saw('spring');
    end loop;
    -- take_back: through a mask that is not the setter's, by a stranger, an ended back, and the real one.
    perform pg_temp.saw('take_back wrong mask', pg_temp.say(format('take_back(%L, %L, %L) is not null', a, own, sets[3])));
    perform pg_temp.saw('take_back stranger', pg_temp.say(format('take_back(%L, %L, %L) is not null', c, host, sets[3])));
    perform pg_temp.saw('take_back ended', pg_temp.say(format('take_back(%L, %L, %L) is not null', a, m, pg_temp.id('ended'))));
    perform pg_temp.saw('take_back', pg_temp.say(format('take_back(%L, %L, %L) is not null', a, m, sets[3])));
    -- A hint, twice.
    perform pg_temp.saw('hint', pg_temp.say(format('fire_hint(%L, %L)', pg_temp.id('m8'), 'divisive')));
    perform pg_temp.saw('hint again', pg_temp.say(format('fire_hint(%L, %L)', pg_temp.id('m8'), 'divisive')));
    -- Plays, a veil among them, a present opened, and a written card refunded.
    plays := plays || (play_card(a, 'wo-plain', m, pg_temp.id('host4'), '{}', 0, '') ->> 'id')::uuid;
    plays := plays || (play_card(a, 'wo-plain', m, pg_temp.id('own1'), '{}', 0, '') ->> 'id')::uuid;
    plays := plays || (play_card(c, 'wo-plain', host, pg_temp.id('m9'), '{}', 0, '') ->> 'id')::uuid;
    perform pg_temp.saw('plays');
    x := (play_card(a, 'wo-box', m, pg_temp.id('host5'), '{}', 0, '', 'post', null, null, null, null, '{}', null, 'wo-veil', '{}', 0) ->> 'id')::uuid;
    perform open_gift(c, x);
    perform pg_temp.saw('present');
    perform pg_temp.saw('write refund', pg_temp.say(format('(refund_card_write(%L) ->> %L)', pg_temp.id('written'), 'refunded')));
    -- A save of an effect, by the post's own player, and its reads.
    perform save_effect_state(a, m, plays[cardinality(plays)], '{"n": 1}');
    perform pg_temp.saw('save');
    -- An admin ends each: the sprung cards and their springs, the plays, and the lockout.
    foreach x in array plays || pg_temp.id('lockSpring') loop
      perform pg_temp.saw('reverse_card', pg_temp.say(format('reverse_card(%L) is not null', x), adm));
    end loop;
    -- Appeals: upheld, overturned and refunded, each asked twice.
    foreach said in array array['upheld', 'overturned', 'refunded'] loop
      got := infract(m, 'moderate', pg_temp.id('m' || (10 + array_position(array['upheld', 'overturned', 'refunded'], said) - 1)), 'wo-m1');
      inf := (got ->> 'infraction')::uuid;
      perform pg_temp.saw('infraction');
      perform tests.become(a);
      ap := (open_appeal(m, inf, 'No.') ->> 'appeal')::uuid;
      perform tests.unbecome();
      perform pg_temp.saw('appeal');
      if said = 'refunded' then
        perform pg_temp.saw('refund_appeal', pg_temp.say(format('refund_appeal(%L, %L) is not null', ap, 'failed')));
        perform pg_temp.saw('refund_appeal again', pg_temp.say(format('refund_appeal(%L, %L) is not null', ap, 'failed')));
      else
        perform pg_temp.saw('close_appeal ' || said, pg_temp.say(format('close_appeal(%L, %L, null, %L) is not null', ap, said, 'wo-m1')));
        perform pg_temp.saw('close_appeal again', pg_temp.say(format('close_appeal(%L, %L, null, %L) is not null', ap, said, 'wo-m1')));
      end if;
    end loop;
    -- Reports: three, the fourth refused; one judged and one refunded, each twice.
    for i in 6 .. 9 loop
      perform tests.become(a);
      begin
        reps := reps || (open_report(m, pg_temp.id('host' || i), 'Why.') ->> 'report')::uuid;
        said := 'opened';
      exception when others then
        said := 'ERROR ' || sqlerrm;
      end;
      perform tests.unbecome();
      perform pg_temp.saw('open_report', said);
    end loop;
    for i in 1 .. 2 loop
      perform pg_temp.saw('close_report', pg_temp.say(format('close_report(%L, %L, null, null, %L) is not null', reps[1], 'dismissed', 'wo-m1')));
      perform pg_temp.saw('refund_report', pg_temp.say(format('refund_report(%L) is not null', reps[2])));
    end loop;
    perform pg_temp.saw('decide', pg_temp.say(format('decide(null, %L, %L) is not null', pg_temp.id('m4'), 'hide'), adm));
    -- The quiz: a first try, a second mask of the same player, the same mask again, another player.
    perform pg_temp.saw('intercept', pg_temp.say(format('intercept(%L, %L, %L) is not null', m, pg_temp.id('visit'), wrong), a));
    perform pg_temp.saw('intercept second mask', pg_temp.say(format('intercept(%L, %L, %L) is not null', own, pg_temp.id('visit'), wrong), a));
    perform pg_temp.saw('intercept same mask', pg_temp.say(format('intercept(%L, %L, %L) is not null', m, pg_temp.id('visit'), wrong), a));
    perform pg_temp.saw('intercept other player', pg_temp.say(format('intercept(%L, %L, %L) is not null', bm, pg_temp.id('visit'), wrong), b));
    -- The pokes: an ended lockout, a lifted ban, a relief, the end of the lift, and a new ban.
    perform set_config('kayfabb.card_end_writer', 'on', true);
    insert into acts (character, kind, thread, target_act_id, payload) values (null, 'card_end', t, pg_temp.id('pokeSpring'), '{"why": "reversed", "by": "admin"}');
    perform set_config('kayfabb.card_end_writer', '', true);
    perform pg_temp.saw('ended lockout');
    perform set_config('kayfabb.warn_writer', 'on', true);
    inf := tests.act(null, 'infraction', t, jsonb_build_object('character', own, 'band', 'minor', 'points', 2, 'rule_number', null, 'board', gen_random_uuid(), 'about_act', pg_temp.id('own2'), 'visit_act', null, 'staff', 'wo-m1', 'expires_at', now() + interval '1 day'), null, now() - interval '1 hour');
    ban := tests.act(null, 'ban', t, jsonb_build_object('character', own, 'days', 1, 'until', now() + interval '1 day', 'season', 1, 'infraction_act', inf), null, now() - interval '1 hour');
    perform set_config('kayfabb.warn_writer', '', true);
    perform pg_temp.saw('ban');
    x := tests.act(host, 'card', t, '{"card": "wo-plain", "message": "", "config": {}, "layer": 1}', pg_temp.id('host10'));
    perform pg_temp.saw('lifting card');
    insert into ban_lifts (play, ban) values (x, ban);
    perform pg_temp.saw('ban lift');
    insert into warn_reliefs (play, infraction, points) values (x, inf, 1);
    perform pg_temp.saw('relief');
    perform set_config('kayfabb.card_end_writer', 'on', true);
    insert into acts (character, kind, thread, target_act_id, payload) values (null, 'card_end', t, x, '{"why": "reversed", "by": "admin"}');
    perform set_config('kayfabb.card_end_writer', '', true);
    perform pg_temp.saw('end of the lift');
    -- The log of each account.
    foreach who in array array[a, b, c, adm] loop
      perform pg_temp.saw('log_page', pg_temp.say('log_page(null)', who));
    end loop;
  end $x$;`;

/** Every function, view, policy, trigger and grant of the public schema, keyed by what it is, valued by its whole definition (as e2e/0046 does). */
const CATALOG = `
  select jsonb_object_agg(k, v) from (
    select 'function ' || p.oid::regprocedure::text k, concat_ws(' | ', case when p.prokind in ('f', 'p') then pg_get_functiondef(p.oid) end, coalesce(p.proacl::text, 'default')) v
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
    union all
    select 'relation ' || c.relname, concat_ws(' | ', c.relkind::text, c.relacl::text, c.reloptions::text, c.relrowsecurity::text, case when c.relkind in ('v', 'm') then pg_get_viewdef(c.oid) end,
        (select string_agg(a.attname || '=' || a.attacl::text, ',' order by a.attname) from pg_attribute a where a.attrelid = c.oid and a.attacl is not null))
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'S', 'p')
    union all
    select 'policy ' || tablename || '.' || policyname, concat_ws(' | ', permissive, roles::text, cmd, qual, with_check) from pg_policies where schemaname = 'public'
    union all
    select 'trigger ' || c.relname || '.' || t.tgname, pg_get_triggerdef(t.oid) || ' | ' || t.tgenabled::text from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and not t.tgisinternal
  ) x`;

/** What of a replaced view, function or policy must not change: everything about it but its body. */
const SHAPE = `
  select jsonb_object_agg(k, v) from (
    select 'function ' || p.oid::regprocedure::text k, jsonb_build_array(pg_get_function_arguments(p.oid), pg_get_function_result(p.oid), p.proacl::text, p.proconfig::text, p.provolatile, p.prosecdef, p.proisstrict,
        p.proleakproof, p.proparallel, p.procost, p.prorows, p.prolang, p.proowner) v
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
    union all
    select 'relation ' || c.relname, jsonb_build_array(c.relacl::text, c.reloptions::text, c.relowner,
        (select jsonb_agg(jsonb_build_array(a.attname, format_type(a.atttypid, a.atttypmod), a.attacl::text) order by a.attnum) from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped))
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'v'
    union all
    select 'policy ' || tablename || '.' || policyname, jsonb_build_array(permissive, roles::text, cmd, with_check) from pg_policies where schemaname = 'public'
  ) x`;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const TIME = /\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d(:?\d\d)?)?/g;

/** A value with every id the script itself made, and every time, replaced, and every list in the order of its own text: what both sides must agree on. */
function plain(value: unknown, known: Set<string>): unknown {
  if (typeof value === 'string') {
    // A function's answer arrives as text, and a document in it is compared as one.
    if (/^[[{]/.test(value)) {
      try { return plain(JSON.parse(value), known); } catch { /* not a document */ }
    }
    return value.replace(UUID, (id) => (known.has(id) ? id : 'new')).replace(TIME, 'time');
  }
  if (Array.isArray(value)) return value.map((v) => plain(v, known)).map((v) => [JSON.stringify(v), v] as const).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)).map(([, v]) => v);
  if (value && typeof value === 'object') {
    // Ids made by the script differ between the runs, and so do the numbers a sequence gives.
    return Object.fromEntries(Object.entries(value).sort(([x], [y]) => (x < y ? -1 : 1)).map(([key, v]) => [key.replace(UUID, (id) => (known.has(id) ? id : 'new')), key === 'seq' || key === 'id' && typeof v === 'number' ? 'n' : plain(v, known)]));
  }
  return value;
}

interface Step { step: string; said: string | null; rows: unknown }
interface Side { steps: Step[]; saves: unknown; calls: Record<string, number>; catalog: Record<string, string>; shape: Record<string, unknown[]>; setFacts: string }

test('0518 changes no answer, alert, poke, row or refusal of a player whose masks never moved', () => {
  const old = databaseBefore('0518', 'who');
  assert.equal(old.crossing, '0518_who_answers.sql');
  const run = (text: string) => psqlOn(old.url, text);
  try {
    run(fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    // What a side says, as one line: the script's steps, the saved effects each account reads (from the old view and filter before the migration, from the new view after), and the catalog.
    const side = (name: string, saves: string) => `
      savepoint side;
      set local track_functions = 'all';
      ${SCRIPT}
      create temp table saved_by (who text, got jsonb);
      do $r$
      declare who text; got jsonb;
      begin
        foreach who in array array['a', 'b', 'c', 'adm'] loop
          perform tests.become(pg_temp.id(who));
          execute $q$select coalesce(jsonb_agg(to_jsonb(r)), '[]') from (${saves}) r$q$ into got;
          perform tests.unbecome();
          insert into saved_by values (who, got);
        end loop;
      end $r$;
      select '${name} ' || jsonb_build_object(
        'steps', (select jsonb_agg(jsonb_build_object('step', step, 'said', said, 'rows', rows) order by n) from obs),
        'saves', (select jsonb_object_agg(who, got) from saved_by),
        'calls', (select jsonb_object_agg(funcname, calls) from pg_stat_xact_user_functions where schemaname = 'public'),
        'catalog', (${CATALOG}), 'shape', (${SHAPE}),
        'setFacts', (select string_agg(attname, ',' order by attnum) from pg_attribute where attrelid = 'spring_facts'::regclass and attnum > 0 and not attisdropped))::text;
      rollback to savepoint side;`;
    const out = run(`
      begin;
      ${SEED}
      select 'known ' || jsonb_agg(id)::text from (select id from accounts union select id from characters union select id from acts union select id from threads union select id from boards) x;
      ${side('before', 'select play, post, saved_at from my_posts_played_on where saved_at is not null')}
      ${old.remaining[0]!}
      ${side('after', 'select play, post, saved_at from my_effects_saved')}
      rollback;`);
    const line = (name: string) => {
      const found = out.split('\n').find((l) => l.startsWith(`${name} `));
      assert.ok(found, `no ${name} line`);
      return JSON.parse(found.slice(name.length + 1)) as unknown;
    };
    const known = new Set(line('known') as string[]);
    const before = line('before') as Side;
    const after = line('after') as Side;

    assert.equal(after.steps.length, before.steps.length);
    const differ = before.steps.flatMap((s, i) => {
      try {
        assert.deepStrictEqual(plain(after.steps[i], known), plain(s, known));
        return [];
      } catch {
        return [`step ${i} ${s.step}:\n    before ${JSON.stringify(plain(s, known)).slice(0, 1500)}\n    after  ${JSON.stringify(plain(after.steps[i], known)).slice(0, 1500)}`];
      }
    });
    assert.deepEqual(differ, [], `${differ.length} steps differ after 0518:\n${differ.join('\n')}`);
    // No step compares two failures of the script's own making: the refusals are these.
    const refusals = before.steps.filter((s) => s.said?.startsWith('ERROR ')).map((s) => s.step);
    assert.deepEqual(refusals, ['take_back wrong mask', 'take_back stranger', 'take_back ended', 'reverse_card', 'reverse_card', 'open_report', 'intercept second mask', 'intercept same mask'], JSON.stringify(before.steps.filter((s) => s.said?.startsWith('ERROR ')).map((s) => `${s.step}: ${s.said}`)));

    const uncalled = CHANGED.filter((f) => !after.calls?.[f]);
    assert.deepEqual(uncalled, [], `no step calls: ${uncalled.join(', ')}`);
    assert.deepStrictEqual(plain(after.saves, known), plain(before.saves, known), 'the saved effects each account reads');
    assert.ok(Object.values(before.saves as Record<string, unknown[]>).some((rows) => rows.length > 0), 'someone reads a saved effect');

    const names = (keys: string[]) => keys.map((k) => k.replace(/\(.*/, '')).sort();
    const added = Object.keys(after.catalog).filter((k) => !(k in before.catalog));
    assert.deepEqual(Object.keys(before.catalog).filter((k) => !(k in after.catalog)), [], 'nothing was removed');
    assert.deepEqual(names(added), [...NEW.map((f) => `function ${f}`), 'relation my_effects_saved'].sort(), 'what is new');
    const differing = Object.keys(before.catalog).filter((k) => k in after.catalog && after.catalog[k] !== before.catalog[k]);
    assert.deepEqual(names(differing), [...REPLACED, 'act_self_characters'].map((f) => `function ${f}`).sort(), 'only these functions changed');
    // Arguments, result, grants, settings, volatility, security and the rest of each function's shape.
    const reshaped = differing.filter((k) => !k.startsWith('function act_self_characters(') && JSON.stringify(after.shape[k]) !== JSON.stringify(before.shape[k]));
    assert.deepEqual(reshaped, [], 'a replaced function lost its grants or settings');
    const self = differing.find((k) => k.startsWith('function act_self_characters('))!;
    assert.equal(after.shape[self]![1], 'TABLE("character" uuid, at timestamp with time zone)');
    assert.deepEqual([after.shape[self]![2], after.shape[self]![3]], [before.shape[self]![2], before.shape[self]![3]], 'act_self_characters keeps its grants and settings');
    assert.equal(before.setFacts.replace(',setter_owner', ''), after.setFacts);
    assert.notEqual(before.setFacts, after.setFacts);
  } finally {
    old.drop();
  }
});
