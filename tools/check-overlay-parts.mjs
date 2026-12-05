/**
 * Guard: no stylesheet aims at an overlay's bar or body as a child of its box.
 *
 *   node tools/check-overlay-parts.mjs
 *
 * An Overlay (engine/ui/glass/Overlay.tsx) holds its bar and body in the frame's part that scrolls (Frame.tsx's `FRAME_SCROLL`,
 * `.kb-glass-dialog-scroll`), not in the box: the box never scrolls, so its face and edge stand still behind the words. A rule
 * written for the box's own children, `.kb-turn-dialog > .kb-glass-dialog-body`, matches nothing, and nothing fails: the dialog
 * still opens, only without what the rule was for (88d9b1a left three such rules, and the Turn's foot, the play form's Play
 * and Stick Around's post each lost their place). So for every class an `<Overlay className>` puts on its box, a selector whose
 * compound holds that class and goes on `> .kb-glass-dialog-body` or `> .kb-glass-dialog-bar` (or `:has(> …)` of either) is a
 * fault; aim through the part that scrolls (`> .kb-glass-dialog-scroll > .kb-glass-dialog-body`) instead. A Float's box
 * (Float.tsx, `.kb-float-box`, the Lens's `.kb-lens`) does hold its bar as a child, and its classes are not an Overlay's.
 *
 * The overlay classes are read from the TypeScript AST of engine/ui and instances (every `kb-…` class in a string or template
 * part of an `<Overlay>`'s `className`, tests left out), so a dialog added later is held without a list to keep. The stylesheets
 * are every tracked `.css` under the same two folders, read with comments taken out. Read from git, so an untracked scratch file
 * neither fails the build nor makes it pass. The detection is exported and pure so tools/test-overlay-parts.mjs drives it red.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The files the guard reads: the components that open overlays, and the stylesheets that style them. */
export const SOURCE = /^(engine\/ui|instances)\/.*\.(tsx|css)$/;
const TEST = /\.test\.[a-z]+$/;
const CLASS = /\bkb-[\w-]+/g;

/**
 * Every class an `<Overlay>` puts on its box.
 * @param {Record<string, string>} files  path (repo-relative, forward slashes) to source text
 * @returns {Set<string>}
 */
export function overlayClasses(files) {
  /** @type {Set<string>} */
  const classes = new Set();
  for (const [file, text] of Object.entries(files)) {
    if (!file.endsWith('.tsx') || !SOURCE.test(file) || TEST.test(file)) continue;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    /** @param {ts.Node} node */
    const strings = (node) => {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
        for (const m of node.text.matchAll(CLASS)) classes.add(m[0]);
      }
      ts.forEachChild(node, strings);
    };
    /** @param {ts.Node} node */
    const visit = (node) => {
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(sf) === 'Overlay') {
        for (const a of node.attributes.properties) {
          if (ts.isJsxAttribute(a) && a.name.getText(sf) === 'className' && a.initializer) strings(a.initializer);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return classes;
}

/** @param {string} s */
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The selectors that aim at an overlay's bar or body as a child of its box.
 * @param {Record<string, string>} files
 * @param {Set<string>} classes  from overlayClasses
 * @returns {{ file: string, line: number, selector: string }[]}
 */
export function overlayPartFaults(files, classes) {
  /** @type {{ file: string, line: number, selector: string }[]} */
  const faults = [];
  if (classes.size === 0) return faults;
  /* The box's class, the rest of its compound (classes, ids, attributes, states and their arguments, never a `:has(> …)`), then a child
     combinator, or `:has(` and one, then the bar or the body as a whole class. */
  const compound = String.raw`(?:\.[\w-]+|#[\w-]+|\[[^\]]*\]|::?[\w-]+(?:\((?!\s*>)[^()]*\))?)*`;
  const aim = new RegExp(String.raw`\.(?:${[...classes].map(escape).join('|')})(?![\w-])${compound}(?:\s*>\s*|:has\(\s*>\s*)\.kb-glass-dialog-(?:body|bar)(?![\w-])`, 'g');
  for (const [file, text] of Object.entries(files)) {
    if (!file.endsWith('.css') || !SOURCE.test(file)) continue;
    /* Comments out, kept as spaces and newlines so a line number stays the file's. */
    const css = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
    for (const m of css.matchAll(aim)) {
      faults.push({ file, line: css.slice(0, m.index).split('\n').length, selector: m[0] });
    }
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
  const classes = overlayClasses(files);
  /* A guard reading nothing would pass; the frame's sheet and the Turn's overlay are always there. */
  if (!('engine/ui/glass/shell.css' in files) || !classes.has('kb-turn-dialog')) {
    console.error('  overlay-parts: the frame\'s stylesheet or the Turn\'s <Overlay className> was not read, which cannot be right; refusing to report a pass on nothing');
    process.exit(1);
  }
  const faults = overlayPartFaults(files, classes);
  if (faults.length) {
    console.error(`  overlay-parts: ${faults.length} selector(s) aim at an overlay's bar or body as a child of its box, which matches nothing:`);
    for (const f of faults) console.error(`    ${f.file}:${f.line}  ${f.selector}`);
    console.error('  An Overlay\'s bar and body stand in .kb-glass-dialog-scroll (engine/ui/glass/Frame.tsx\'s FRAME_SCROLL); aim through it: `> .kb-glass-dialog-scroll > .kb-glass-dialog-body`.');
    process.exit(1);
  }
  const sheets = Object.keys(files).filter((f) => f.endsWith('.css')).length;
  console.log(`  overlay-parts: ${classes.size} overlay class(es), ${sheets} stylesheet(s), no bar or body aimed at as the box's child`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
