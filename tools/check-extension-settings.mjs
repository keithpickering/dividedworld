/**
 * Guard: a migration that attaches an extension's setting loads that extension's library first, in the same file.
 *
 *   node tools/check-extension-settings.mjs [directory]     (default: supabase/migrations/)
 *
 * A setting with a dot in its name (`pg_trgm.word_similarity_threshold`) belongs to an extension, and Postgres knows it
 * only once the extension's library is loaded in the session. Until then it is a placeholder, and since Postgres 15 a
 * role that is not a superuser may not attach a placeholder to a function (`create function … set`, `alter function …
 * set`) or to a role or a database: "permission denied to set parameter". On Supabase, `postgres`, the role `supabase
 * db push` runs as, is not a superuser. The SQL suite (tools/test-sql.mjs) replays the migrations as a superuser, which
 * may, so it passed over 0466, and the release of 2026-12-04 stopped on it in production (issue #1437). 0368 had met
 * the same thing and loaded the library by hand; nothing held the next migration to it.
 *
 * So, in each migration, every `create` or `alter` statement that attaches a setting `<extension>.<name>` must come after
 * a statement in the same file that loads that extension's library: the push may hold this file alone, so an earlier
 * file's load is not counted. What loads a library was measured as a role that is not a superuser, and is listed in
 * LOADERS per extension. For pg_trgm: a top-level `select` of one of its functions on constant arguments and nothing
 * else (`select extensions.word_similarity('a', 'b');`, as 0368 and 0466 do), a `create extension pg_trgm`, or a
 * `create index` on a trigram operator class. Neither `create` counts with `if not exists`: over an extension or an
 * index already there, as on a deployed database, it loads nothing. Nothing inside a comment, a string, a dollar-quoted
 * body or a `begin atomic` body counts, since a function's body is not run when the function is made. A setting of a
 * name LOADERS does not list is a fault of its own.
 *
 * What it cannot see: a `do` block's body is blanked like any other, so a `perform` there that would load the library
 * is not counted (the fault says to use the plain `select`), and an `alter`/`create` run from inside one, or by
 * `execute`, is not read at all. No migration does either; a setting attached that way is for the push itself to refuse.
 *
 * `settingFaults` takes a file's name and text, so tools/test-extension-settings.mjs drives it red without a folder; the
 * command reads the folder, and its exit status is what the build reads.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** For each extension whose settings a migration attaches, the statements that load its library (read on a statement with comments, strings and bodies blanked, so a string argument reads as a quote, spaces and a quote). */
export const LOADERS = {
  pg_trgm: [
    // A call with constant arguments only and nothing after it: Postgres evaluates it whatever the rows, so it is certainly run.
    /^\s*select\s+(?:extensions\.)?(?:similarity|word_similarity|strict_word_similarity|show_trgm|show_limit)\s*\(\s*(?:' *'\s*(?:,\s*' *'\s*)*)?\)\s*$/i,
    // `if not exists` is not matched: over an extension or an index already there, as on a deployed database, it loads nothing.
    /^\s*create\s+extension\s+"?pg_trgm"?\b/i,
    /^\s*create\s+(?:unique\s+)?index\s+(?!if\s+not\s+exists\b)[\s\S]*\b(?:gin|gist)_trgm_ops\b/i,
  ],
};

/**
 * The text with every comment, string literal and body blanked to spaces (newlines kept), so offsets and line numbers
 * are the original's and nothing inside them is read as a statement or splits one: block comments nest, an E string
 * takes backslash escapes, a dollar quote runs to its own tag, and a `begin atomic` body runs to the `end` that closes
 * it (counting each `case` and `begin` inside it). A double-quoted identifier is kept, since a setting's name may be one,
 * except for any `;` in it.
 */
export function blank(sql) {
  const out = sql.split('');
  const wipe = (from, to) => {
    for (let k = from; k < to; k++) if (out[k] !== '\n') out[k] = ' ';
  };
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    if (c === '-' && sql[i + 1] === '-') {
      const end = sql.indexOf('\n', i);
      const stop = end === -1 ? sql.length : end;
      wipe(i, stop);
      i = stop;
    } else if (c === '/' && sql[i + 1] === '*') {
      let depth = 0;
      let j = i;
      while (j < sql.length) {
        if (sql[j] === '/' && sql[j + 1] === '*') (depth++, (j += 2));
        else if (sql[j] === '*' && sql[j + 1] === '/') {
          depth--;
          j += 2;
          if (depth === 0) break;
        } else j++;
      }
      wipe(i, j);
      i = j;
    } else if (c === "'") {
      const escapes = /[eE]/.test(sql[i - 1] ?? '') && !/[A-Za-z0-9_]/.test(sql[i - 2] ?? '');
      let j = i + 1;
      while (j < sql.length) {
        if (escapes && sql[j] === '\\') j += 2;
        else if (sql[j] === "'" && sql[j + 1] === "'") j += 2;
        else if (sql[j] === "'") break;
        else j++;
      }
      wipe(i + 1, j);
      i = j + 1;
    } else if (c === '"') {
      const end = sql.indexOf('"', i + 1);
      const stop = end === -1 ? sql.length : end + 1;
      for (let k = i; k < stop; k++) if (out[k] === ';') out[k] = ' ';
      i = stop;
    } else if (c === '$' && !/[A-Za-z0-9_]/.test(sql[i - 1] ?? '')) {
      const tag = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i, i + 64))?.[0];
      if (!tag) {
        i++;
        continue;
      }
      const end = sql.indexOf(tag, i + tag.length);
      wipe(i + tag.length, end === -1 ? sql.length : end);
      i = end === -1 ? sql.length : end + tag.length;
    } else {
      i++;
    }
  }
  return blankAtomic(out.join(''));
}

