/**
 * log_page answers the same document after 0468 as before it (docs/plans/2026-12-03-cold-reads-plan.md, Task 4; supabase/migrations/0468_log_page_staged.sql). The migration writes the function again as a few plpgsql
 * steps instead of one statement of about 35 CTEs, and "the same argument, the same JSON" is what it promises, so this file is its proof: on a database of its own, made here beside the scratch one tools/test-sql.mjs
 * made, from the migrations before 0468 and the test instance's fixtures, it writes the cold-read fixtures (docs/plans/2026-12-03-cold-reads-design.md, section 4; supabase/tests/e2e/cold-shapes.ts, the file the budget test
 * makes them with) and a shape of its own for the parts of the page they leave empty, and records log_page's answer for each.
 *
 * The fixtures: the plain reader, whose log is empty; a new account with no character; the other plain account; the full reader, whose log holds wallet, card, settlement, play, ballot and group-move rows; the other
 * full account; and an account of this file's own whose page names a character, a thread and a board through the cards on its posts, holds a save (an effect state), a gift box and a changed ballot. Each is read for a first
 * page (`in_before` null), for a page cut in the middle of its rows, for a second page by an `in_before` before the first page's oldest row, and for an `in_before` far in the past. anon cannot call it, and its refusal is
 * compared as the text it raises.
 *
 * Everything is read in one transaction: the answers before 0468, the migration, then the answers after, so the clock (`now()`, which several fields read) is the same on both sides and no field is left out. Lists
 * are compared as they stand, in the order the page gives them. A fault names the case and the keys that differ. The cases must also hold something in every part of the document but those named below, so that the
 * comparison cannot pass over an empty part.
 *
 * The migrations applied stop before 0805_log_page_one.sql, which drops the function 0468 wrote. The read by pages that took its name is held by 0690's tests and e2e/0056.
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

/** The accounts the extra shape made. */
interface Extras { reader: string; other: string; ghost: string }

/**
 * A reader whose page holds what the plain and the full fixture leave empty: cards reaching a thread, a board and a character (the reader's own plays, and one played on the reader's post) (so the page names a thread, a board and a person);
 * a saved effect state on one of them; a gift box on a card row that names an Act; and a ballot changed once (a poll of the other account's, two ballots of the reader's).
 */
