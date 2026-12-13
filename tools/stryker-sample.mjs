/**
 * A Stryker ignorer plugin for tools/check-mutants.mjs: it leaves out every mutant that is not one of the check's picks
 * (design docs/plans/2026-12-13-mutation-sample-design.md, section 5). Stryker's `mutate` takes a pick's span, which places
 * a mutant on every node inside the span; this ignorer, named in `ignorers` and loaded through `plugins`, takes those
 * out again, so a real run mutates the picks and nothing else. It is outside the build (loaded by Stryker in a child),
 * and tools/test-mutants.mjs drives it through real runs on the fixtures.
 *
 * The picks are in the JSON file STRYKER_SAMPLE_FILE names (the one place a value reaches a Stryker plugin without being
 * a Stryker option): an array of `{ file, start: { line, column }, end: { line, column } }`, Babel form (lines 1-based,
 * columns 0-based), which is what a node's `loc` is. The file is read once, when the plugin is made. When the variable is
 * set and the file cannot be read, the plugin fails loudly, with a message that names the variable and the path: a run
 * that mutated more than its picks, silently, would be worse than one that does not start. File names are compared
 * normalized (a leading `./` dropped, backslashes as `/`).
 *
 * A node inside a pick's span is ignored unless it is the pick (its `loc` equals the span) or an ancestor of one (its
 * `loc` holds the span): a pick on a line inside another pick's span (a block on line 1, a comparison on line 2) is
 * placed, and what lies between them is left alone. A node's file is `path.hub.file.opts.filename`, made relative to
 * `process.cwd()` when it is absolute (inside Stryker's sandbox, the instrumenter is given the path relative to the
 * sandbox, which is the process's working directory; tools/test-mutants.mjs holds this on a real run).
 *
 * It also returns the module-string reason where `isModuleString` holds, so a run places no mutant that the enumeration
 * (`enumerateMutants`) left out, and the two cannot disagree. It never throws on a node with no `loc`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { declareValuePlugin, PluginKind } from '@stryker-mutator/api/plugin';
import { isModuleString, MODULE_STRING_REASON } from './check-mutants.mjs';

export const NOT_IN_SAMPLE_REASON = 'not in the mutation sample';

/** Whether location `a` lies inside `b` (both `{ line, column }`-pairs as `{ start, end }`). */
const before = (p, q) => p.line < q.line || (p.line === q.line && p.column <= q.column);
const within = (inner, outer) => before(outer.start, inner.start) && before(inner.end, outer.end);

/** A file name as the picks spell it: normalized, backslashes as `/`, no leading `./`. */
const normalize = (name) => path.normalize(name.replace(/\\/g, '/')).replace(/^(?:\.\/)+/, '');

/** The picks, by file, from the file STRYKER_SAMPLE_FILE names; none when the variable is not set. An unreadable file is an error that names the variable and the path. */
function readPicks() {
  const byFile = new Map();
  const file = process.env.STRYKER_SAMPLE_FILE;
  if (!file) return byFile;
  let picks;
  try { picks = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`STRYKER_SAMPLE_FILE is set to ${file}, which cannot be read as the run's picks: ${e.message}`); }
  for (const p of picks) {
    const key = normalize(p.file);
    if (!byFile.has(key)) byFile.set(key, []);
    byFile.get(key).push({ start: p.start, end: p.end });
  }
  return byFile;
}

/** @param {Map<string, { start: { line: number, column: number }, end: { line: number, column: number } }[]>} byFile */
export function makeSampleIgnorer(byFile) {
  return {
    shouldIgnore(nodePath) {
      if (isModuleString(nodePath)) return MODULE_STRING_REASON;
      const loc = nodePath.node?.loc;
      if (!loc) return undefined;
      let filename = nodePath.hub?.file?.opts?.filename;
      if (typeof filename !== 'string') return undefined;
      if (path.isAbsolute(filename)) filename = path.relative(process.cwd(), filename);
      const picks = byFile.get(normalize(filename));
      if (!picks) return undefined;
      const node = { start: loc.start, end: loc.end };
      let inside = false;
      for (const pick of picks) {
        if (within(pick, node)) return undefined; /* a pick (its span is the node's), or an ancestor of one */
        if (within(node, pick)) inside = true;
      }
      return inside ? NOT_IN_SAMPLE_REASON : undefined;
    },
  };
}

export const strykerPlugins = [declareValuePlugin(PluginKind.Ignore, 'sample', makeSampleIgnorer(readPicks()))];
