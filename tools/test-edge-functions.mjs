/**
 * tools/check-edge-functions.mjs's `problems()`, driven red on purpose.
 *
 *   node tools/test-edge-functions.mjs
 *
 * Every case starts from the real config.toml, functions and migrations read from disk and breaks
 * exactly one thing, because a guard proved against a synthetic fixture proves only that it can
 * read the fixture. The cases that break something start from the real files with a
 * `[functions.conceal]` table added in memory where the real config.toml has none, so each
 * complaint they expect is the one they planted and not the one the real files carried while
 * conceal had no table (issue #646); once it has one, they start from the real files as they are.
 * The last case asserts the untouched real files pass, so a `problems()` that has gone quiet fails
 * here rather than reading as green.
 */
import fs from 'node:fs';
import { graceOf, lockOf, problems as check, readContext, readFiles } from './check-edge-functions.mjs';

const REAL = readFiles();
const REAL_CONTEXT = await readContext();
/** `problems` for a case: the real job list and grace, unless the case plants another. */
const problems = (files, context = REAL_CONTEXT) => check(files, context);
const CONFIG = 'supabase/config.toml';
/** The real files with conceal's table present, so a case's own complaint is the only one. */
const BASE = /^\s*\[functions\.conceal\]/m.test(REAL[CONFIG] ?? '')
  ? REAL
  : { ...REAL, [CONFIG]: `${REAL[CONFIG]}\n[functions.conceal]\nverify_jwt = false\n` };

let failures = 0;

/** The lock a deno.json asks for, or undefined where it is not JSON. */
const lockFor = (json) => {
  try {
    return JSON.stringify(lockOf(JSON.parse(json).imports, JSON.parse(REAL['package-lock.json'])));
  } catch {
    return undefined;
  }
};
/** The base with one file changed by `fn` over its text. */
const change = (path, fn) => {
  if (!(path in BASE)) throw new Error(`${path} is not among the real files`);
  return { ...BASE, [path]: fn(BASE[path]) };
};
const without = (path) => {
  const copy = { ...BASE };
  delete copy[path];
  return copy;
};
/** A migration after every real one that schedules `job` posting to `fn`, with one header and a body. */
const schedule = (job, fn, header = `'apikey', s.secret`, body = `'{}'::jsonb`) => `
create function schedule_${job.replace(/\W/g, '_')}() returns bigint language plpgsql as $$
begin
  return cron.schedule('${job}', '* * * * *', $job$
    select net.http_post(
      url := s.base || '/functions/v1/${fn}',
      headers := jsonb_build_object('Content-Type', 'application/json', ${header}),
      body := ${body}
    )
    from (select 'x' as base, 'y' as secret) s
  $job$);
end $$;
`;
/** A SQL job's schedule function, as 0450 writes them: the work, then the record, then the row noted. */
const sqlJob = (job, command = `select public.work(); select public.record_job_run(''${job}'');`, note = true) => `
create function schedule_${job.replace(/\W/g, '_')}() returns bigint language plpgsql as $$
declare id bigint;
begin
  id := cron.schedule('${job}', '* * * * *', '${command}');
  ${note ? `perform note_job_scheduled('${job}');` : ''}
  return id;
end $$;
`;
/** The real job list and grace with one more job in both. */
const withJob = (job) => ({ jobs: [...REAL_CONTEXT.jobs, job], grace: { ...REAL_CONTEXT.grace, [job]: 10 } });
const LATER = 'supabase/migrations/9998_later.sql';
const LATEST = 'supabase/migrations/9999_latest.sql';

/** @param {string} name @param {Record<string,string>} files @param {RegExp} expected */
function red(name, files, expected, context) {
  const found = problems(files, context);
  if (found.some((p) => expected.test(p))) {
    console.log(`ok    ${name}`);
    return;
  }
  failures += 1;
  console.error(`FAIL  ${name}`);
  console.error(`      expected a complaint matching ${expected}`);
  console.error(found.length ? `      got:${found.map((f) => `\n        - ${f}`).join('')}` : '      got: no complaints at all');
}

