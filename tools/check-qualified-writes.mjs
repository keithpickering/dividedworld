/**
 * Guard: no function the migrations leave behind holds a DELETE or an UPDATE with no WHERE clause.
 *
 *   node tools/check-qualified-writes.mjs [directory]     (default: supabase/migrations/)
 *
 * A deployed Supabase instance loads pg-safeupdate into every session its `authenticator` role opens
 * (`session_preload_libraries = supautils, safeupdate`), which is every PostgREST request and so every Edge
 * Function's call. safeupdate refuses, at parse analysis, any DELETE or UPDATE whose WHERE is empty
 * ("DELETE requires a WHERE clause", SQLSTATE 21000), and the statements inside a function or a trigger are
 * analyzed in that session too. On 28 November every write that queued a live list failed at commit on dw.gripe:
 * live_lists_flush() (0455), a deferred constraint trigger, drained its queue with a bare
 * `delete from live_list_queue returning ...`, and CI's Postgres, which loads no safeupdate, passed it. No post
 * landed there from the day 0455 was applied.
 *
 * So a function's DELETE or UPDATE says which rows it means, and one that means every row says `where true`, which
 * safeupdate accepts: it tests whether the parsed WHERE is null, never what it says (its source, eradman/pg-safeupdate,
 * and its README's own `WHERE 1=1`). This check holds every function, whoever calls it: a function a cron job runs
 * as postgres today, where no safeupdate is loaded, can be granted to a client tomorrow, and a check that judged
 * who can reach a function would rot with every grant.
 *
 * What it reads: each migration in name order is parsed with Postgres's own parser (libpg-query), and each
 * `create [or replace] function | procedure` is kept under its name and input argument types, so a later definition
 * replaces an earlier one, a `drop function` removes it, and an `alter function ... rename to` or `set schema` moves it with
 * its body; what is judged is the definition the migrations leave.
 * A migration is history ("Leave 0455 as written"), so a bare write an old file holds is fixed by a newer
 * definition, never by editing the file. A `language sql` body is parsed as SQL; a `language plpgsql` body is parsed
 * with the PL/pgSQL parser and every SQL statement in it parsed again. A DELETE or UPDATE anywhere in a statement,
 * a data-modifying WITH included, is judged by the same test safeupdate makes: the statement's WHERE is null.
 * Statements a migration runs at its top level, and DO blocks, are not judged: they run once, as the role that
 * applies migrations, which loads no safeupdate. A string handed to EXECUTE is not read; a dynamic statement is
 * the author's to qualify, and no migration holds a `create rule`, whose actions this check does not read.
 *
 * A body the parser cannot read is a fault, not a pass: a guard that skips what it cannot read reports perfect
 * agreement over what it never saw. The PL/pgSQL parser runs with no catalog, so it cannot resolve a field of a
 * `table%rowtype` variable; such a declaration is read again as `record`, whose fields are resolved at run time,
 * which changes no statement's WHERE.
 *
 * `writeFaults` takes `[{ name, sql }]` in order, so tools/test-qualified-writes.mjs drives it red without the
 * repository; the command's exit status is what the build reads: 0 clean, 1 faults.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadModule, parseSync, parsePlPgSQLSync } from 'libpg-query';

await loadModule();

const here = path.dirname(fileURLToPath(import.meta.url));

/** A type as a key: its name without a pg_catalog or public schema, and its array bounds. */
function typeKey(t) {
  const tn = t?.TypeName ?? t;
  const names = (tn?.names ?? []).map((n) => n.String?.sval ?? '?');
  while (names.length > 1 && (names[0] === 'pg_catalog' || names[0] === 'public')) names.shift();
  return names.join('.') + (tn?.pct_type ? '%type' : '') + '[]'.repeat((tn?.arrayBounds ?? []).length);
}

/** A function's name without a public schema. */
export function nameKey(list) {
  const names = (list ?? []).map((n) => n.String?.sval ?? '?');
  if (names.length > 1 && names[0] === 'public') names.shift();
  return names.join('.');
}

