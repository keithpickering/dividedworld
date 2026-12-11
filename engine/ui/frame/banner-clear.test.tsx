/**
 * A banner's foot is lowered by the larger of the theme's art clear and its scene clear, in every rule that pads it (frame.css's desk,
 * narrow and phone rules, the front door's phone rule). A rule that counts the art's clear alone leaves a scene's words on the scene: the
 * phone front door did, and Fan Site's name sat on its toy (#1568). So every use of the art's clear in the engine's CSS is that max.
 */
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

const BOTH = 'max(var(--kb-banner-art-clear, 0px), var(--kb-banner-scene-clear))';

function cssFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? cssFiles(p) : e.name.endsWith('.css') ? [p] : [];
  });
}

/** Each place a stylesheet reads the art's clear that is not inside the max with the scene's, as `file: line`. */
function artAlone(files: readonly { name: string; text: string }[]): string[] {
  return files.flatMap(({ name, text }) => text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).split('\n').flatMap((line, i) => {
    const rest = line.split(BOTH).join('');
    return /var\(--kb-banner-art-clear\b/.test(rest) ? [`${name}:${i + 1}`] : [];
  }));
}

test('every engine rule that counts the art\'s clear counts the scene\'s with it', () => {
  const files = cssFiles('engine/ui').map((name) => ({ name, text: fs.readFileSync(name, 'utf8') }));
  expect(files.some((f) => f.text.includes(BOTH)), 'the rules are read').toBe(true);
  expect(artAlone(files)).toEqual([]);
});

test('poison: a rule that counts the art\'s clear alone is named', () => {
  const text = `.a {\n  padding: calc(1px + ${BOTH});\n}\n.b {\n  padding-block: 1px calc(1px + var(--kb-banner-art-clear, 0px));\n}\n/* var(--kb-banner-art-clear) in a comment */`;
  expect(artAlone([{ name: 'x.css', text }])).toEqual(['x.css:5']);
});
