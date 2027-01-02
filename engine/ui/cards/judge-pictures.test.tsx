// The builder's own: a covered picture is hidden from a screen reader as a covered word is ("An obstacle blocks only what it sits on"), through every way the box is judged, and a link around a picture is judged by the picture.
import { useState } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import { useJudgedWords } from './judged.ts';
import { coverPictures, reachable } from './judge.ts';
import { createCovers, type Covers } from './obscure.ts';

const undo: (() => void)[] = [];
const stub = (on: object, key: string, value: PropertyDescriptor) => {
  const had = Object.getOwnPropertyDescriptor(on, key);
  Object.defineProperty(on, key, { configurable: true, ...value });
  undo.push(() => { if (had) Object.defineProperty(on, key, had); else delete (on as Record<string, unknown>)[key]; });
};
afterEach(() => { for (const u of undo.splice(0).reverse()) u(); document.body.innerHTML = ''; });

const rect = (left: number, top: number, width: number, height: number) => ({ left, right: left + width, x: left, y: top, top, bottom: top + height, width, height }) as DOMRect;

/** Every picture is a box 100 wide and `tall` high at the top left; an `a` around one is a strip 10 high at its foot, as a browser gives an inline link. */
function layout(state: { loaded: boolean; tall?: number } = { loaded: true }): void {
  const tall = () => state.tall ?? 100;
  const of = (node: Node | undefined) => (node instanceof HTMLImageElement ? [rect(0, 0, 100, tall())] : []);
  stub(Range.prototype, 'getClientRects', { value(this: Range) {
    return of(this.startContainer === this.endContainer && this.endOffset === this.startOffset + 1 ? this.startContainer.childNodes[this.startOffset] : this.startContainer);
  } });
  stub(Range.prototype, 'getBoundingClientRect', { value(this: Range) { return Array.from(this.getClientRects())[0] ?? rect(0, 0, 0, 0); } });
  stub(Element.prototype, 'getClientRects', { value(this: Element) { return of(this); } });
  stub(Element.prototype, 'getBoundingClientRect', { value(this: Element) {
    if (this instanceof HTMLImageElement) return rect(0, 0, 100, tall());
    return this.tagName === 'A' ? rect(0, tall() - 10, 100, 10) : rect(0, 0, 0, 0);
  } });
  stub(HTMLImageElement.prototype, 'complete', { get: () => state.loaded });
}

const body = (html: string): HTMLElement => {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
};
const PIC = '<img class="kb-bb-img" src="https://x.example/a.png" alt="my son">';

describe('coverPictures', () => {
  test('is judged by the whole box, not by its middle line', () => {
    layout();
    const root = body(PIC);
    const img = root.querySelector('img')!;
    /* Everything covered but the middle band. */
    coverPictures(root, (_x, y) => y < 40 || y > 60);
    expect(img.getAttribute('aria-hidden')).toBe('true');
    /* Only the middle band covered. */
    coverPictures(root, (_x, y) => y > 40 && y < 60);
    expect(img.getAttribute('aria-hidden')).toBeNull();
  });
});

describe('a link around a picture', () => {
  const link = () => body(`<a href="https://x.example/page">${PIC}</a>`);

  test('stays reachable while the picture is open, whatever its own line box is under', () => {
    layout();
    const root = link();
    reachable(root, (_x, y) => y > 85);
    expect(root.querySelector('a')!.getAttribute('tabindex')).toBeNull();
    expect(root.querySelector('a')!.getAttribute('aria-hidden')).toBeNull();
  });

  test('a covered picture takes its link out of Tab and away from a screen reader, and gives both back', () => {
    layout();
    const root = link();
    const a = root.querySelector('a')!;
    reachable(root, (_x, y) => y < 80);
    expect(a.getAttribute('tabindex')).toBe('-1');
    expect(a.getAttribute('aria-hidden')).toBe('true');
    /* A quote or a copy still reads the picture as the gap it is. */
    expect(a.getAttribute('data-kb-quotable')).toBe('shown');
    reachable(root, null);
    expect([a.getAttribute('tabindex'), a.getAttribute('aria-hidden'), a.getAttribute('data-kb-quotable')]).toEqual([null, null, null]);
  });

  test('a link with open words beside a covered picture stays', () => {
    layout();
    const root = body(`<a href="https://x.example/page">${PIC} and words</a>`);
    reachable(root, () => true);
    const a = root.querySelector('a')!;
    /* Words with no box here are open. */
    expect(a.getAttribute('tabindex')).toBeNull();
  });

  test('a link whose words are covered is hidden with them, though the picture in it is open', () => {
    layout();
    const pictures = Range.prototype.getClientRects;
    stub(Range.prototype, 'getClientRects', { value(this: Range) { return this.startContainer instanceof Text ? [rect(0, 200, 100, 10)] : pictures.call(this); } });
    const root = body(`<a href="https://x.example/page">the secret ${PIC}</a>`);
    reachable(root, (_x, y) => y > 150);
    const a = root.querySelector('a')!;
    expect([a.getAttribute('aria-hidden'), a.getAttribute('data-kb-quotable')]).toEqual(['true', 'hidden']);
    expect(a.hasAttribute('data-kb-covered')).toBe(true);
  });

  test('a link that also holds a piece of the post is out of a selection once both its words and the piece are', () => {
    layout();
    stub(Range.prototype, 'getClientRects', { value: () => [rect(0, 200, 100, 10)] });
    const root = body('<a href="https://x.example/page">secret <span data-kb-at="0" data-kb-unread="" data-kb-covered="">word</span></a>');
    const a = root.querySelector('a')!;
    reachable(root, (_x, y) => y > 150, (_x, y) => y > 100);
    expect([a.getAttribute('aria-hidden'), a.getAttribute('data-kb-quotable')]).toEqual(['true', 'hidden']);
  });

  test('a link around two pictures stays while one of them is open', () => {
    layout();
    const root = body(`<a href="https://x.example/page">${PIC}${PIC}</a>`);
    const [first, second] = Array.from(root.querySelectorAll('img'));
    const ranges = Range.prototype.getClientRects;
    stub(Range.prototype, 'getClientRects', { value(this: Range) { return this.startContainer.childNodes[this.startOffset] === second ? [rect(0, 300, 100, 100)] : ranges.call(this); } });
    reachable(root, (_x, y) => y < 150);
    expect(root.querySelector('a')!.getAttribute('aria-hidden')).toBeNull();
    coverPictures(root, (_x, y) => y < 150);
    expect([first!.getAttribute('aria-hidden'), second!.getAttribute('aria-hidden')]).toEqual(['true', null]);
  });
});

