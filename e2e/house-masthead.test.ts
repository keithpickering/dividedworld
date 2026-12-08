/**
 * The House inks the board look's manifests pair with the boards' grays (e2e/house-masthead.ts) are the theme's own: each
 * names the token that replaced a board ink, and its color is that token's in House's light block, so a theme that moves a
 * color moves the pair with it or fails here, never in a board's report as a color nobody decided.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { resolveToken, tokensOf } from '../engine/ui/contrast.ts';
import { HOUSE_INKS, houseInks } from './house-masthead.ts';

describe('HOUSE_INKS: the theme\'s own colors', () => {
  const light = tokensOf(readFileSync('instances/divided-world/ui/theme.css', 'utf8')).light;

  test('each pair\'s build ink is its token\'s light value in theme.css', () => {
    expect(HOUSE_INKS.length).toBeGreaterThan(0);
    for (const ink of HOUSE_INKS) expect(ink.build, ink.token).toBe(resolveToken(light, ink.token).toLowerCase());
  });

  test('the manifests\' pairs are the list\'s, board ink first', () => {
    expect(houseInks).toEqual(HOUSE_INKS.map((i) => [i.board, i.build]));
  });
});
