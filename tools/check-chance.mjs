/**
 * Guard: a screen never draws its own chance.
 *
 *   node tools/check-chance.mjs
 *
 * Every draw a screen makes (a card's tilt, a dropped coin, a shuffled tip) reads the `chance` the `Kayfa`
 * context carries, `useKayfa().chance`, so the end-to-end build can seed it and make a run repeat. A component
 * that reads `Math.random()` or `crypto.getRandomValues()` itself is a draw the build cannot seed: the suite
 * goes flaky there and nothing says which file did it. The one place that may read them is engine/ui/chance.ts,
 * which builds the `chance` every other draw reads.
 *
 * The roots read are engine/ui/**, instances/<name>/ui/** and instances/<name>/cards/**. Test files (*.test.*) and
 * stories (*.stories.*) are skipped: a test may use real chance to prove a screen does not need it.
 *
 * The file is read as TypeScript, not as text, so a comment ("never Math.random", in a line, block or JSDoc
 * comment) and a string are never a read, and a URL's `//` or a regex's slashes cannot open a comment that hides
 * a read behind it. What fires, as a read of the property rather than the call, so an alias fires too:
 *
 *   - any `.getRandomValues` or `['getRandomValues']`, on `crypto`, `globalThis.crypto`, or an alias of either
 *     (`const c = globalThis.crypto; c.getRandomValues(a)`, the shape `freshSeed` once had), and a destructured
 *     `{ getRandomValues }`;
 *   - `Math.random`, `Math['random']`, `globalThis.Math.random` (or `window.`, `self.`, `global.`), and a
 *     destructured `const { random } = Math`.
 *
 * `Math` is seen through parentheses and `as`, `!`, `<T>` and `satisfies`. A receiver is not checked for
 * `getRandomValues`, so a mock or a method of that name on anything fires too; a false hit is resolved by
 * renaming the method.
 *
 * What it cannot see: a `Math` or `crypto` reached through a computed name built at run time
 * (`globalThis[name]`), or `random` read off an alias of `Math` (`const M = Math; M.random()`). Those are not
 * accidents; they take a decision to write, and review reads them.
 *
 * Read from git, so an untracked scratch file neither fails the build nor makes it pass. The detection is
 * exported and pure so tools/test-chance.mjs drives every branch red on purpose.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The files the guard reads: the screens' and the cards' sources. */
export const SOURCE = /^(engine\/ui\/|instances\/[^/]+\/(ui|cards)\/).*\.(ts|mts|cts|tsx|js|mjs|cjs)$/;
/** Skipped: tests and stories. */
export const SKIPPED = /\.(test|stories)\.[^/]+$/;
/** The one file that may read the platform's chance. */
export const ALLOWED = 'engine/ui/chance.ts';

const WHY = 'reads the platform\'s chance directly; read `useKayfa().chance` instead, so the end-to-end build can seed it. Only engine/ui/chance.ts may read it.';

const GLOBALS = new Set(['globalThis', 'window', 'self', 'global']);

/** `Math`, or `globalThis.Math` and its kin. */
function isMath(node) {
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node) || ts.isTypeAssertionExpression(node) || ts.isSatisfiesExpression(node)) return isMath(node.expression);
  if (ts.isIdentifier(node)) return node.text === 'Math';
  return ts.isPropertyAccessExpression(node) && node.name.text === 'Math' && ts.isIdentifier(node.expression) && GLOBALS.has(node.expression.text);
}

/** The text of a plain string key (`'random'`, `"random"`, `` `random` ``), else null. */
function keyText(node) {
  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : null;
}

/**
 * Every read of the platform's chance in one file, with its line.
 * @param {string} file @param {string} text
 * @returns {{ line: number, what: string }[]}
 */
function reads(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  /** @type {{ line: number, what: string }[]} */
  const out = [];
  const add = (node, what) => out.push({ line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, what });
  const visit = (node) => {
    if (ts.isPropertyAccessExpression(node)) {
      if (node.name.text === 'getRandomValues') add(node, 'getRandomValues');
      else if (node.name.text === 'random' && isMath(node.expression)) add(node, 'Math.random');
    } else if (ts.isElementAccessExpression(node)) {
      const key = keyText(node.argumentExpression);
      if (key === 'getRandomValues') add(node, 'getRandomValues');
      else if (key === 'random' && isMath(node.expression)) add(node, 'Math.random');
    } else if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
      const key = node.propertyName ? (ts.isIdentifier(node.propertyName) ? node.propertyName.text : keyText(node.propertyName)) : ts.isIdentifier(node.name) ? node.name.text : null;
      const decl = node.parent.parent;
      if (key === 'getRandomValues') add(node, 'getRandomValues');
      else if (key === 'random' && ts.isVariableDeclaration(decl) && decl.initializer && isMath(decl.initializer)) add(node, 'Math.random');
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

/**
 * The faults in a tree of files (path to text): each a read of chance outside engine/ui/chance.ts.
 * @param {Record<string, string>} files
 * @returns {{ file: string, line: number, what: string, why: string }[]}
 */
export function chanceFaults(files) {
  /** @type {{ file: string, line: number, what: string, why: string }[]} */
  const faults = [];
  for (const [file, text] of Object.entries(files)) {
    if (!SOURCE.test(file) || SKIPPED.test(file) || file === ALLOWED) continue;
    for (const r of reads(file, text)) faults.push({ file, line: r.line, what: r.what, why: `${r.what} ${WHY}` });
  }
  return faults;
}

/** The paths the guard reads: sources under the three roots, tests and stories left out. @param {string[]} paths */
export function selectSources(paths) {
  return paths.filter((p) => SOURCE.test(p) && !SKIPPED.test(p));
}

/** @type {ReadonlyArray<readonly [string, RegExp]>} */
const ROOTS = [
  ['engine/ui', /^engine\/ui\//],
  ['instances/*/ui', /^instances\/[^/]+\/ui\//],
  ['instances/*/cards', /^instances\/[^/]+\/cards\//],
];

/**
 * The roots from which no file was read. A guard that read nothing under a root would pass, and every root holds
 * code, so an empty one is a broken read.
 * @param {Record<string, string>} files
 */
export function emptyRoots(files) {
  const paths = Object.keys(files);
  return ROOTS.filter(([, re]) => !paths.some((p) => re.test(p))).map(([name]) => name);
}

/** The tracked sources, read from disk. */
export function treeFiles() {
  const tree = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', cwd: repoRoot }).split('\0').filter(Boolean);
  /** @type {Record<string, string>} */
  const files = {};
  /* ls-files lists a file deleted in the working tree until it is committed; reading it would throw. */
  for (const p of selectSources(tree)) if (fs.existsSync(path.join(repoRoot, p))) files[p] = fs.readFileSync(path.join(repoRoot, p), 'utf8');
  return files;
}

function main() {
  const files = treeFiles();
  const empty = emptyRoots(files);
  if (empty.length) {
    console.error(`  chance: no file was read under ${empty.join(', ')}, which cannot be right; refusing to report a pass on nothing`);
    process.exit(1);
  }
  const faults = chanceFaults(files);
  if (faults.length) {
    console.error(`  chance: ${faults.length} direct read(s) of the platform's chance:`);
    for (const f of faults) console.error(`    ${f.file}:${f.line}  ${f.why}`);
    console.error('  See docs/plans/2026-12-06-deterministic-e2e-design.md, section 2.');
    process.exit(1);
  }
  console.log(`  chance: ${Object.keys(files).length} screen and card file(s), none draws its own chance`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