/** The key of a `create function`: its name and the types of its input arguments, as Postgres identifies it. */
export function createKey(stmt) {
  const ins = (stmt.parameters ?? [])
    .map((p) => p.FunctionParameter)
    .filter((p) => !['FUNC_PARAM_OUT', 'FUNC_PARAM_TABLE'].includes(p.mode))
    .map((p) => typeKey(p.argType));
  return `${nameKey(stmt.funcname)}(${ins.join(', ')})`;
}

/** The function an `ObjectWithArgs` names: { name, args } with args null for a bare name (no argument list), which names every overload. */
function objectFunction(w) {
  const name = nameKey(w.objname);
  if (w.args_unspecified) return { name, args: null };
  const args = (w.objfuncargs ?? []).length
    ? w.objfuncargs.map((a) => a.FunctionParameter).filter((p) => !['FUNC_PARAM_OUT', 'FUNC_PARAM_TABLE'].includes(p.mode)).map((p) => typeKey(p.argType))
    : (w.objargs ?? []).map(typeKey);
  return { name, args };
}

/** The keys of `defined` an `ObjectWithArgs` names: one, or every overload of a bare name. */
export function namedKeys(defined, w) {
  const { name, args } = objectFunction(w);
  if (args !== null) return defined.has(`${name}(${args.join(', ')})`) ? [`${name}(${args.join(', ')})`] : [];
  return [...defined.keys()].filter((k) => k.startsWith(name + '('));
}

/** Moves each function an `ObjectWithArgs` names to the name `rename` gives it, keeping its definition: a rename or a schema move keeps the body. */
export function moveFunctions(defined, w, rename) {
  for (const key of namedKeys(defined, w)) {
    const at = key.indexOf('(');
    const entry = defined.get(key);
    defined.delete(key);
    defined.set(rename(key.slice(0, at)) + key.slice(at), entry);
  }
}

export const ROUTINES = ['OBJECT_FUNCTION', 'OBJECT_PROCEDURE', 'OBJECT_ROUTINE'];

/** Every DELETE or UPDATE under a parse tree with no WHERE, as "DELETE from t". */
export function bareWrites(tree) {
  const out = [];
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    for (const [k, v] of Object.entries(node)) {
      if ((k === 'DeleteStmt' || k === 'UpdateStmt') && v && !v.whereClause) {
        out.push(`${k === 'DeleteStmt' ? 'DELETE from' : 'UPDATE of'} ${v.relation?.relname ?? '?'}`);
      }
      walk(v);
    }
  };
  walk(tree);
  return out;
}

/** The SQL statements of a PL/pgSQL tree: each expression parsed as a statement (parseMode 0). Expressions and assignments cannot hold a DELETE or an UPDATE. */
function plpgsqlStatements(tree) {
  const out = [];
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    for (const [k, v] of Object.entries(node)) {
      if (k === 'PLpgSQL_expr' && typeof v?.query === 'string' && (v.parseMode ?? 0) === 0) out.push(v.query);
      else walk(v);
    }
  };
  walk(tree);
  return out;
}

const option = (stmt, name) => (stmt.options ?? []).map((o) => o.DefElem).find((d) => d?.defname === name);

