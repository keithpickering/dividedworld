/**
 * Guard: a board story's scripted moves go through engine/ui/story-moves.ts, so the harness knows when they are done.
 *
 *   node tools/check-story-moves.mjs
 *
 * A board story opens what it shows as a player would: it waits for its world, then presses a mark and a dialog enters. Between
 * the seed and the press nothing animates, so a harness that waits for the page to settle (e2e/settled.ts) read the story before
 * its press, and axe judged a dialog's text mid-entrance (six runs of e2e/a11y.spec.ts at varying widths, after the frames became
 * panes). The helpers mark the root `data-kb-story-busy` while a move is pending and the harness waits for the mark to clear; a
 * story that runs a timer or presses outside them leaves the mark clear while its move is still to come.
 *
 * What is read: every tracked `*.board.stories.tsx` under engine/ and instances/ (the stories the end-to-end story route serves,
 * web/src/data/fixtures/stories.tsx). Other stories are opened only in Storybook, where nothing reads the mark.
 *
 * What is refused:
 *   - a timer: a call of `setTimeout`, `setInterval` or `requestAnimationFrame`, bare or on `window`, `globalThis` or `self`, anywhere in
 *     the file. A story waits through `storyWait`, polls through `storyPoll` or `useStoryMove`, defers through `storyLater` and repeats
 *     through `storyLoop`.
 *   - a move: a call of `.click()`, `.dispatchEvent(...)`, `.scrollIntoView(...)`, `.scrollBy(...)` or `.scrollTo(...)` that is not
 *     inside a function handed to one of the helpers (`useStoryMove`, `storyPoll`, `storyLater`, `storyLoop`, `storyWork`), nor inside
 *     a story's `play` (which the route never runs: Storybook's own runner waits for it), nor inside a named function that only plays,
 *     helpers' arguments, or other such functions, use (a step a story hands to `storyLoop` by name).
 *
 * What it cannot see:
 *   - a move made through another name (`const press = (b) => b.click()` handed in from a module that is not a story, or a
 *     userEvent call outside a play), or a state change that is not a DOM move (`play.arm(key)` in an effect). A move that comes
 *     after a seed is held anyway when the story's press goes through `useStoryMove`, which holds the mark from the component's mount.
 *   - names are matched by text in the file, not by scope: a local that shadows a helper's name counts as the helper.
 *   It reads no database, so "a test that builds its own subject" has nothing to say here.
 *
 * Read from git, so an untracked scratch file neither fails the build nor makes it pass. The detection is exported and pure so
 * tools/test-story-moves.mjs drives every branch red on purpose.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The files the guard reads: the board stories under engine/ and instances/. */
export const READ = /^(?:engine|instances)\/(?:.*\/)?[^/]*\.board\.stories\.tsx$/;

const TIMERS = new Set(['setTimeout', 'setInterval', 'requestAnimationFrame']);
const GLOBALS = new Set(['window', 'globalThis', 'self']);
const MOVES = new Set(['click', 'dispatchEvent', 'scrollIntoView', 'scrollBy', 'scrollTo']);
const HELPERS = new Set(['useStoryMove', 'storyPoll', 'storyLater', 'storyLoop', 'storyWork']);

/** The name a call's callee ends in, and the expression it is called on (null for a bare call). */
function callee(call) {
  let e = call.expression;
  while (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e)) e = e.expression;
  if (ts.isIdentifier(e)) return { name: e.text, on: null };
  if (ts.isPropertyAccessExpression(e)) return { name: e.name.text, on: e.expression };
  return { name: null, on: null };
}

/** True for a timer call: bare, or on window, globalThis or self. */
function isTimer(call) {
  const { name, on } = callee(call);
  if (!name || !TIMERS.has(name)) return false;
  return on === null || (ts.isIdentifier(on) && GLOBALS.has(on.text));
}

/** True for a move: `.click()`, `.dispatchEvent(...)`, `.scrollIntoView(...)`, `.scrollBy(...)`, `.scrollTo(...)` on something. */
function isMove(call) {
  const { name, on } = callee(call);
  return name !== null && MOVES.has(name) && (on !== null || name === 'scrollBy' || name === 'scrollTo');
}

/** True when the node sits in an argument of a helper call. */
function inHelper(node) {
  for (let n = node; n.parent; n = n.parent) {
    const p = n.parent;
    if (ts.isCallExpression(p) && p.arguments.includes(n)) {
      const { name } = callee(p);
      if (name && HELPERS.has(name)) return true;
    }
  }
  return false;
}

