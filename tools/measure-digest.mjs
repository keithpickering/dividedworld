#!/usr/bin/env node
/**
 * A measurement, not a check: it fails nothing, it is not a step of tools/build.mjs, and it asserts nothing (its name starts with neither check- nor test-).
 *
 *   DATABASE_URL=postgres://postgres:pg@localhost:5432/postgres node tools/measure-digest.mjs [--fns system_digest,digest_threads,...] [--repeat 3] [--keep]
 *
 * What it answers (docs/plans/2026-11-27-staff-reliability-design.md, D1): how long one call of the staff digest takes on a COLD connection, and how much of
 * that is planning. It replays the migrations into a scratch database as tools/test-sql.mjs does (its buildTemplate), loads the busy week of
 * supabase/tests/fixtures/digest-busy-week.sql (the very file supabase/tests/0433-digest-sees-the-board-scale.sql includes, so the two cannot drift), and in each
 * regime of that test (empty statistics, empty statistics with generic plans, true statistics, true statistics with generic plans) measures, for each function:
 *   - on a FRESH connection, three calls of `select * from fn(...)`: the wall time of each (call 1 is cold: relcache, plan caches and catalog caches empty);
 *   - on another FRESH connection, three times `explain (analyze, summary)` of the function's own statement, lifted from its definition (plpgsql whose last
 *     statement is `with … into result`, a `return query` or a sql body; anything else prints n/a): the planning and execution times. The statement is run inside
 *     a copy of the function (`<fn>__explain`, made in the scratch database) so its variables and arguments are the function's own. Planning time here is the
 *     planning of that one statement; the functions and views it reaches are planned when they run, and count as execution.
 * "true statistics" analyzes the fixture's eight tables only, as the scale test's regime does; "analyzed all" analyzes every table of the database, so the
 * difference of the two rows is what `analyze` on the small tables (settings, boards, card kinds …) changes.
 * The plan and exec columns come from `explain (analyze, buffers, summary)` of that one lifted statement (instrumented, and leaving out the function's other statements), so they need not sum to the call column.
 * Each cell is the median of --repeat runs (default 3). The scratch database is dropped at the end (--keep leaves it and prints its name).
 * Only ever a database on this machine: tools/test-sql.mjs's refusal is used as it is.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { buildTemplate, refusal, withDatabase } from './test-sql.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SINCE = '2050-01-07T12:00:00Z';
const UNTIL = '2050-01-08T12:00:00Z';
const FIXTURE_TABLES = ['acts', 'play_post', 'threads', 'poll_latest_ballots', 'pool_turns', 'pool_answered', 'characters', 'staff_sessions'];

const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback; };
const fns = opt('--fns', 'system_digest').split(',').map((s) => s.trim()).filter(Boolean);
const repeat = Number(opt('--repeat', '3'));
if (!Number.isInteger(repeat) || repeat < 1) { console.error('  measure-digest: --repeat is a positive whole number'); process.exit(2); }
const keep = argv.includes('--keep');

const url = process.env.DATABASE_URL;
const why = refusal(url);
if (why) { console.error(`  measure-digest: ${why}`); process.exit(2); }
const dbName = `kayfabb_measure_${process.pid}_${Date.now()}`;
const scratchUrl = withDatabase(url, dbName);

const median = (xs) => { const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const fmt = (x) => (Number.isFinite(x) ? x.toFixed(x < 10 ? 2 : 1) : 'n/a');

const open = new Set();
async function connect(settings = {}) {
  const c = new pg.Client({ connectionString: scratchUrl });
  c.on('error', () => {});
  await c.connect();
  open.add(c);
  for (const [k, v] of Object.entries(settings)) await c.query(`select set_config($1, $2, false)`, [k, v]);
  return c;
}

const regimes = [
  { label: 'empty statistics', stats: 'empty', generic: false },
  { label: 'empty statistics, generic plans', stats: 'empty', generic: true },
  { label: 'true statistics (fixture tables)', stats: 'true', generic: false },
  { label: 'true statistics, generic plans', stats: 'true', generic: true },
  { label: 'analyzed all tables', stats: 'all', generic: false },
  { label: 'analyzed all tables, generic plans', stats: 'all', generic: true },
];

async function setStats(c, stats) {
  if (stats === 'empty') {
    await c.query(`do $$ declare t text; begin foreach t in array array[${FIXTURE_TABLES.map((t) => `'${t}'`).join(',')}] loop
      delete from pg_statistic where starelid = t::regclass;
      update pg_class set relpages = 0, reltuples = 0 where oid = t::regclass;
    end loop; end $$`);
  } else if (stats === 'true') {
    for (const t of FIXTURE_TABLES) await c.query(`analyze ${t}`);
  } else {
    await c.query('analyze');
  }
}

/** The signature of a function by name (the one overload), its arguments filled the way the busy week reads them. */
async function describe(c, name) {
  const { rows } = await c.query(
    `select p.oid, pg_get_function_identity_arguments(p.oid) as args, p.prosrc, l.lanname,
            (select array_agg(format_type(t, null) order by o) from unnest(p.proargtypes::oid[]) with ordinality as a(t, o)) as types
       from pg_proc p join pg_language l on l.oid = p.prolang where p.pronamespace = 'public'::regnamespace and p.proname = $1`, [name]);
  if (rows.length !== 1) throw new Error(`expected one function, found ${rows.length}`);
  return rows[0];
}

