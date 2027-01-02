/**
 * Acceptance (docs/plans/2027-01-01-deplatformer-plan.md, Task 5): the pieces of the post. Node has no page, so a jsdom one is set up before the module
 * loads. It lays nothing out: every box is 0 by 0.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';

/* jsdom ships no types here, so it is required rather than imported. */
const { JSDOM } = createRequire(import.meta.url)('jsdom') as { JSDOM: new (html: string, options: Record<string, unknown>) => { window: Window & typeof globalThis } };
const { window } = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://forum.test/t/1', pretendToBeVisual: true });
for (const name of Object.getOwnPropertyNames(window)) {
  if (name in globalThis || name === 'window' || name === 'document') continue;
  Object.defineProperty(globalThis, name, { configurable: true, get: () => (window as unknown as Record<string, unknown>)[name] });
}
Object.assign(globalThis, { window, document: window.document });

const { piecesOf } = await import('./pieces.ts');

function rowOf(inside: string): HTMLElement {
  document.body.innerHTML = `<div class="kb-thread"><div data-kb-post-row="">${inside}</div></div>`;
  return document.querySelector<HTMLElement>('[data-kb-post-row]')!;
}
const words = (html: string) => rowOf(`<div data-kb-words-box="">${html}</div>`);
const said = (row: HTMLElement) => piecesOf(row).map((p) => p.said);
const box = (said: string) => ({ x: 0, y: 0, w: 0, h: 0, said });
/** A word of `n` letters. */
const word = (letter: string, n: number) => letter.repeat(n);

describe('piecesOf, in a page that lays nothing out', () => {
  test('a few words are one piece, 0 by 0, joined by single spaces', () => {
    assert.deepEqual(piecesOf(words('<p>  OK   here\n\tis  the castle  </p>')), [box('OK here is the castle')]);
  });

  test('a piece may be 88 characters long, and one more starts another', () => {
    const [a, b] = [word('a', 44), word('b', 43)];
    assert.deepEqual(said(words(`<p>${a} ${b}</p>`)), [`${a} ${b}`]);
    assert.deepEqual(said(words(`<p>${a} ${b}c</p>`)), [a, `${b}c`]);
  });

  test('takes the words as they come, filling each piece before the next: in order, each once', () => {
    const list = Array.from({ length: 120 }, (_, i) => `w${i}${'x'.repeat((i * 7) % 11)}`);
    const expected: string[] = [];
    for (const w of list) {
      const last = expected[expected.length - 1];
      if (last !== undefined && last.length + 1 + w.length <= 88) expected[expected.length - 1] = `${last} ${w}`;
      else expected.push(w);
    }
    assert.ok(expected.length > 5);
    assert.deepEqual(piecesOf(words(`<p>${list.join(' ')}</p>`)), expected.map(box));
  });

  test('a word longer than 88 characters is a piece by itself, whole', () => {
    const long = word('z', 200);
    assert.deepEqual(said(words(`<p>before it ${long} after it</p>`)), ['before it', long, 'after it']);
  });

  test('a word partly in bold is one word, and paragraphs and line breaks part words', () => {
    assert.deepEqual(said(words('<p>the cas<b>tle</b> <i>moat</i></p><p>next</p><p>one<br>two</p>')), ['the castle moat next one two']);
  });

  test('what is hidden from readers is not read, nor what is outside the words\' box', () => {
    const row = rowOf(
      '<div class="kb-postbit">Outside Name</div><div data-kb-words-box=""><p>read <span aria-hidden="true">HIDDEN</span> these <span class="kb-visually-hidden">UNSEEN</span> words</p><div aria-hidden="true"><p>DEEP</p></div></div><div>Outside actions</div>',
    );
    assert.deepEqual(said(row), ['read these words']);
  });

  test('a post with no words has one piece that says nothing', () => {
    assert.deepEqual(piecesOf(words('')), [box('')]);
    assert.deepEqual(piecesOf(words('<p> \n </p><img src="a.png" alt="">')), [box('')]);
  });

  test('a row with no words\' box has one piece that says nothing', () => {
    assert.deepEqual(piecesOf(rowOf('<div>Not the words</div>')), [box('')]);
  });
});
