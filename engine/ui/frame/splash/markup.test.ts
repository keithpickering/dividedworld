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
  test('holds the title bar above the toolbar row, drawn from spans and hidden from a screen reader, with a place for the title', () => {
    const bar = SPLASH_HTML.indexOf('class="kb-splash-titlebar"');
    assert.notEqual(bar, -1);
    assert.ok(bar < SPLASH_HTML.indexOf('class="kb-splash-tb"'));
    const part = SPLASH_HTML.slice(bar, SPLASH_HTML.indexOf('class="kb-splash-tb"'));
    assert.match(part, /^class="kb-splash-titlebar" aria-hidden="true"/u);
    assert.match(part, /id="kb-splash-titlebar-title"/u);
    assert.doesNotMatch(part, /<button|<a\s|tabindex|\sstyle\s*=|<style|<script/iu);
    assert.equal(part.match(/kb-splash-titlebar-btn/gu)?.length, 3);
  });
  test('draws the engine\'s globe in the corner only when asked, and neither form holds a style attribute', () => {
    assert.match(splashHtml(true), /<svg[^>]*kb-splash-globe/u);
    assert.doesNotMatch(splashHtml(false), /<svg[^>]*kb-splash-globe/u);
    assert.doesNotMatch(splashHtml(false), /\sstyle\s*=|<style|<script/iu);
  });
  test('the toolbar layout\'s zone pane words are in an element the script can reach', () => {
    assert.match(splashHtml(false), /<span id="kb-splash-tb-zone-text">Internet zone<\/span>/u);
  });
  test('draws the Address\'s ▼ as a triangle, as the real toolbar does, never a character', () => {
    assert.match(splashHtml(false), /<span class="kb-splash-tb-drop"><svg[^>]*>.*?<\/svg><\/span>/u);
    assert.doesNotMatch(splashHtml(false), /[▾▼]/u);
  });
  test('marks Go, whose icon stays 16 while the others are 20, as the real toolbar\'s Go is marked', () => {
    assert.match(splashHtml(false), /<span class="kb-splash-tb-btn kb-splash-tb-hide-sm kb-splash-tb-go" aria-hidden="true"><svg[^]*?<\/svg><span class="kb-splash-tb-label">Go<\/span>/u);
    assert.match(css, /\.kb-splash-tb-go svg\s*\{[^}]*width:\s*calc\(var\(--kb-splash-rem, 16px\) \* 1\)/u);
  });
  test('has a noscript line', () => {
    assert.match(SPLASH_HTML, /<noscript>[\s\S]*This site needs JavaScript to run\.[\s\S]*<\/noscript>/u);
  });
});

