/**
 * Tune It Out's stylesheet for a reader whose device forces its own colors: the knob's notch, the lamp and the panel must stay visible by borders and system colors, since the
 * wood and the brass are backgrounds the device removes. Read from the file, since jsdom does not apply a forced-colors query.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/tune-it-out/style.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

const css = fs.readFileSync(new URL('./tune-it-out.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\s+/gu, ' ');
const forced = /@media \(forced-colors: active\) \{(.*)\}\s*(?:@|$)/u.exec(`${css} @`)?.[1] ?? '';

test('has a forced-colors block that draws the knob, its notch, the lit lamp, the panel and the focus ring in system colors', () => {
  assert.notEqual(forced, '', 'a forced-colors block');
  for (const sel of ['.dw-tune-knob', '.dw-tune-knob::after', '.dw-tune-lamp', '.dw-tune-panel', '.dw-tune-knob:focus-visible']) assert.ok(forced.includes(sel), `${sel} is styled there`);
  assert.match(forced, /\.dw-tune-lamp \{[^}]*border: [^;]*CanvasText/u, 'the lamp has a border');
  assert.match(forced, /\[data-on='true'\] \.dw-tune-lamp \{[^}]*Highlight/u, 'the lit lamp differs from the dark one');
  assert.match(forced, /\.dw-tune-knob::after \{[^}]*CanvasText/u, 'the notch');
});

/* The set drawn with the art (docs/plans/2026-12-13-tune-it-out-renders-plan.md, Task 4). */
interface Rule { readonly media: string; readonly selector: string; readonly body: string }
/** The stylesheet's rules with the `@media` they sit in ('' at the top), read from the flattened text. Rules nest one level (a query's rules), never deeper. */
const rulesOf = (text: string, media = ''): Rule[] => {
  const out: Rule[] = [];
  let at = 0;
  while (at < text.length) {
    const open = text.indexOf('{', at);
    if (open < 0) break;
    let depth = 1;
    let close = open + 1;
    while (depth > 0 && close < text.length) { depth += text[close] === '{' ? 1 : text[close] === '}' ? -1 : 0; close += 1; }
    const head = text.slice(at, open).trim();
    const inner = text.slice(open + 1, close - 1);
    if (head.startsWith('@media')) out.push(...rulesOf(inner, head.slice('@media'.length).trim()));
    else if (!head.startsWith('@')) out.push({ media, selector: head, body: inner.trim() });
    at = close;
  }
  return out;
};
const rules = rulesOf(css);
const declared = (selector: string, media = ''): string => rules.filter((r) => r.selector.split(',').map((s) => s.trim()).includes(selector) && r.media === media).map((r) => r.body).join(' ');
const forcedRules = rulesOf(forced);
const forcedDeclared = (selector: string): string => forcedRules.filter((r) => r.selector.split(',').map((s) => s.trim()).includes(selector)).map((r) => r.body).join(' ');
const artDir = new URL('./art/', import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', artDir), 'utf8')) as { px: number; grille: { cap: number; foot: number }; bezel: { border: number; radius: number } };

test('where colors are forced every picture is dropped: the knob, the plate, the grille, the bezel, the glass, the lamp and the pointer, and the veneer', () => {
  for (const sel of ['.dw-tune-body', '.dw-tune-grille', '.dw-tune-bezel', '.dw-tune-glass']) assert.match(forcedDeclared(sel), /display: none/u, `${sel} is not drawn`);
  for (const sel of ['.dw-tune-plate', '.dw-tune-panel', '.dw-tune-lamp', '.dw-tune-knob::after']) assert.match(forcedDeclared(sel), /background-image: none|background: (?!url)/u, `${sel} has no picture`);
  assert.match(forcedDeclared('.dw-tune-panel'), /background-image: none/u, 'the panel states it');
  assert.doesNotMatch(forced, /url\(/u, 'no picture is named in the block');
});

test('where colors are forced the names are live text again, and the lamp is drawn whether lit or not', () => {
  const name = forcedDeclared('.dw-tune-name');
  assert.match(name, /clip-path: none/u);
  assert.match(name, /width: max-content|width: auto/u);
  assert.doesNotMatch(name, /display: none/u);
  assert.match(forcedDeclared('.dw-tune-lamp'), /opacity: 1/u, 'the unlit lamp is not the faded picture');
});

test('outside forced colors the names are not shown, as the how-to is not', () => {
  assert.match(declared('.dw-tune-name'), /clip-path: inset\(50%\)/u);
});

test('the row is at least 19rem while the set is up, and 22rem at 600px and under', () => {
  const row = "[data-kb-post-row][data-dw-tune-set]";
  assert.match(declared(row), /min-height: max\(19rem, 266px\)/u);
  assert.match(declared(row, '(max-width: 600px)'), /min-height: max\(22rem, 300px\)/u);
});

test("a dial's focus ring is two: the dark one inside and the cyan outline 9px out", () => {
  assert.match(declared('.dw-tune-knob:focus-visible'), /outline: 3px solid #19e3ff/u);
  assert.match(declared('.dw-tune-knob:focus-visible'), /outline-offset: 9px/u);
  const dark = declared('.dw-tune-knob:focus-visible::before');
  assert.match(dark, /border: 2px solid #120b05/u);
  assert.match(dark, /width: 66px/u);
});

test('the stylesheet names every picture in the art folder, and cuts the grille and the bezel as the manifest says', () => {
  const named = new Set([...css.matchAll(/art\/([\w.-]+\.webp)/gu)].map((m) => m[1]));
  for (const file of fs.readdirSync(artDir).filter((f) => f.endsWith('.webp'))) assert.ok(named.has(file), `${file} is named`);
  const { px, grille, bezel } = manifest;
  /* The rows between the cap and the foot are scaled down the post by the factor the left and right cuts give (CSS Backgrounds 3, border-image), so those cuts are a picture's pixel and a CSS pixel's worth, never 0: a 0 there leaves the rows unscaled, three times too big. */
  assert.match(declared('.dw-tune-grille'), new RegExp(`art/grille\\.webp\\) ${grille.cap * px} ${px} ${grille.foot * px} ${px} fill / ${grille.cap}px 1px ${grille.foot}px 1px`, 'u'));
  assert.match(declared('.dw-tune-bezel'), new RegExp(`art/bezel\\.webp\\) ${(bezel.border + bezel.radius) * px} / ${bezel.border + bezel.radius}px`, 'u'));
});

test('nothing blends, and the lamp comes in at once for a reader who has reduced motion', () => {
  assert.doesNotMatch(css, /mix-blend-mode/u);
  assert.match(declared(".dw-tune[data-dw-still='true'] .dw-tune-lamp"), /transition: none/u);
});

test('the bezel and the glass fade with the vignette at the reveal, and stay with the set under the crossfade', () => {
  const fade = declared(".dw-tune[data-phase='fade'] .dw-tune-bezel");
  assert.match(fade, /opacity: 0/u);
  assert.match(declared(".dw-tune[data-phase='fade'] .dw-tune-glass"), /opacity: 0/u);
  assert.match(declared(".dw-tune[data-dw-crossfade='true'] .dw-tune-bezel"), /opacity: 1/u);
  assert.match(declared(".dw-tune[data-dw-crossfade='true'] .dw-tune-glass"), /opacity: 1/u);
});

test('only the 48px slider takes a press: the pointer picture, the focus ring and every picture under it let presses through', () => {
  assert.match(declared('.dw-tune-knob'), /pointer-events: auto/u);
  for (const sel of ['.dw-tune-knob::after', '.dw-tune-knob:focus-visible::before', '.dw-tune-glass', '.dw-tune-bezel', '.dw-tune-grille', '.dw-tune-plate', '.dw-tune-body']) {
    assert.match(declared(sel), /pointer-events: none/u, `${sel} takes no press`);
  }
});

test('the set is never smaller than the art, whatever the root font size: the panel, the row and the strip have a floor in px', () => {
  assert.match(declared('.dw-tune'), /--dw-tune-panel: max\(7rem, 112px\)/u);
  assert.match(declared('.dw-tune'), /--dw-tune-panel-h: max\(6\.75rem, 108px\)/u);
  assert.match(declared('[data-kb-post-row][data-dw-tune-set]'), /min-height: max\(19rem, 266px\)/u);
  assert.match(declared('[data-kb-post-row][data-dw-tune-set]', '(max-width: 600px)'), /min-height: max\(22rem, 300px\)/u);
});

/* The picture of the post is in the set (#2396): what the set says of itself must not reach it, and at the fade nothing of the set's may stand between the reader and the row. */
test('the set gives its picture of the post no color and no type of its own', () => {
  const root = /(?:^|\} )\s*\.dw-tune \{([^}]*)\}/u.exec(css)?.[1] ?? '';
  assert.match(root, /background:/u, 'the rule of the set as a whole');
  assert.doesNotMatch(root, /(?:^|[\s;])(?:color|font)/u);
});

test('at the fade the picture and the grounds behind it are gone at once, so the row itself shows; under reduced motion the whole set crossfades with them', () => {
  const at = ".dw-tune[data-phase='fade']:not([data-dw-crossfade='true'])";
  for (const rule of [`${at} { background: none; }`, `${at} .dw-tune-screen { background: none; }`, `${at} .dw-tune-roll { visibility: hidden; }`]) assert.ok(css.includes(rule), rule);
  assert.doesNotMatch(css, /transition: background/u, 'a ground that fades would darken the post');
});
