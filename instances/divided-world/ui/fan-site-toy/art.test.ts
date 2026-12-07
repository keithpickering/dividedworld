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
import { themeTokens } from './art.ts';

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
