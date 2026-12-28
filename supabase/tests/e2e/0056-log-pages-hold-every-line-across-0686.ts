/**
 * The pages of 0690's log_page, joined, hold every line of a player's log once (docs/plans/2026-12-27-log-page-reads-plan.md, Task 2). On a database of its own, built from the migrations before 0686 (e2e/0055
 * holds the point before 0690, and a point is one file's), the test instance's fixtures, the cold-read shapes (cold-shapes.ts) and e2e/0047's rows (own-seed.ts) are written. Today's log_page is copied without its 200-row limits, as log_page_all, and asked for every account
 * as role authenticated: what it answers is the player's views' rows, in today's order and columns. 0686 and 0690 are applied, and every account's log is walked from the newest page to the end, at most
 * 1, 7 and 200 lines a page. The test holds, for every account and each of the three:
 *   - the rows of each source, joined page by page, are exactly log_page_all's: none missed, none twice, in today's order;
 *   - `shares` and `scoredAs` are too (as sets), and so is the list of card Acts that ended a set;
 *   - every Act a page answers is one log_page_all answers, the same document, and no Act of log_page_all's is left off every page;
 *   - the walk ends, and each cursor is earlier than the one before.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { databaseBefore, insideOne } from './psql-db.ts';
import { makeShapes } from './cold-shapes.ts';
import { OWN_SEED } from './own-seed.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const psqlOn = (url: string, text: string) =>
  execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qtAX', url, '-f', '-'], { input: text, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 }).trim();

/** Today's log_page with no row limit, made from its own definition, so the pages are held against today's columns and order. */
const ALL = `
  do $x$
  declare q text := pg_get_functiondef('public.log_page(timestamptz)'::regprocedure);
  begin
    q := replace(q, 'FUNCTION public.log_page(', 'FUNCTION public.log_page_all(');
    q := replace(q, 'log_page.in_before', 'log_page_all.in_before');
    q := regexp_replace(q, '\\mlimit 200\\M', '', 'gi');
    q := replace(q, 'log_page_all.in_before, 200)', 'log_page_all.in_before, 1000)');
    execute q;
  end $x$;
  grant execute on function public.log_page_all(timestamptz) to authenticated;`;

/** The documents of one walk are kept, and compared here: the rows of each source in page order. */
const WALK = `
  create temp table walk (who uuid, most integer, page integer, doc jsonb);
  create temp table old (who uuid, doc jsonb);
  grant all on walk, old to authenticated;
  do $w$
  declare who uuid; n integer; d jsonb; before timestamptz; was timestamptz; i integer;
  begin
    for who in select id from accounts loop
      foreach n in array array[1, 7, 200] loop
        before := null; i := 0;
        loop
          perform tests.become(who);
          d := log_page(before, n);
          perform tests.unbecome();
          insert into walk values (who, n, i, d);
          was := before; before := d ->> 'before'; i := i + 1;
          exit when before is null;
          if was is not null and before >= was then raise 'the cursor did not move: % then %', was, before; end if;
          if i > 5000 then raise 'the walk does not end'; end if;
        end loop;
      end loop;
    end loop;
  end $w$;`;

/** Rows of `key` (a path into the document) joined over a walk's pages, in page order. */
const joined = (path: string) => `(select coalesce(jsonb_agg(e.value order by w.page, e.ordinality), '[]') from walk w cross join lateral jsonb_array_elements(coalesce(w.doc ${path}, '[]')) with ordinality e where w.who = o.who and w.most = m.most)`;