describe('a judged box', () => {
  function Words({ covers, pictures, src }: { readonly covers: Covers; readonly pictures: number; readonly src: string }) {
    const [box, setBox] = useState<HTMLDivElement | null>(null);
    useJudgedWords(box, covers);
    return <div ref={setBox}>{Array.from({ length: pictures }, (_, i) => <img key={i} className="kb-bb-img" src={src} alt="my son" />)}</div>;
  }
  const mount = (state: { loaded: boolean }, pictures: number) => {
    layout(state);
    const covers = createCovers();
    const view = render(<Words covers={covers} pictures={pictures} src="https://x.example/a.png" />);
    const again = (n: number, src = 'https://x.example/a.png') => view.rerender(<Words covers={covers} pictures={n} src={src} />);
    const img = () => view.container.querySelector('img')!;
    return { covers, view, again, img };
  };

  test('a picture drawn under a cover is hidden at once, loaded or not', async () => {
    const { covers, again, img } = mount({ loaded: true }, 0);
    act(() => covers.set('card', { at: () => true, version: 1 }));
    await act(async () => { again(1); });
    expect(img().getAttribute('aria-hidden')).toBe('true');
  });

  test('a picture given a new address under a cover is judged again before it loads', async () => {
    const state = { loaded: true };
    const { covers, again, img } = mount(state, 1);
    act(() => covers.set('card', { at: () => false, version: 1 }));
    expect(img().getAttribute('aria-hidden')).toBeNull();
    state.loaded = false;
    await act(async () => { again(1, 'https://x.example/b.png'); });
    expect(img().getAttribute('aria-hidden')).toBe('true');
    state.loaded = true;
    await act(async () => { fireEvent.load(img()); });
    expect(img().getAttribute('aria-hidden')).toBeNull();
  });

  test('a picture is judged again when a spoiler around it is opened', async () => {
    layout();
    const covers = createCovers();
    let open = false;
    function Spoiled() {
      const [box, setBox] = useState<HTMLDivElement | null>(null);
      useJudgedWords(box, covers);
      return <div ref={setBox}><details><summary>Spoiler</summary><img className="kb-bb-img" src="https://x.example/a.png" alt="my son" /></details></div>;
    }
    const view = render(<Spoiled />);
    const img = view.container.querySelector('img')!;
    stub(img, 'getClientRects', { value: () => (open ? [rect(0, 0, 100, 100)] : []) });
    const ranges = Range.prototype.getClientRects;
    stub(Range.prototype, 'getClientRects', { value(this: Range) { return open ? ranges.call(this) : []; } });
    act(() => covers.set('card', { at: () => false, version: 1 }));
    expect(img.getAttribute('aria-hidden')).toBe('true');
    open = true;
    await act(async () => { view.container.querySelector('details')!.dispatchEvent(new Event('toggle')); });
    expect(img.getAttribute('aria-hidden')).toBeNull();
  });

  test('a link around a picture comes back when the picture in it loads open, with the cover saying nothing new', async () => {
    const state = { loaded: false };
    layout(state);
    const covers = createCovers();
    function Linked() {
      const [box, setBox] = useState<HTMLDivElement | null>(null);
      useJudgedWords(box, covers);
      return <div ref={setBox}><a href="https://x.example/"><img className="kb-bb-img" src="https://x.example/a.png" alt="my son" /></a></div>;
    }
    const view = render(<Linked />);
    const link = view.container.querySelector('a')!;
    act(() => covers.set('card', { at: () => false, version: 1 }));
    expect(link.getAttribute('aria-hidden')).toBe('true');
    state.loaded = true;
    await act(async () => { fireEvent.load(view.container.querySelector('img')!); });
    expect(link.getAttribute('aria-hidden')).toBeNull();
    expect(link.getAttribute('tabindex')).toBeNull();
  });

  test('a link goes as soon as the picture in it is given another address, before that one loads', async () => {
    const state = { loaded: true };
    layout(state);
    const covers = createCovers();
    function Linked() {
      const [box, setBox] = useState<HTMLDivElement | null>(null);
      useJudgedWords(box, covers);
      return <div ref={setBox}><a href="https://x.example/"><img className="kb-bb-img" src="https://x.example/a.png" alt="my son" /></a></div>;
    }
    const view = render(<Linked />);
    const link = view.container.querySelector('a')!;
    act(() => covers.set('card', { at: () => false, version: 1 }));
    expect(link.getAttribute('aria-hidden')).toBeNull();
    state.loaded = false;
    await act(async () => { view.container.querySelector('img')!.src = 'https://x.example/b.png'; });
    expect(link.getAttribute('aria-hidden')).toBe('true');
  });
});
