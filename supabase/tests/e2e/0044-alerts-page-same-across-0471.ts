/**
 * alerts_page answers the same document after 0471 as before it (docs/plans/2026-12-03-cold-reads-plan.md, Task 8; supabase/migrations/0471_alerts_page_staged.sql). The migration writes the function again as a few
 * plpgsql steps instead of one statement, and "the same argument, the same JSON" is what it promises, so this file is its proof: on a database of its own, made here beside the scratch one tools/test-sql.mjs made, from the
 * migrations before 0471 and the test instance's fixtures, it writes the cold-read fixtures (docs/plans/2026-12-03-cold-reads-design.md, section 4; supabase/tests/e2e/cold-shapes.ts, the file the budget test makes them with)
 * and shapes of its own, and records alerts_page's answer for each.
 *
 * The fixtures: the plain reader, whose page holds no alert; a new account with no character; the other plain account; the full reader (cardEnded, cardOnYours, quote, followed and settlement alerts); the other full
 * account; and nine accounts of this file's own, each making a different set of steps run or not run (each says below what its page holds):
 *   the sink    every kind the alerts table takes (quote, cardOnYours, cardOnYours/drew, trapStruck, trapSprang, hint, ruling/warning, ruling/fallTaken, ruling/threadMoved, ruling/ban, cardEnded, framed, trophy, beltLost,
 *               beltBack, gift, conduct), two followed threads (one with a reading row, one with none), an update, and 36 older quotes, so that a second page holds the rest: every step runs, with the people the chain's third link shows
 *               and the lines alert_line_refs adds (acts, a staff person, a board, a thread);
 *   quotes      alerts that name an Act and nothing else: the chain runs, and no people, no openings and no line refs, with rows that exist and a gate that is false;
 *   follows     followed alerts and a hint: the openings and the reading run, and no chain;
 *   bare        a hint, a trophy and a conduct alert (no Act, no thread): every step after the page is gated off;
 *   ended       one cardEnded alert alone: the chain reaches a third link, so the people run, with no line refs;
 *   moved       one ruling/threadMoved alert alone: the line refs run and add a board and a thread, with no people of the chain's;
 *   drew, gift  one cardOnYours/drew alert alone, and one gift alert alone: each makes the line refs run by itself (the gate names the ruling, gift and drew rows one by one).
 * Each is read for a first page (`in_before` null), for a page cut in the middle of its rows, for a second page by an `in_before` before the first page's oldest row, and for an `in_before` far in the past and one after
 * every row. anon cannot call it, and its refusal is compared as the text it raises.
 *
 * Everything is read in one transaction: the answers before 0471, the migration, then the answers after, so the clock (`now()`, which several fields read) is the same on both sides and no field is left out. Lists
 * are compared as they stand, in the order the page gives them (the people are listed by name, and no two names here are alike, so the old query's order by name alone and the new one's by name and id agree). A fault names
 * the case and the keys that differ. The cases must also hold something in every part of the document but those named below, so that the comparison cannot pass over an empty part.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { databaseBefore, insideOne } from './psql-db.ts';
import { makeShapes } from './cold-shapes.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const psqlOn = (url: string, text: string) =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim();

/** The accounts the extra shapes made. */
interface Extras { sink: string; quotes: string; follows: string; bare: string; ended: string; moved: string; drew: string; gift: string }

