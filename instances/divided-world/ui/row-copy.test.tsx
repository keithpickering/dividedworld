/** What a copy's shell takes of the element the row stands in, and what it leaves (row-copy.ts). */
import { expect, test } from 'vitest';
import { dressAs, movingIn, shellOf, sourceOf } from './row-copy.ts';

const place = () => {
  const el = document.createElement('article');
  for (const [name, value] of [['class', 'kb-act'], ['data-kb-kind', 'post'], ['data-kb-seq', '3'], ['data-kb-settling', ''], ['data-dw-cut', ''], ['id', 'post-3'], ['role', 'article'], ['aria-label', 'A post'], ['tabindex', '0']] as const) el.setAttribute(name, value);
  return el;
};
const has = (el: Element) => Object.fromEntries([...el.attributes].map((a) => [a.name, a.value]));

test('a shell has the place’s class and data and nothing else of it, and its number only where that is asked for', () => {
  const copy = document.createElement('p');
  const shell = shellOf(place(), copy);
  expect(has(shell)).toEqual({ class: 'kb-act', 'data-kb-kind': 'post', 'data-dw-shell': '' });
  expect([shell.localName, shell.firstChild, shell.childNodes.length]).toEqual(['div', copy, 1]);
  expect(has(shellOf(place(), copy, true))).toEqual({ class: 'kb-act', 'data-kb-kind': 'post', 'data-kb-seq': '3', 'data-dw-shell': '' });
});

test('a row that stands in nothing has a bare shell', () => {
  expect(has(shellOf(null, document.createElement('p')))).toEqual({ 'data-dw-shell': '' });
});

test('what stands for a picture has its class, its place and its dress, and nothing of the medium’s own', () => {
  const img = document.createElement('img');
  for (const [name, value] of [['class', 'pic'], ['src', '/a.png'], ['alt', 'a'], ['width', '5'], ['data', 'd']] as const) img.setAttribute(name, value);
  img.style.cssText = 'display: block; vertical-align: top; border-top: 3px solid;';
  document.body.append(img);
  const made = document.createElement('canvas'), box = document.createElement('div');
  dressAs(img, made, true);
  dressAs(img, box, false);
  expect(has(made)).toEqual({ class: 'pic', data: 'd', style: expect.any(String) });
  expect([made.style.display, made.style.verticalAlign, made.style.borderTopWidth]).toEqual(['block', 'top', '3px']);
  expect(box.hasAttribute('data')).toBe(false);
  img.remove();
});

test('what a stand-in is placed by is written on it though only a sheet gave it', () => {
  const sheet = document.createElement('style');
  sheet.textContent = '.pic { display: block; position: absolute; top: 7px; }';
  const img = document.createElement('img');
  img.className = 'pic';
  document.body.append(sheet, img);
  const made = document.createElement('canvas');
  dressAs(img, made, true);
  expect([made.style.display, made.style.position, made.style.top]).toEqual(['block', 'absolute', '7px']);
  sheet.remove();
  img.remove();
});

test('what moves is asked for in all of the row', () => {
  const row = document.createElement('div'), asked: unknown[] = [];
  row.getAnimations = (how) => { asked.push(how); return []; };
  movingIn(row);
  expect(asked).toEqual([{ subtree: true }]);
});

test('a picture is drawn from only once it is in', () => {
  const img = document.createElement('img');
  let complete = false;
  Object.defineProperties(img, { complete: { get: () => complete }, naturalWidth: { value: 4 }, naturalHeight: { value: 3 } });
  expect(sourceOf(img)).toBeNull();
  complete = true;
  expect(sourceOf(img)).toEqual({ image: img, w: 4, h: 3 });
});

test('a canvas with no height, or no width, has nothing to draw from', () => {
  const sized = (width: number, height: number) => Object.assign(document.createElement('canvas'), { width, height });
  expect([sourceOf(sized(4, 0)), sourceOf(sized(0, 3)), sourceOf(sized(4, 3))?.h]).toEqual([null, null, 3]);
});