function makeExtras(run: (text: string) => string): Extras {
  const tag = `${process.pid}-${Date.now()}`;
  const out = run(`
    do $x$
    declare
      xa uuid := tests.account('lp-${tag}-a'); xb uuid := tests.account('lp-${tag}-b');
      a1 uuid := tests.character(xa, 'Lp ${tag} One', 'alpha', now() - interval '60 days'); b1 uuid := tests.character(xb, 'Lp ${tag} Two', 'beta', now() - interval '60 days');
      t uuid := tests.thread('Lp ${tag} thread'); t2 uuid := tests.thread('Lp ${tag} other thread'); bd uuid; p1 uuid; p2 uuid; pl1 uuid; pl2 uuid; pl3 uuid; pl4 uuid; mine uuid; poll uuid;
    begin
      insert into boards (slug, name) values ('lp-${tag}', 'Lp ${tag}') returning id into bd;
      p1 := tests.post(a1, t, 'Lp mine one', now() - interval '5 hours');
      p2 := tests.post(b1, t, 'Lp theirs', now() - interval '5 hours' + interval '1 minute');
      pl1 := tests.act(a1, 'card', t, jsonb_build_object('card', 'splat', 'reach', 'thread', 'thread', t2), p2, now() - interval '4 hours');
      pl4 := tests.act(b1, 'card', t, '{"card": "splat"}', p1, now() - interval '4 hours 10 minutes');
      pl2 := tests.act(a1, 'card', t, jsonb_build_object('card', 'splat', 'reach', 'board', 'board', bd), null, now() - interval '3 hours 50 minutes');
      pl3 := tests.act(b1, 'card', t, jsonb_build_object('card', 'splat', 'reach', 'character', 'character', b1), p1, now() - interval '3 hours 40 minutes');
      insert into effect_state (play, state, saved_by, saved_at) values (pl4, '{"x": 1}', a1, now() - interval '3 hours');
      mine := tests.act(a1, 'card', t, '{"card": "sweetie"}', p2, now() - interval '2 hours');
      insert into card_ledger (account, card, kind, act, price, at) values (xa, 'sweetie', 'bought', null, 5, now() - interval '2 hours 10 minutes'), (xa, 'sweetie', 'played', mine, 5, now() - interval '2 hours'), (xa, 'splat', 'played', pl2, 5, now() - interval '3 hours 50 minutes'), (xa, 'splat', 'played', pl1, 5, now() - interval '4 hours');
      insert into gift_box (box, account, card, paid) values (mine, xa, 'sweetie', 0);
      poll := tests.act(b1, 'poll', t, jsonb_build_object('question', 'Best?', 'options', '["One", "Two"]'::jsonb, 'pick', 1, 'secret', false, 'closes_at', now() + interval '2 days'), p2, now() - interval '1 hour 30 minutes');
      perform tests.act(a1, 'ballot', t, jsonb_build_object('picks', jsonb_build_array(0)), poll, now() - interval '1 hour');
      perform tests.act(a1, 'ballot', t, jsonb_build_object('picks', jsonb_build_array(1)), poll, now() - interval '50 minutes');
      -- A Turn announced at the class's own time: a class history row, and the tally that names the character (turns_announced), so the page names the tally's Act and its thread.
      insert into class_history (character, class_key, started_at) values (a1, 'beta', now() - interval '6 hours');
      perform tests.act(null::uuid, 'tally', t, jsonb_build_object('turns', jsonb_build_array(jsonb_build_object('character', a1, 'was', 'alpha'))), null, now() - interval '6 hours');
      -- An account whose cards reach a thread, a board and a character that are not there: each later step runs and finds no row, and answers [] as before.
      declare xc uuid := tests.account('lp-${tag}-c'); c1 uuid := tests.character(xc, 'Lp ${tag} Ghost', 'alpha', now() - interval '60 days'); g1 uuid; g2 uuid; g3 uuid;
      begin
        g1 := tests.act(c1, 'card', t, jsonb_build_object('card', 'splat', 'reach', 'thread', 'thread', gen_random_uuid()), p1, now() - interval '5 hours');
        g2 := tests.act(c1, 'card', t, jsonb_build_object('card', 'splat', 'reach', 'board', 'board', gen_random_uuid()), null, now() - interval '5 hours' + interval '1 minute');
        g3 := tests.act(c1, 'card', t, jsonb_build_object('card', 'splat', 'reach', 'character', 'character', gen_random_uuid()), p1, now() - interval '5 hours' + interval '2 minutes');
        insert into card_ledger (account, card, kind, act, price, at) values (xc, 'splat', 'played', g1, 5, now() - interval '5 hours'), (xc, 'splat', 'played', g2, 5, now() - interval '5 hours' + interval '1 minute'),
          (xc, 'splat', 'played', g3, 5, now() - interval '5 hours' + interval '2 minutes');
        perform set_config('lp.ids', jsonb_build_object('reader', xa, 'other', xb, 'ghost', xc)::text, false);
      end;
    end $x$;
    analyze acts, card_ledger, effect_state, gift_box;
    select current_setting('lp.ids');`);
  return JSON.parse(out) as Extras;
}

interface Case { name: string; as: string | null; call: string; }

/** The keys of a log_page document, which the cases together must hold something in. */
const PARTS = ['sources', 'shares', 'scoredAs', 'acts', 'states', 'people', 'threads', 'boards', 'standings', 'gives', 'turns', 'season'];
/** The parts no shape here fills: an Aura scored as another class's, which need the settlement's own machinery. */
const KNOWN_EMPTY = new Set(['scoredAs']);

