/**
 * 0690_log_page_newest.sql's nine views over `landed` answer the same rows as the views they replace (docs/plans/2026-12-27-log-page-reads-plan.md, Task 2, "The same lines as today"). On a database of its own, built from the
 * migrations before 0690, the test instance's fixtures, the cold-read shapes (cold-shapes.ts), e2e/0047's rows (own-seed.ts) and a generated history are written: a few hundred Acts, by a seeded generator, over accounts and characters that
 * change hands several times, with plays on posts, characters, threads and boards, plays on one's own other character's post, veiled post authors and casters, traps (one with a gift card), lockouts, admin ends, effect saves, card
 * texts, duels scored after a hand change, named classes, poll closes and thread moves. Then, in one transaction (so `now()` is the same on both sides), each of the nine views, log_page(null), a past log_page, my_alerts() and boot()
 * are taken whole for every account, the migration is applied, and they are taken again. Held:
 *   - every answer is the same, compared as documents (a view's rows in any order, a row twice still twice);
 *   - the history is there: each kind, side and reach of row answered, and the lines of a character that changed hands on each side of the change;
 *   - only the nine views changed, keeping columns, grants and options; the only new functions are the new read's (log_page's second signature, log_keys, log_reached).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { databaseBefore } from './psql-db.ts';
import { makeShapes } from './cold-shapes.ts';
import { OWN_SEED } from './own-seed.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const psqlOn = (url: string, text: string) =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 128 * 1024 * 1024 }).trim();

const VIEWS = ['my_posts_played_on', 'my_effects_saved', 'my_posts_written_on', 'my_cards_ended', 'my_caught', 'my_duels', 'my_scored_as', 'my_poll_closes', 'my_threads_moved'];

/**
 * The generated history. Accounts gen-ann to gen-dee hold three characters each; the characters change hands, and every Act is dated somewhere among the changes. A seed makes it the same every run.
 * A played row of a caught card is written for the account that held the caster at the play, which is what play_card does (the views' header names it).
 */
