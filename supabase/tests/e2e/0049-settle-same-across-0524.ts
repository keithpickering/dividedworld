/**
 * 0524_settle_by_holder.sql changes nothing for a world whose masks never moved or waited (docs/plans/2026-12-21-the-pound-plan.md, Task 6). On a database of its own, built from the migrations before 0524, a world is
 * written (supabase/tests/fixtures/settle-world.sql: posts, quotes, spins, cards of every kind the settlement reads, reactions, earlier payments). Every function the migration replaces answers, the migration is applied, and
 * each answers again on the same rows. The test holds:
 *   - settlement_input says the same of a window and of the one before it, but for the new key `unsettled`; and no character has `before` or `away`;
 *   - estimate_input says the same to every player, once the keys it makes up for each request are read as the places they first appear;
 *   - apply_settlement writes the same rows, and refuses the same calls: the words changed for one of them, an entry whose player is not the character's;
 *   - react writes and refuses the same;
 *   - in the catalog, only these four functions differ, each with its arguments, grants and settings, and the one new function is no one's to call.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { databaseBefore } from './psql-db.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const file = (name: string) => fs.readFileSync(path.join(root, name), 'utf8');
const PLAYERS = 40;
const REPLACED = ['apply_settlement', 'estimate_input', 'react', 'settlement_input'];

interface Input {
  player?: string;
  characters: { id: string; player: string; before?: unknown; away?: unknown }[];
  acts: { id: string }[];
  reactions: { player: string; character: string }[];
  unsettled?: unknown;
}
const KEY = /^[0-9a-f]{32}$/;

/** An estimate's input with each made-up key named by where it first appears, in the order of its reactions: the keys, and so the order of the characters under them, differ with each request. */
function keyless(input: Input): unknown {
  const names = new Map<string, string>([[input.player!, 'you']]);
  const name = (k: string) => {
    if (!KEY.test(k)) return k;
    if (!names.has(k)) names.set(k, `key ${names.size}`);
    return names.get(k)!;
  };
  const reactions = input.reactions.map((r) => ({ ...r, player: name(r.player), character: name(r.character) }));
  const place = (id: string) => (names.get(id) ?? id).padStart(48, '0');
  const characters = [...input.characters].sort((a, b) => (place(a.id) < place(b.id) ? -1 : 1)).map((c) => ({ ...c, id: name(c.id), player: name(c.player) }));
  return { ...input, player: 'you', reactions, characters };
}