test('log_page answers the same document after 0468 as before it, for an empty log, the full log, and the shapes they lack', () => {
  const old = databaseBefore('0468', 'lp');
  assert.equal(old.crossing, '0468_log_page_staged.sql', 'the migration this crosses is the one that stages log_page');
  const url = new URL(old.url).toString();
  const run = (text: string) => psqlOn(url, text);
  try {
    run(fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    const { plain, full } = makeShapes(run);
    const x = makeExtras(run);
    const cases: Case[] = [];
    // The pages: the first, one cut across the rows, a second page by an in_before earlier than the first page's oldest row, one in the far past, and one after every row.
    const pages: [string, string][] = [['first page', 'null'], ['cut at 2 hours ago', "now() - interval '2 hours'"], ['second page, before 3 hours ago', "now() - interval '3 hours'"], ['before 4 days ago', "now() - interval '4 days'"],
      ['before 100 years ago', "now() - interval '100 years'"], ['after every row', "now() + interval '1 day'"]];
    const who: [string, string | null][] = [['the plain reader (an empty log)', plain.reader], ['the other plain account', plain.other], ['a new account with no character', plain.newcomer], ['the full reader', full.reader],
      ['the other full account', full.other], ['the extra reader', x.reader], ['the extra other account', x.other], ['the ghost account', x.ghost], ['anon', null]];
    for (const [w, id] of who) for (const [label, before] of pages) cases.push({ name: `${w}, ${label}`, as: id, call: `public.log_page(${before})` });

    // One transaction: every answer before, the migration, every answer after, and what differs.
    const record = (phase: 'b' | 'a') => cases.map((c, i) => `
      do $c$ begin
        perform ${c.as === null ? 'tests.become_anon()' : `tests.become('${c.as}')`};
        begin
          perform set_config('lp.${phase}${i}', coalesce((${c.call})::text, 'NULL'), true);
        exception when others then
          perform set_config('lp.${phase}${i}', 'ERROR ' || sqlstate || ' ' || sqlerrm, true);
        end;
        perform tests.unbecome();
      end $c$;`).join('\n');
    // The comparison runs as a function over the case's number, since a setting's name is built from it.
    const compare = `
      -- sprite on each trophy item is 0492's (docs/plans/2026-12-16-sprite-trophies-plan.md, Task 1), and this file runs the migrations after 0468 too, up to 0805; the comparison is of what 0468 promised, so the key 0492 added is left out of both sides, wherever a trophy item sits (an object that has a trophy key).
      create function pg_temp.no_sprite(j jsonb) returns jsonb language plpgsql as $s$
      begin
        if jsonb_typeof(j) = 'object' then
          return (select coalesce(jsonb_object_agg(e.key, pg_temp.no_sprite(e.value)), '{}'::jsonb) from jsonb_each(case when j ? 'trophy' then j - 'sprite' else j end) e);
        elsif jsonb_typeof(j) = 'array' then
          return (select coalesce(jsonb_agg(pg_temp.no_sprite(e.value) order by e.ord), '[]'::jsonb) from jsonb_array_elements(j) with ordinality e(value, ord));
        end if;
        return j;
      end $s$;
      create function pg_temp.lp_doc(phase text, g integer) returns jsonb language plpgsql as $f$
      declare v text := current_setting('lp.' || phase || g); j jsonb;
      begin
        if v like 'ERROR %' or v = 'NULL' then return to_jsonb(v); end if;
        -- The sources later migrations add (0485, the caller's trade events; 0513, the caller's duels) and the duel columns 0513 adds to a ban's row are not part of what 0468 promised to leave as it was.
        -- heldSince (0545, when the caller's hold of a character that was ever away began) is a later part too, and so are the letters and Pound sources (0555).
        j := pg_temp.no_sprite(v::jsonb) #- '{sources,trades}' #- '{sources,duels}' #- '{heldSince}' #- '{sources,letters}' #- '{sources,pound}';
        if jsonb_typeof(j #> '{sources,bans}') = 'array' then
          j := jsonb_set(j, '{sources,bans}', coalesce((select jsonb_agg(b.value - array['play', 'card', 'against', 'against_name', 'own_amount', 'against_amount'] order by b.ord)
            from jsonb_array_elements(j #> '{sources,bans}') with ordinality b(value, ord)), '[]'::jsonb));
        end if;
        -- The multiplier a ledger row counted at (0705) is a later part too.
        if jsonb_typeof(j #> '{sources,ledger}') = 'array' then
          j := jsonb_set(j, '{sources,ledger}', coalesce((select jsonb_agg(l.value - 'multiplier' order by l.ord) from jsonb_array_elements(j #> '{sources,ledger}') with ordinality l(value, ord)), '[]'::jsonb));
        end if;
        return j;
      end $f$;`;
    const final = `
      begin;
      ${record('b')}
      ${insideOne(old.until('0805'))}
      ${record('a')}
      ${compare}
      select 'SAME|' || count(*) filter (where pg_temp.lp_doc('b', g) = pg_temp.lp_doc('a', g)) || '|' || count(*) from generate_series(0, ${cases.length - 1}) g;
      select 'DIFF|' || g || '|' || coalesce((select string_agg(k, ',' order by k) from (select k from jsonb_object_keys(case when jsonb_typeof(pg_temp.lp_doc('b', g)) = 'object' then pg_temp.lp_doc('b', g) else '{}' end) k
          union select k from jsonb_object_keys(case when jsonb_typeof(pg_temp.lp_doc('a', g)) = 'object' then pg_temp.lp_doc('a', g) else '{}' end) k) ks
          where pg_temp.lp_doc('b', g) -> k is distinct from pg_temp.lp_doc('a', g) -> k), 'the whole answer (' || left(current_setting('lp.b' || g), 80) || ' / ' || left(current_setting('lp.a' || g), 80) || ')')
        from generate_series(0, ${cases.length - 1}) g where pg_temp.lp_doc('b', g) is distinct from pg_temp.lp_doc('a', g);
      select 'HOLDS|' || g || '|' || coalesce((select string_agg(e.key, ',') from jsonb_each(pg_temp.lp_doc('b', g)) e where e.value not in ('[]'::jsonb, '{}'::jsonb, 'null'::jsonb)), '')
        from generate_series(0, ${cases.length - 1}) g where current_setting('lp.b' || g) not like 'ERROR %' and current_setting('lp.b' || g) <> 'NULL';
      select 'SRC|' || g || '|' || coalesce((select string_agg(e.key, ',') from jsonb_each(pg_temp.lp_doc('b', g) -> 'sources') e where e.value not in ('[]'::jsonb, '{}'::jsonb, 'null'::jsonb)), '')
        from generate_series(0, ${cases.length - 1}) g where current_setting('lp.b' || g) not like 'ERROR %' and current_setting('lp.b' || g) <> 'NULL';
      select 'ERRS|' || g || '|' || left(current_setting('lp.b' || g), 100) from generate_series(0, ${cases.length - 1}) g where current_setting('lp.b' || g) like 'ERROR %' or current_setting('lp.b' || g) = 'NULL';
      rollback;`;
    const lines = run(final).split(/\r?\n/);
    const diffs = lines.filter((l) => l.startsWith('DIFF|')).map((l) => { const [, i, keys] = l.split('|'); return `${cases[Number(i)]!.name}: differs in ${keys}`; });
    const tally = lines.find((l) => l.startsWith('SAME|'))!.split('|');
    assert.deepEqual(diffs, [], `${diffs.length} of ${tally[2]} answers differ after 0468:\n${diffs.join('\n')}`);
    assert.equal(tally[1], String(cases.length), 'every case compared');
    // The cases hold something in every part but those no fixture can make (named above), so an empty part is never what was compared.
    const held = new Set<string>();
    for (const l of lines.filter((l) => l.startsWith('HOLDS|'))) for (const k of (l.split('|')[2] ?? '').split(',')) if (k) held.add(k);
    const empty = PARTS.filter((k) => !held.has(k) && !KNOWN_EMPTY.has(k));
    assert.deepEqual(empty, [], `no case holds anything in: ${empty.join(', ')}`);
    const sources = new Set<string>();
    for (const l of lines.filter((l) => l.startsWith('SRC|'))) for (const k of (l.split('|')[2] ?? '').split(',')) if (k) sources.add(k);
    // Each answer that is an error is anon's, so an error is not what was compared by accident.
    const errs = lines.filter((l) => l.startsWith('ERRS|')).map((l) => cases[Number(l.split('|')[1])]!.name);
    const expected = cases.filter((c) => c.as === null).map((c) => c.name);
    assert.deepEqual(errs, expected, 'the only answers that are errors are anon\'s');
    console.log(`log_page: ${tally[1]} of ${tally[2]} answers equal across 0468; parts no case holds: ${PARTS.filter((k) => !held.has(k)).join(', ') || 'none'}; sources held: ${[...sources].sort().join(', ')}`);
  } finally {
    old.drop();
  }
});
