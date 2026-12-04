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
 * may, so it passed over 0466, and the release of 2026-12-04 stopped on it in production (issue linked from 0466's
 * header). 0368 had met the same thing and loaded the library by hand; nothing held the next migration to it.
 *
 * So, in each migration, every `create` or `alter` statement that attaches a setting `<extension>.<name>` must come after
 * a statement in the same file that loads that extension's library: the push may hold this file alone, so an earlier
 * file's load is not counted. What loads a library was measured as a role that is not a superuser, and is listed in
 * LOADERS per extension. For pg_trgm: a top-level call of one of its functions (`select extensions.word_similarity('a',
 * 'b');`, as 0368 and 0466 do), a fresh `create extension pg_trgm`, or an index on a trigram operator class. `create
 * extension if not exists` does not count (over an extension already there it loads nothing), and nothing inside a
 * comment, a string or a dollar-quoted body counts (a function's body is not run when the function is made). A setting
 * of an extension LOADERS does not list is a fault of its own, which says to add the extension's loader there.
 *
 * `settingFaults` takes a file's name and text, so tools/test-extension-settings.mjs drives it red without a folder; the
 * command reads the folder, and its exit status is what the build reads.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** For each extension whose settings a migration attaches, the statements that load its library (read on a statement with comments, strings and bodies blanked). */
export const LOADERS = {
  pg_trgm: [
    /^\s*select\b[\s\S]*?\b(?:extensions\.)?(?:similarity|word_similarity|strict_word_similarity|show_trgm|show_limit)\s*\(/i,
    /^\s*create\s+extension\s+(?!if\s+not\s+exists\b)"?pg_trgm"?\b/i,
    /^\s*create\s+(?:unique\s+)?index\b[\s\S]*\b(?:gin|gist)_trgm_ops\b/i,
  ],
};

/**
 * The text with every comment, string literal and dollar-quoted body blanked to spaces (newlines kept), so offsets and
 * line numbers are the original's and nothing inside them is read as a statement. Double-quoted identifiers are kept:
 * a setting's name may be one.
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
      const end = sql.indexOf('*/', i + 2);
      const stop = end === -1 ? sql.length : end + 2;
      wipe(i, stop);
      i = stop;
    } else if (c === "'") {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'" && sql[j + 1] === "'") j += 2;
        else if (sql[j] === "'") break;
        else j++;
      }
      wipe(i + 1, j);
      i = j + 1;
    } else if (c === '"') {
      const end = sql.indexOf('"', i + 1);
      i = end === -1 ? sql.length : end + 1;
    } else if (c === '$') {
      const tag = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i))?.[0];
      if (!tag) {
        i++;
        continue;
      }
      const end = sql.indexOf(tag, i + tag.length);
      const stop = end === -1 ? sql.length : end + tag.length;
      wipe(i + tag.length, end === -1 ? sql.length : end);
      i = stop;
    } else {
      i++;
    }
  }
  return out.join('');
}

/** A setting of an extension attached in a statement: `set <ext>.<name> to|=`, the name bare or double-quoted whole. */
const ATTACHED = /\bset\s+(?:"([a-z_][a-z0-9_$]*)\.([a-z_][a-z0-9_$]*)"|([a-z_][a-z0-9_$]*)\.([a-z_][a-z0-9_$]*))\s*(?:to\b|=)/gi;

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
      const extension = (m[1] ?? m[3]).toLowerCase();
      const setting = `${extension}.${(m[2] ?? m[4]).toLowerCase()}`;
      const where = `${name}:${lineOf(at + m.index)}`;
      if (!(extension in LOADERS)) {
        faults.push(`${where}: sets ${setting}, and no statement that loads ${extension}'s library is known to this check: add one to LOADERS in tools/check-extension-settings.mjs, measured as a role that is not a superuser`);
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