/** What is asked of the database, before the migration and after: nothing here outlives its own transaction. */
const ASK = `
  create temp table said (what text, got jsonb);
  insert into said select 'input ' || d, settlement_input(d::timestamptz, d::timestamptz + interval '1 day') from unnest(array['2026-02-28 00:00:00+00', '2026-03-01 00:00:00+00']) d;
  insert into said select 'estimate ' || p, estimate_input(md5('sw account ' || p)::uuid, '2026-03-02 00:00:00+00') from generate_series(1, ${PLAYERS}) p;
  create function pg_temp.told(stmt text) returns text language plpgsql as $f$
  declare got text;
  begin execute stmt into got; return got; exception when others then return 'ERROR ' || sqlstate || ' ' || sqlerrm; end $f$;
  do $x$
  declare
    ws constant timestamptz := '2026-03-01 00:00:00+00'; we constant timestamptz := '2026-03-02 00:00:00+00';
    entries jsonb; crowd jsonb; r record; own record; got text; caller uuid := md5('sw account 1')::uuid; mask uuid := md5('sw mask 2')::uuid; mine uuid; theirs uuid; written jsonb;
  begin
    select jsonb_agg(jsonb_build_object('character', c.id, 'player', c.owner, 'amount', 5, 'reason', 'sw.reason') order by c.id) into entries from characters c where c.name like 'Sw %';
    -- Two of the Acts each player first reacted to in the window, on another player's post.
    select jsonb_agg(jsonb_build_object('player', q.account, 'acts', q.acts) order by q.account) into crowd from (
      select f.account, jsonb_agg(f.act order by f.act) as acts from (
        select x.reactor_account as account, x.act, row_number() over (partition by x.reactor_account order by x.act) as n
        from (select reactor_account, act, min(created_at) as at from reactions group by 1, 2) x join acts a on a.id = x.act
        where a.kind = 'post' and x.at >= ws and x.at < we) f where f.n <= 2 group by f.account) q;
    if jsonb_array_length(entries) <> ${PLAYERS * 2} or jsonb_array_length(crowd) < ${PLAYERS / 2} then raise exception 'setup: % entries and % crowd rows', jsonb_array_length(entries), jsonb_array_length(crowd); end if;
    for r in select * from (values
      ('settles', entries, crowd),
      ('refuses another''s character', jsonb_build_array((entries -> 0) || jsonb_build_object('player', (select id from accounts where id::text <> entries #>> '{0,player}' order by id limit 1))), '[]'::jsonb),
      ('refuses a character there is not', jsonb_build_array((entries -> 0) || jsonb_build_object('character', md5('sw nobody')::uuid)), '[]'),
      ('refuses crowd pay on one''s own', '[]', (select jsonb_build_array(jsonb_build_object('player', c.owner, 'acts', jsonb_build_array(a.id))) from acts a join characters c on c.id = a.character where a.kind = 'post' and c.name like 'Sw %' order by a.created_at desc, a.id limit 1)),
      ('refuses crowd pay with no reaction', '[]', (select jsonb_build_array(jsonb_build_object('player', x.id, 'acts', jsonb_build_array(a.id))) from acts a join characters c on c.id = a.character cross join accounts x
        where a.kind = 'post' and c.name like 'Sw %' and x.id <> c.owner and not exists (select 1 from reactions z where z.act = a.id and z.reactor_account = x.id) order by a.id, x.id limit 1)),
      ('refuses crowd pay for an earlier reaction', '[]', (select jsonb_build_array(jsonb_build_object('player', z.reactor_account, 'acts', jsonb_build_array(z.act))) from reactions z join acts a on a.id = z.act where a.kind = 'post' and z.created_at < ws order by z.act, z.reactor_account limit 1))
    ) v(what, entries, crowd) loop
      begin
        got := pg_temp.told(format('select apply_settlement(%L, %L, %L, crowd => %L) - ''settlement''', ws, we, r.entries, r.crowd));
        written := jsonb_build_object('ledger', (select jsonb_agg(to_jsonb(l) - 'id' - 'at' - 'created_at' - 'settlement' order by l.character) from ledger l where l.reason = 'sw.reason'),
          'wallets', (select jsonb_agg(to_jsonb(w) - 'updated_at' order by w.account) from wallets w), 'crowd', (select jsonb_agg(jsonb_build_array(k.account, k.act) order by k.account, k.act) from crowd_paid k));
        raise exception 'undo' using errcode = 'ZZ999';
      exception when sqlstate 'ZZ999' then null;
      end;
      insert into said values ('apply ' || r.what, jsonb_build_object('said', got, 'written', written));
    end loop;
    select a.id into mine from acts a join characters c on c.id = a.character where c.owner = caller and a.kind = 'post' order by a.id limit 1;
    select a.id into theirs from acts a join characters c on c.id = a.character where c.owner <> caller and a.kind = 'post' and not exists (select 1 from reactions z where z.act = a.id and z.reactor_account = caller) order by a.id limit 1;
    for r in select * from (values ('its own player''s', mine), ('another''s', theirs), ('none', md5('sw nothing')::uuid)) v(what, act) loop
      begin
        perform tests.become(caller);
        got := pg_temp.told(format('select react(%L, %L, %L)', r.act, mask, (select min(key) from reaction_kinds where not retired)));
        perform tests.unbecome();
        written := (select jsonb_agg(jsonb_build_array(z.act, z.reactor_character, z.reactor_account, z.kind, z.slot)) from reactions z where z.act = r.act and z.reactor_account = caller);
        raise exception 'undo' using errcode = 'ZZ999';
      exception when sqlstate 'ZZ999' then null;
      end;
      insert into said values ('react to ' || r.what, jsonb_build_object('said', got, 'written', written));
    end loop;
  end $x$;
  select jsonb_build_object('said', (select jsonb_object_agg(what, got) from said),
    'catalog', (select jsonb_object_agg(p.oid::regprocedure::text, md5(pg_get_functiondef(p.oid))) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'),
    'shape', (select jsonb_object_agg(p.oid::regprocedure::text, jsonb_build_array(pg_get_function_arguments(p.oid), pg_get_function_result(p.oid), p.proacl::text, p.proconfig, p.prosecdef, p.provolatile, p.proowner::regrole::text))
              from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'));`;

