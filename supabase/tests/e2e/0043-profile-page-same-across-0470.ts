/**
 * profile_page answers the same document after 0470 as before it (docs/plans/2026-12-03-cold-reads-plan.md, Task 7; supabase/migrations/0470_profile_page_staged.sql). The migration writes the function again as a few plpgsql
 * steps instead of one statement of five CTEs and a select of twelve parts, and "the same argument, the same JSON" is what it promises, so this file is its proof: on a database of its own, made here beside the scratch one
 * tools/test-sql.mjs made, from the migrations before 0470 and the test instance's fixtures, it writes the cold-read fixtures (docs/plans/2026-12-03-cold-reads-design.md, section 4; supabase/tests/e2e/cold-shapes.ts, the
 * file the budget test makes them with) and the characters of its own that those leave plain, and records profile_page's answer for each.
 *
 * The characters: `plain` (three posts, a profile, a finished season's result); `bare` (nothing at all: no post, no profile); `rich` (26 posts, a spin, a card play aimed at a post, a reveal, an announced Turn, a result); `rev` (a reveal
 * and no Turn); `trn` (an announced Turn and no reveal); `tly` (a Turn named only by a tally of The System's, no announcement of its own); `old` (a card play aimed at a post, older than the five newer posts, so the play is a row
 * of its own and is not on its page: the targets step does not run while a play exists outside the newest five); `cardless` (a card play aimed at no Act, on its page); `vee`, whose posts a live author veil puts under the stand-in; `stand`, the stand-in
 * (eight live author veils, one ended by a card_end and one over by its time, so its newest five are read by the ids stand_in_acts names); `viewer`; a character that has not debuted and one that does not exist; a null. Each
 * is read as its owner where it has one, as another account, as a third account whose alerts are unread (the full fixture's reader) and as anon (which the function is not granted to, so its refusal is compared as the text it
 * raises). The shapes' own characters are read too.
 *
 * Everything is read in one transaction: the answers before 0470, the migration, then the answers after, so the clock is the same on both sides and no field is left out. A fault names the case and the keys that differ.
 * The cases must also hold something in every part of the document, and the targets must be empty and not empty each where the step that reads them runs and where it does not, so that the comparison cannot pass over an
 * empty part or over a gate that was never closed.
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

/** The accounts and characters the extra fixture made. */
interface Extras { xa: string; xb: string; xc: string; xv: string; plain: string; bare: string; rich: string; rev: string; trn: string; tly: string; old: string; cardless: string; vee: string; viewer: string; waiting: string; stand: string }