/** What is wrong with one function's definition, as a list of sentences without the function's name. */
function definitionFaults(stmt, text) {
  const language = option(stmt, 'language')?.arg?.String?.sval?.toLowerCase();
  if (stmt.sql_body) return bareWrites(stmt.sql_body).map((w) => `${w} has no WHERE clause`);
  const body = option(stmt, 'as')?.arg?.List?.items?.[0]?.String?.sval;
  if (body === undefined) return [];
  if (language === 'sql') {
    try {
      return bareWrites(parseSync(body)).map((w) => `${w} has no WHERE clause`);
    } catch (e) {
      return [`its body cannot be parsed (${e.message}), so its writes cannot be read`];
    }
  }
  if (language !== 'plpgsql') return [];
  let tree;
  try {
    tree = parsePlPgSQLSync(text);
  } catch (first) {
    try {
      tree = parsePlPgSQLSync(text.replace(/\b([a-z_][a-z0-9_]*)\s+[a-z_][a-z0-9_."]*%rowtype\b/gi, '$1 record'));
    } catch {
      return [`its body cannot be parsed as PL/pgSQL (${first.message}), so its writes cannot be read`];
    }
  }
  const out = [];
  for (const query of plpgsqlStatements(tree)) {
    let parsed;
    try {
      parsed = parseSync(query);
    } catch (e) {
      out.push(`its statement \`${query.slice(0, 60)}\` cannot be parsed (${e.message}), so its writes cannot be read`);
      continue;
    }
    for (const w of bareWrites(parsed)) out.push(`${w} has no WHERE clause`);
  }
  return out;
}

/**
 * The faults of a migration history, given as [{ name, sql }] in the order the migrations apply: each function the history
 * leaves defined whose body holds a DELETE or an UPDATE with no WHERE, or that cannot be read.
 */
export function writeFaults(files) {
  const defined = new Map();
  const faults = [];
  for (const { name, sql } of files) {
    let stmts;
    try {
      stmts = parseSync(sql).stmts ?? [];
    } catch (e) {
      faults.push(`${name}: cannot be parsed (${e.message}), so the functions it defines cannot be read`);
      continue;
    }
    const bytes = Buffer.from(sql, 'utf8');
    for (const raw of stmts) {
      /** @type {any} A raw statement of the parse tree, one key naming its kind. */
      const stmt = raw.stmt ?? {};
      if (stmt.CreateFunctionStmt) {
        const s = stmt.CreateFunctionStmt;
        const start = raw.stmt_location ?? 0;
        const text = bytes.subarray(start, raw.stmt_len ? start + raw.stmt_len : bytes.length).toString('utf8');
        defined.set(createKey(s), { file: name, stmt: s, text });
      } else if (stmt.DropStmt && ROUTINES.includes(stmt.DropStmt.removeType)) {
        for (const o of stmt.DropStmt.objects ?? []) for (const k of namedKeys(defined, o.ObjectWithArgs)) defined.delete(k);
      } else if (stmt.RenameStmt && ROUTINES.includes(stmt.RenameStmt.renameType)) {
        const to = stmt.RenameStmt.newname;
        moveFunctions(defined, stmt.RenameStmt.object.ObjectWithArgs, (name) => (name.includes('.') ? name.slice(0, name.lastIndexOf('.') + 1) : '') + to);
      } else if (stmt.AlterObjectSchemaStmt && ROUTINES.includes(stmt.AlterObjectSchemaStmt.objectType)) {
        const to = stmt.AlterObjectSchemaStmt.newschema;
        moveFunctions(defined, stmt.AlterObjectSchemaStmt.object.ObjectWithArgs, (name) => (to === 'public' ? '' : to + '.') + name.slice(name.lastIndexOf('.') + 1));
      }
    }
  }
  for (const [key, { file, stmt, text }] of [...defined].sort(([a], [b]) => a.localeCompare(b))) {
    for (const f of definitionFaults(stmt, text)) {
      faults.push(f.endsWith('cannot be read')
        ? `${key}, as ${file} defines it: ${f}; a guard does not pass what it cannot read. Write the body so Postgres's parser reads it, in a new migration that replaces the function`
        : `${key}, as ${file} defines it: ${f}; deployed sessions load pg-safeupdate, which refuses it (SQLSTATE 21000). Say which rows it means, or \`where true\` for every row, in a new migration that replaces the function`);
    }
  }
  return { faults, functions: defined.size };
}

function main() {
  const dir = path.resolve(process.argv[2] ?? path.join(here, '..', 'supabase', 'migrations'));
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort() : [];
  if (!names.length) {
    console.error(`  qualified-writes: no migrations in ${dir}`);
    process.exit(1);
  }
  const { faults, functions } = writeFaults(names.map((name) => ({ name, sql: fs.readFileSync(path.join(dir, name), 'utf8') })));
  if (faults.length) {
    console.error(`  qualified-writes: ${faults.length} fault(s):`);
    for (const f of faults) console.error(`    ${f}`);
    process.exit(1);
  }
  console.log(`  qualified-writes: ${functions} function(s) across ${names.length} migration(s), each DELETE and UPDATE with a WHERE`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