function makeExtras(run: (text: string) => string): Extras {
  const tag = `${process.pid}-${Date.now()}`;
  const out = run(`
    do $x$
    declare
      xs uuid := tests.account('al-${tag}-sink'); xq uuid := tests.account('al-${tag}-quotes'); xf uuid := tests.account('al-${tag}-follows'); xr uuid := tests.account('al-${tag}-bare');
      xe uuid := tests.account('al-${tag}-ended'); xm uuid := tests.account('al-${tag}-moved'); xo uuid := tests.account('al-${tag}-other'); xd uuid := tests.account('al-${tag}-drew'); xg uuid := tests.account('al-${tag}-gift');
      s1 uuid := tests.character(xs, 'Al ${tag} Sink', 'alpha', now() - interval '60 days'); q1 uuid := tests.character(xq, 'Al ${tag} Quotes', 'alpha', now() - interval '60 days');
      f1 uuid := tests.character(xf, 'Al ${tag} Follows', 'alpha', now() - interval '60 days'); r1 uuid := tests.character(xr, 'Al ${tag} Bare', 'alpha', now() - interval '60 days');
      e1 uuid := tests.character(xe, 'Al ${tag} Ended', 'alpha', now() - interval '60 days'); m1 uuid := tests.character(xm, 'Al ${tag} Moved', 'alpha', now() - interval '60 days');
      o1 uuid := tests.character(xo, 'Al ${tag} Other', 'beta', now() - interval '60 days'); mod uuid;
      t uuid := tests.thread('Al ${tag} thread'); t2 uuid := tests.thread('Al ${tag} moved to'); t3 uuid := tests.thread('Al ${tag} followed one'); t4 uuid := tests.thread('Al ${tag} followed two');
      bd uuid; p1 uuid; p2 uuid; pq uuid; pe uuid; pm uuid; play uuid; play2 uuid; play3 uuid; wall uuid; draw uuid; drive uuid; gift uuid; ended uuid; ended2 uuid; warn uuid; fall uuid; moved uuid; ban uuid; i integer;
    begin
      insert into move_kinds (key, structural, shapes_board, lasting, offices, derived) values ('moveThread', false, false, true, '{boss}', '{}') on conflict (key) do nothing;
      insert into boards (slug, name) values ('al-${tag}', 'Al ${tag} board') returning id into bd;
      insert into characters (name, staff, staff_kind, debuted_at) values ('Al ${tag} Mod', 'al-${tag}', 'persona', now() - interval '60 days') returning id into mod;
      -- The sink's own post and another account's, and plays on them.
      p1 := tests.post(s1, t, 'Al mine', now() - interval '12 hours');
      p2 := tests.post(o1, t, 'Al theirs', now() - interval '11 hours');
      pq := tests.post(o1, t, 'Al quoted', now() - interval '11 hours' + interval '1 minute');
      play := tests.act(o1, 'card', t, '{"card": "splat"}', p1, now() - interval '9 hours');
      play2 := tests.act(o1, 'card', t, '{"card": "splat"}', p1, now() - interval '8 hours');
      play3 := tests.act(o1, 'card', t, '{"card": "splat"}', p1, now() - interval '7 hours');
      wall := tests.act(o1, 'card', t, '{"card": "splat"}', p1, now() - interval '6 hours');
      drive := tests.act(o1, 'card', t, '{"card": "splat"}', p1, now() - interval '5 hours');
      -- A draw and a gift are written by the game's own machinery, which needs a surface card and a drive card; here they are the Acts it leaves, written with the triggers off (the alerts they would write are written below).
      perform set_config('session_replication_role', 'replica', true);
      draw := tests.act(o1, 'draw', t, jsonb_build_object('groups', '[]'::jsonb, 'coats', repeat('0', 10000)), wall, now() - interval '6 hours' + interval '1 minute');
      gift := tests.act(o1, 'donation', t, '{"amount": 5, "overhead": 1, "arrives": 4}', drive, now() - interval '5 hours' + interval '1 minute');
      perform set_config('session_replication_role', 'origin', true);
      -- A card an admin ended: the card_end Act, the play it ends, the post it was on (a chain of three).
      pe := tests.act(o1, 'card', t, '{"card": "splat"}', p1, now() - interval '4 hours');
      perform set_config('kayfabb.card_end_writer', 'on', true);
      ended := tests.act(null::uuid, 'card_end', t, '{"why": "reversed", "by": "admin"}', pe, now() - interval '3 hours 50 minutes');
      perform set_config('kayfabb.card_end_writer', 'off', true);
      pm := tests.act(o1, 'card', t, '{"card": "splat"}', p2, now() - interval '4 hours');
      perform set_config('kayfabb.card_end_writer', 'on', true);
      ended2 := tests.act(null::uuid, 'card_end', t, '{"why": "reversed", "by": "admin"}', pm, now() - interval '3 hours 40 minutes');
      perform set_config('kayfabb.card_end_writer', 'off', true);
      -- What a ruling names: an infraction about a post, by a staff person (a warning) and one naming its taker (a fall), a move of a thread to a board, a ban.
      perform set_config('kayfabb.warn_writer', 'on', true);
      warn := tests.act(null::uuid, 'infraction', t, jsonb_build_object('character', s1, 'band', 'minor', 'points', 1, 'rule_number', null, 'board', bd, 'about_act', p1, 'visit_act', null, 'staff', 'al-${tag}', 'expires_at', (now() + interval '30 days')::text), null, now() - interval '3 hours');
      fall := tests.act(null::uuid, 'infraction', t, jsonb_build_object('character', o1, 'band', 'minor', 'points', 1, 'rule_number', null, 'board', bd, 'about_act', p2, 'visit_act', null, 'staff', 'al-${tag}', 'expires_at', (now() + interval '30 days')::text), null, now() - interval '2 hours 50 minutes');
      ban := tests.act(null::uuid, 'ban', t, jsonb_build_object('character', s1, 'days', 3, 'until', (now() + interval '3 days')::text, 'infraction_act', warn, 'season', 1), null, now() - interval '2 hours 30 minutes');
      perform set_config('kayfabb.warn_writer', 'off', true);
      perform set_config('kayfabb.staff_writer', 'on', true);
      moved := tests.act(mod, 'move', t, jsonb_build_object('kind', 'moveThread', 'params', jsonb_build_object('board', bd, 'thread', t2), 'demand', null, 'expires_at', null), null, now() - interval '2 hours 40 minutes');
      perform set_config('kayfabb.staff_writer', 'off', true);
      -- Followed threads: posts by another account, unread (one with a reading row, one with none).
      perform tests.post(o1, t3, 'Al followed one a', now() - interval '1 hour 30 minutes'); perform tests.post(o1, t3, 'Al followed one b', now() - interval '1 hour 20 minutes');
      perform tests.post(o1, t4, 'Al followed two a', now() - interval '1 hour 10 minutes');
      insert into thread_follows (account, thread, follow) values (xs, t3, true), (xs, t4, true), (xf, t3, true);
      insert into reading (account, thread, furthest_seq) values (xs, t3, 1), (xf, t3, 1);
      insert into account_preferences (account, alerts_seen_at) values (xs, now() - interval '3 hours'), (xf, now() - interval '1 day');
      -- The sink's page: one of each kind the table takes, newest 30 of them, and older quotes so that a second page holds the rest.
      insert into alerts (account, kind, sub, act, character, at) values
        (xs, 'quote', null, pq, o1, now() - interval '70 minutes'),
        (xs, 'cardOnYours', null, play, o1, now() - interval '72 minutes'),
        (xs, 'cardOnYours', 'drew', draw, o1, now() - interval '74 minutes'),
        (xs, 'trapStruck', null, play2, o1, now() - interval '76 minutes'),
        (xs, 'trapSprang', null, play3, o1, now() - interval '78 minutes'),
        (xs, 'hint', null, null, null, now() - interval '80 minutes'),
        (xs, 'ruling', 'warning', warn, s1, now() - interval '82 minutes'),
        (xs, 'ruling', 'fallTaken', fall, s1, now() - interval '84 minutes'),
        (xs, 'ruling', 'threadMoved', moved, s1, now() - interval '86 minutes'),
        (xs, 'ruling', 'ban', ban, s1, now() - interval '88 minutes'),
        (xs, 'cardEnded', null, ended, null, now() - interval '90 minutes'),
        (xs, 'framed', null, null, s1, now() - interval '92 minutes'),
        (xs, 'trophy', null, null, s1, now() - interval '94 minutes'),
        (xs, 'beltLost', null, null, s1, now() - interval '96 minutes'),
        (xs, 'beltBack', null, null, s1, now() - interval '98 minutes'),
        (xs, 'gift', null, gift, o1, now() - interval '100 minutes'),
        (xs, 'conduct', 'hide', null, null, now() - interval '102 minutes');
      for i in 1 .. 36 loop
        insert into alerts (account, kind, sub, act, character, at) values (xs, 'quote', null, p2, o1, now() - interval '1 day' - i * interval '1 minute');
      end loop;
      -- The other pages' accounts.
      insert into alerts (account, kind, sub, act, character, at) values (xq, 'quote', null, pq, o1, now() - interval '70 minutes'), (xq, 'cardOnYours', null, play, o1, now() - interval '72 minutes');
      insert into alerts (account, kind, sub, act, character, at) values (xf, 'hint', null, null, null, now() - interval '80 minutes');
      insert into alerts (account, kind, sub, act, character, at) values (xr, 'hint', null, null, null, now() - interval '80 minutes'), (xr, 'trophy', null, null, r1, now() - interval '94 minutes'), (xr, 'conduct', 'hide', null, null, now() - interval '102 minutes');
      insert into alerts (account, kind, sub, act, character, at) values (xe, 'cardEnded', null, ended2, null, now() - interval '90 minutes');
      insert into alerts (account, kind, sub, act, character, at) values (xd, 'cardOnYours', 'drew', draw, o1, now() - interval '74 minutes');
      insert into alerts (account, kind, sub, act, character, at) values (xg, 'gift', null, gift, o1, now() - interval '100 minutes');
      insert into alerts (account, kind, sub, act, character, at) values (xm, 'ruling', 'threadMoved', moved, m1, now() - interval '86 minutes');
      perform set_config('al.ids', jsonb_build_object('sink', xs, 'quotes', xq, 'follows', xf, 'bare', xr, 'ended', xe, 'moved', xm, 'drew', xd, 'gift', xg)::text, false);
    end $x$;
    analyze acts, alerts, reading, thread_follows;
    select current_setting('al.ids');`);
  return JSON.parse(out) as Extras;
}

