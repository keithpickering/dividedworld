/**
 * What 0514_character_owners.sql does to a database that already holds players (docs/plans/2026-12-21-the-pound-plan.md, Task 2). On a database of its own, built from the migrations before 0514 and the test
 * instance's fixtures, with accounts holding no, five and six live masks, retired masks and staff characters, the migration is applied, and:
 *   - each player character has exactly one row, from -infinity, naming its owner, and a staff character none;
 *   - the characters are the same rows as before;
 *   - create_character and restore_character answer each account at five and at six live masks as they did, each asked in a transaction that is rolled back;
 *   - no other function, view, policy, trigger or grant changed: what the catalog held before is what it holds after, but for characters_within_cap and restore_character and what 0514 adds.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { databaseBefore } from './psql-db.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const psqlOn = (url: string, text: string) =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).trim();

/** Every function, view, policy, trigger and grant of the public schema, keyed by what it is, valued by its whole definition. Constraint triggers Postgres makes for foreign keys are left out: their names are object ids. */
const CATALOG = `
  select jsonb_object_agg(k, v)::text from (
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

const ADDED = [
  'function character_owner_agrees()', 'function characters_first_owner()', 'function held_by(uuid,uuid,timestamp with time zone)', 'function move_mask(uuid,uuid,uuid,timestamp with time zone)',
  'function pound_stays_one_open()', 'function stretches_of(uuid)', 'function waiting(uuid)',
  'relation character_owners', 'relation pound_leaves', 'relation pound_stays',
  'trigger character_owners.character_owners_agrees', 'trigger character_owners.character_owners_no_update', 'trigger character_owners.character_owners_no_truncate',
  'trigger characters.characters_first_owner', 'trigger characters.characters_owner_agrees', 'trigger characters.characters_within_cap_on_move',
  'trigger pound_leaves.pound_leaves_no_update', 'trigger pound_leaves.pound_leaves_no_truncate',
  'trigger pound_stays.pound_stays_no_update', 'trigger pound_stays.pound_stays_no_truncate', 'trigger pound_stays.pound_stays_one_open',
];
const REPLACED = ['function characters_within_cap()', 'function restore_character(uuid)'];

test('0514 writes each player character its first row and changes nothing else a player meets', () => {
  const old = databaseBefore('0514', 'owners');
  assert.equal(old.crossing, '0514_character_owners.sql');
  const run = (text: string) => psqlOn(old.url, text);
  try {
    run(fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    const ids = JSON.parse(run(`
      create function pg_temp.seed() returns jsonb language plpgsql as $f$
      declare
        none uuid := tests.account('ox-none'); five uuid := tests.account('ox-five'); six uuid := tests.account('ox-six'); adm uuid := tests.account('ox-admin');
        fr uuid; sr uuid;
      begin
        insert into admins (account) values (adm);
        fr := tests.character(five, 'Ox Five Retired'); update characters set retired_at = now() where id = fr;
        sr := tests.character(six, 'Ox Six Retired'); update characters set retired_at = now() where id = sr;
        for i in 1..5 loop perform tests.character(five, 'Ox Five ' || i); end loop;
        for i in 1..6 loop perform tests.character(six, 'Ox Six ' || i); end loop;
        insert into characters (name, staff, staff_kind, debuted_at) values ('Ox Bot', 'ox-bot', 'persona', now()), ('Ox Gabe', 'ox-dev', 'developer', now());
        return jsonb_build_object('none', none, 'five', five, 'six', six, 'admin', adm, 'fiveRetired', fr, 'sixRetired', sr);
      end $f$;
      select pg_temp.seed();`)) as Record<'none' | 'five' | 'six' | 'admin' | 'fiveRetired' | 'sixRetired', string>;

    /** What a call answers the caller: success, or the refusal's code, words and hint. A made character's id is new each time, so only that it succeeded is kept. */
    const asked = (who: string, call: string) => run(`
      begin;
      create function public.ox_asked(stmt text) returns text language plpgsql as $f$
      declare c text; m text; h text;
      begin
        execute stmt;
        return 'success';
      exception when others then
        get stacked diagnostics c = returned_sqlstate, m = message_text, h = pg_exception_hint;
        return c || ' | ' || m || ' | ' || coalesce(h, '');
      end $f$;
      do $d$ begin perform tests.become('${who}'); end $d$;
      select public.ox_asked($q$${call}$q$);
      rollback;`).split('\n').pop()!;
    const answers = () => ({
      createAtNone: asked(ids.none, `select create_character('Ox New', 'alpha')`),
      createAtFive: asked(ids.five, `select create_character('Ox New', 'alpha')`),
      createAtSix: asked(ids.six, `select create_character('Ox New', 'alpha')`),
      restoreAtFive: asked(ids.admin, `select restore_character('${ids.fiveRetired}')`),
      restoreAtSix: asked(ids.admin, `select restore_character('${ids.sixRetired}')`),
    });
    const characters = () => run(`select jsonb_agg(to_jsonb(c) order by c.id)::text from characters c`);
    const catalog = () => JSON.parse(run(CATALOG)) as Record<string, string>;

    const before = { answers: answers(), characters: characters(), catalog: catalog() };
    assert.deepEqual(before.answers, {
      createAtNone: 'success', createAtFive: 'success', createAtSix: 'P0001 | a player runs at most 6 characters | kayfabb.refusal',
      restoreAtFive: 'success', restoreAtSix: 'P0001 | its player already runs 6 characters; one retired frees a slot | kayfabb.refusal',
    }, 'the answers before 0514, so that what is compared is not one failure twice');

    // In one transaction, as Supabase applies a migration.
    run(`begin;\n${old.remaining[0]!}\ncommit;`);

    assert.equal(run(`select count(*) from characters c where c.owner is not null and not exists (
      select 1 from character_owners o where o.character = c.id and o.owner = c.owner and o.from_at = '-infinity' and o.cause_act is null)`), '0', 'each player character has its first row');
    assert.equal(run(`select (select count(*) from character_owners) || '/' || (select count(*) from characters where owner is not null) || '/' || (select count(*) from characters where owner is null)`), '13/13/2', 'one row for each player character, none for staff');
    assert.equal(characters(), before.characters, 'the characters are unchanged, row for row');
    assert.deepEqual(answers(), before.answers, 'create_character and restore_character answer as they did');

    const after = catalog();
    assert.deepEqual(Object.keys(before.catalog).filter((k) => !(k in after)), [], 'nothing was removed');
    assert.deepEqual(Object.keys(before.catalog).filter((k) => k in after && after[k] !== before.catalog[k]).sort(), REPLACED, 'only the two replaced functions changed');
    assert.deepEqual(Object.keys(after).filter((k) => !(k in before.catalog)).sort(), [...ADDED].sort(), 'and only what 0514 adds is new');
    // The replaced functions keep their grants: what follows the definition is the acl.
    for (const k of REPLACED) assert.equal(after[k]!.split(' | ').pop(), before.catalog[k]!.split(' | ').pop(), `${k} keeps its grants`);
  } finally {
    old.drop();
  }
});
