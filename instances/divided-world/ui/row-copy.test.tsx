/** What a copy's shell takes of the element the row stands in, and what it leaves (row-copy.ts). */
import { expect, test } from 'vitest';
import { shellOf } from './row-copy.ts';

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