/** True when the node sits in the value of a `play` property (a story's play). */
function inPlay(node) {
  for (let n = node; n.parent; n = n.parent) {
    const p = n.parent;
    if ((ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p)) && p.name && ts.isIdentifier(p.name) && p.name.text === 'play') return true;
  }
  return false;
}

/** The names of the functions the node sits in, innermost first: `function f`, or `const f = () => ...` (an anonymous function has none). */
function namesAround(node) {
  const names = [];
  for (let n = node.parent; n; n = n.parent) {
    if (ts.isFunctionDeclaration(n) && n.name) names.push(n.name.text);
    else if ((ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && ts.isVariableDeclaration(n.parent) && ts.isIdentifier(n.parent.name)) names.push(n.parent.name.text);
  }
  return names;
}

/**
 * Every timer, and every move outside the helpers, in a set of files, as `{ path, line, what, message }`; [] is clean. Files the
 * guard does not read are skipped, so a caller may pass the whole tree.
 * @param {{ path: string, text: string }[]} files
 */
export function storyMoveFaults(files) {
  const out = [];
  for (const { path: file, text } of files) {
    if (!READ.test(file)) continue;
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    /* Every use of a name that is not its own declaration, for working out which top-level functions only plays call. */
    const uses = new Map();
    const visitNames = (node) => {
      if (ts.isIdentifier(node)) {
        const p = node.parent;
        const declares = (ts.isFunctionDeclaration(p) || ts.isVariableDeclaration(p)) && p.name === node;
        const member = ts.isPropertyAccessExpression(p) && p.name === node;
        if (!declares && !member) uses.set(node.text, [...(uses.get(node.text) ?? []), node]);
      }
      ts.forEachChild(node, visitNames);
    };
    visitNames(source);
    /* A function every use of which is in a play, in a helper's argument, or in another such function: what it moves, a play or a helper made. */
    const onlyFromMoves = (name, seen = new Set()) => {
      if (seen.has(name)) return false;
      seen.add(name);
      const at = uses.get(name) ?? [];
      return at.length > 0 && at.every((u) => inPlay(u) || inHelper(u) || namesAround(u).some((outer) => outer !== name && onlyFromMoves(outer, new Set(seen))));
    };
    const report = (node, what, fix) => {
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      out.push({ path: file, line, what, message: `${file}:${line}  ${what}; ${fix} (engine/ui/story-moves.ts)` });
    };
    const visit = (node) => {
      if (ts.isCallExpression(node)) {
        if (isTimer(node)) {
          report(node, `a ${callee(node).name} in a board story`, 'wait with storyWait, poll with storyPoll or useStoryMove, defer with storyLater, repeat with storyLoop');
        } else if (isMove(node) && !inHelper(node) && !inPlay(node)) {
          if (!namesAround(node).some((name) => onlyFromMoves(name))) report(node, `a .${callee(node).name}() outside the story-move helpers`, 'make it inside useStoryMove, storyPoll or storyLater, so the harness waits for it');
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return out;
}

/** The tracked files the guard reads, from disk, as `{ path, text }`. */
export function treeFiles() {
  const tree = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', cwd: repoRoot }).split('\0').filter(Boolean);
  return tree.filter((p) => READ.test(p) && fs.existsSync(path.join(repoRoot, p))).map((p) => ({ path: p, text: fs.readFileSync(path.join(repoRoot, p), 'utf8') }));
}

function main() {
  const files = treeFiles();
  /* A guard reading nothing would pass; the engine and the instance both have board stories, so an empty read is a broken read. */
  if (!files.some((f) => f.path.startsWith('engine/')) || !files.some((f) => f.path.startsWith('instances/'))) {
    console.error('  story-moves: no board story was read under engine/ or instances/, which cannot be right; refusing to report a pass on nothing');
    process.exit(1);
  }
  const faults = storyMoveFaults(files);
  if (faults.length) {
    console.error(`  story-moves: ${faults.length} scripted move(s) the harness cannot wait for:`);
    for (const f of faults) console.error(`    ${f.message}`);
    console.error('  A board story\'s timers and presses go through engine/ui/story-moves.ts, which marks the page busy until they have run;\n  e2e/settled.ts waits for the mark to clear before it reads the story.');
    process.exit(1);
  }
  console.log(`  story-moves: ${files.length} board story file(s), every timer and press through the story-move helpers`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
