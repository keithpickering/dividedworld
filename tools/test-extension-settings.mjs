/**
 * Tests for the guard in tools/check-extension-settings.mjs.
 *
 *   node tools/test-extension-settings.mjs
 *
 * The guard fails a migration that attaches an extension's setting (a function's `set pg_trgm.… to …`, or an
 * `alter … set`) before anything in the same file loads that extension's library. Each case runs the check over a
 * file's text, through its function, and the red ones over a scratch folder through the command too, whose exit code is
 * what the build reads. The first red case is 0466 as it stood when the release of 2026-12-04 stopped on it. Which
 * statements count as loading pg_trgm was measured on Postgres 16 as a role that is not a superuser: a fresh
 * `create extension`, a trigram index (even on an empty table) and a top-level call load it; `create extension if not
 * exists` over an extension already there, and a call inside a function body, do not.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { settingFaults } from './check-extension-settings.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, 'check-extension-settings.mjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'extension-settings-'));
let pass = 0;
const failures = [];

function check(name, condition, detail = '') {
  if (condition) {
    pass++;
    console.log('  PASS  ' + name);
  } else {
    failures.push(name + (detail ? '  <- ' + detail : ''));
    console.log('  FAIL  ' + name + (detail ? '  <- ' + detail : ''));
  }
  return Boolean(condition);
}

/** A scratch folder holding one migration with this text; the command's result over it. */
function run(caseName, sql) {
  const dir = path.join(root, caseName);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '0001_case.sql'), sql);
  return spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
}

/** A clean file: the function finds nothing. */
function clean(name, sql) {
  const faults = settingFaults('0001_case.sql', sql);
  check(name, faults.length === 0, JSON.stringify(faults));
}

/** One poison: the function names it (matching `want`), and the command exits 1 saying so. */
function red(name, sql, want) {
  const faults = settingFaults('0001_case.sql', sql);
  if (check(name, faults.some((f) => want.test(f)), JSON.stringify(faults))) {
    const c = run(name.replace(/\W+/g, '-').slice(0, 60), sql);
    check('  and the command exits 1 naming it', c.status === 1 && want.test(c.stderr), `${c.status} ${c.stderr}`);
  }
}

/** A function whose header attaches the threshold, in the form pg_get_functiondef writes (0466) or by hand (0117). */
const defined = `CREATE FUNCTION public.search_suggest_threads(prefix text, in_board uuid, exclude_system boolean, most integer)
 RETURNS TABLE(id uuid, title text, board uuid)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET "pg_trgm.word_similarity_threshold" TO '0.3'
 SET plan_cache_mode TO 'force_generic_plan'
AS $function$
begin
  return query select t.id, t.title, t.board from threads t
   order by extensions.word_similarity($1, t.title) desc;
end
$function$;
`;
const byHand = `create function public.search_threads(q text) returns setof uuid
language sql stable set search_path = public, pg_temp set pg_trgm.word_similarity_threshold = '0.3' as $$
  select id from threads where q operator(extensions.<%) title
$$;
`;
const load = `-- pg_trgm's settings are known only once its library is loaded in the session.\nselect extensions.word_similarity('a', 'b');\n\n`;

try {
  red('0466 as it stood: the threshold set with nothing before it that loads pg_trgm',
    `-- Part 1\n\ndrop function public.search_suggest_threads(text, uuid, boolean, integer);\n\n${defined}`,
    /0001_case\.sql:10: sets pg_trgm\.word_similarity_threshold before anything in this file loads pg_trgm's library/);
  clean('the same file with a top-level call of a pg_trgm function before it, as 0368 does', load + defined);
  clean('a call not qualified by its schema loads it too', `select word_similarity('a', 'b');\n${defined}`);
  clean('a fresh create extension loads it', `create extension pg_trgm with schema extensions;\n${byHand}`);
  clean('a trigram index loads it, as 0117 does', `create index threads_title_trgm on threads using gin (fold_text(title) extensions.gin_trgm_ops);\n${byHand}`);
  clean('a gist trigram index loads it too', `create index t_gist on threads using gist (title gist_trgm_ops);\n${byHand}`);
  red('create extension if not exists, over an extension already there, loads nothing',
    `create extension if not exists pg_trgm with schema extensions;\n${byHand}`, /sets pg_trgm\.word_similarity_threshold before anything/);
  red('a call inside a function body is not run when the function is made, so it loads nothing',
    `create function public.warm() returns real language plpgsql as $$ begin return extensions.word_similarity('a', 'b'); end $$;\n${byHand}`,
    /sets pg_trgm\.word_similarity_threshold before anything/);
  red('a call in a comment loads nothing', `-- select extensions.word_similarity('a', 'b');\n/* select word_similarity('a','b'); */\n${byHand}`,
    /sets pg_trgm\.word_similarity_threshold before anything/);
  red('a call inside a string loads nothing', `comment on function public.warm() is 'select word_similarity(''a'', ''b'');';\n${byHand}`,
    /sets pg_trgm\.word_similarity_threshold before anything/);
  red('a load after the setting is too late', byHand + load, /0001_case\.sql:2: sets pg_trgm\.word_similarity_threshold/);
  red('alter function … set names it', `alter function public.search_threads(text) set "pg_trgm.similarity_threshold" = '0.4';\n`,
    /0001_case\.sql:1: sets pg_trgm\.similarity_threshold before anything/);
  red('alter role … set names it', `alter role authenticated set pg_trgm.word_similarity_threshold to '0.3';\n`,
    /sets pg_trgm\.word_similarity_threshold before anything/);
  red('a setting of an extension with no known loader is named with what to do',
    `create function public.f() returns int language sql set auto_explain.log_min_duration = '10' as $$ select 1 $$;\n`,
    /sets auto_explain\.log_min_duration, and no statement that loads auto_explain's library is known to this check: add one to LOADERS/);
  clean('a setting with no dot is not an extension\'s', `create function public.f() returns int language sql set search_path = public set jit = off as $$ select 1 $$;\n`);
  clean('set local inside a function body is not read', `create function public.f() returns int language plpgsql as $$ begin set local pg_trgm.similarity_threshold = 0.1; return 1; end $$;\n`);
  clean('a set_config call is not an attached setting', `select set_config('pg_trgm.similarity_threshold', '0.1', true);\n`);
  clean('a dollar quote with a tag holds its body to the matching tag', `create function public.f() returns text language sql as $body$ select '$$ set pg_trgm.x = 1 $$' $body$;\n`);
  check('two settings with no load are both named', settingFaults('0001_case.sql', byHand + defined).length === 2);

  const ok = run('clean', load + defined);
  check('a clean folder: the command exits 0', ok.status === 0 && /1 migration\(s\)/.test(ok.stdout), `${ok.status} ${ok.stderr}`);
  const emptyDir = path.join(root, 'empty');
  fs.mkdirSync(emptyDir);
  const empty = spawnSync(process.execPath, [script, emptyDir], { encoding: 'utf8' });
  check('a folder with no migrations exits 1 as having none', empty.status === 1 && /no migrations/.test(empty.stderr), `${empty.status} ${empty.stderr}`);

  const real = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  check('the real supabase/migrations/ is clean', real.status === 0, real.stderr);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

console.log(`\n  extension-settings: ${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('  test-extension-settings: FAILED\n    ' + failures.join('\n    '));
  process.exit(1);
}