interface Side { said: Record<string, unknown>; catalog: Record<string, string>; shape: Record<string, unknown[]> }

test('0524 changes no settlement, estimate or reaction of a world whose masks never moved', () => {
  const old = databaseBefore('0524', 'settle');
  assert.equal(old.crossing, '0524_settle_by_holder.sql');
  /** psql's own words are thrown: a script it stops reading part way otherwise fails as a broken pipe. */
  const run = (text: string) => {
    const ran = spawnSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', old.url, '-f', '-'], { input: text, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (ran.status !== 0) throw new Error(`psql: ${ran.stderr.trim()}`);
    return ran.stdout.trim();
  };
  try {
    run(file('supabase/tests/setup/fixtures.sql'));
    run(`set sw.players = ${PLAYERS}; set sw.acts = 600; set sw.reactions = 3000;\n${file('supabase/tests/fixtures/settle-world.sql')}`);
    const before = JSON.parse(run(ASK)) as Side;
    run(old.remaining[0]!);
    const after = JSON.parse(run(ASK)) as Side;

    assert.deepEqual(Object.keys(after.said).sort(), Object.keys(before.said).sort());
    let reactions = 0;
    for (const what of Object.keys(before.said)) {
      const [was, is] = [before.said[what], after.said[what]];
      if (what.startsWith('input ')) {
        const { unsettled, ...rest } = is as Input;
        assert.ok(Array.isArray(unsettled), `${what} says which spans no window settled`);
        assert.ok(!rest.characters.some((c) => 'before' in c || 'away' in c), `${what}: a character here never moved or waited`);
        assert.ok(rest.acts.length > 100 && rest.reactions.length > 500, `${what} reads a window's worth of play`);
        assert.deepStrictEqual(rest, was, what);
      } else if (what.startsWith('estimate ')) {
        assert.deepStrictEqual(keyless(is as Input), keyless(was as Input), what);
        reactions += (is as Input).reactions.length;
      } else if (what === 'apply refuses another\'s character' || what === 'apply refuses a character there is not') {
        assert.match((was as { said: string }).said, /^ERROR 22023 1 entries name a character their player does not play/);
        assert.match((is as { said: string }).said, /^ERROR 22023 1 entries name a character their player did not hold at the window's end/);
      } else {
        assert.deepStrictEqual(is, was, what);
      }
    }
    assert.ok(reactions > 1000, 'the estimates read reactions');
    const said = (what: string) => (after.said[what] as { said: string; written: unknown }).said;
    assert.equal((JSON.parse(said('apply settles')) as { applied: boolean }).applied, true, said('apply settles'));
    assert.match(said('apply refuses crowd pay on one\'s own'), /by one of the player's own characters/);
    assert.match(said('apply refuses crowd pay with no reaction'), /did not react to a crowd pay Act inside the window/);
    assert.match(said('apply refuses crowd pay for an earlier reaction'), /first reacted to a crowd pay Act before the window/);
    assert.match(said('react to its own player\'s'), /your characters cannot react to each other/);
    assert.match(said('react to none'), /there is no such Act/);
    assert.equal(((after.said['react to another\'s'] as { written: unknown[] }).written ?? []).length, 1, said('react to another\'s'));

    const name = (k: string) => k.replace(/\(.*/, '');
    assert.deepEqual(Object.keys(before.catalog).filter((k) => !(k in after.catalog)), [], 'nothing was removed');
    const added = Object.keys(after.catalog).filter((k) => !(k in before.catalog));
    assert.deepEqual(added.map(name), ['same_hand'], 'what is new');
    assert.equal(after.shape[added[0]!]![2], '{postgres=X/postgres}', 'same_hand is no one\'s to call');
    const differing = Object.keys(before.catalog).filter((k) => after.catalog[k] !== before.catalog[k]);
    assert.deepEqual(differing.map(name).sort(), REPLACED, 'only these functions changed');
    for (const k of differing) assert.deepEqual(after.shape[k], before.shape[k], `${k} keeps its arguments, grants and settings`);
  } finally {
    old.drop();
  }
});
