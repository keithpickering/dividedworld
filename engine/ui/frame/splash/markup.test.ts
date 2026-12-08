/**
 * The splash's static markup and stylesheet. The page's policy blocks inline style and script, so the markup carries
 * neither; and every color the stylesheet draws comes through a `--kb-splash-*` custom property whose fallback the build
 * plugin writes, so no color literal lives in the file itself.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SPLASH_HTML, splashHtml } from './markup.ts';

const css = readFileSync(new URL('./splash.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');

const COLOR_PROPS = /^(color|background(-color|-image)?|border(-(top|right|bottom|left))?(-color)?|border-image|outline(-[a-z-]+)?|box-shadow|fill|text-decoration(-color)?)$/u;
/* A named color is a whole word: `white-space` is a property, not white. */
const LITERAL = /#[0-9a-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\(|\b(?:black|white|red|green|blue|gray|grey|silver|yellow|orange|purple|navy|teal|maroon|olive|lime|aqua|fuchsia)\b(?!-)/iu;

describe('SPLASH_HTML', () => {
  test('is one #kb-splash holding a labeled progressbar with no value', () => {
    assert.equal(SPLASH_HTML.match(/id="kb-splash"/gu)?.length, 1);
    const bar = /<[^>]*role="progressbar"[^>]*>/u.exec(SPLASH_HTML)?.[0] ?? '';
    assert.match(bar, /aria-label="[^"]+"/u);
    assert.doesNotMatch(SPLASH_HTML, /aria-valuenow/u);
  });
  test('holds no style attribute, <style> or <script>', () => {
    assert.doesNotMatch(SPLASH_HTML, /\sstyle\s*=|<style|<script/iu);
  });
  test('holds the toolbar layout, with its own address, status words, meter and throbber, and no style attribute or script', () => {
    assert.equal(SPLASH_HTML.match(/class="kb-splash-tb"/gu)?.length, 1);
    const tb = SPLASH_HTML.slice(SPLASH_HTML.indexOf('<div class="kb-splash-tb'), SPLASH_HTML.indexOf('<noscript>'));
    assert.notEqual(tb, '');
    assert.doesNotMatch(tb, /\sstyle\s*=|<style|<script/iu);
    assert.match(tb, /id="kb-splash-tb-addr"/u);
    assert.match(tb, /Opening page …/u);
    assert.match(tb, /kb-splash-throbber/u);
    assert.equal(tb.match(/role="progressbar"/gu)?.length, 1);
  });
  test('draws the engine\'s globe in the corner only when asked, and neither form holds a style attribute', () => {
    assert.match(splashHtml(true), /<svg[^>]*kb-splash-globe/u);
    assert.doesNotMatch(splashHtml(false), /<svg[^>]*kb-splash-globe/u);
    assert.doesNotMatch(splashHtml(false), /\sstyle\s*=|<style|<script/iu);
  });
  test('the toolbar layout\'s zone pane words are in an element the script can reach', () => {
    assert.match(splashHtml(false), /<span id="kb-splash-tb-zone-text">Internet<\/span>/u);
  });
  test('has a noscript line', () => {
    assert.match(SPLASH_HTML, /<noscript>[\s\S]*This site needs JavaScript to run\.[\s\S]*<\/noscript>/u);
  });
});

describe('splash.css', () => {
  test('writes no color literal anywhere', () => {
    assert.doesNotMatch(css, LITERAL);
  });
  test('every color-bearing declaration takes its colors from var(--kb-splash-*)', () => {
    const bad: string[] = [];
    for (const m of css.matchAll(/([a-z-]+)\s*:\s*([^;{}]+)[;}]/giu)) {
      const [, prop, value] = m;
      if (!COLOR_PROPS.test(prop!)) continue;
      const rest = value!
        .replace(/var\(--kb-splash-[a-z-]+\)/gu, '')
        .replace(/\b(?:solid|none|transparent|currentColor|inherit|inset|underline|repeating-linear-gradient)\b/giu, '')
        .replace(/-?[0-9.]+(?:px|%|deg)?/gu, '')
        .replace(/[\s(),]/gu, '');
      if (rest !== '') bad.push(`${prop}: ${value}`);
    }
    assert.deepEqual(bad, []);
  });
  test('sizes the toolbar row from the saved root font size, never from rem', () => {
    const board = css.slice(css.indexOf('html.kb-splash-board .kb-splash-tb'));
    assert.doesNotMatch(board, /\d\s*rem\b/u);
    assert.match(board, /height:\s*calc\(var\(--kb-splash-rem, 16px\) \* 1\.875\)/u);
  });
  test('is drawn only under html.kb-splash-js and sets the page ground only while #kb-splash is there', () => {
    assert.match(css, /html\.kb-splash-js \.kb-splash/u);
    assert.match(css, /html:has\(#kb-splash\)/u);
  });
});

describe('the icons\' colors', () => {
  /* The splash cannot read the app's tokens, so its SVGs carry the 2003 values as literals; this keeps them the tokens' values. */
  const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
  const tokens = new Map([...read('../../tokens.css').matchAll(/^\s*(--kb-tb-[a-z-]+):\s*(#[0-9a-f]{3,8})\s*;/gimu)].map((m) => [m[1]!, m[2]!.toLowerCase()]));
  const used = new Set([...read('../Toolbar.tsx').matchAll(/var\((--kb-tb-[a-z-]+)\)/gu), ...read('../Throbber.tsx').matchAll(/var\((--kb-tb-[a-z-]+)\)/gu)].map((m) => m[1]!));
  const drawn = (html: string) => new Set([...html.matchAll(/(?:fill|stroke)="(#[0-9a-f]{3,8})"/giu)].map((m) => m[1]!.toLowerCase()));

  test('the tokens the icons use are all set to a hex in tokens.css', () => {
    assert.ok(used.size > 10);
    for (const name of used) assert.ok(tokens.has(name), `${name} is not a hex token`);
  });
  test('every color the splash draws is the value of a --kb-tb-* token the toolbar uses, and each such token is drawn', () => {
    const want = new Set([...used].map((n) => tokens.get(n)!));
    assert.deepEqual([...drawn(splashHtml(true))].sort(), [...want].sort());
  });
});