async function callSql(c, name, types) {
  const chars = (await c.query(`select array_agg(id order by name) as ids from (select id, name from characters where name like 'Dsc %' order by name limit 50) z`)).rows[0].ids;
  let ts = 0;
  const params = [];
  const exprs = types.map((t) => {
    if (t === 'timestamp with time zone') { params.push(ts++ === 0 ? SINCE : UNTIL); return `$${params.length}::timestamptz`; }
    if (t === 'integer') { params.push(5); return `$${params.length}::integer`; }
    if (t === 'uuid[]') { params.push(chars); return `$${params.length}::uuid[]`; }
    if (t === 'text') { params.push(''); return `$${params.length}::text`; }
    params.push(null); return `$${params.length}::${t}`;
  });
  return { sql: `select * from ${name}(${exprs.join(', ')})`, params };
}

/** Makes `<name>__explain(<same arguments>) returns setof text`, which runs `explain (analyze, summary)` of the function's statement; null when it cannot lift one. */
async function makeExplain(c, name, info) {
  const target = `${name}__explain`;
  const ex = 'explain (analyze, buffers, summary)';
  if (info.lanname === 'sql') {
    const stmt = info.prosrc.trim().replace(/;\s*$/, '');
    await c.query(`create or replace function ${target}(${info.args}) returns setof text language plpgsql as $f$ declare l text; begin for l in ${ex} ${stmt} loop return next l; end loop; end $f$`);
    return target;
  }
  if (info.lanname !== 'plpgsql') return null;
  const def = (await c.query('select pg_get_functiondef($1::oid) as d', [info.oid])).rows[0].d;
  const into = def.lastIndexOf('into result;');
  if (into >= 0) {
    const begin = def.indexOf('\nbegin\n');
    const start = def.slice(begin).search(/\n {2}with\s*\n/);
    if (begin < 0 || start < 0) return null;
    const from = begin + start + 1;
    const stmt = def.slice(from, into).trimEnd();
    let copy = def.slice(0, from) + `  for ex_line in ${ex}\n${stmt}\n  loop return next ex_line; end loop; return;\n` + def.slice(into + 'into result;'.length);
    copy = copy.replace(/FUNCTION public\.(\w+)\(/, `FUNCTION public.${target}(`).replace(/RETURNS [^\n]+/, 'RETURNS SETOF text').replace(/\ndeclare\n/, '\ndeclare\n  ex_line text;\n');
    copy = copy.replace(/\n {2}return result;/, '').replace(/\n( LANGUAGE plpgsql)\n( STABLE| IMMUTABLE)/i, '\n$1\n VOLATILE');
    await c.query(copy);
    return target;
  }
  const rq = info.prosrc.match(/return query\s*([\s\S]*?);\s*end\b/i);
  if (rq && !/\bdeclare\b/i.test(info.prosrc)) {
    await c.query(`create or replace function ${target}(${info.args}) returns setof text language plpgsql as $f$ declare l text; begin for l in ${ex} ${rq[1]} loop return next l; end loop; end $f$`);
    return target;
  }
  return null;
}

/** The shared blocks (hit + read) of the statement's top node: the first `Buffers:` line of the plan (the planning's own line comes after `Planning:`). */
const blocksOf = (lines) => {
  const l = lines.find((x) => /^\s*Buffers:/.test(x));
  if (!l) return NaN;
  const m = /shared ([^,]*)/.exec(l);
  if (!m) return NaN;
  return [...m[1].matchAll(/(?:hit|read)=(\d+)/g)].reduce((a, x) => a + Number(x[1]), 0);
};
const msOf = (lines, what) => { const m = lines.map((l) => new RegExp(`${what} Time: ([0-9.]+) ms`).exec(l)).find(Boolean); return m ? Number(m[1]) : NaN; };

async function measureFn(name) {
  const setup = await connect();
  const info = await describe(setup, name);
  const { sql, params } = await callSql(setup, name, info.types ?? []);
  const exName = await makeExplain(setup, name, info).catch((err) => { console.error(`  ${name}: explain not lifted: ${err.message.split('\n')[0]}`); return null; });
  const exSql = exName ? sql.replace(`from ${name}(`, `from ${exName}(`) : null;
  const rowsOut = [];
  for (const rg of regimes) {
    await setStats(setup, rg.stats);
    const cells = { call: [[], [], []], plan: [[], [], []], exec: [[], [], []], rows: NaN, blocks: [] };
    for (let r = 0; r < repeat; r++) {
      const settings = rg.generic ? { plan_cache_mode: 'force_generic_plan' } : {};
      const c1 = await connect(settings);
      for (let i = 0; i < 3; i++) {
        const t = performance.now();
        const res = await c1.query(sql, params);
        cells.call[i].push(performance.now() - t);
        cells.rows = res.rowCount;
      }
      await c1.end();
      if (exSql) {
        const c2 = await connect(settings);
        for (let i = 0; i < 3; i++) {
          const lines = (await c2.query(exSql, params)).rows.map((x) => Object.values(x)[0]);
          if (i === 0) cells.blocks.push(blocksOf(lines));
          cells.plan[i].push(msOf(lines, 'Planning'));
          cells.exec[i].push(msOf(lines, 'Execution'));
        }
        await c2.end();
      }
    }
    rowsOut.push({ rg, call: cells.call.map(median), plan: cells.plan.map(median), exec: cells.exec.map(median), blocks: median(cells.blocks), rows: cells.rows });
  }
  await setup.end();
  return { name, exLifted: !!exName, rowsOut };
}

function print({ name, exLifted, rowsOut }) {
  const head = ['regime', 'call 1 (cold)', 'call 2', 'call 3', 'plan 1', 'exec 1', 'plan 2', 'exec 2', 'plan 3', 'exec 3', 'plan/(plan+exec) cold', 'shared blocks cold'];
  const body = rowsOut.map(({ rg, call, plan, exec, blocks }) => [rg.label, ...call.map(fmt), ...[0, 1, 2].flatMap((i) => [fmt(plan[i]), fmt(exec[i])]), exLifted && Number.isFinite(plan[0] + exec[0]) ? `${Math.round((100 * plan[0]) / (plan[0] + exec[0]))}%` : 'n/a', Number.isFinite(blocks) ? String(Math.round(blocks)) : 'n/a']);
  const widths = head.map((h, i) => Math.max(h.length, ...body.map((r) => r[i].length)));
  const line = (r) => r.map((x, i) => (i === 0 ? x.padEnd(widths[i]) : x.padStart(widths[i]))).join('  ');
  console.log(`\n${name} (ms, median of ${repeat} fresh connections; busy week ${SINCE} to ${UNTIL}; ${rowsOut[0].rows} row(s) returned)`);
  console.log(line(head));
  console.log(widths.map((w) => '-'.repeat(w)).join('  '));
  for (const r of body) console.log(line(r));
  const t = rowsOut.find((r) => r.rg.stats === 'true' && !r.rg.generic);
  const a = rowsOut.find((r) => r.rg.stats === 'all' && !r.rg.generic);
  if (t && a) console.log(`analyze of every table vs the fixture's: cold call ${fmt(a.call[0])} vs ${fmt(t.call[0])} ms (x${(a.call[0] / t.call[0]).toFixed(2)})`);
}

let template = null;
const drop = async () => {
  if (!template || keep) return;
  const c = new pg.Client({ connectionString: url });
  for (const x of open) await x.end().catch(() => {});
  try { await c.connect(); await c.query(`drop database if exists ${dbName} with (force)`); } catch (err) { console.error(`  measure-digest: could not drop ${dbName}: ${err.message}`); } finally { await c.end().catch(() => {}); }
};
process.on('SIGINT', async () => { await drop(); process.exit(130); });
process.on('SIGTERM', async () => { await drop(); process.exit(143); });

try {
  console.log(`measure-digest: replaying the migrations into ${dbName} …`);
  template = dbName;
  const built = await buildTemplate(url, dbName, { step: (label, error) => { if (error) console.error(`  ${label}: ${error}`); return !error; } });
  if (!built.ok) { console.error('  measure-digest: the replay failed'); process.exitCode = 1; }
  else {
    console.log('measure-digest: loading the busy week …');
    execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-q', '-X', scratchUrl, '-f', '-'], {
      input: `select set_config('kayfabb.digest_day_rows', 'on', false);\n\\i supabase/tests/fixtures/digest-busy-week.sql\n${FIXTURE_TABLES.map((t) => `alter table ${t} set (autovacuum_enabled = false);`).join('\n')}\n`,
      cwd: repoRoot, stdio: ['pipe', 'inherit', 'inherit'], encoding: 'utf8',
    });
    /* The fixture's temp table sc dies with that session; the rows it made stay. */
    for (const f of fns) {
      try { print(await measureFn(f)); } catch (err) { console.error(`  measure-digest: ${f}: ${err.message}`); process.exitCode = 1; }
    }
    if (keep) console.log(`\nscratch database kept: ${scratchUrl.replace(/\/\/[^@]*@/, '//***@')}`);
  }
} finally {
  await drop();
}
