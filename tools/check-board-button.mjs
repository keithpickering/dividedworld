/**
 * Guard: the board's button is drawn by one component, `BoardButton`.
 *
 *   node tools/check-board-button.mjs
 *
 * A theme can draw a glyph beside a button's label (`--kb-button-glyph`), and the glyph is a child the component writes. A button
 * that is hand-written as `<button className="kb-button">` has no glyph slot, so under such a theme it is the one button on the
 * page that looks unfinished, and nothing fails: the site still works. So the class `kb-button` is written in one file,
 * engine/ui/button/BoardButton.tsx, and every other file under engine/ui/ and instances/ renders `<BoardButton>`.
 *
 * "Writes the class" means a string, a template string or a piece of one that holds `kb-button` as a whole class (a token
 * between whitespace): `className="kb-button"`, `` `kb-button ${x}` ``, `clsx('kb-button', y)`. A class that only begins with it
 * (`kb-button-row`, `kb-button-glyph`, `kb-button-label`), a custom property (`--kb-button-bg`) and a selector
 * (`querySelector('.kb-button')`) are different tokens and are let through. A test file (`*.test.*`) is let through: `toHaveClass('kb-button')`
 * asserts the class, it does not write it onto an element. Stylesheets are not read: they style the class, they
 * do not put it on an element.
 *
 * Read from the TypeScript AST, so a comment is not a string. Read from git, so an untracked scratch file neither fails the build
 * nor makes it pass. The detection is exported and pure so tools/test-board-button.mjs drives it red on purpose.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The files the guard reads. */
export const SOURCE = /^(engine\/ui|instances)\/.*\.(ts|tsx|mts|js|jsx|mjs)$/;
/** A test names the class to assert it, never to write it. */
const TEST = /\.test\.[a-z]+$/;
/** The one file that writes the class. */
export const OWNER = 'engine/ui/button/BoardButton.tsx';

/** @param {string} text */
const holdsClass = (text) => text.split(/\s+/).includes('kb-button');

/**
 * @param {Record<string, string>} files  path (repo-relative, forward slashes) to source text
 * @returns {{ file: string, line: number }[]}
 */
export function boardButtonFaults(files) {
  /** @type {{ file: string, line: number }[]} */
  const faults = [];
  for (const [file, text] of Object.entries(files)) {
    if (!SOURCE.test(file) || file === OWNER || TEST.test(file)) continue;
    const kind = file.endsWith('x') && !file.endsWith('.mjs') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
    /** @param {ts.Node} node */
    const visit = (node) => {
      if (
        (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node))
        && holdsClass(node.text)
      ) {
        faults.push({ file, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1 });
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return faults;
}

export function treeFiles() {
  const tree = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', cwd: repoRoot }).split('\0').filter(Boolean);
  /** @type {Record<string, string>} */
  const files = {};
  for (const p of tree) if (SOURCE.test(p) && fs.existsSync(path.join(repoRoot, p))) files[p] = fs.readFileSync(path.join(repoRoot, p), 'utf8');
  return files;
}

function main() {
  const files = treeFiles();
  /* A guard reading nothing would pass; the component itself is always there. */
  if (!(OWNER in files)) {
    console.error(`  board-button: ${OWNER} was not read, which cannot be right; refusing to report a pass on nothing`);
    process.exit(1);
  }
  const faults = boardButtonFaults(files);
  if (faults.length) {
    console.error(`  board-button: ${faults.length} place(s) write the class kb-button outside BoardButton:`);
    for (const f of faults) console.error(`    ${f.file}:${f.line}`);
    console.error('  Render <BoardButton glyph=… size=… primary …> from engine/ui/button/BoardButton.tsx instead; it keeps the glyph slot a theme draws in.');
    process.exit(1);
  }
  console.log(`  board-button: ${Object.keys(files).length} file(s), kb-button written only by BoardButton`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