test('every account\'s pages of 1, 7 and 200 lines join to every line of its log, once', () => {
  const old = databaseBefore('0686', 'pages');
  assert.equal(old.crossing, '0686_log_line_indexes.sql');
  const run = (text: string) => psqlOn(old.url, text);
  try {
    run(fs.readFileSync(path.join(root, 'supabase/tests/setup/fixtures.sql'), 'utf8'));
    makeShapes(run);
    run(OWN_SEED);
    // The two plant settlements out of time order. log_page takes settlement ids to rise with their ends, as apply_settlement makes them (0524), so the same windows are handed to the ids in order.
    run(`set session_replication_role = replica;
      update settlements set starts_at = starts_at - interval '1000 years', ends_at = ends_at - interval '1000 years';
      with w as (select starts_at + interval '1000 years' as starts_at, ends_at + interval '1000 years' as ends_at, row_number() over (order by ends_at, id) as n from settlements), i as (select id, row_number() over (order by id) as n from settlements)
      update settlements s set starts_at = w.starts_at, ends_at = w.ends_at from i join w using (n) where s.id = i.id;`);

    const out = run(`
      begin;
      ${ALL}
      create temp table old_docs (who uuid, doc jsonb);
      grant all on old_docs to authenticated;
      do $o$
      declare who uuid; d jsonb;
      begin
        for who in select id from accounts loop
          perform tests.become(who);
          d := log_page_all(null);
          perform tests.unbecome();
          insert into old_docs values (who, d);
        end loop;
      end $o$;
      ${insideOne(old.remaining)}
      grant execute on function public.log_page(timestamptz, integer), public.log_keys(timestamptz, integer), public.log_reached(uuid[]) to authenticated;
      ${WALK}
      with m as (select unnest(array[1, 7, 200]) as most),
      s as (
        select o.who, m.most, k.key, o.doc -> 'sources' -> k.key as want, ${joined(`-> 'sources' -> k.key`)} as got
          from old_docs o cross join m cross join lateral jsonb_object_keys(o.doc -> 'sources') k(key)
      ),
      sets as (
        select o.who, m.most, k.key,
               (select coalesce(jsonb_agg(e.value order by e.value::text), '[]') from jsonb_array_elements(o.doc -> k.key) e) as want,
               (select coalesce(jsonb_agg(e.value order by e.value::text), '[]') from jsonb_array_elements(${joined(`-> k.key`)}) e) as got
          from old_docs o cross join m cross join (values ('shares'), ('scoredAs')) k(key)
      ),
      a as (
        select o.who, m.most,
               (select count(*) from walk w cross join lateral jsonb_array_elements(w.doc -> 'acts') x where w.who = o.who and w.most = m.most
                  and not exists (select 1 from jsonb_array_elements(o.doc -> 'acts') y where y = x)) as strange,
               (select count(*) from jsonb_array_elements(o.doc -> 'acts') y where not exists (select 1 from walk w cross join lateral jsonb_array_elements(w.doc -> 'acts') x where w.who = o.who and w.most = m.most and x = y)) as left_out
          from old_docs o cross join m
      )
      select jsonb_build_object(
        'accounts', (select count(*) from old_docs),
        'lines', (select coalesce(sum(jsonb_array_length(want)) filter (where most = 200), 0) from s where jsonb_typeof(want) = 'array'),
        'sources', (select coalesce(jsonb_object_agg(key, n), '{}') from (select key, sum(jsonb_array_length(want)) n from s where most = 200 and jsonb_typeof(want) = 'array' group by key) z),
        'pages', (select jsonb_object_agg(most, n) from (select most, count(*) n from walk group by most) z),
        'differ', (select coalesce(jsonb_agg(format('%s in_most %s %s: want %s got %s', u.email, z.most, z.key, left(z.want::text, 300), left(z.got::text, 300))), '[]')
                     from (select * from s union all select * from sets) z join auth.users u on u.id = z.who where z.want is distinct from z.got),
        'acts', (select coalesce(jsonb_agg(format('%s in_most %s: %s not in log_page_all, %s left out', u.email, a.most, a.strange, a.left_out)), '[]')
                   from a join auth.users u on u.id = a.who where a.strange > 0 or a.left_out > 0))::text;
      rollback;`);
    const got = JSON.parse(out.split('\n').pop()!) as { accounts: number; lines: number; sources: Record<string, number>; pages: Record<string, number>; differ: string[]; acts: string[] };
    assert.ok(got.accounts > 5 && got.lines > 50, `the shapes were planted: ${got.accounts} accounts, ${got.lines} lines`);
    assert.deepEqual(got.differ, [], `${got.differ.length} sources differ:\n${got.differ.slice(0, 20).join('\n')}`);
    assert.deepEqual(got.acts, [], got.acts.join('\n'));
    console.log(`0690 pages: ${got.accounts} accounts, ${got.lines} lines; pages by in_most ${JSON.stringify(got.pages)}; lines by source ${JSON.stringify(got.sources)}`);
  } finally {
    old.drop();
  }
});
