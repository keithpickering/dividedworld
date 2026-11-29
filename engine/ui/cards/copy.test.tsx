/**
 * What a post's words give a copy and a quote when a card covers some of them (copy.ts, SelectionQuote.tsx's `shownWords` and `readRange`), in jsdom, which has no layout:
 * `Range.prototype.getClientRects` is stubbed to give each word a 100px box by its place in the text (as judge.test.tsx does), and the cover is a stub over x. Note for the plan: DOM tests
 * are `.test.tsx` (vitest's jsdom project); the plan named `copy.test.ts`, which runs under node with no DOM.
 */
import { act } from '@testing-library/react';
import { useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, test } from 'vitest';
import { readRange, shownWords } from '../thread/SelectionQuote.tsx';
import { useCopyGate } from './copy.ts';
import { createCovers, registerCovers, type Covers } from './obscure.ts';

const WIDTH = 100;
let restore: (() => void) | null = null;
let root: Root | null = null;

/** Gives every word of `host` a 100px box at `index * 100`, one line high. */
function measure(host: HTMLElement): void {
  const walk = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const words: string[] = [];
  for (let n = walk.nextNode(); n; n = walk.nextNode()) for (const m of (n.nodeValue ?? '').matchAll(/\S+/g)) words.push(m[0]);
  const had = Object.getOwnPropertyDescriptor(Range.prototype, 'getClientRects');
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true,
    value(this: Range) {
      const at = words.indexOf(this.toString());
      return [{ left: at * WIDTH, right: (at + 1) * WIDTH, top: 0, bottom: 10, width: WIDTH, height: 10, x: at * WIDTH, y: 0 }];
    },
  });
  restore = () => { if (had) Object.defineProperty(Range.prototype, 'getClientRects', had); else delete (Range.prototype as { getClientRects?: unknown }).getClientRects; };
}
afterEach(() => {
  act(() => { root?.unmount(); });
  root = null;
  restore?.();
  restore = null;
  window.getSelection()?.removeAllRanges();
  document.body.innerHTML = '';
});

/** Covered where x is in [from, to): the middle of three words, "two", lies at 100 to 200. */
const middle = (x: number) => x >= 100 && x < 200;

function select(node: Node, from: number, to: number): Range {
  const r = document.createRange();
  r.setStart(node, from);
  r.setEnd(node, to);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(r);
  return r;
}

/** A post as the thread draws it: article, words box, the renderer's own box. */
function post(html: string): { article: HTMLElement; box: HTMLElement; body: HTMLElement } {
  document.body.innerHTML = `<article class="kb-act" data-kb-seq="1"><div data-kb-words-box><div class="kb-bb">${html}</div></div></article>`;
  return { article: document.querySelector('article')!, box: document.querySelector('[data-kb-words-box]')!, body: document.querySelector('.kb-bb')! };
}

describe('shownWords with a judge', () => {
  test('a word the judge covers is left out, and with no judge the words are unchanged', () => {
    const { body } = post('one two three');
    measure(body);
    const r = select(body.firstChild!, 0, 13);
    expect(shownWords(body, r)).toBe('one two three');
    expect(shownWords(body, r, middle)).toBe('one three');
  });

  test('a covered word at the start or end leaves no stray space, and a line break stays a line break', () => {
    const { body } = post('one two<br>three four');
    measure(body);
    const r = document.createRange();
    r.selectNodeContents(body);
    expect(shownWords(body, r, (x) => x < 100)).toBe('two\nthree four');
    expect(shownWords(body, r, (x) => x >= 300)).toBe('one two\nthree');
  });
});

/** The words box with the copy gate on it, over a covers store the test holds. */
function Box({ covers }: { readonly covers: Covers }) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  useCopyGate(box, covers);
  return <article className="kb-act" data-kb-seq="1"><div data-kb-words-box ref={setBox}><div className="kb-bb">one two three</div></div><p id="outside">outside words</p></article>;
}

function mountBox(covers: Covers): HTMLElement {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => { root!.render(<Box covers={covers} />); });
  measure(host);
  return host;
}

/** A copy event with a clipboard the test can read. */
function copy(target: Element): { event: ClipboardEvent; data: Map<string, string> } {
  const data = new Map<string, string>();
  const event = new Event('copy', { bubbles: true, cancelable: true }) as ClipboardEvent;
  Object.defineProperty(event, 'clipboardData', { value: { setData: (t: string, v: string) => { data.set(t, v); } } });
  target.dispatchEvent(event);
  return { event, data };
}

describe('copy in a covered post', () => {
  test('only the open words reach the clipboard, and the default is prevented', () => {
    const covers = createCovers();
    const host = mountBox(covers);
    act(() => { covers.set('card', { at: middle, version: 0 }); });
    select(host.querySelector('.kb-bb')!.firstChild!, 0, 13);
    const { event, data } = copy(host.querySelector('.kb-bb')!);
    expect(data.get('text/plain')).toBe('one three');
    expect(event.defaultPrevented).toBe(true);
  });

  test('a post with no cover is not touched', () => {
    const covers = createCovers();
    const host = mountBox(covers);
    select(host.querySelector('.kb-bb')!.firstChild!, 0, 13);
    const { event, data } = copy(host.querySelector('.kb-bb')!);
    expect(data.size).toBe(0);
    expect(event.defaultPrevented).toBe(false);
  });

  test('a selection that reaches outside the words box is left to the browser', () => {
    const covers = createCovers();
    const host = mountBox(covers);
    act(() => { covers.set('card', { at: middle, version: 0 }); });
    const r = document.createRange();
    r.setStart(host.querySelector('.kb-bb')!.firstChild!, 0);
    r.setEnd(host.querySelector('#outside')!.firstChild!, 5);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(r);
    const { event, data } = copy(host.querySelector('.kb-bb')!);
    expect(data.size).toBe(0);
    expect(event.defaultPrevented).toBe(false);
  });
});

describe('readRange on a covered post', () => {
  test('quotes only the open words, and a post with no cover quotes them all', () => {
    const { body, box } = post('one two three');
    measure(body);
    const r = select(body.firstChild!, 0, 13);
    expect(readRange(r)?.text).toBe('one two three');
    const covers = createCovers();
    covers.set('card', { at: middle, version: 0 });
    const un = registerCovers(box, covers);
    expect(readRange(r)?.text).toBe('one three');
    un();
    expect(readRange(r)?.text).toBe('one two three');
  });
});