describe('splash.css', () => {
  test('writes no color literal anywhere', () => {
    assert.doesNotMatch(css, LITERAL);
  });
  /* What is left of a color-bearing value once every allowed form is taken out: nothing, or a literal that is not the splash's own. The allowed
     forms are the splash's own vars, layout keywords (the frame's border-image, the arrows' and the track's backgrounds), lengths and calc(). */
  const leftOver = (value: string): string => value
    .replace(/var\(--kb-splash-[a-z-]+\)/gu, '')
    /* Keywords, not colors: transparent, currentColor and inherit name no color of their own, and a gradient fades to transparent. */
    .replace(/\b(?:solid|none|transparent|currentColor|inherit|inset|underline|repeating-linear-gradient|linear-gradient|to|right|no-repeat|center|stretch|calc)\b/giu, '')
    .replace(/-?[0-9.]+(?:px|%|deg)?/gu, '')
    .replace(/[\s(),/*+-]/gu, '');
  test('every color-bearing declaration takes its colors from var(--kb-splash-*)', () => {
    const bad: string[] = [];
    for (const m of css.matchAll(/([a-z-]+)\s*:\s*([^;{}]+)[;}]/giu)) {
      const [, prop, value] = m;
      if (!COLOR_PROPS.test(prop!)) continue;
      if (leftOver(value!) !== '') bad.push(`${prop}: ${value}`);
    }
    assert.deepEqual(bad, []);
  });
  test('the scan still refuses a literal beside the new shapes', () => {
    assert.equal(leftOver('var(--kb-splash-win-face) no-repeat center'), '');
    assert.equal(leftOver('linear-gradient(to right, var(--kb-splash-win-light) 0 1px, transparent 4px calc(100% - 4px))'), '');
    assert.notEqual(leftOver('red no-repeat center'), '');
    assert.notEqual(leftOver('var(--kb-splash-win-face) url(x) 0 0 / 4px 4px'), '');
    assert.notEqual(leftOver('linear-gradient(to right, var(--kb-win-light) 0 1px, transparent 4px calc(100% - 4px))'), '');
  });
  test('draws the title bar 1.125 rows tall at the top and the toolbar under it, from the saved root font size, in the player\'s two colors', () => {
    const board = css.slice(css.indexOf('html.kb-splash-board .kb-splash-titlebar'));
    assert.match(board, /html\.kb-splash-board \.kb-splash-titlebar\s*\{[^}]*position:\s*fixed;[^}]*inset:\s*0 0 auto 0;[^}]*height:\s*calc\(var\(--kb-splash-rem, 16px\) \* 1\.125\)/u);
    assert.match(css, /html\.kb-splash-board \.kb-splash-tb\s*\{[^}]*top:\s*calc\(var\(--kb-splash-rem, 16px\) \* 1\.125\)/u);
    assert.match(css, /var\(--kb-splash-titlebar-from\)[^;]*var\(--kb-splash-titlebar-to\)/u);
    assert.doesNotMatch(board.slice(0, board.indexOf('.kb-splash-tb {')), /\d\s*rem\b/u);
  });
  test('paints the gray face around the title bar\'s strip: background-color takes the last layer\'s clip, and a content-box clip would leave the padding transparent', () => {
    const rule = /html\.kb-splash-board \.kb-splash-titlebar\s*\{([^}]*)\}/u.exec(css)![1]!;
    assert.match(rule, /background-color:\s*var\(--kb-splash-meter-face\)/u);
    const clip = /background-clip:\s*([^;]+);/u.exec(rule)?.[1]?.split(',').map((v) => v.trim()) ?? ['border-box'];
    assert.notEqual(clip.at(-1), 'content-box');
    assert.equal(clip[0], 'content-box');
  });
  test('draws the title bar\'s icon inside the strip and its Minimize and Maximize touching, as titlebar.css does', () => {
    assert.match(css, /\.kb-splash-titlebar-icon\s*\{[^}]*width:\s*calc\(var\(--kb-splash-rem, 16px\) \* 0\.875\);[^}]*height:\s*calc\(var\(--kb-splash-rem, 16px\) \* 0\.875\)/u);
    assert.match(css, /\.kb-splash-titlebar-buttons\s*\{[^}]*gap:\s*0;/u);
    assert.doesNotMatch(css, /kb-splash-titlebar-close\s*\{/u);
  });
  test('draws three caption buttons, Minimize always gray and Maximize the one full screen turns black', () => {
    const classes = [...SPLASH_HTML.matchAll(/class="(kb-splash-titlebar-btn[^"]*)"/gu)].map((m) => m[1]);
    assert.deepEqual(classes, ['kb-splash-titlebar-btn kb-splash-titlebar-off', 'kb-splash-titlebar-btn kb-splash-titlebar-fs', 'kb-splash-titlebar-btn']);
  });
  test('draws Maximize always, gray without full screen, and the phone\'s bar 1.25 rows with its toolbar under it', () => {
    assert.doesNotMatch(css, /\.kb-splash-titlebar-fs\s*\{[^}]*display:\s*none/u);
    assert.match(css, /\.kb-splash-titlebar-fs\s*\{[^}]*color:\s*var\(--kb-splash-meter-lo\)/u);
    assert.match(css, /html\.kb-splash-fs \.kb-splash-titlebar-fs\s*\{[^}]*color:\s*var\(--kb-splash-tb-ink\)/u);
    const phone = css.slice(css.indexOf('@media (max-width: 560px) {\n  html.kb-splash-board .kb-splash-titlebar {'));
    assert.match(phone, /\.kb-splash-titlebar\s*\{[^}]*height:\s*calc\(var\(--kb-splash-rem, 16px\) \* 1\.25\)/u);
    assert.match(phone, /\.kb-splash-titlebar-btn\s*\{[^}]*width:\s*calc\(var\(--kb-splash-rem, 16px\) \* 1\.125\);[^}]*height:\s*calc\(var\(--kb-splash-rem, 16px\) \* 1\)/u);
    assert.match(phone, /\.kb-splash-tb\s*\{[^}]*top:\s*calc\(var\(--kb-splash-rem, 16px\) \* 1\.25\)/u);
  });
  test('sizes the toolbar row from the saved root font size, never from rem', () => {
    const board = css.slice(css.indexOf('html.kb-splash-board .kb-splash-tb'));
    assert.doesNotMatch(board, /\d\s*rem\b/u);
    assert.match(board, /height:\s*calc\(var\(--kb-splash-rem, 16px\) \* 1\.875\)/u);
  });
  test('turns the throbber while the splash is up, as the toolbar\'s turns while busy: the strip steps once a second, the globe\'s ring in eight steps', () => {
    assert.match(css, /\.kb-splash-throbber-strip\s*\{[^}]*animation:\s*kb-splash-throbber-flip 1s steps\(var\(--kb-splash-throbber-frames\)\) infinite/u);
    assert.match(css, /@keyframes kb-splash-throbber-flip\s*\{\s*to\s*\{\s*background-position-x:\s*calc\(var\(--kb-splash-throbber-frames\) \* -28px\)/u);
    assert.match(splashHtml(true), /<g class="kb-splash-globe-ring">/u);
    assert.match(css, /\.kb-splash-globe-ring\s*\{[^}]*animation:\s*kb-splash-globe-spin 0\.9s steps\(8\) infinite/u);
  });
  test('reduced motion holds the throbber still and brightened, the device\'s unless the player chose full, or the player\'s', () => {
    const still = /animation:\s*none;\s*filter:\s*brightness\(1\.35\)/u;
    const device = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    assert.match(device, /:root:not\(\[data-kb-motion="full"\]\) \.kb-splash-throbber-strip\s*\{[^}]*animation:\s*none;\s*filter:\s*brightness\(1\.35\)/u);
    assert.match(css, /:root\[data-kb-motion="reduce"\] \.kb-splash-throbber-strip\s*\{([^}]*)\}/u);
    assert.match(/:root\[data-kb-motion="reduce"\] \.kb-splash-throbber-strip\s*\{([^}]*)\}/u.exec(css)![1]!, still);
    assert.match(css, /:root\[data-kb-motion="reduce"\] \.kb-splash-globe-ring\s*\{[^}]*animation:\s*none/u);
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
  const used = new Set([...read('../Toolbar.tsx').matchAll(/var\((--kb-tb-[a-z-]+)\)/gu), ...read('../Throbber.tsx').matchAll(/var\((--kb-tb-[a-z-]+)\)/gu), ...read('../zone-globe.ts').matchAll(/var\((--kb-tb-[a-z-]+)[,)]/gu)].map((m) => m[1]!));
  const drawn = (html: string) => new Set([...html.matchAll(/(?:fill|stroke)="(?:var\(--kb-tb-[a-z-]+,\s*)?(#[0-9a-f]{3,8})/giu)].map((m) => m[1]!.toLowerCase()));

  test('each fallback hex in the shared zone globe is its token\'s value in tokens.css', () => {
    const fallbacks = [...read('../zone-globe.ts').matchAll(/var\((--kb-tb-[a-z-]+),\s*(#[0-9a-f]{3,8})\)/giu)];
    assert.ok(fallbacks.length >= 1);
    for (const m of fallbacks) assert.equal(m[2]!.toLowerCase(), tokens.get(m[1]!), `${m[1]} fallback`);
  });
  test('the tokens the icons use are all set to a hex in tokens.css', () => {
    assert.ok(used.size > 10);
    for (const name of used) assert.ok(tokens.has(name), `${name} is not a hex token`);
  });
  test('every color the splash draws is the value of a --kb-tb-* token the toolbar uses, and each such token is drawn', () => {
    const want = new Set([...used].map((n) => tokens.get(n)!));
    assert.deepEqual([...drawn(splashHtml(true))].sort(), [...want].sort());
  });
});
