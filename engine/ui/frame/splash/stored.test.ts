/**
 * parseStored is the only gate between a stored string and the page's style: every value it lets through is put on
 * the root with setProperty, so these cases pin what passes (a browser's serialization of a resolved color) and what
 * does not (anything that could be more than a color).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isPlainColor, parseStored, rememberedPreference, SPLASH_BOARD_KEY, SPLASH_TOKENS } from './stored.ts';

function text(value: unknown, over: Record<string, unknown> = {}): string {
  return JSON.stringify({
    v: 2, mode: 'light', fixed: false, motion: null, titlebarFrom: '#000080', titlebarTo: '#1084d0',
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

describe('the glass ground', () => {
  const SEVEN = ['--kb-page-bg', '--kb-fg', '--kb-meter-face', '--kb-meter-lo', '--kb-meter-hi', '--kb-meter-dark', '--kb-meter-fill'];
  const record = (names: readonly string[]) => JSON.stringify({ v: 2, mode: 'light', fixed: false, motion: null, titlebarFrom: '#000080', titlebarTo: '#1084d0', tokens: Object.fromEntries(names.map((t) => [t, 'red'])) });
  test('is one of the saved tokens', () => {
    assert.ok((SPLASH_TOKENS as readonly string[]).includes('--kb-glass-ground'));
  });
  test('a record saved before it was kept, with the seven tokens and no ground, is refused once', () => {
    assert.equal(parseStored(record(SEVEN)), null);
  });
  test('a record with it is read back', () => {
    assert.equal(parseStored(record([...SEVEN, '--kb-glass-ground']))?.tokens['--kb-glass-ground'], 'red');
  });
});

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
    assert.equal(parseStored(JSON.stringify({ v: 2, mode: 'light', fixed: false, motion: null, titlebarFrom: '#000080', titlebarTo: '#1084d0', tokens })), null);
  });
  test('rejects a version 1 record, which held the dark theme\'s own meter colors, once', () => {
    assert.equal(parseStored(text('red', { v: 1 })), null);
  });
  describe('the title bar colors', () => {
    test('a record from before they were saved is refused, once', () => {
      assert.equal(parseStored(text('red', { titlebarFrom: undefined, titlebarTo: undefined })), null);
      assert.equal(parseStored(text('red', { titlebarTo: undefined })), null);
      assert.equal(parseStored(text('red', { titlebarFrom: undefined })), null);
    });
    test('a record with them is read back', () => {
      assert.deepEqual(
        [parseStored(text('red', { titlebarFrom: '#ff0000', titlebarTo: '#00ff00' }))?.titlebarFrom, parseStored(text('red', { titlebarFrom: '#ff0000', titlebarTo: '#00ff00' }))?.titlebarTo],
        ['#ff0000', '#00ff00'],
      );
    });
    test('anything but #rrggbb is refused, so nothing but a color reaches the page', () => {
      for (const bad of [null, 5, 'red', 'url(x)', '#fff', '#ff0000;}', '#FF0000 ', 'var(--x)']) {
        assert.equal(parseStored(text('red', { titlebarFrom: bad })), null, String(bad));
        assert.equal(parseStored(text('red', { titlebarTo: bad })), null, String(bad));
      }
    });
  });
  test('saves no --kb-bg: the toolbar\'s Address well is the engine\'s fixed white', () => {
    assert.equal((SPLASH_TOKENS as readonly string[]).includes('--kb-bg'), false);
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
    assert.equal(parseStored(text('red', { v: 3 })), null);
  });
  test('rejects null and bad JSON', () => {
    assert.equal(parseStored(null), null);
    assert.equal(parseStored('{nope'), null);
  });
});

test('the board flag key is the one the engine and the splash share', () => {
  assert.equal(SPLASH_BOARD_KEY, 'kb-splash-board');
});

describe('the title bar\'s default colors', () => {
  const tokens = readFileSync(new URL('../../tokens.css', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../titlebar.css', import.meta.url), 'utf8');
  test('are two #rrggbb tokens on the root, the splash\'s fallback and the Settings fields\' start', () => {
    for (const name of ['--kb-titlebar-default-from', '--kb-titlebar-default-to']) assert.match(tokens, new RegExp(`${name}: #[0-9a-f]{6};`, 'u'));
  });
  test('are what the real bar falls back to, so the splash and the board draw the same bar', () => {
    assert.match(css, /var\(--kb-titlebar-from, var\(--kb-titlebar-default-from\)\), var\(--kb-titlebar-to, var\(--kb-titlebar-default-to\)\)/u);
  });
});

describe('a plain color', () => {
  test('is at most 64 characters: a color name of 64 letters is held to the pattern, one of 65 is refused before it', () => {
    assert.equal(isPlainColor('a'.repeat(64)), true);
    assert.equal(isPlainColor('a'.repeat(65)), false);
  });
});

describe('the theme key, and the look a start asks for', () => {
  const kept = (theme: unknown, over: Record<string, unknown> = {}) => parseStored(text('red', { theme, ...over }));
  test('a key of the shape is kept', () => {
    for (const key of ['midnight', 'hot-rod', 'a', 'x'.repeat(40), 'v2']) assert.equal(kept(key)?.theme, key);
  });
  test('a record with none, or a bad one, keeps its colors and no key', () => {
    for (const bad of [undefined, null, 5, '', 'x'.repeat(41), 'Mid', 'a b', '../x', 'a.css']) {
      const stored = kept(bad);
      assert.equal(stored?.tokens['--kb-fg'], 'red', String(bad));
      assert.equal(stored !== null && 'theme' in stored, false, String(bad));
    }
  });
  test('the remembered theme is asked for, with its mode only where it was fixed', () => {
    assert.deepEqual(rememberedPreference(text('red', { theme: 'midnight', mode: 'dark', fixed: true })), { theme: 'midnight', mode: 'dark', motion: 'system' });
    assert.deepEqual(rememberedPreference(text('red', { theme: 'house', mode: 'dark', fixed: false })), { theme: 'house', mode: 'system', motion: 'system' });
  });
  test('no record, a bad one, or one without a key asks for none', () => {
    for (const t of [null, '{nope', text('red'), text('red', { theme: 'A B' })]) assert.equal(rememberedPreference(t), null);
  });
});
