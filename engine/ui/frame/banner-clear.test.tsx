/**
 * A banner's foot is lowered by the larger of the theme's art clear and its scene clear, in every rule that pads it (frame.css's base,
 * narrow and phone rules, the front door's phone rule). A rule that counted the art's clear alone left a scene's words on the scene: the
 * phone front door did, and Fan Site's name sat on its toy (#1568). So the larger is computed once, as --kb-banner-foot-clear on the
 * banner (frame.css), and the clears are read nowhere else in the engine's or an instance's CSS: a rule that pads the banner's foot reads
 * the one name.
 */
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

/** The one declaration, whitespace folded. */
const BOTH = '--kb-banner-foot-clear: max(var(--kb-banner-art-clear, 0px), var(--kb-banner-scene-clear))';

function cssFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? cssFiles(p) : e.name.endsWith('.css') ? [p] : [];
  });
}

type Sheet = { readonly name: string; readonly text: string };
const uncommented = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
const fold = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Each rule as its selector and its declarations, `name: value` with whitespace folded. */
const rulesOf = (text: string) => [...uncommented(text).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
  selector: fold(m[1]!),
  decls: m[2]!.split(';').map(fold).filter(Boolean),
}));

/** Each declaration that reads either clear, other than the one declaration of the foot clear, as `file: decl`. */
function clearsRead(sheets: readonly Sheet[]): string[] {
  return sheets.flatMap(({ name, text }) => rulesOf(text).flatMap((r) => r.decls
    .filter((d) => d !== BOTH && /var\(--kb-banner-(?:art|scene)-clear\b/.test(d))
    .map((d) => `${name}: ${d}`)));
}

/**
 * Each declaration that sets the bottom padding of the banner itself (a selector whose last compound holds `.kb-banner`) to anything but 0
 * without reading the foot clear. The bottom is set by `padding`, `padding-block`, `padding-bottom` and `padding-block-end`.
 */
function feetWithout(sheets: readonly Sheet[]): string[] {
  const banner = (sel: string) => sel.split(',').some((s) => /\.kb-banner(?![\w-])/.test(s.trim().split(/\s*[\s>+~]\s*/).pop()!));
  return sheets.flatMap(({ name, text }) => rulesOf(text).filter((r) => banner(r.selector)).flatMap((r) => r.decls
    .filter((d) => /^padding(?:-block|-bottom|-block-end)?:/.test(d))
    .filter((d) => !/^[^:]+: 0(?:px)?$/.test(d) && !d.includes('var(--kb-banner-foot-clear)'))
    .map((d) => `${name}: ${r.selector} { ${d} }`)));
}

const sheets = (): Sheet[] => ['engine/ui', 'instances'].flatMap(cssFiles).map((name) => ({ name, text: fs.readFileSync(name, 'utf8') }));

test('the foot clear is the larger of the two, declared once, and neither clear is read anywhere else', () => {
  const all = sheets();
  expect(all.flatMap(({ name, text }) => rulesOf(text).flatMap((r) => r.decls.filter((d) => d === BOTH).map(() => name)))).toEqual(['engine/ui/frame/frame.css']);
  expect(clearsRead(all)).toEqual([]);
});

test('every rule that pads the banner\'s foot reads the foot clear', () => {
  const all = sheets();
  expect(all.some(({ text }) => rulesOf(text).some((r) => r.decls.some((d) => d.includes('var(--kb-banner-foot-clear)')))), 'the rules are read').toBe(true);
  expect(feetWithout(all)).toEqual([]);
});

test('poison: a rule that reads a clear alone, and each way of padding the foot without the foot clear, are named', () => {
  const text = [
    `.kb-banner {\n  ${BOTH.replace(': ', ':\n    ')};\n  padding: 1px 2px calc(1px + var(--kb-banner-foot-clear));\n}`,
    '.x .kb-banner { padding-block: 1px calc(1px + var(--kb-banner-art-clear, 0px)); }',
    '.kb-banner[data-kb-toy] { padding: 4px 18px; }',
    '.kb-frame:has(.y) .kb-banner { padding-bottom: 12px; }',
    '.kb-banner > .z { padding: 9px; }',
    '.kb-banner-side { padding-block-end: 3px; }',
    '.kb-banner { padding-bottom: 0; }',
    '/* var(--kb-banner-scene-clear) in a comment */',
  ].join('\n');
  const x = [{ name: 'x.css', text }];
  expect(clearsRead(x)).toEqual(['x.css: padding-block: 1px calc(1px + var(--kb-banner-art-clear, 0px))']);
  expect(feetWithout(x)).toEqual([
    'x.css: .x .kb-banner { padding-block: 1px calc(1px + var(--kb-banner-art-clear, 0px)) }',
    'x.css: .kb-banner[data-kb-toy] { padding: 4px 18px }',
    'x.css: .kb-frame:has(.y) .kb-banner { padding-bottom: 12px }',
  ]);
});
