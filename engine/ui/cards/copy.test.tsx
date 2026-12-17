/**
 * What a post's words give a copy and a quote when a card covers some of them (copy.ts, SelectionQuote.tsx's `shownWords` and `readRange`), in jsdom, which has no layout:
 * `Range.prototype.getClientRects` is stubbed to give each word a 100px box by its place in the text (as judge.test.tsx does), and the cover is a stub over x. Note for the plan: DOM tests
 * are `.test.tsx` (vitest's jsdom project); the plan named `copy.test.ts`, which runs under node with no DOM.
 */
import { act } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, test } from 'vitest';
import type { ReactNode } from 'react';
import { readRange } from '../thread/SelectionQuote.tsx';
import { shownWords } from './shown.ts';
import { useCopyGate } from './copy.ts';
import { createCovers, registerCovers, type Covers } from './obscure.ts';
import { BbCode } from '../bbcode/render.tsx';
import { RouterProvider } from '../router.tsx';
import { PostEffects } from './Effects.tsx';
import { createPlays } from './plays.ts';
import { KayfaProvider, type Kayfa } from '../context.tsx';
import { PlayerProvider } from '../player.tsx';
import { buildWorld, testInstance } from '../test-world.tsx';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import type { Act } from '../data/api.ts';
import type { CardUi, EffectProps } from './types.ts';

const WIDTH = 100;
let restore: (() => void) | null = null;
let root: Root | null = null;

/** Gives every word of `host` a 100px box at `index * 100`, one line high. */
function measure(host: HTMLElement | null, known?: string[]): void {
  const words: string[] = known ?? [];
  const walk = document.createTreeWalker(host ?? document.body, NodeFilter.SHOW_TEXT);
  if (!known) for (let n = walk.nextNode(); n; n = walk.nextNode()) for (const m of (n.nodeValue ?? '').matchAll(/\S+/g)) words.push(m[0]);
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

  test('a covered word in an element of its own leaves one space, not two', () => {
    const { body } = post('one <b>two</b> three');
    measure(body);
    const r = document.createRange();
    r.selectNodeContents(body);
    expect(shownWords(body, r, middle)).toBe('one three');
    expect(shownWords(body, r, middle, 'copy')).toBe('one three');
  });
});

describe('shownWords, a mention (data-kb-quotable="gap")', () => {
  const html = 'one <span data-kb-quotable="gap"><strong>@Renamed</strong></span> three';
  test('a quote reads it as one gap, and a copy keeps the name the reader sees', () => {
    const { body } = post(html);
    measure(body);
    const r = document.createRange();
    r.selectNodeContents(body);
    expect(shownWords(body, r)).toBe('one three');
    expect(shownWords(body, r, undefined, 'copy')).toBe('one @Renamed three');
  });
  test('a covered mention is left out of a copy as any covered word is', () => {
    const { body } = post(html);
    measure(body);
    const r = document.createRange();
    r.selectNodeContents(body);
    expect(shownWords(body, r, middle, 'copy')).toBe('one three');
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
    /* The unjudged read is the cheap one; the offer judges once, when the selection has settled (SelectionQuote.test.tsx). */
    expect(readRange(r, false)?.text).toBe('one two three');
    un();
    expect(readRange(r)?.text).toBe('one two three');
  });
});

/** The copy listener's own reading of a selection of several ranges, which the jsdom selection holds only when asked to (Firefox does; Chrome keeps one). */
function selectRanges(ranges: Range[]): void {
  const had = Object.getOwnPropertyDescriptor(window, 'getSelection');
  const real = { rangeCount: ranges.length, getRangeAt: (i: number) => ranges[i]! };
  Object.defineProperty(window, 'getSelection', { configurable: true, value: () => ({ ...real, removeAllRanges() {}, addRange() {} }) });
  restoreSel = () => { if (had) Object.defineProperty(window, 'getSelection', had); else delete (window as { getSelection?: unknown }).getSelection; };
}
let restoreSel: (() => void) | null = null;
afterEach(() => { restoreSel?.(); restoreSel = null; });

