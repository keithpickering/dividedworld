/**
 * Fan Site's drawings are written once, in art.ts, and the theme's tokens hold the same strings (a theme file cannot import): every token
 * art.ts draws is in fan-site.css, in each of its three blocks, exactly as art.ts gives it (docs/plans/2026-12-07-fan-site-banner-plan.md,
 * Task 4). Regenerate the theme from art.ts after a change to either.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { COIN_FRAMES, coin, coinFrame, coinStrip, themeTokens } from './art.ts';

const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'themes', 'fan-site.css'), 'utf8');

test('every token art.ts draws is in each of fan-site.css\'s three blocks, as art.ts gives it', () => {
  for (const [name, value] of Object.entries(themeTokens())) {
    const found = [...css.matchAll(new RegExp(`^\\s*${name}: (.*);$`, 'gmu'))].map((m) => m[1]);
    assert.equal(found.length, 3, `${name} is set in each of the three blocks`);
    for (const v of found) assert.equal(v, value, `${name} in fan-site.css is not art.ts's; regenerate the theme from art.ts`);
  }
});

test('the hills are one tile repeated across the banner from its right edge, as a tiled background is (design, section 11)', () => {
  const glow = themeTokens()['--kb-banner-glow']!;
  const layers = glow.match(/url\(/gu) ?? [];
  assert.equal(layers.length, 1, 'one image');
  assert.match(glow, /\) 100% 100% \/ 384px 96px repeat-x$/u);
});

test('the coin turns in four frames, front, three-quarter, side and the three-quarter mirrored, each 16 by 16 (design, section 15)', () => {
  assert.equal(COIN_FRAMES.length, 4);
  for (const f of COIN_FRAMES) {
    assert.equal(f.length, 16, 'sixteen rows');
    for (const row of f) assert.equal(row.length, 16, `a row of sixteen: ${row}`);
  }
  assert.deepEqual(COIN_FRAMES[3], COIN_FRAMES[1]!.map((r) => [...r].reverse().join('')), 'the fourth is the second mirrored');
});

test('the front fills the tile, edge to edge both ways', () => {
  const f = COIN_FRAMES[0]!;
  assert.ok(f[0]!.trim().length && f[15]!.replaceAll('.', '').length, 'the top and bottom rows are drawn');
  assert.ok(f.some((r) => r[0] !== '.') && f.some((r) => r[15] !== '.'), 'the left and right columns are drawn');
});

test('every row of every frame is centered on the tile, so the coin does not jiggle as it turns', () => {
  COIN_FRAMES.forEach((f, i) => f.forEach((row, y) => {
    const first = row.search(/[^.]/u), last = 15 - [...row].reverse().join('').search(/[^.]/u);
    assert.equal((first + last) / 2, 7.5, `frame ${i}, row ${y}: ${row}`);
  }));
});

test('the coin is drawn in yellows and its outline alone', () => {
  const fills = [...coinStrip().matchAll(/fill='(#[0-9a-f]{6})'/gu)].map((m) => m[1]!);
  for (const c of new Set(fills)) {
    if (c === '#05082a') continue;
    const [r, g, b] = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
    assert.ok(r! >= g! && g! >= b! && r! > 0x80, `${c} is a yellow`);
  }
});

test('the strip is the four frames side by side, 64 by 16, and the still coin is the front', () => {
  const strip = coinStrip();
  assert.equal(strip.match(/<g transform='translate\(\d+ 0\)'/gu)?.length, 4);
  for (let i = 0; i < 4; i++) assert.ok(strip.includes(`<g transform='translate(${i * 16} 0)'>${coinFrame(i)}</g>`), `frame ${i} at x ${i * 16}`);
  assert.equal(coin(), coinFrame(0));
});