/** The characters of this file's own, written as the SQL suite's own fixtures write them (tests.*), with the triggers on, so the kept tables are the ones the migrations' triggers keep. */
function makeExtras(run: (text: string) => string): Extras {
  const tag = `${process.pid}-${Date.now()}`;
  const out = run(`
    do $x$
    declare
      xa uuid := tests.account('pf-${tag}-a'); xb uuid := tests.account('pf-${tag}-b'); xc uuid := tests.account('pf-${tag}-c'); xv uuid := tests.account('pf-${tag}-v');
      plain uuid := tests.character(xa, 'Pf ${tag} Plain', 'alpha', now() - interval '90 days');
      bare uuid := tests.character(xa, 'Pf ${tag} Bare', 'beta', now() - interval '90 days');
      old uuid := tests.character(xa, 'Pf ${tag} Old', 'alpha', now() - interval '90 days');
      cardless uuid := tests.character(xa, 'Pf ${tag} Cardless', 'beta', now() - interval '90 days');
      rich uuid := tests.character(xb, 'Pf ${tag} Rich', 'alpha', now() - interval '90 days');
      rev uuid := tests.character(xb, 'Pf ${tag} Reveal', 'beta', now() - interval '90 days');
      trn uuid := tests.character(xc, 'Pf ${tag} Turn', 'alpha', now() - interval '90 days');
      tly uuid := tests.character(xc, 'Pf ${tag} Tally', 'beta', now() - interval '90 days');
      vee uuid := tests.character(xc, 'Pf ${tag} Vee', 'alpha', now() - interval '90 days');
      viewer uuid := tests.character(xv, 'Pf ${tag} Viewer', 'beta', now() - interval '90 days');
      waiting uuid; stand uuid;
      t uuid := tests.thread('Pf ${tag} thread'); spun uuid := tests.thread('Pf ${tag} spun'); tt uuid := tests.thread('Pf ${tag} turns'); tv uuid := tests.thread('Pf ${tag} veils');
      qp uuid; fin bigint; i integer; ps uuid[] := '{}'; play uuid;
      base timestamptz := now() - interval '2 hours';
    begin
      insert into characters (owner, name, created_at) values (xa, 'Pf ${tag} Waiting', now()) returning id into waiting;
      insert into class_history (character, class_key, started_at) values (waiting, 'alpha', now());
      insert into character_profiles (character, title, signature) values (plain, 'The Plain', 'Sig plain'), (rich, 'The Rich', 'Sig rich'), (rev, 'The Reveal', 'Sig reveal'), (trn, 'The Turn', 'Sig turn');
      -- plain: three posts, no more.
      for i in 1 .. 3 loop perform tests.post(plain, t, 'Plain post ' || i, now() - interval '40 days' + i * interval '1 hour'); end loop;
      qp := tests.post(plain, t, 'Plain quoted.', now() - interval '39 days');
      -- rich: 26 posts, a spin, a card play aimed at plain's post, a reveal, a Turn, a finished season.
      for i in 1 .. 26 loop perform tests.post(rich, t, 'Rich post ' || i, now() - interval '30 days' + i * interval '1 hour'); end loop;
      perform tests.act(rich, 'spin', spun, '{"title": "Rich spun"}', qp, now() - interval '20 days');
      perform tests.act(rich, 'card', t, '{"card": "splat"}', qp, now() - interval '19 days');
      perform tests.become(xb);
      perform unmask(rich, t, 'Rich says.');
      perform tests.unbecome();
      perform write_announce(rich, tt, 'turn', 'alpha', null, now() - interval '10 days');
      insert into seasons (number, starts_at, ends_at, results_at) values (90, '1990-01-01', '1990-02-01', '1990-02-01') returning id into fin;
      insert into season_results (season, character, name, place, standing) values (fin, rich, 'Pf ${tag} Rich', 2, 7), (fin, plain, 'Pf ${tag} Plain', 5, 1);
      -- a reveal and no Turn; a Turn and no reveal.
      perform tests.post(rev, t, 'Reveal post.', now() - interval '25 days');
      perform tests.become(xb);
      perform unmask(rev, t, 'Reveal says.');
      perform tests.unbecome();
      perform tests.post(trn, t, 'Turn post.', now() - interval '24 days');
      perform write_announce(trn, tt, 'turn', 'alpha', null, now() - interval '9 days');
      -- old: a card play aimed at a post, older than five newer posts, so that the play is a row of the character's and is not on its page; cardless: a card play aimed at no Act, on its page.
      perform tests.act(old, 'card', t, '{"card": "splat"}', qp, now() - interval '17 days');
      for i in 1 .. 6 loop perform tests.post(old, t, 'Old post ' || i, now() - interval '16 days' + i * interval '1 hour'); end loop;
      perform tests.post(cardless, t, 'Cardless post.', now() - interval '15 days');
      insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('pfboard', 'Pf Board', 'salty', 'legendary', 'cast', '{board}', interval '3 days') on conflict (key) do nothing;
      perform tests.act(cardless, 'card', t, jsonb_build_object('card', 'pfboard', 'reach', 'board', 'board', (select x.board from threads x where x.id = t)), null, now() - interval '14 days');
      -- tly: a Turn named only by a tally of The System's, with no announcement of its own.
      perform tests.post(tly, t, 'Tally post.', now() - interval '13 days');
      insert into acts (character, kind, thread, payload, created_at)
      values (null, 'tally', tt, jsonb_build_object('season', 90, 'part', 1, 'of', 1, 'debuts', '[]'::jsonb,
              'turns', jsonb_build_array(jsonb_build_object('character', tly, 'name', 'Pf ${tag} Tally', 'loudness', 'announced', 'was', 'gamma', 'since', now() - interval '8 days'))), now() - interval '8 days');
      -- the stand-in, and ten posts of vee's under ten author veils: eight live, one ended by a card_end and one over by its time.
      if not exists (select 1 from characters where staff_kind = 'anonymous') then
        insert into characters (name, staff, staff_kind, debuted_at) values ('Anonymous', 'anonymous', 'anonymous', now());
      end if;
      stand := (select c.id from characters c where c.staff_kind = 'anonymous');
      for i in 1 .. 10 loop ps := ps || tests.post(vee, tv, 'Vee ' || i, base + i * interval '1 second'); end loop;
      for i in 1 .. 10 loop
        play := tests.act(viewer, 'card', tv, jsonb_build_object('card', 'pvveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1), ps[i], base + interval '1 hour' + i * interval '1 second');
        insert into post_veils (play, post, veil, author, ends_at) values (play, ps[i], 'author', vee, case when i = 10 then now() - interval '1 minute' else now() + interval '1 day' end);
        if i = 9 then
          perform set_config('kayfabb.card_end_writer', 'on', true);
          insert into acts (character, kind, thread, target_act_id, payload) values (null, 'card_end', tv, play, '{"why": "reversed", "by": "admin"}');
          perform set_config('kayfabb.card_end_writer', '', true);
        end if;
      end loop;
      perform set_config('pf.ids', jsonb_build_object('xa', xa, 'xb', xb, 'xc', xc, 'xv', xv, 'plain', plain, 'bare', bare, 'rich', rich, 'rev', rev, 'trn', trn, 'tly', tly, 'old', old, 'cardless', cardless, 'vee', vee,
        'viewer', viewer, 'waiting', waiting, 'stand', stand)::text, false);
    end $x$;
    analyze acts, characters, class_history, seasons, season_results, post_veils, post_veil_cover, character_profiles;
    select current_setting('pf.ids');`);
  return JSON.parse(out) as Extras;
}

