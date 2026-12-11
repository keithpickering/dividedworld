/**
 * A banner's foot is lowered by the larger of the theme's art clear and its scene clear, in every rule that pads it (frame.css's desk,
 * narrow and phone rules, the front door's phone rule). A rule that counted the art's clear alone left a scene's words on the scene: the
 * phone front door did, and Fan Site's name sat on its toy (#1568). So the larger is computed once, as --kb-banner-foot-clear on the
 * banner (frame.css), and the clears are read nowhere else in the engine's CSS: a rule that pads the foot reads the one name.
 */
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

const BOTH = '--kb-banner-foot-clear: max(var(--kb-banner-art-clear, 0px), var(--kb-banner-scene-clear));';

function cssFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? cssFiles(p) : e.name.endsWith('.css') ? [p] : [];
  });
}

const uncommented = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));

/** Each line that reads either clear outside the one declaration of the banner's foot clear, as `file:line`. */
function clearsRead(files: readonly { name: string; text: string }[]): string[] {
  return files.flatMap(({ name, text }) => uncommented(text).split('\n').flatMap((line, i) =>
    /var\(--kb-banner-(?:art|scene)-clear\b/.test(line.split(BOTH).join('')) ? [`${name}:${i + 1}`] : []));
}

/** Each declaration that pads a banner's foot (a `padding` or `padding-block` in a rule for `.kb-banner`) without the foot clear. */
function feetWithout(files: readonly { name: string; text: string }[]): string[] {
  return files.flatMap(({ name, text }) => [...uncommented(text).matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.split(',').some((s) => /\.kb-banner\s*$/.test(s.trim())))
    .flatMap((m) => [...m[2]!.matchAll(/(?:^|;)\s*(padding(?:-block)?)\s*:([^;]*)/g)]
      .filter((d) => d[2]!.trim().split(/\s+(?![^(]*\))/).length !== 1 || d[1] === 'padding-block')
      .filter((d) => !d[2]!.includes('var(--kb-banner-foot-clear)'))
      .map((d) => `${name}: ${m[1]!.trim()} { ${d[1]}:${d[2]} }`)));
}

const engine = () => cssFiles('engine/ui').map((name) => ({ name, text: fs.readFileSync(name, 'utf8') }));

test('the foot clear is the larger of the two, declared once, and neither clear is read anywhere else', () => {
  const files = engine();
  expect(files.filter((f) => f.text.includes(BOTH)).map((f) => f.name)).toEqual([path.join('engine/ui/frame/frame.css')]);
  expect(clearsRead(files)).toEqual([]);
});

test('every rule that pads a banner\'s foot reads the foot clear', () => {
  const files = engine();
  const padded = files.filter((f) => /\.kb-banner\s*\{[^}]*padding/.test(uncommented(f.text)));
  expect(padded.map((f) => f.name).sort()).toEqual(['engine/ui/frame/frame.css', 'engine/ui/front-door/front-door.css']);
  expect(feetWithout(files)).toEqual([]);
});

test('poison: a rule that reads the art\'s clear alone, and one that pads the foot without the foot clear, are named', () => {
  const text = `.kb-banner {\n  ${BOTH}\n  padding: 1px 2px calc(1px + var(--kb-banner-foot-clear));\n}\n.x .kb-banner {\n  padding-block: 1px calc(1px + var(--kb-banner-art-clear, 0px));\n}\n/* var(--kb-banner-scene-clear) in a comment */`;
  expect(clearsRead([{ name: 'x.css', text }])).toEqual(['x.css:6']);
  expect(feetWithout([{ name: 'x.css', text }])).toEqual(['x.css: .x .kb-banner { padding-block: 1px calc(1px + var(--kb-banner-art-clear, 0px)) }']);
});
