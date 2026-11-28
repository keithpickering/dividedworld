/**
 * Guard: every refusal a player reads is drawn at the one display point, `RefusalLine`.
 *
 *   node tools/check-refusal-lines.mjs
 *
 * A refusal carries the server's words, and `sentence(...)` makes them read as a sentence (docs/plans/2026-11-28-refusal-sentences-design.md,
 * section 2.5). `engine/ui/glass/RefusalLine.tsx` is the one place that does it, and the one place that sets `role="alert"` on such a line. An
 * element that sets `role="alert"` anywhere else is a refusal drawn by hand, which skips `sentence` and the next fix made to the display point.
 * So this check refuses a `role="alert"` JSX attribute (also `role={'alert'}` and `role={"alert"}`) and a `role: 'alert'` property in an object
 * literal (a spread onto an element), outside RefusalLine.tsx, unless the line just above its own line carries a marker with a reason:
 * `{/* refusal-line: <why> *\/}` or `// refusal-line: <why>`. Such a line is either not a refusal (a gift's reveal, an offline notice drawn by a
 * part of its own) or shows `sentence(...)` itself. A marker with no reason is refused too, so an exemption always says why. "Above" is exact: the line just above the line the attribute (or property) itself
 * starts on, so in a multi-line opening tag the marker sits on its own line directly above the `role` attribute line; a marker above the element's
 * start, or on the same line as the site, does not count. The role value is unwrapped through parentheses, `as`, `satisfies`, `!` and both branches
 * of a conditional, so `role={c ? 'alert' : 'status'}` is a site. Out of scope: a constant held elsewhere (`role={R}`), which no line shows.
 *
 * Read: every `.tsx` file git tracks under `engine/ui/` and `instances/`, leaving out `*.test.*` and `*.stories.*`. Read from git, so an
 * untracked scratch file neither fails the build nor makes it pass. The detection is exported and pure so tools/test-refusal-lines.mjs drives
 * every branch red.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const ROOTS = /^(?:engine\/ui|instances)\//;
const LEFT_OUT = /\.(?:test|stories)\.[^/]+$/;
const DISPLAY_POINT = 'engine/ui/glass/RefusalLine.tsx';
const MARKER = /refusal-line:(.*)$/;

/** The tracked paths this check reads, from a list of paths. */
export function refusalFiles(paths) {
  return paths.filter((p) => ROOTS.test(p) && p.endsWith('.tsx') && !LEFT_OUT.test(p));
}

/** Every tracked file this check reads, as `{path: source}`. */
export function readTree() {
  const listed = execFileSync('git', ['ls-files', '-z', 'engine/ui', 'instances'], { cwd: repoRoot, encoding: 'utf8', maxBuffer: 1 << 26 });
  const files = {};
  for (const p of refusalFiles(listed.split('\0').filter(Boolean))) {
    if (fs.existsSync(path.join(repoRoot, p))) files[p] = fs.readFileSync(path.join(repoRoot, p), 'utf8');
  }
  return files;
}

/** The reason a marker line gives: what follows `refusal-line:` without the comment's closing; null when the line has no marker. */
function markerReason(text) {
  const m = MARKER.exec(text);
  return m ? m[1].replace(/\*\/\s*\}?\s*$/, '').trim() : null;
}

/** Whether a role value can be the literal 'alert': the literal itself, or one branch of a conditional, through parentheses, `as`, `satisfies` and `!`. */
function isAlert(node) {
  if (!node) return false;
  if (ts.isStringLiteralLike(node)) return node.text === 'alert';
  if (ts.isJsxExpression(node)) return isAlert(node.expression);
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node) || ts.isTypeAssertionExpression(node)) return isAlert(node.expression);
  if (ts.isConditionalExpression(node)) return isAlert(node.whenTrue) || isAlert(node.whenFalse);
  return false;
}

/** The `{line}` of every `role="alert"` attribute and `role: 'alert'` property in one source. */
function alertSites(file, sf) {
  const sites = [];
  const at = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const visit = (node) => {
    if (ts.isJsxAttribute(node) && node.name.getText(sf) === 'role' && node.initializer) {
      const init = node.initializer;
      if (isAlert(init)) sites.push(at(node));
    } else if (ts.isPropertyAssignment(node) && (ts.isIdentifier(node.name) || ts.isStringLiteralLike(node.name)) && node.name.text === 'role' && isAlert(node.initializer)) {
      sites.push(at(node));
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return sites;
}

/** The faults in `files` (`{path: source}`), as `{file, line, why}`. */
export function refusalFaults(files) {
  const faults = [];
  for (const [file, source] of Object.entries(files)) {
    const lines = source.split('\n');
    lines.forEach((text, i) => {
      if (markerReason(text) === '') faults.push({ file, line: i + 1, why: 'a `refusal-line:` marker with no reason: say why this line is not drawn with RefusalLine' });
    });
    if (file === DISPLAY_POINT) continue;
    const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    for (const line of alertSites(file, sf)) {
      const reason = line >= 2 ? markerReason(lines[line - 2]) : null;
      if (reason) continue;
      /* An empty-reason marker above is already reported as its own fault. */
      if (reason === '') continue;
      faults.push({ file, line, why: 'role="alert" outside RefusalLine: draw it with RefusalLine, or mark it `refusal-line: <why>` on the line above' });
    }
  }
  return faults.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
}

function main() {
  const files = readTree();
  /* A guard reading nothing would pass; the repository holds the engine's screens, so an empty read is a broken read. */
  if (Object.keys(files).length === 0) {
    console.error('  refusal-lines: no .tsx file was found under engine/ui/ or instances/, which cannot be right; refusing to report a pass on nothing');
    process.exit(1);
  }
  const faults = refusalFaults(files);
  if (faults.length) {
    console.error(`  refusal-lines: ${faults.length} refusal line(s) off the display point:`);
    for (const f of faults) console.error(`    ${f.file}:${f.line}  ${f.why}`);
    console.error('  A refusal is drawn with RefusalLine so it reads as a sentence (docs/plans/2026-11-28-refusal-sentences-design.md, section 2.5).');
    process.exit(1);
  }
  console.log(`  refusal-lines: ${Object.keys(files).length} source file(s) read, every role="alert" is at the display point or says why not`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