const HISTORY = `
  create schema gen;
  create table gen.moved ("character" uuid, from_account uuid, to_account uuid, at timestamptz);
  create function gen.holder(c uuid, at timestamptz) returns uuid language sql as $$ select owner from character_owners where "character" = c and from_at <= at order by from_at desc limit 1 $$;
  create function gen.pick(a uuid[]) returns uuid language sql volatile as $$ select a[1 + floor(random() * cardinality(a))::int] $$;
  create function gen.ended(play uuid, th uuid, at timestamptz) returns void language plpgsql as $$
  begin
    perform set_config('kayfabb.card_end_writer', 'on', true);
    perform tests.act(null::uuid, 'card_end', th, '{"why": "reversed", "by": "admin"}', play, at);
    perform set_config('kayfabb.card_end_writer', '', true);
  end $$;
  do $g$
  declare
    accounts_ uuid[] := '{}'; chars uuid[] := '{}'; threads_ uuid[] := '{}'; posts uuid[] := '{}'; veiled uuid[] := '{}';
    t0 timestamptz := now() - interval '40 days'; span constant interval := interval '39 days';
    adm uuid; mod uuid; bd uuid; th uuid; p uuid; k uuid; c uuid; d uuid; e uuid; s uuid; poll uuid; ver uuid; who uuid; sid bigint; at_ timestamptz; applied timestamptz;
    i int; n int; r float; cast_amount int; target_amount int; cast_ban uuid; target_ban uuid;
  begin
    perform setseed(0.4190);
    -- Characters change hands among four accounts, so the roster cap is raised out of the way.
    update settings set value = '24' where key = 'charactersPerPlayer';
    foreach s in array array[tests.account('gen-ann'), tests.account('gen-bea'), tests.account('gen-cat'), tests.account('gen-dee')] loop
      accounts_ := accounts_ || s;
      for n in 1..3 loop
        c := tests.character(s, 'Gen ' || cardinality(chars), 'alpha', now() - interval '90 days');
        chars := chars || c;
      end loop;
    end loop;
    adm := tests.account('gen-admin');
    insert into admins (account) values (adm);
    insert into boards (slug, name) values ('gen-to', 'Gen To') returning id into bd;
    insert into characters (name, staff, staff_kind, debuted_at) values ('Gen Mod', 'gen-mod', 'persona', now() - interval '90 days') returning id into mod;
    insert into move_kinds (key, structural) values ('moveThread', false) on conflict do nothing;
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('genveil', 'Gen Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('genduel', 'Gen Duel', 'salty', 'legendary', 'cast', '{character}', interval '1 day', '{"banDays": 3, "restDays": 7}');
    foreach c in array chars loop
      th := tests.thread('Gen thread ' || cardinality(threads_));
      threads_ := threads_ || th;
      posts := posts || tests.post(c, th, 'Opens.', t0);
    end loop;
    -- The hand changes: thirty, in time order, so a character goes and comes back.
    for i in 1..30 loop
      c := gen.pick(chars);
      at_ := t0 + span * i / 31.0;
      select gen.holder(c, at_) into who;
      s := gen.pick(array_remove(accounts_, who));
      perform move_mask(c, s, posts[1], at_);
      insert into gen.moved values (c, who, s, at_);
    end loop;
    for i in 1..60 loop
      c := gen.pick(chars);
      posts := posts || tests.post(c, gen.pick(threads_), 'Post ' || i, t0 + span * random());
    end loop;
    -- Author veils: a card by another on a post, live for a day more.
    for i in 1..10 loop
      p := gen.pick(posts);
      continue when p = any (veiled);
      select "character", thread, created_at into c, th, at_ from acts where id = p;
      k := tests.act(gen.pick(array_remove(chars, c)), 'card', th, jsonb_build_object('card', 'genveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1), p, at_);
      insert into post_veils (play, post, veil, author, ends_at) values (k, p, 'author', c, now() + interval '1 day');
      veiled := veiled || p;
    end loop;
    -- A veiled caster: an author plays on their own veiled post before the mask moves, and an admin ends it after, so the new holder reads an end by a caster acts_public does not name.
    for c, at_ in select distinct on (m."character") m."character", m.at from gen.moved m order by m."character", m.at loop
      th := tests.thread('Gen veiled ' || at_);
      p := tests.post(c, th, 'Veiled.', at_ - interval '3 hours');
      k := tests.act(gen.pick(array_remove(chars, c)), 'card', th, jsonb_build_object('card', 'genveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1), p, at_ - interval '2 hours');
      insert into post_veils (play, post, veil, author, ends_at) values (k, p, 'author', c, now() + interval '1 day');
      k := tests.act(c, 'card', th, '{"card": "sweetie"}', p, at_ - interval '1 hour');
      perform gen.ended(k, th, at_ + interval '1 hour');
    end loop;

    for i in 1..700 loop
      r := random();
      c := gen.pick(chars);
      at_ := t0 + span * random();
      if r < 0.34 then
        p := case when random() < 0.25 and cardinality(veiled) > 0 then gen.pick(veiled) else gen.pick(posts) end;
        -- Sometimes the caster's own other character's post.
        if random() < 0.15 then
          select a.id into p from acts a where a.id = any (posts) and a."character" <> c and gen.holder(a."character", at_) = gen.holder(c, at_) order by random() limit 1;
          p := coalesce(p, posts[1]);
        end if;
        select thread into th from acts where id = p;
        k := tests.act(c, 'card', th, '{"card": "sweetie"}', p, at_);
        if random() < 0.5 then
          insert into card_texts (play, version, text, created_at) values (k, p, 'Words.', at_ + interval '1 minute');
        end if;
        if random() < 0.3 then
          ver := tests.act((select "character" from acts where id = p), 'edit', th, '{"body": "Edited."}', p, at_ + interval '2 minutes');
          insert into card_texts (play, version, failed, created_at) values (k, ver, 'no', at_ + interval '3 minutes');
          if random() < 0.6 then insert into card_write_refunds (play, amount) values (k, 1); end if;
          if random() < 0.3 then
            ver := tests.act((select "character" from acts where id = p), 'edit', th, '{"body": "Again."}', p, at_ + interval '4 minutes');
            insert into card_texts (play, version, text, created_at) values (k, ver, 'Later words.', at_ + interval '5 minutes');
          end if;
        end if;
        if random() < 0.45 then
          insert into effect_state (play, state, saved_by, saved_at) values (k, '{}', c, at_ + interval '10 minutes' + random() * interval '6 days');
          if random() < 0.3 then update effect_state set saved_at = saved_at + random() * interval '3 days' where play = k; end if;
        end if;
        if random() < 0.35 then perform gen.ended(k, th, at_ + random() * interval '6 days'); end if;
      elsif r < 0.54 then
        d := gen.pick(array_remove(chars, c));
        p := gen.pick(posts);
        select thread into th from acts where id = p;
        n := floor(random() * 3)::int;
        e := case n when 0 then d when 1 then gen.pick(threads_) else (select board from threads where id = th) end;
        k := tests.act(c, 'card', th, jsonb_build_object('card', 'sweetie', 'message', '', 'config', '{}'::jsonb, 'reach', (array['character', 'thread', 'board'])[n + 1],
          'targetName', case when random() < 0.7 then 'Named ' || i end, 'starts', at_, 'ends', at_ + interval '1 day'), case when n < 2 then p end, at_);
        insert into play_reach (play, reach, "character", thread, board, ends_at, started_at)
          values (k, (array['character', 'thread', 'board'])[n + 1], case n when 0 then e end, case n when 1 then e end, case n when 2 then e end, at_ + interval '1 day', at_);
        if random() < 0.6 then perform gen.ended(k, th, at_ + random() * interval '6 days'); end if;
      elsif r < 0.66 then
        -- A trap: a back set and sprung on a card another played; the played row is the caster's holder's, and a gift card makes two.
        -- A back is set on a post of its setter's own.
        select a.id, a.thread into p, th from acts a where a.id = any (posts) and a."character" = c order by random() limit 1;
        s := tests.act(c, 'set', th, '{}', p, at_);
        d := gen.pick(array_remove(chars, c));
        perform tests.act(c, 'spring', th, jsonb_build_object('card', 'blot', 'trigger', 'cast', 'outcome', '{}'::jsonb, 'set', s), p, at_ + interval '1 minute');
        k := tests.act(d, 'card', th, jsonb_build_object('card', 'splat', 'caught', s), p, at_ + interval '1 minute');
        who := gen.holder(d, at_ + interval '1 minute');
        insert into card_ledger (account, card, kind, act, price, at) values (who, 'splat', 'played', k, 7, at_ + interval '1 minute');
        if random() < 0.3 then insert into card_ledger (account, card, kind, act, price, at) values (who, 'sweetie', 'played', k, 0, at_ + interval '1 minute'); end if;
      elsif r < 0.76 then
        select a.id, a.thread into p, th from acts a where a.id = any (posts) and a."character" = c order by random() limit 1;
        s := tests.act(c, 'set', th, '{}', p, at_);
        k := tests.act(c, 'spring', th, jsonb_build_object('card', 'coldback', 'trigger', 'cast', 'did', 'lockedOut', 'set', s, 'locks', gen.pick(chars)::text, 'until', (at_ + interval '1 day')::text), p, at_ + random() * interval '4 days');
        if random() < 0.8 then perform gen.ended(k, th, at_ + interval '4 days' + random() * interval '4 days'); end if;
      elsif r < 0.86 then
        p := gen.pick(posts);
        select thread, "character" into th, c from acts where id = p;
        poll := tests.act(c, 'poll', th, jsonb_build_object('question', 'Q' || i, 'options', '["a", "b"]'::jsonb, 'pick', 1, 'secret', random() < 0.3, 'closes_at', '2099-01-01T00:00:00Z'), p, at_);
        if random() < 0.8 then perform tests.act(null::uuid, 'poll_close', th, '{"by": "admin"}', poll, at_ + random() * interval '4 days');
        else perform tests.act(c, 'poll_close', th, '{"by": "author"}', poll, at_ + interval '1 hour'); end if;
      elsif r < 0.93 then
        th := tests.thread('Gen moved ' || i);
        perform tests.post(c, th, 'Opens.', at_);
        perform set_config('kayfabb.staff_writer', 'on', true);
        perform tests.act(mod, 'move', th, jsonb_build_object('kind', 'moveThread', 'params', jsonb_build_object('board', bd, 'thread', th), 'demand', null, 'expires_at', null), null, at_ + random() * interval '4 days');
        perform set_config('kayfabb.staff_writer', '', true);
      else
        posts := posts || tests.post(c, gen.pick(threads_), 'More ' || i, at_);
      end if;
    end loop;

    -- Settlements, each scored after some hand changes: a named class for some players' plays, and duels.
    for i in 1..9 loop
      at_ := now() - interval '700 days' + i * interval '2 days';
      applied := t0 + span * i / 10.0 + interval '1 hour';
      insert into settlements (starts_at, ends_at, season, applied_at) values (at_, at_ + interval '1 day', (select min(id) from seasons), applied) returning id into sid;
      foreach c in array chars loop
        select a.id into k from acts a where a."character" = c and a.kind = 'card' and random() < 0.5 order by random() limit 1;
        if k is not null and random() < 0.6 then insert into scored_as (settlement, character, class_key, play) values (sid, c, 'alpha', k); end if;
      end loop;
      for n in 1..3 loop
        c := gen.pick(chars);
        d := gen.pick(array_remove(chars, c));
        p := gen.pick(posts);
        select thread into th from acts where id = p;
        k := tests.act(c, 'card', th, jsonb_build_object('card', 'genduel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', d, 'targetName', 'x', 'starts', applied - interval '3 days', 'ends', applied - interval '2 days'), p, applied - interval '3 days');
        insert into duel_sides (play, "character", opens, closes) values (k, c, applied - interval '3 days', applied - interval '2 days'), (k, d, applied - interval '3 days', applied - interval '2 days');
        cast_amount := floor(random() * 3)::int * 100;
        target_amount := floor(random() * 3)::int * 100;
        cast_ban := null; target_ban := null;
        perform set_config('kayfabb.warn_writer', 'on', true);
        if cast_amount <= target_amount then cast_ban := tests.act(null::uuid, 'ban', th, jsonb_build_object('character', c, 'days', 3, 'until', (applied + interval '3 days')::text, 'season', 1, 'play_act', k,
          'duel', jsonb_build_object('card', 'genduel', 'caster', c, 'target', d, 'caster_amount', cast_amount, 'target_amount', target_amount)), null, applied); end if;
        if target_amount <= cast_amount then target_ban := tests.act(null::uuid, 'ban', th, jsonb_build_object('character', d, 'days', 3, 'until', (applied + interval '3 days')::text, 'season', 1, 'play_act', k,
          'duel', jsonb_build_object('card', 'genduel', 'caster', c, 'target', d, 'caster_amount', cast_amount, 'target_amount', target_amount)), null, applied); end if;
        perform set_config('kayfabb.warn_writer', '', true);
        insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, caster_ban, target_ban) values (sid, k, c, d, cast_amount, target_amount, cast_ban, target_ban);
      end loop;
    end loop;
  end $g$;`;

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