interface Case { name: string; as: string | null; call: string; }

/** The keys of an alerts_page document, which the cases together must hold something in. */
const PARTS = ['alerts', 'seenAt', 'openedAt', 'acts', 'people', 'openings', 'reading', 'boards', 'threads'];

test('alerts_page answers the same document after 0471 as before it, for no alerts, the full page, and the shapes that gate each step', () => {
  const old = databaseBefore('0471', 'al');
  assert.equal(old.crossing, '0471_alerts_page_staged.sql', 'the migration this crosses is the one that stages alerts_page');
  const url = new URL(old.url).toString();
  const run = (text: string) => psqlOn(url, text);
  try {
    run(fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    const { plain, full } = makeShapes(run);
    const x = makeExtras(run);
    const cases: Case[] = [];
    // The pages: the first, one cut across the rows, a second page by an in_before earlier than the first page's oldest row, one in the far past, and one after every row.
    const pages: [string, string][] = [['first page', 'null'], ['cut at 100 minutes ago', "now() - interval '100 minutes'"], ['second page, before 1 day 12 minutes ago', "now() - interval '1 day 12 minutes'"],
      ['before 4 days ago', "now() - interval '4 days'"], ['before 100 years ago', "now() - interval '100 years'"], ['after every row', "now() + interval '1 day'"]];
    const who: [string, string | null][] = [['the plain reader (no alert)', plain.reader], ['the other plain account', plain.other], ['a new account with no character', plain.newcomer], ['the full reader', full.reader],
      ['the other full account', full.other], ['the sink', x.sink], ['quotes', x.quotes], ['follows', x.follows], ['bare', x.bare], ['ended', x.ended], ['moved', x.moved], ['drew', x.drew], ['gift', x.gift], ['anon', null]];
    for (const [w, id] of who) for (const [label, before] of pages) cases.push({ name: `${w}, ${label}`, as: id, call: `public.alerts_page(${before})` });

    // One transaction: every answer before, the migration, every answer after, and what differs. Twice: the first pass on a database with no update posted, where the accounts with no alert of their own have an empty page, and the second after
    // an update is posted (every page then holds its line, since an update is news to everyone), each pass rolled back so that both start from the database before 0471.
    const record = (phase: 'b' | 'a') => cases.map((c, i) => `
      do $c$ begin
        perform ${c.as === null ? 'tests.become_anon()' : `tests.become('${c.as}')`};
        begin
          perform set_config('al.${phase}${i}', coalesce((${c.call})::text, 'NULL'), true);
        exception when others then
          perform set_config('al.${phase}${i}', 'ERROR ' || sqlstate || ' ' || sqlerrm, true);
        end;
        perform tests.unbecome();
      end $c$;`).join('\n');
    // The comparison runs as a function over the case's number, since a setting's name is built from it.
    const compare = `
      create function pg_temp.al_doc(phase text, g integer) returns jsonb language plpgsql as $f$
      declare v text := current_setting('al.' || phase || g);
      begin
        if v like 'ERROR %' or v = 'NULL' then return to_jsonb(v); end if;
        return v::jsonb;
      end $f$;`;
    const pass = () => `
      begin;
      ${record('b')}
      ${insideOne(old.remaining)}
      ${record('a')}
      ${compare}
      select 'SAME|' || count(*) filter (where pg_temp.al_doc('b', g) = pg_temp.al_doc('a', g)) || '|' || count(*) from generate_series(0, ${cases.length - 1}) g;
      select 'DIFF|' || g || '|' || coalesce((select string_agg(k, ',' order by k) from (select k from jsonb_object_keys(case when jsonb_typeof(pg_temp.al_doc('b', g)) = 'object' then pg_temp.al_doc('b', g) else '{}' end) k
          union select k from jsonb_object_keys(case when jsonb_typeof(pg_temp.al_doc('a', g)) = 'object' then pg_temp.al_doc('a', g) else '{}' end) k) ks
          where pg_temp.al_doc('b', g) -> k is distinct from pg_temp.al_doc('a', g) -> k), 'the whole answer (' || left(current_setting('al.b' || g), 80) || ' / ' || left(current_setting('al.a' || g), 80) || ')')
        from generate_series(0, ${cases.length - 1}) g where pg_temp.al_doc('b', g) is distinct from pg_temp.al_doc('a', g);
      select 'HOLDS|' || g || '|' || coalesce((select string_agg(e.key, ',') from jsonb_each(pg_temp.al_doc('b', g)) e where e.value not in ('[]'::jsonb, '{}'::jsonb, 'null'::jsonb)), '')
        from generate_series(0, ${cases.length - 1}) g where current_setting('al.b' || g) not like 'ERROR %' and current_setting('al.b' || g) <> 'NULL';
      select 'KINDS|' || g || '|' || coalesce((select string_agg(distinct case when a ->> 'kind' = 'settlement' then 'settlement' else a ->> 'kind' || coalesce('/' || (a ->> 'sub'), '') end, ',') from jsonb_array_elements(pg_temp.al_doc('b', g) -> 'alerts') a), '')
        from generate_series(0, ${cases.length - 1}) g where current_setting('al.b' || g) not like 'ERROR %' and current_setting('al.b' || g) <> 'NULL';
      select 'ERRS|' || g || '|' || left(current_setting('al.b' || g), 100) from generate_series(0, ${cases.length - 1}) g where current_setting('al.b' || g) like 'ERROR %' or current_setting('al.b' || g) = 'NULL';
      select 'EMPTY|' || g from generate_series(0, ${cases.length - 1}) g where current_setting('al.b' || g) not like 'ERROR %' and pg_temp.al_doc('b', g) -> 'alerts' = '[]'::jsonb;
      rollback;`;
    const lines = run(pass()).split(/\r?\n/);
    // An update posted: news to everyone, so every account's page now holds its line.
    run(`do $n$ declare dev uuid; t uuid := (select id from threads where title like 'Al %' limit 1); begin
        insert into characters (name, staff, staff_kind, debuted_at) values ('Al Dev', 'al-dev', 'developer', now() - interval '60 days') returning id into dev;
        perform set_config('kayfabb.staff_writer', 'on', true); perform set_config('kayfabb.update_writer', 'on', true);
        insert into acts (character, kind, thread, payload, created_at) values (dev, 'update', t, jsonb_build_object('title', 'Al news', 'body', 'News.', 'changes', '[]'::jsonb), now() - interval '110 minutes');
      end $n$;`);
    lines.push(...run(pass()).split(/\r?\n/).map((l) => (l.startsWith('SAME|') || l.startsWith('DIFF|') ? l.replace('|', '2|') : l)));
    const diffs = lines.filter((l) => l.startsWith('DIFF|') || l.startsWith('DIFF2|')).map((l) => { const [tag, i, keys] = l.split('|'); return `${tag === 'DIFF2' ? '[after an update] ' : ''}${cases[Number(i)]!.name}: differs in ${keys}`; });
    const tallies = lines.filter((l) => l.startsWith('SAME|') || l.startsWith('SAME2|')).map((l) => l.split('|'));
    assert.deepEqual(diffs, [], `${diffs.length} answers differ after 0471:\n${diffs.join('\n')}`);
    assert.deepEqual(tallies.map((t) => t[1]), [String(cases.length), String(cases.length)], 'every case compared, in both passes');
    // The cases hold something in every part, so an empty part is never what was compared (no part is excused: the sink fills every one).
    const held = new Set<string>();
    for (const l of lines.filter((l) => l.startsWith('HOLDS|'))) for (const k of (l.split('|')[2] ?? '').split(',')) if (k) held.add(k);
    const empty = PARTS.filter((k) => !held.has(k));
    assert.deepEqual(empty, [], `no case holds anything in: ${empty.join(', ')}`);
    // And every kind the alerts table takes is on a page that was compared, besides the news (seasonNews) that the season's own machinery writes.
    const kinds = new Set<string>();
    for (const l of lines.filter((l) => l.startsWith('KINDS|'))) for (const k of (l.split('|')[2] ?? '').split(',')) if (k) kinds.add(k);
    const wanted = ['quote', 'cardOnYours', 'cardOnYours/drew', 'trapStruck', 'trapSprang', 'hint', 'ruling/warning', 'ruling/fallTaken', 'ruling/threadMoved', 'ruling/ban', 'cardEnded', 'framed', 'trophy', 'beltLost', 'beltBack', 'gift', 'conduct/hide', 'followed', 'settlement', 'update'];
    assert.deepEqual(wanted.filter((k) => !kinds.has(k)), [], `no compared page holds an alert of kind: ${wanted.filter((k) => !kinds.has(k)).join(', ')}`);
    // A page with no alert at all was compared (the first pass, for the accounts that hold none, on their first page).
    const emptyPages = lines.filter((l) => l.startsWith('EMPTY|')).map((l) => cases[Number(l.split('|')[1])]!.name);
    assert.ok(emptyPages.some((n) => n.startsWith('the plain reader (no alert), first page')), `a page with no alert is among those compared: ${emptyPages.slice(0, 3).join('; ')}`);
    // Each answer that is an error is anon's, so an error is not what was compared by accident.
    const errs = [...new Set(lines.filter((l) => l.startsWith('ERRS|')).map((l) => cases[Number(l.split('|')[1])]!.name))];
    const expected = cases.filter((c) => c.as === null).map((c) => c.name);
    assert.deepEqual(errs, expected, 'the only answers that are errors are anon\'s');
    console.log(`alerts_page: ${cases.length} cases, twice (without and with an update posted), equal across 0471; parts held: ${[...held].sort().join(', ')}; kinds: ${[...kinds].sort().join(', ')}`);
  } finally {
    old.drop();
  }
});