/** Each `begin atomic … end` body blanked, on text whose comments and strings are blanked already, so its words are only keywords and names. */
function blankAtomic(text) {
  const out = text.split('');
  const word = /\b(begin\s+atomic|case|begin|end)\b/gi;
  const opener = /\bbegin\s+atomic\b/gi;
  for (let m; (m = opener.exec(text)); ) {
    const from = m.index + m[0].length;
    word.lastIndex = from;
    let depth = 1;
    let stop = text.length;
    for (let w; (w = word.exec(text)); ) {
      if (/^end$/i.test(w[1])) depth--;
      else depth++;
      if (depth === 0) {
        stop = w.index;
        break;
      }
    }
    for (let k = from; k < stop; k++) if (out[k] !== '\n') out[k] = ' ';
    opener.lastIndex = stop;
  }
  return out.join('');
}

const IDENT = String.raw`(?:"([a-z_][a-z0-9_$]*)"|([a-z_][a-z0-9_$]*))`;
/** A setting of an extension attached in a statement: `set <ext>.<name> to|=|from current`, the name quoted whole, part by part, or bare. */
const ATTACHED = new RegExp(String.raw`\bset\s+(?:"([a-z_][a-z0-9_$]*)\.([a-z_][a-z0-9_$]*)"|${IDENT}\.${IDENT})\s*(?:to\b|=|from\s+current\b)`, 'gi');

/** The faults in one migration, each naming the file, the line and the setting. */
export function settingFaults(name, sql) {
  const text = blank(sql);
  const lineOf = (offset) => text.slice(0, offset).split('\n').length;
  const loaded = new Set();
  const faults = [];
  let start = 0;
  for (const piece of text.split(';')) {
    const at = start;
    start += piece.length + 1;
    for (const [extension, loaders] of Object.entries(LOADERS)) {
      if (loaders.some((re) => re.test(piece))) loaded.add(extension);
    }
    if (!/^\s*(?:create|alter)\b/i.test(piece)) continue;
    for (const m of piece.matchAll(ATTACHED)) {
      const extension = (m[1] ?? m[3] ?? m[4]).toLowerCase();
      const setting = `${extension}.${(m[2] ?? m[5] ?? m[6]).toLowerCase()}`;
      const where = `${name}:${lineOf(at + m.index)}`;
      if (!(extension in LOADERS)) {
        faults.push(`${where}: sets ${setting}, which is no extension's that LOADERS knows. If ${extension} is an extension, add the statement that loads its library to LOADERS in tools/check-extension-settings.mjs, measured as a role that is not a superuser; if it is not, Supabase's postgres can never attach it (there is no library to load), so the setting must go`);
      } else if (!loaded.has(extension)) {
        faults.push(`${where}: sets ${setting} before anything in this file loads ${extension}'s library; on Supabase, where postgres is not a superuser, the push stops with "permission denied to set parameter". Load it first in this file, e.g. a top-level \`select extensions.word_similarity('a', 'b');\` for pg_trgm`);
      }
    }
  }
  return faults;
}

function main() {
  const dir = path.resolve(process.argv[2] ?? path.join(repoRoot, 'supabase', 'migrations'));
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.sql')).sort() : [];
  if (names.length === 0) {
    console.error(`  extension-settings: no migrations: ${dir} is missing or holds no .sql file, so there is nothing to check`);
    process.exit(1);
  }
  const faults = names.flatMap((n) => settingFaults(n, fs.readFileSync(path.join(dir, n), 'utf8')));
  if (faults.length) {
    console.error(`  extension-settings: ${faults.length} fault(s) in ${dir}:`);
    for (const f of faults) console.error(`    ${f}`);
    process.exit(1);
  }
  console.log(`  extension-settings: ${names.length} migration(s), each loading an extension's library before attaching its settings`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
