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
import { HISTORY } from './gen-history.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const psqlOn = (url: string, text: string) =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 128 * 1024 * 1024 }).trim();

const VIEWS = ['my_posts_played_on', 'my_effects_saved', 'my_posts_written_on', 'my_cards_ended', 'my_caught', 'my_duels', 'my_scored_as', 'my_poll_closes', 'my_threads_moved'];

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
