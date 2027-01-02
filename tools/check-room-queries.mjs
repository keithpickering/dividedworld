/**
 * Guard: no stylesheet asks the window whether the page is narrow.
 *
 *   node tools/check-room-queries.mjs
 *
 * The narrow layout hangs on the root's `data-kb-room` (engine/ui/room.ts), which is the window's own answer to
 * `(max-width: 40em)` except beside the side HUD, where it is the room the rail leaves. A rule under a width query of its own
 * is right wherever no rail stands, and beside one draws the wide layout in a narrow room, with nothing failing. So a width
 * query at 40em, or at 40.0625em (where its inverse starts), or the same line in px (640px; 640.02px or 641px), is a fault in every stylesheet under engine/ui and instances,
 * however it is written: `max-width`, `min-width`, range syntax, negated, joined with other conditions, nested, or on an
 * `@import`. A `rem` in a query is the same length as an `em` and counts too. A `@container` query asks its own box and is
 * let through, as is any other width.
 *
 * The stylesheets are read with comments taken out, from git, so an untracked scratch file neither fails the build nor makes
 * it pass. The detection is exported and pure so tools/test-room-queries.mjs drives it red.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The files the guard reads. */
export const SHEET = /^(engine\/ui|instances)\/.*\.css$/;

/** The narrow layout's line, and where its inverse starts: in em (a `rem` in a query is the same length), and in px. */
const LINES = [40, 40.0625];
const PX_LINES = [640, 640.02, 641];

/** @param {string} prelude  an `@media` or `@import` rule's words, up to its brace or semicolon */
function asksTheLine(prelude) {
  /* One condition at a time (the innermost brackets), so a height at 40em beside some width is not read as a width. */
  return (prelude.toLowerCase().match(/\([^()]*\)/g) ?? []).some((condition) =>
    /width/.test(condition) && [...condition.matchAll(/(?<![\w.])(\d*\.?\d+)(r?em|px)(?![\w-])/g)].some((m) => (m[2] === 'px' ? PX_LINES : LINES).includes(Number(m[1]))));
}

/**
 * @param {Record<string, string>} files  path (repo-relative, forward slashes) to source text
 * @returns {{ file: string, line: number, query: string }[]}
 */
export function roomQueryFaults(files) {
  /** @type {{ file: string, line: number, query: string }[]} */
  const faults = [];
  for (const [file, text] of Object.entries(files)) {
    if (!SHEET.test(file)) continue;
    /* Comments out, kept as spaces and newlines so a line number stays the file's. */
    const css = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
    for (const m of css.matchAll(/@(?:media|import)\b[^{;]*/gi)) {
      if (asksTheLine(m[0])) faults.push({ file, line: css.slice(0, m.index).split('\n').length, query: m[0].replace(/\s+/g, ' ').trim() });
    }
  }
  return faults;
}

export function treeFiles() {
  const tree = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', cwd: repoRoot }).split('\0').filter(Boolean);
  /** @type {Record<string, string>} */
  const files = {};
  for (const p of tree) if (SHEET.test(p) && fs.existsSync(path.join(repoRoot, p))) files[p] = fs.readFileSync(path.join(repoRoot, p), 'utf8');
  return files;
}

function main() {
  const files = treeFiles();
  /* A guard reading nothing would pass; the base sheet and the thread's are always there. */
  if (!('engine/ui/base.css' in files) || !('engine/ui/thread/thread.css' in files)) {
    console.error('  room-queries: the base stylesheet or the thread\'s was not read, which cannot be right; refusing to report a pass on nothing');
    process.exit(1);
  }
  const faults = roomQueryFaults(files);
  if (faults.length) {
    console.error(`  room-queries: ${faults.length} width query(ies) ask the window whether the page is narrow:`);
    for (const f of faults) console.error(`    ${f.file}:${f.line}  ${f.query}`);
    console.error('  Drop the width from the query, keeping any other condition, and put `:where(:root[data-kb-room=\'narrow\']) ` (or `\'wide\'` for its inverse) before each of its selectors (engine/ui/room.ts).');
    process.exit(1);
  }
  console.log(`  room-queries: ${Object.keys(files).length} stylesheet(s), no width query at the narrow layout's line`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
