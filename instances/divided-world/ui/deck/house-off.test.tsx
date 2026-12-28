/**
 * Taking the House theme off a stage's page (house-off.ts), on sheets of the test's own. e2e/stage-theme.spec.ts holds the stages themselves, in the
 * browser and on the built stylesheets, to what the site draws.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, test } from 'vitest';
import { takeHouseOff } from './house-off.ts';

const HOUSE = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'theme.css'), 'utf8');
const added: HTMLStyleElement[] = [];
/** A sheet on the page, as the bundle's or the theme link's is. */
function sheet(css: string, id = ''): CSSStyleSheet {
  const el = document.createElement('style');
  el.id = id;
  el.textContent = css;
  document.head.append(el);
  added.push(el);
  return el.sheet!;
}
const texts = (s: CSSStyleSheet) => [...s.cssRules].map((r) => r.cssText);
afterEach(() => { for (const el of added.splice(0)) el.remove(); });

test('House\'s rules leave the sheet they are bundled in, every other rule stays, and putting them back leaves the sheet as it was', () => {
  const bundle = sheet(`.before { color: red } :root { --kb-fg: #123456; }\n${HOUSE}\n.after { color: blue }`);
  const was = texts(bundle);
  const back = takeHouseOff(document);
  expect(texts(bundle)).toEqual([was[0], was[1], was.at(-1)]);
  back();
  expect(texts(bundle)).toEqual(was);
});

test('the theme link\'s own sheet is left alone, so House as the chosen look is still on the page', () => {
  const chosen = sheet(HOUSE, 'kb-theme');
  const was = texts(chosen);
  takeHouseOff(document)();
  const back = takeHouseOff(document);
  expect(texts(chosen)).toEqual(was);
  back();
});

test('a page that has none of House\'s rules is left as it is', () => {
  const other = sheet(':root { --kb-fg: #000; } @media (prefers-color-scheme: dark) { :root { --kb-fg: #fff; } }');
  const was = texts(other);
  const back = takeHouseOff(document);
  expect(texts(other)).toEqual(was);
  back();
  expect(texts(other)).toEqual(was);
});

test('House\'s rules are known by what they set, whatever order the bundle sets it in, and a rule that is neither a style nor a group stays', () => {
  /** The rule with what it sets in the opposite order, inside a media query's block too. */
  const turn = (r: CSSRule): string => (r instanceof CSSMediaRule ? `@media ${r.media.mediaText} { ${[...r.cssRules].map(turn).join(' ')} }`
    : r instanceof CSSStyleRule ? `${r.selectorText} { ${[...r.style].reverse().map((p) => `${p}: ${r.style.getPropertyValue(p)}`).join('; ')} }` : '');
  const turned = [...sheet(HOUSE).cssRules].map(turn);
  expect(turned.some((t) => t.startsWith('@media'))).toBe(true);
  const face = '@font-face { font-family: "Bundled"; src: url("bundled.woff2"); }';
  const bundle = sheet(`${face}\n${turned.join('\n')}`);
  expect(bundle.cssRules).toHaveLength(turned.length + 1);
  takeHouseOff(document);
  expect(texts(bundle)).toHaveLength(1);
  expect(texts(bundle)[0]).toContain('@font-face');
});