describe('copy edge cases', () => {
  test('a triple click on the last paragraph, which ends at offset 0 just past the words box, is judged', () => {
    const covers = createCovers();
    const host = mountBox(covers);
    act(() => { covers.set('card', { at: middle, version: 0 }); });
    const r = document.createRange();
    r.setStart(host.querySelector('.kb-bb')!.firstChild!, 0);
    r.setEnd(host.querySelector('#outside')!, 0);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(r);
    const { event, data } = copy(host.querySelector('.kb-bb')!);
    expect(data.get('text/plain')).toBe('one three');
    expect(event.defaultPrevented).toBe(true);
  });

  test('every range of a multi-range selection is judged and they are joined with a newline', () => {
    const covers = createCovers();
    const host = mountBox(covers);
    act(() => { covers.set('card', { at: middle, version: 0 }); });
    const text = host.querySelector('.kb-bb')!.firstChild!;
    const a = document.createRange(); a.setStart(text, 0); a.setEnd(text, 7);
    const b = document.createRange(); b.setStart(text, 8); b.setEnd(text, 13);
    selectRanges([a, b]);
    const { event, data } = copy(host.querySelector('.kb-bb')!);
    expect(data.get('text/plain')).toBe('one\nthree');
    expect(event.defaultPrevented).toBe(true);
  });

  test('a multi-range selection with one range outside the words box is left to the browser', () => {
    const covers = createCovers();
    const host = mountBox(covers);
    act(() => { covers.set('card', { at: middle, version: 0 }); });
    const a = document.createRange(); a.setStart(host.querySelector('.kb-bb')!.firstChild!, 0); a.setEnd(host.querySelector('.kb-bb')!.firstChild!, 3);
    const b = document.createRange(); b.setStart(host.querySelector('#outside')!.firstChild!, 0); b.setEnd(host.querySelector('#outside')!.firstChild!, 5);
    selectRanges([a, b]);
    const { event, data } = copy(host.querySelector('.kb-bb')!);
    expect(data.size).toBe(0);
    expect(event.defaultPrevented).toBe(false);
  });

  test('once the cover is removed the default copy is no longer prevented', () => {
    const covers = createCovers();
    const host = mountBox(covers);
    act(() => { covers.set('card', { at: middle, version: 0 }); });
    act(() => { covers.set('card', null); });
    select(host.querySelector('.kb-bb')!.firstChild!, 0, 13);
    const { event, data } = copy(host.querySelector('.kb-bb')!);
    expect(data.size).toBe(0);
    expect(event.defaultPrevented).toBe(false);
  });
});

describe('copy through PostEffects', () => {
  const rules: CardRules = {
    key: 'veil', name: 'veil', alignment: 'pepperoni', rarity: 'common', reaches: ['post'], playPrice: () => 0, validateConfig: (c: unknown) => ok(c),
    canApply: (t, e, _config, now) => landsOn({ key: 'veil', reaches: ['post'] }, t, e, now),
  };
  const instance: Instance = { ...testInstance, cards: [rules] };
  const Veil = ({ children, obscure }: EffectProps): ReactNode => { useEffect(() => { obscure({ at: middle, version: 1 }); }, [obscure]); return <>{children}</>; };
  const veil: CardUi = { key: 'veil', art: { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => 'veil.', Effect: Veil };
  const post: Act = { id: 'p1', character: 'c1', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: '2026-10-29T12:00:00.000Z', payload: { body: 'one two three' }, currentPayload: { body: 'one two three' }, editedAt: null, shownEditedAt: null };
  const played: Act = { id: 'play-veil', character: 'c9', kind: 'card', thread: 't1', targetActId: 'p1', seq: null, createdAt: '2026-10-29T12:00:01.000Z', payload: { card: 'veil', message: '', config: {}, layer: 1 }, currentPayload: {}, editedAt: null, shownEditedAt: null };

  test('a real words box with a card that covers puts only the open words on the clipboard', () => {
    const kayfa = { api: buildWorld({}, instance), instance, ui: { cards: [veil], glass: {} }, settings: {} } as unknown as Kayfa;
    const store = createPlays();
    store.add([played]);
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    /* The words are judged as the box draws them, so the boxes are there before it renders. */
    measure(null, ['one', 'two', 'three']);
    act(() => {
      root!.render(
        <KayfaProvider value={kayfa}><PlayerProvider api={kayfa.api}><RouterProvider>
          <article className="kb-act" data-kb-seq="1"><PostEffects plays={store} post={post} place="thread" nameOf={() => 'x'}><BbCode text="one two three" /></PostEffects></article>
        </RouterProvider></PlayerProvider></KayfaProvider>,
      );
    });
    const body = host.querySelector<HTMLElement>('.kb-bb')!;
    const r = document.createRange();
    r.selectNodeContents(body);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(r);
    const { event, data } = copy(body);
    expect(data.get('text/plain')).toBe('one three');
    expect(event.defaultPrevented).toBe(true);
  });
});