interface Case { name: string; as: string | null; call: string; subject: string }

/** The keys of a profile_page document, which the cases together must hold something in. */
const PARTS = ['character', 'profile', 'counts', 'standing', 'settled_at', 'season', 'reveals', 'turns', 'acts', 'targets', 'seasons', 'unread'];
/** The lists the old function gave in no order. */
const UNORDERED = ['targets'];

test('profile_page answers the same document after 0470 as before it, for plain characters, reveals, Turns, the stand-in and every reader', () => {
  const old = databaseBefore('0470', 'pf');
  assert.equal(old.crossing, '0470_profile_page_staged.sql', 'the migration this crosses is the one that stages profile_page');
  const url = new URL(old.url).toString();
  const run = (text: string) => psqlOn(url, text);
  try {
    run(fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    const { plain: shapePlain, full } = makeShapes(run);
    const x = makeExtras(run);
    const cases: Case[] = [];
    const ghost = 'ffffffff-ffff-4fff-8fff-fffffffffff1';
    const add = (who: string, as: string | null, subject: string, id: string | null) =>
      cases.push({ name: `${who}, ${subject}`, as, subject, call: `public.profile_page(${id === null ? 'null::uuid' : `'${id}'::uuid`})` });
    // The subject, its owner where it has one, and the readers: another account, a third account with unread alerts (the full fixture's reader), and anon.
    const subjects: [string, string, string | null][] = [
      ['plain', x.plain, x.xa], ['bare', x.bare, x.xa], ['old', x.old, x.xa], ['cardless', x.cardless, x.xa], ['rich', x.rich, x.xb], ['reveal-only', x.rev, x.xb],
      ['turn-only', x.trn, x.xc], ['tally-turn', x.tly, x.xc], ['vee', x.vee, x.xc], ['viewer', x.viewer, x.xv], ['stand-in', x.stand, null],
    ];
    for (const [key, id, owner] of subjects) {
      if (owner) add('its owner', owner, key, id);
      add('another account', owner === x.xv ? x.xa : x.xv, key, id);
      add('a third account', full.reader, key, id);
      add('anon', null, key, id);
    }
    // A character that has not debuted, one that does not exist, and no character at all: null, read by an account and by anon.
    for (const [w, as] of [['its owner', x.xa], ['another account', x.xv], ['anon', null]] as [string, string | null][]) {
      add(w, as, 'not debuted', x.waiting);
      add(w, as, 'no such character', ghost);
      add(w, as, 'null', null);
    }
    // The shapes' own characters: a plain character read by the other account, the full fixture's two characters read by both accounts.
    add('the other account', shapePlain.other, 'the plain fixture\'s character', shapePlain.mine);
    add('the plain reader', shapePlain.reader, 'the plain fixture\'s other character', shapePlain.theirs);
    add('the full reader', full.reader, 'the full fixture\'s character of the other account', full.theirs);
    add('the full other account', full.other, 'the full fixture\'s character of the reader', full.mine);
    add('the full reader', full.reader, 'the full fixture\'s own character', full.mine);
    add('anon', null, 'the full fixture\'s character', full.theirs);

    // One transaction: every answer before, the migration, every answer after, and what differs.
    const record = (phase: 'b' | 'a') => cases.map((c, i) => `
      do $c$ begin
        perform ${c.as === null ? 'tests.become_anon()' : `tests.become('${c.as}')`};
        begin
          perform set_config('pf.${phase}${i}', coalesce((${c.call})::text, 'NULL'), true);
        exception when others then
          perform set_config('pf.${phase}${i}', 'ERROR ' || sqlstate || ' ' || sqlerrm, true);
        end;
        perform tests.unbecome();
      end $c$;`).join('\n');
    // The comparison runs as a function over the case's number, since a setting's name is built from it.
    const compare = `
      -- sprite on each trophy item is 0492's (docs/plans/2026-12-16-sprite-trophies-plan.md, Task 1), and this file runs the migrations after 0470 too; the comparison is of what 0470 promised, so the key 0492 added is left out of both sides, wherever a trophy item sits (an object that has a trophy key), and so is 0900's ended (docs/plans/2026-12-30-lost-belts-plan.md, Task 1).
      create function pg_temp.no_sprite(j jsonb) returns jsonb language plpgsql as $s$
      begin
        if jsonb_typeof(j) = 'object' then
          return (select coalesce(jsonb_object_agg(e.key, pg_temp.no_sprite(e.value)), '{}'::jsonb) from jsonb_each(case when j ? 'trophy' then j - 'sprite' - 'ended' else j end) e);
        elsif jsonb_typeof(j) = 'array' then
          return (select coalesce(jsonb_agg(pg_temp.no_sprite(e.value) order by e.ord), '[]'::jsonb) from jsonb_array_elements(j) with ordinality e(value, ord));
        end if;
        return j;
      end $s$;
      create function pg_temp.pf_doc(phase text, g integer) returns jsonb language plpgsql as $f$
      declare v text := current_setting('pf.' || phase || g);
      begin
        if v like 'ERROR %' or v = 'NULL' then return to_jsonb(v); end if;
        -- placements (0555) is a later part, and so is left out of both sides, as are titles and the counts' threads (1020) and last_active (1025).
        -- The list the old function gave in no order (it had no ORDER BY) is compared as a set, each element sorted by its text; the staged function gives it in id order.
        return (select coalesce(jsonb_object_agg(e.key, case when e.key in (${UNORDERED.map((k) => `'${k}'`).join(', ')}) and jsonb_typeof(e.value) = 'array'
                                                          then (select coalesce(jsonb_agg(m order by m::text), '[]'::jsonb) from jsonb_array_elements(e.value) m) else e.value end), '{}'::jsonb) from jsonb_each((pg_temp.no_sprite(v::jsonb) #- '{counts,threads}') - 'placements' - 'titles' - 'last_active') e);
      end $f$;`;
    const n = cases.length - 1;
    const final = `
      begin;
      ${record('b')}
      ${insideOne(old.remaining)}
      ${record('a')}
      ${compare}
      select 'SAME|' || count(*) filter (where pg_temp.pf_doc('b', g) = pg_temp.pf_doc('a', g)) || '|' || count(*) from generate_series(0, ${n}) g;
      select 'DIFF|' || g || '|' || coalesce((select string_agg(k, ',' order by k) from (select k from jsonb_object_keys(case when jsonb_typeof(pg_temp.pf_doc('b', g)) = 'object' then pg_temp.pf_doc('b', g) else '{}' end) k
          union select k from jsonb_object_keys(case when jsonb_typeof(pg_temp.pf_doc('a', g)) = 'object' then pg_temp.pf_doc('a', g) else '{}' end) k) ks
          where pg_temp.pf_doc('b', g) -> k is distinct from pg_temp.pf_doc('a', g) -> k), 'the whole answer (' || left(current_setting('pf.b' || g), 80) || ' / ' || left(current_setting('pf.a' || g), 80) || ')')
        from generate_series(0, ${n}) g where pg_temp.pf_doc('b', g) is distinct from pg_temp.pf_doc('a', g);
      select 'HOLDS|' || g || '|' || coalesce((select string_agg(e.key, ',') from jsonb_each(pg_temp.pf_doc('b', g)) e where e.value not in ('[]'::jsonb, '{}'::jsonb, 'null'::jsonb, '0'::jsonb)), '')
        from generate_series(0, ${n}) g where current_setting('pf.b' || g) not like 'ERROR %' and current_setting('pf.b' || g) <> 'NULL';
      select 'ERRS|' || g || '|' || left(current_setting('pf.b' || g), 100) from generate_series(0, ${n}) g where current_setting('pf.b' || g) like 'ERROR %' or current_setting('pf.b' || g) = 'NULL';
      select 'COUNTS|' || g || '|' || jsonb_array_length(pg_temp.pf_doc('b', g) -> 'acts') || '|' || jsonb_array_length(pg_temp.pf_doc('b', g) -> 'targets') || '|' || jsonb_array_length(pg_temp.pf_doc('b', g) -> 'reveals') || '|'
             || jsonb_array_length(pg_temp.pf_doc('b', g) -> 'turns') || '|' || coalesce((select count(*) from jsonb_array_elements(pg_temp.pf_doc('b', g) -> 'acts') a where a ->> 'kind' = 'card' and a ->> 'target_act_id' is not null), 0)
        from generate_series(0, ${n}) g where current_setting('pf.b' || g) not like 'ERROR %' and current_setting('pf.b' || g) <> 'NULL';
      rollback;`;
    const lines = run(final).split(/\r?\n/);
    const diffs = lines.filter((l) => l.startsWith('DIFF|')).map((l) => { const [, i, keys] = l.split('|'); return `${cases[Number(i)]!.name}: differs in ${keys}`; });
    const tally = lines.find((l) => l.startsWith('SAME|'))!.split('|');
    assert.deepEqual(diffs, [], `${diffs.length} of ${tally[2]} answers differ after 0470:\n${diffs.join('\n')}`);
    assert.equal(tally[1], String(cases.length), 'every case compared');
    // The cases hold something in every part, so an empty part is never what was compared.
    const held = new Set<string>();
    for (const l of lines.filter((l) => l.startsWith('HOLDS|'))) for (const k of (l.split('|')[2] ?? '').split(',')) if (k) held.add(k);
    const empty = PARTS.filter((k) => !held.has(k));
    assert.deepEqual(empty, [], `no case holds anything in: ${empty.join(', ')}`);
    // The answers that are errors or null are anon's (not granted) and the characters no page shows, so they are not what was compared by accident.
    const errs = lines.filter((l) => l.startsWith('ERRS|')).map((l) => cases[Number(l.split('|')[1])]!.name);
    const expected = cases.filter((c) => c.as === null || /not debuted|no such character|, null$/.test(c.name)).map((c) => c.name);
    assert.deepEqual(errs, expected, 'the only answers that are errors or null are anon\'s and the characters no page shows');
    // The gates: for each subject, what its page holds in the parts the steps are gated on, read in the answer before, so that both sides of every gate are compared.
    const shape = new Map<string, string>();
    for (const l of lines.filter((l) => l.startsWith('COUNTS|'))) { const [, i, acts, targets, reveals, turns, aimed] = l.split('|'); shape.set(cases[Number(i)]!.name, [acts, targets, reveals, turns, aimed].join(',')); }
    const of = (who: string, subject: string) => (shape.get(`${who}, ${subject}`) ?? '').split(',').map(Number);
    const [pa, pt, pr, pn, pm] = of('another account', 'plain');
    assert.ok(pa! > 0 && pt === 0 && pr === 0 && pn === 0 && pm === 0, 'a plain character: acts, and no reveal, Turn or aimed play, so no target is read');
    const [, rt, rr, rn, rm] = of('another account', 'rich');
    assert.ok(rt! > 0 && rr! > 0 && rn! > 0 && rm! > 0, 'rich: a reveal, a Turn, an aimed play on its page, and targets');
    const [, vt, vr, vn, vm] = of('another account', 'reveal-only');
    assert.ok(vt === 0 && vr! > 0 && vn === 0 && vm === 0, 'a reveal and no Turn: the reveal is read and the targets step does not run');
    const [, tt, tr, tn, tm] = of('another account', 'turn-only');
    assert.ok(tt! > 0 && tr === 0 && tn! > 0 && tm === 0, 'a Turn and no reveal: the Turn\'s Act is the target and the targets step runs');
    const [, yt, , yn] = of('another account', 'tally-turn');
    assert.ok(yt! > 0 && yn! > 0, 'a Turn named only by a tally: its Act is the target');
    const [oa, ot, , on, om] = of('another account', 'old');
    assert.ok(oa! >= 5 && ot === 0 && on === 0 && om === 0, 'a character with a card play outside its five: the play exists and the targets step does not run');
    const [ca, ct, , cn, cm] = of('another account', 'cardless');
    assert.ok(ca! > 0 && ct === 0 && cn === 0 && cm === 0, 'a card play aimed at no Act on its page: the targets step does not run');
    const [sa] = of('another account', 'stand-in');
    assert.equal(sa, 5, 'the stand-in\'s page holds its newest five, read by the ids stand_in_acts names');
    console.log(`profile_page: ${tally[1]} of ${tally[2]} answers equal across 0470; parts no case holds: ${PARTS.filter((k) => !held.has(k)).join(', ') || 'none'}`);
  } finally {
    old.drop();
  }
});
