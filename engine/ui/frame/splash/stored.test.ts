/**
 * parseStored is the only gate between a stored string and the page's style: every value it lets through is put on
 * the root with setProperty, so these cases pin what passes (a browser's serialization of a resolved color) and what
 * does not (anything that could be more than a color).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStored, SPLASH_BOARD_KEY, SPLASH_TOKENS } from './stored.ts';

function text(value: unknown, over: Record<string, unknown> = {}): string {
  return JSON.stringify({
    v: 1, mode: 'light', fixed: false, motion: null,
    tokens: Object.fromEntries(SPLASH_TOKENS.map((t) => [t, value])), ...over,
  });
}

const REJECTED = [
  'red;}', 'expression(1)', 'var(--x)', 'url(x)', 'color-mix(in srgb, red, blue)', 'rgb(1 2 3) ; x',
  'rgb(var(--x))', 'rgb(1 2 3', 'rgb(1 2 3))', 'rgb(rgb(1 2 3))', 'color(srgb url(x))', 'color(foo 1 2 3)',
  'rgb(1 2 3 /* x */)', 'red"', "red'", 'red\\', '', 'a'.repeat(65),
];
const ACCEPTED = [
  '#fff', 'rgba(1, 2, 3, 0.5)', 'rgb(1 2 3 / 50%)', 'red', 'color(srgb 0.5 0.25 1)',
  'color(srgb 0.5 none 1 / 0.5)', 'oklch(0.7 0.1 120)', 'hsl(120 50% 50%)', 'color(display-p3 1 0 0)',
];

describe('parseStored', () => {
  for (const value of REJECTED) {
    test(`rejects ${JSON.stringify(value.length > 20 ? `${value.length} characters` : value)}`, () => {
      assert.equal(parseStored(text(value)), null);
    });
  }
  for (const value of ACCEPTED) {
    test(`accepts ${value}`, () => {
      assert.equal(parseStored(text(value))?.tokens['--kb-fg'], value);
    });
  }

  test('accepts exactly 64 characters', () => {
    assert.notEqual(parseStored(text('a'.repeat(64))), null);
  });
  test('rejects a non-string token', () => {
    assert.equal(parseStored(text(5)), null);
  });
  test('rejects a missing token', () => {
    const tokens = Object.fromEntries(SPLASH_TOKENS.slice(1).map((t) => [t, 'red']));
    assert.equal(parseStored(JSON.stringify({ v: 1, mode: 'light', fixed: false, motion: null, tokens })), null);
  });
  test('rejects a record from before --kb-bg was saved', () => {
    const tokens = Object.fromEntries(
      ['--kb-page-bg', '--kb-fg', '--kb-meter-face', '--kb-meter-lo', '--kb-meter-hi', '--kb-meter-dark', '--kb-meter-fill'].map((t) => [t, 'red']),
    );
    assert.equal(parseStored(JSON.stringify({ v: 1, mode: 'light', fixed: false, motion: null, tokens })), null);
  });
  test('saves --kb-bg last', () => {
    assert.equal(SPLASH_TOKENS.at(-1), '--kb-bg');
  });
  describe('the root font size (rem)', () => {
    const withRem = (rem: unknown) => parseStored(text('red', { rem }));
    test('reads a saved size in px', () => {
      assert.equal(withRem(24)?.rem, 24);
      assert.equal(withRem(20.5)?.rem, 20.5);
    });
    test('a record from before it was saved, or a bad value, falls back to 16 and keeps the colors', () => {
      for (const bad of [undefined, 'big', null, 0, -4, 7, 97, Number.NaN, 1e9, [24]]) {
        const stored = withRem(bad);
        assert.equal(stored?.rem, 16, `rem ${JSON.stringify(bad)}`);
        assert.equal(stored?.tokens['--kb-fg'], 'red');
      }
    });
  });
  test('rejects a wrong v', () => {
    assert.equal(parseStored(text('red', { v: 2 })), null);
  });
  test('rejects null and bad JSON', () => {
    assert.equal(parseStored(null), null);
    assert.equal(parseStored('{nope'), null);
  });
});

test('the board flag key is the one the engine and the splash share', () => {
  assert.equal(SPLASH_BOARD_KEY, 'kb-splash-board');
});