/** Everything of a view but its body: its grants, options, owner and columns. */
const SHAPE = `
  select jsonb_object_agg('relation ' || c.relname, jsonb_build_array(c.relacl::text, c.reloptions::text, c.relowner,
      (select jsonb_agg(jsonb_build_array(a.attname, format_type(a.atttypid, a.atttypmod), a.attacl::text) order by a.attnum) from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped)))
    from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'v'`;

const rows = (from: string) => `(select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text), '[]') from ${from} r)`;
const READS: Record<string, string> = {
  ...Object.fromEntries(VIEWS.map((v) => [v, rows(v)])),
  log_page: `log_page(null)`,
  'log_page, past': `log_page(now() - interval '12 days')`,
  my_alerts: rows('my_alerts()'),
  boot: `to_jsonb(boot())`,
};

type Row = Record<string, unknown>;
interface Taken {
  answers: Record<'before' | 'after', Record<string, Record<string, unknown>>>;
  catalog: Record<'before' | 'after', Record<string, string>>;
  shape: Record<'before' | 'after', Record<string, unknown>>;
  history: { drift: number; moved: { character: string; from_account: string; to_account: string; at: string }[]; anonymous: string; emails: Record<string, string>; lockouts: string[]; lines: number };
}

test('0690 changes no answer of the nine views, and nothing but them', () => {
  const old = databaseBefore('0690', 'logviews');
  assert.equal(old.crossing, '0690_log_page_newest.sql');
  const run = (text: string) => psqlOn(old.url, text);
  try {
    run(fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    makeShapes(run);
    run(OWN_SEED);
    run(HISTORY);

    const record = (phase: 'before' | 'after') => `
      do $r$
      declare who uuid; k text; q text; got jsonb;
      begin
        for who in select id from accounts loop
          for k, q in select key, value from jsonb_each_text(current_setting('own.reads')::jsonb) loop
            perform tests.become(who);
            execute 'select ' || q into got;
            perform tests.unbecome();
            insert into pg_temp.own_answers values ('${phase}', (select u.email from auth.users u where u.id = who), k, got);
          end loop;
        end loop;
      end $r$;
      insert into pg_temp.own_catalog values ('${phase}', (${CATALOG}), (${SHAPE}));`;

    const out = run(`
      begin;
      create temp table own_answers (phase text, who text, read text, got jsonb);
      create temp table own_catalog (phase text, catalog jsonb, shape jsonb);
      select set_config('own.reads', $reads$${JSON.stringify(READS)}$reads$, true) \\g /dev/null
      ${record('before')}
      ${old.remaining[0]!}
      ${record('after')}
      select jsonb_build_object(
        'answers', (select jsonb_object_agg(phase, w) from (select phase, jsonb_object_agg(who, r) w from (select phase, who, jsonb_object_agg(read, got) r from pg_temp.own_answers group by phase, who) a group by phase) b),
        'catalog', (select jsonb_object_agg(phase, catalog) from pg_temp.own_catalog),
        'shape', (select jsonb_object_agg(phase, shape) from pg_temp.own_catalog),
        'history', jsonb_build_object('drift', (select count(*) from landed_drift()), 'moved', (select jsonb_agg(to_jsonb(m)) from gen.moved m),
          'anonymous', (select name from characters where staff_kind = 'anonymous'), 'emails', (select jsonb_object_agg(id, email) from auth.users), 'lockouts', (select jsonb_agg(id) from acts where kind = 'spring' and payload ->> 'did' = 'lockedOut'),
          'lines', (select count(*) from landed)))::text;
      rollback;`);
    const taken = JSON.parse(out.split('\n').pop()!) as Taken;
    const { before, after } = taken.answers;
    const who = Object.keys(before).sort();
    assert.equal(taken.history.drift, 0, 'landed drifts from the history');

    const differ = who.flatMap((w) => Object.keys(READS).flatMap((k) => {
      try {
        assert.deepStrictEqual(after[w]![k], before[w]![k]);
        return [];
      } catch {
        const lost = Array.isArray(before[w]![k]) ? (before[w]![k] as Row[]).map((r) => JSON.stringify(r)) : [];
        const got = Array.isArray(after[w]![k]) ? (after[w]![k] as Row[]).map((r) => JSON.stringify(r)) : [];
        return [`${w} ${k}: before ${lost.length} rows, after ${got.length}; only before ${lost.filter((r) => !got.includes(r)).slice(0, 2).join(' ').slice(0, 500)}; only after ${got.filter((r) => !lost.includes(r)).slice(0, 2).join(' ').slice(0, 500)}`];
      }
    }));
    assert.deepEqual(differ, [], `${differ.length} answers differ after 0690:\n${differ.slice(0, 12).join('\n')}`);

    // The history is there: every kind of row answered, many times over, so that a generator that stops writing one fails.
    const all = (view: string) => who.flatMap((w) => (before[w]![view] as Row[]).map((r) => ({ who: w, ...r }) as Row));
    const ended = all('my_cards_ended');
    const played = all('my_posts_played_on');
    const written = all('my_posts_written_on');
    const lockouts = new Set(taken.history.lockouts);
    const counts: [string, number, number][] = [
      ...VIEWS.map((v): [string, number, number] => [v, all(v).length, 5]),
      ...['post', 'character', 'thread'].map((reach): [string, number, number] => [`played on, ${reach}`, played.filter((r) => r.reach === reach).length, 5]),
      ...[['cast', 'post'], ['cast', 'character'], ['cast', 'thread'], ['cast', 'board'], ['onMine', 'post'], ['onMine', 'character'], ['onMine', 'thread']]
        .map(([side, reach]): [string, number, number] => [`ended, ${side} ${reach}`, ended.filter((r) => r.side === side && r.reach === reach && !lockouts.has(r.play as string)).length, 3]),
      ['ended, a lockout, cast', ended.filter((r) => r.side === 'cast' && lockouts.has(r.play as string)).length, 3],
      ['ended, a lockout, onMine', ended.filter((r) => r.side === 'onMine' && lockouts.has(r.play as string)).length, 3],
      ['written, failed', written.filter((r) => r.failed === true).length, 3],
      ['written, over', written.filter((r) => r.over === true).length, 3],
      ['written, not the opening', written.filter((r) => r.opening === false).length, 3],
      ['caught twice (a gift card)', all('my_caught').length - new Set(all('my_caught').map((r) => `${r.who as string} ${r.play as string}`)).size, 3],
      ['an end by a veiled caster', ended.filter((r) => r.side === 'onMine' && r.caster_name === taken.history.anonymous).length, 1],
      ['an end on a veiled author', ended.filter((r) => r.post_author_name === taken.history.anonymous).length, 1],
    ];
    const thin = counts.filter(([, n, least]) => n < least).map(([name, n, least]) => `${name}: ${n}, wants ${least}`);
    assert.deepEqual(thin, [], `the history answered too little:\n${thin.join('\n')}`);

    // A character that changed hands: its lines from before the change are its old holder's and from after are its new one's, and each has some.
    const time: Record<string, string> = { my_posts_played_on: 'at', my_cards_ended: 'at', my_duels: 'ends_at', my_scored_as: 'ends_at', my_poll_closes: 'created_at', my_threads_moved: 'at' };
    const email = (id: string) => taken.history.emails[id]!;
    const mine = (m: { character: string }, w: string) => Object.keys(time).flatMap((v) => (before[w]![v] as Row[]).filter((r) => (r.character ?? r.target_character) === m.character));
    const crossed = taken.history.moved.filter((m) => mine(m, email(m.from_account)).length > 0 && mine(m, email(m.to_account)).length > 0);
    assert.ok(crossed.length >= 5, `only ${crossed.length} hand changes have lines on both sides`);

    const c = taken.catalog;
    assert.deepEqual(Object.keys(c.before).filter((k) => !(k in c.after)), [], 'nothing was removed');
    const added = Object.keys(c.after).filter((k) => !(k in c.before));
    assert.deepEqual(added.filter((k) => !/^function (log_page\(timestamp with time zone,integer\)|log_keys\(|log_reached\()/.test(k)), [], 'only the new read is added');
    const changed = VIEWS.map((v) => `relation ${v}`).sort();
    assert.deepEqual(Object.keys(c.before).filter((k) => k in c.after && c.after[k] !== c.before[k]).sort(), changed, 'only the nine views changed');
    for (const k of changed) assert.deepEqual(taken.shape.after[k], taken.shape.before[k], `${k} lost its columns, grants or options`);

    console.log(`0690: ${who.length} accounts, ${Object.keys(READS).length} reads each, equal across the migration; ${taken.history.lines} lines in landed, ${crossed.length} hand changes with lines on both sides; ${counts.map(([name, n]) => `${name} ${n}`).join(', ')}`);
  } finally {
    old.drop();
  }
});