/** @param {string} name @param {Record<string,string>} files */
function quiet(name, files, context) {
  const found = problems(files, context);
  if (found.length === 0) {
    console.log(`ok    ${name}`);
    return;
  }
  failures += 1;
  console.error(`FAIL  ${name}`);
  console.error(`      expected no complaints, got:${found.map((f) => `\n        - ${f}`).join('')}`);
}

/* ---- E1: every function is deployed with verify_jwt = false ---- */
red('settle has no table', change(CONFIG, (t) => t.replace('[functions.settle]\nverify_jwt = false\n', '')), /E1 function settle has no \[functions\.settle\] table/);
red('settle says verify_jwt = true', change(CONFIG, (t) => t.replace('[functions.settle]\nverify_jwt = false', '[functions.settle]\nverify_jwt = true')), /E1 function settle has verify_jwt = true/);
red('settle has verify_jwt only in a comment', change(CONFIG, (t) => t.replace('[functions.settle]\nverify_jwt = false', '[functions.settle]\n# verify_jwt = false')), /E1 function settle's table has no verify_jwt setting/);
red('settle\'s verify_jwt sits under a later, unrelated header', change(CONFIG, (t) => t.replace('[functions.settle]\nverify_jwt = false', '[functions.settle]\n[auth.extra]\nverify_jwt = false')), /E1 function settle's table has no verify_jwt setting/);
red('a new function folder has no table', { ...BASE, 'supabase/functions/later/index.ts': 'export {};\n' }, /E1.*later/);
quiet('a commented-out table is no table', change(CONFIG, (t) => `${t}\n# [functions.zzz]\n# verify_jwt = false\n`));
quiet('_shared is not a function', { ...BASE, 'supabase/functions/_shared/index.ts': 'export {};\n' });

/* ---- E2: every table names a function ---- */
red('a table for a function that is gone', change(CONFIG, (t) => `${t}\n[functions.gone]\nverify_jwt = false\n`), /E2.*gone/);

/* ---- E3: every job's function exists ---- */
red('a job posts to a function that is not there', { ...BASE, [LATER]: schedule('kayfabb-ghost', 'ghost') }, /E3.*ghost/);
red('a job unscheduled and then scheduled again in one file is a job', { ...BASE, [LATER]: `select cron.unschedule('kayfabb-ghost');\n${schedule('kayfabb-ghost', 'ghost')}` }, /E3.*ghost/);
red('a job whose body is in another dollar tag, with an inner );', {
  ...BASE,
  [LATER]: `select cron.schedule('kayfabb-ghost', '* * * * *', $body$ select foo(1); select net.http_post(url := s.base || '/functions/v1/ghost', headers := jsonb_build_object('apikey', s.secret)) $body$);\n`,
}, /E3.*ghost/);
red('a job whose schedule is an expression and whose body is in another dollar tag, with an inner );', {
  ...BASE,
  // The form settle, meet, chatter and staff have: the schedule read from a setting, never a plain string.
  [LATER]: `select cron.schedule('kayfabb-ghost', setting('ghostCron') #>> '{}', $body$ select foo(1); select net.http_post(url := s.base || '/functions/v1/ghost', headers := jsonb_build_object('apikey', s.secret)) $body$);\n`,
}, /E3.*ghost/);
quiet('a job unscheduled in upper case is no job', { ...BASE, [LATER]: `${schedule('kayfabb-ghost', 'ghost')}\nselect CRON.UNSCHEDULE('kayfabb-ghost');` });
red('a job scheduled in upper case', { ...BASE, [LATER]: schedule('kayfabb-ghost', 'ghost').replace('cron.schedule', 'CRON.SCHEDULE') }, /E3.*ghost/);
red('a job whose one command posts to two functions', {
  ...BASE,
  [LATER]: schedule('kayfabb-two', 'settle', undefined, `jsonb_build_object('then', s.base || '/functions/v1/ghost')`),
}, /E3.*ghost/);

/* ---- E4: a job sends apikey and no Authorization ---- */
red('conceal is rescheduled with an Authorization header and no apikey', {
  ...BASE,
  [LATER]: schedule('kayfabb-conceal', 'conceal', `'Authorization', 'Bearer ' || s.secret`),
}, /E4.*kayfabb-conceal.*does not send the jobs key/);
red('conceal is rescheduled with neither header', {
  ...BASE,
  [LATER]: schedule('kayfabb-conceal', 'conceal', `'X-Other', 'y'`),
}, /E4.*kayfabb-conceal.*does not send the jobs key/);
red('conceal is rescheduled with apikey only in its body', {
  ...BASE,
  [LATER]: schedule('kayfabb-conceal', 'conceal', `'X-Other', 'y'`, `'{"apikey":1}'::jsonb`),
}, /E4.*kayfabb-conceal.*does not send the jobs key/);
red('conceal is rescheduled with both headers', {
  ...BASE,
  [LATER]: schedule('kayfabb-conceal', 'conceal', `'apikey', s.secret, 'Authorization', 'Bearer ' || s.secret`),
}, /E4.*kayfabb-conceal.*Authorization header/);

/* ---- E5: a job's function asks for the jobs key ---- */
red('mail no longer calls fromTheService', change('supabase/functions/mail/handler.ts', (t) => t.replaceAll('fromTheService', 'fromSomeone')), /E5.*mail/);
red('mail calls fromTheService only in a test', {
  ...change('supabase/functions/mail/handler.ts', (t) => t.replaceAll('fromTheService', 'fromSomeone')),
  'supabase/functions/mail/core.test.ts': 'if (!fromTheService(request, key)) throw new Error();\n',
}, /E5.*mail/);

const MAIL = 'supabase/functions/mail/handler.ts';
const noCall = (t) => t.replaceAll('fromTheService', 'fromSomeone');
red('mail names the call only in a trailing line comment', change(MAIL, (t) => `${noCall(t)}\nconst a = 1; // fromTheService(request, env.jobs)\n`), /E5.*mail/);
red('mail names the call only in a block comment', change(MAIL, (t) => `${noCall(t)}\n/* fromTheService(request, env.jobs) */\n`), /E5.*mail/);
red('mail names the call only in a string', change(MAIL, (t) => `${noCall(t)}\nconst a = "fromTheService(";\n`), /E5.*mail/);
quiet('a /* inside a string does not hide mail\'s real call', change(MAIL, (t) => {
  if (!/^export const handle/m.test(t)) throw new Error('mail/handler.ts has no handle line');
  // The `*/` in the trailing line comment is what an old block-comment strip would run to.
  return `${t.replace(/^(export const handle)/m, 'const g = "a/*";\n$1')}\n// done */\n`;
}));

/* ---- a check over nothing ---- */
red('config.toml is missing', without(CONFIG), /config\.toml/);
red('no function at all', Object.fromEntries(Object.entries(BASE).filter(([p]) => !/^supabase\/functions\/[^/]+\/index\.ts$/.test(p))), /holds no function/);

/* ---- what is not a complaint ---- */
// 0004's settlement job sent an Authorization header; 0071 scheduled it again without. Only the last counts.
if (!/authorization/i.test(REAL['supabase/migrations/0004_schedule.sql'] ?? '')) {
  failures += 1;
  console.error('FAIL  the superseded-job case needs 0004 to still hold an Authorization header');
}
quiet('0004\'s Authorization job is superseded by 0071', BASE);
quiet('a job scheduled and then unscheduled is no job', {
  ...BASE,
  [LATER]: schedule('kayfabb-ghost', 'ghost'),
  [LATEST]: `select cron.unschedule('kayfabb-ghost');\n`,
});
quiet('a job named only in a -- comment is no job', { ...BASE, [LATER]: `-- ${schedule('kayfabb-ghost', 'ghost').trim().replaceAll('\n', ' ')}\n` });
quiet('a job named only in a block comment is no job', { ...BASE, [LATER]: `/*${schedule('kayfabb-ghost', 'ghost')}*/\n` });
quiet('a job scheduled and then unscheduled in one file is no job', { ...BASE, [LATER]: `${schedule('kayfabb-ghost', 'ghost')}\nselect cron.unschedule('kayfabb-ghost');\n` });
quiet('a SQL job whose command names no function is not held to E3 to E5', { ...BASE, [LATER]: sqlJob('kayfabb-nothing') }, withJob('kayfabb-nothing'));

/* ---- E6: a job records that it ran ---- */
const CONCEAL = 'supabase/functions/conceal/handler.ts';
red('conceal\'s handler is not wrapped in asJob', change(CONCEAL, (t) => t.replace('asJob(', 'unwrapped(')), /E6.*conceal.*asJob\(/);
red('conceal\'s handler records as mail', change(CONCEAL, (t) => t.replace("asJob('kayfabb-conceal'", "asJob('kayfabb-mail'")), /E6.*kayfabb-conceal/);
red('conceal names asJob only in a comment', change(CONCEAL, (t) => `${t.replace('asJob(', 'unwrapped(')}\n// asJob('kayfabb-conceal', handle)\n`), /E6.*kayfabb-conceal/);
red('conceal names asJob only in a string', change(CONCEAL, (t) => `${t.replace('asJob(', 'unwrapped(')}\nconst a = "asJob('kayfabb-conceal'";\n`), /E6.*kayfabb-conceal/);
const SQL_JOBS = 'supabase/migrations/0450_job_health.sql';
/* The migration that last schedules the mail job. */
const MAIL_JOB = 'supabase/migrations/0670_idle_jobs.sql';
const TICK = "'select public.system_tick(); select public.record_job_run(''kayfabb-system-tick'');'";
red('system-tick records as another job', change(SQL_JOBS, (t) => t.replace("record_job_run(''kayfabb-system-tick'')", "record_job_run(''kayfabb-view-counts'')")), /E6.*kayfabb-system-tick.*another job/);
red('system-tick records before its work', change(SQL_JOBS, (t) => t.replace(TICK, "'select public.record_job_run(''kayfabb-system-tick''); select public.system_tick();'")), /E6.*kayfabb-system-tick.*after/);
red('system-tick never records', change(SQL_JOBS, (t) => t.replace(TICK, "'select public.system_tick();'")), /E6.*kayfabb-system-tick.*record_job_run/);

/* A job whose whole command calls a procedure that commits as it goes: the record is in the procedure. */
{
  const LOG = 'supabase/migrations/0692_nightly_log_check.sql';
  const RECORD = "perform public.record_job_run('kayfabb-log-check');";
  red("log-check's procedure never records", change(LOG, (t) => t.replace(RECORD, 'null;')), /E6.*kayfabb-log-check.*never calls/);
  red("log-check's procedure records as another job", change(LOG, (t) => t.replace(RECORD, RECORD.replace('log-check', 'mail'))), /E6.*kayfabb-log-check.*another job/);
  red("log-check's procedure records before its first commit", change(LOG, (t) => t.replace('perform public.start_landed_check();', `${RECORD} perform public.start_landed_check();`)), /E6.*kayfabb-log-check.*before its work/);
  red('log-check calls a procedure no migration makes', change(LOG, (t) => t.replace('create procedure public.check_landed()', 'create procedure public.check_other()')), /E6.*kayfabb-log-check.*no migration makes/);
}

/* ---- E7: the job list, the grace and the heartbeat's row ---- */
{
  // The ghost: scheduled, in no JOBS, in no grace, and its row never noted. Three complaints, one each.
  const ghost = problems({ ...BASE, [LATER]: sqlJob('kayfabb-ghost', undefined, false) }).filter((p) => /kayfabb-ghost/.test(p));
  const want = [/E7.*kayfabb-ghost.*JOBS/, /E7.*kayfabb-ghost.*jobGraceMinutes/, /E7.*kayfabb-ghost.*note_job_scheduled/];
  if (ghost.length === 3 && want.every((re) => ghost.some((p) => re.test(p)))) console.log('ok    a ghost job draws three complaints');
  else {
    failures += 1;
    console.error('FAIL  a ghost job draws three complaints');
    console.error(`      got:${ghost.length ? ghost.map((f) => `\n        - ${f}`).join('') : ' none'}`);
  }
}
red('a scheduled job the engine does not list', { ...BASE, [LATER]: sqlJob('kayfabb-ghost') }, /E7.*kayfabb-ghost.*JOBS/);
red('a scheduled job with no grace', { ...BASE, [LATER]: sqlJob('kayfabb-ghost') }, /E7.*kayfabb-ghost.*jobGraceMinutes/, { jobs: [...REAL_CONTEXT.jobs, 'kayfabb-ghost'], grace: REAL_CONTEXT.grace });
/* The engine's default grace serves a job the settings leave out (a new one, until the functions that read the settings know it), and a setting stands over it. */
{
  const graces = (jobs, settings) => JSON.stringify(graceOf(jobs, settings));
  const got = graces([{ name: 'a', defaultGraceMinutes: 10 }, { name: 'b', defaultGraceMinutes: 30 }, { name: 'c' }], { b: 5 });
  if (got === '{"a":10,"b":5}') console.log('ok    a job left out of the settings has the engine\'s default grace, and one with neither has none');
  else {
    failures += 1;
    console.error(`FAIL  the graces read: ${got}`);
  }
}
red('a job whose schedule does not note its row', { ...BASE, [LATER]: sqlJob('kayfabb-ghost', undefined, false) }, /E7.*kayfabb-ghost.*note_job_scheduled/, withJob('kayfabb-ghost'));
red('mail\'s schedule function stops noting its row', change(MAIL_JOB, (t) => t.replaceAll("perform note_job_scheduled('kayfabb-mail');", '')), /E7.*kayfabb-mail.*note_job_scheduled/);
quiet('a job named by an insert into job_runs needs no note', { ...change(MAIL_JOB, (t) => t.replaceAll("perform note_job_scheduled('kayfabb-mail');", '')), [LATER]: `insert into job_runs (job) values ('kayfabb-mail');\n` });
red('an engine job that no migration schedules', BASE, /E7.*kayfabb-phantom.*schedule/, withJob('kayfabb-phantom'));
red('an engine job whose schedule was removed', { ...BASE, [LATER]: `select cron.unschedule('kayfabb-conceal');\n` }, /E7.*kayfabb-conceal.*schedule/);

/* ---- E8: a bare import is in the function's import map, at package.json's exact version ---- */
{
  /* A planted function folder, so these cases ask nothing of the real folders that have a map. */
  const DIR = 'supabase/functions/planted';
  const PKG = 'package.json';
  const version = JSON.parse(REAL[PKG] ?? '{"dependencies":{}}').dependencies['@atproto/oauth-client'];
  const NAME = '@atproto/oauth-client';
  const USE = `import { OAuthClient } from '${NAME}';\n`;
  const map = (imports) => JSON.stringify({ imports: { ...imports, 'deno.lock': './deno.lock' } });
  const MAP = map({ [NAME]: `npm:${NAME}@${version}` });
  // A planted function has the lock its own map asks for, so a case's complaint is the one it planted.
  const lock = fs.readFileSync('supabase/functions/connect/deno.lock', 'utf8');
  const planted = (ts = USE, json = MAP, more = {}) => ({ ...BASE, [`${DIR}/a.ts`]: ts, ...(json === null ? {} : { [`${DIR}/deno.json`]: json, [`${DIR}/deno.lock`]: lockFor(json) ?? lock }), ...more });

  quiet('a mapped bare import is whole', planted());
  red('a bare import with no map', planted(USE, null), /E8.*@atproto\/oauth-client.*no deno\.json/);
  red('a bare import the map does not name', planted(USE, map({})), /E8.*does not name/);
  red('a function with an index.ts is held too', change('supabase/functions/mail/handler.ts', (t) => `${USE}${t}`), /mail\/handler\.ts: E8.*no deno\.json/);
  for (const [what, ts] of [
    ['a type-only import', `import type { X } from 'zod';\n`],
    ['an export from', `export * from 'zod';\n`],
    ['a side-effect import', `import 'zod';\n`],
    ['a dynamic import', `const z = await import('zod');\n`],
  ]) red(`${what} is read`, planted(`${USE}${ts}`), /E8.*zod.*does not name/);
  red('a range in the map', planted(USE, map({ [NAME]: `npm:${NAME}@^${version}` })), /E8.*must be "npm:@atproto\/oauth-client@/);
  red('a version that differs from package.json', planted(USE, map({ [NAME]: `npm:${NAME}@0.0.1` })), /E8.*must be "npm:@atproto\/oauth-client@/);
  red('an entry that names another package', planted(USE, map({ [NAME]: `npm:zod@${version}` })), /E8.*must be "npm:@atproto\/oauth-client@/);
  red('package.json gives a range', planted(USE, MAP, { [PKG]: REAL[PKG]?.replace(`"${NAME}": "${version}"`, `"${NAME}": "^${version}"`) }), /E8.*package\.json gives .*not an exact version/);
  red('a package that is not in package.json\'s dependencies', planted(USE, MAP, { [PKG]: '{"devDependencies":{}}' }), /E8.*not in package\.json's dependencies/);
  quiet('a subpath keeps its package\'s version', planted(`import x from '${NAME}/sub/path';\n`, map({ [`${NAME}/sub/path`]: `npm:${NAME}@${version}/sub/path` })));
  red('an entry nothing imports', planted('export {};\n'), /planted\/deno\.json: E8 nothing imports/);
  for (const direct of [`npm:${NAME}@${version}`, 'jsr:@std/path', 'https://esm.sh/zod']) {
    red(`a direct ${direct.split(':')[0]}: specifier`, planted(`${USE}import y from '${direct}';\n`), /E8.*goes round the import map/);
  }
  red('a bare import in _shared', { ...BASE, 'supabase/functions/_shared/planted.ts': USE }, /_shared\/planted\.ts: E8.*_shared has no import map/);
  red('a deno.json that is not JSON', planted(USE, '{ "imports": '), /planted\/deno\.json: E8 this file is not JSON/);
  quiet('relative and node: imports need no entry', planted(`${USE}import a from './b.ts';\nimport c from '../_shared/d.ts';\nimport fs from 'node:fs';\n`));
  quiet('an import in a comment or a string is none', planted(`${USE}// import z from 'zod';\n/* import('zod') */\nconst a = "import z from 'zod'";\nconst b = \`\nexport * from 'zod';\n\`;\nconst c = db.from('zod');\n`));
  quiet('an import in a test file or a test kit is not held', planted(USE, MAP, { [`${DIR}/a.test.ts`]: `import z from 'zod';\n`, [`${DIR}/a-test-kit.ts`]: `import z from 'zod';\n` }));
  red('an entry only a test uses is unused', planted('export {};\n', MAP, { [`${DIR}/a.test.ts`]: USE }), /E8.*nothing imports/);
}

/* ---- E9: a deploy takes the versions package-lock.json has, all the way down ---- */
{
  const DIR = 'supabase/functions/connect';
  const MAP = `${DIR}/deno.json`;
  const LOCK = `${DIR}/deno.lock`;
  const locked = (fn) => {
    const lock = JSON.parse(fs.readFileSync(LOCK, 'utf8'));
    fn(lock);
    return { ...BASE, [LOCK]: JSON.stringify(lock) };
  };
  const zod = Object.keys(JSON.parse(fs.readFileSync(LOCK, 'utf8')).npm).find((k) => k.startsWith('zod@'));

  red('a function with packages and no lock', without(LOCK), /E9.*no deno\.lock/);
  red('a lock the map does not send', change(MAP, (t) => t.replace(/,\s*"deno\.lock": "\.\/deno\.lock"/, '')), /E9.*"deno\.lock": "\.\/deno\.lock"/);
  red('a package the lock leaves out', locked((l) => delete l.npm[zod]), /E9.*does not list zod@/);
  red('a package the lock lists at another version', locked((l) => {
    l.npm['zod@0.0.1'] = l.npm[zod];
    delete l.npm[zod];
  }), /E9.*lists zod@0\.0\.1, which/);
  red('another tarball', locked((l) => (l.npm[zod].integrity = 'sha512-other')), /E9.*zod@.* differs/);
  red('a specifier left behind', locked((l) => (l.specifiers = {})), /E9.*specifiers/);
  red('a lock that is not JSON', { ...BASE, [LOCK]: '{' }, /E9.*not JSON/);
  // Every copy under connect's packages: npm nests them, beside the root's zod 4.
  red('package-lock.json moved on', change('package-lock.json', (t) => t.replaceAll(`"version": "${zod.slice(4)}"`, '"version": "3.99.0"')), /E9.*does not list zod@3\.99\.0/);
}

/* ---- the real files hold the shape ---- */
const real = problems(REAL);
if (real.length === 0) console.log('ok    the real files hold the shape');
else {
  failures += 1;
  console.error('FAIL  the real files hold the shape');
  for (const p of real) console.error(`        - ${p}`);
}

if (failures) {
  console.error(`\n${failures} case${failures === 1 ? '' : 's'} failed`);
  process.exit(1);
}
console.log('\nall cases pass');
