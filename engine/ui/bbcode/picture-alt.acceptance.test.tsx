// Acceptance for Task 4 of docs/plans/2027-01-01-picture-descriptions-plan.md: a picture's alternative text, and a covered picture.
import { afterEach, describe, expect, test } from 'vitest';
import { render } from '@testing-library/react';
import { BbCode } from './render.tsx';
import { coverPictures } from '../cards/judge.ts';

const URL_A = 'https://x.example/a.png';

describe('alternative text', () => {
  const alt = (body: string) => {
    const view = render(<BbCode text={body} />);
    const found = view.container.querySelector('img')?.getAttribute('alt');
    view.unmount();
    return found;
  };

  test('5 the alt of a picture with words is the words alone', () => {
    expect(alt(`[img=my son]${URL_A}[/img]`)).toBe('my son');
    expect(alt(`[img="the two of us"]${URL_A}[/img]`)).toBe('the two of us');
  });

  test('5 [holds] with no words the alt names the host', () => {
    expect(alt(`[img]${URL_A}[/img]`)).toBe('Image from x.example');
  });
});

describe('a covered picture', () => {
  interface Box { left: number; width: number; loaded: boolean }
  const boxes = new Map<Element, Box>();
  const undo: (() => void)[] = [];
  const stub = (on: object, key: string, value: unknown) => {
    const had = Object.getOwnPropertyDescriptor(on, key);
    Object.defineProperty(on, key, { configurable: true, writable: true, value });
    undo.push(() => { if (had) Object.defineProperty(on, key, had); else delete (on as Record<string, unknown>)[key]; });
  };
  const rect = (b: Box) => ({ left: b.left, right: b.left + b.width, x: b.left, y: 0, top: 0, bottom: 100, width: b.width, height: b.width === 0 ? 0 : 100 }) as DOMRect;
  const rectsOf = (node: Node | undefined): DOMRect[] => {
    const el = node instanceof Element ? (boxes.has(node) ? node : node.querySelector('img')) : null;
    const b = el ? boxes.get(el) : undefined;
    return b && b.width > 0 ? [rect(b)] : [];
  };

  afterEach(() => { for (const u of undo.splice(0).reverse()) u(); boxes.clear(); document.body.innerHTML = ''; });

  function layout(): void {
    stub(Range.prototype, 'getClientRects', function (this: Range) {
      const one = this.startContainer === this.endContainer && this.endOffset === this.startOffset + 1 ? this.startContainer.childNodes[this.startOffset] : this.startContainer;
      return rectsOf(one);
    });
    stub(Range.prototype, 'getBoundingClientRect', function (this: Range) { return Array.from(this.getClientRects())[0] ?? rect({ left: 0, width: 0, loaded: true }); });
    stub(Element.prototype, 'getClientRects', function (this: Element) { return rectsOf(boxes.has(this) ? this : undefined); });
    stub(Element.prototype, 'getBoundingClientRect', function (this: Element) { return rect(boxes.get(this) ?? { left: 0, width: 0, loaded: true }); });
  }

  /** One picture for each box, in a post's body. */
  function post(...list: Box[]): { root: HTMLElement; imgs: HTMLImageElement[] } {
    layout();
    const root = document.createElement('div');
    document.body.append(root);
    const imgs = list.map((b) => {
      const el = document.createElement('img');
      el.className = 'kb-bb-img';
      el.alt = 'a picture';
      boxes.set(el, b);
      stub(el, 'complete', b.loaded);
      stub(el, 'naturalWidth', b.loaded ? b.width : 0);
      stub(el, 'offsetWidth', b.width);
      stub(el, 'offsetHeight', b.width === 0 ? 0 : 100);
      root.append(el);
      return el;
    });
    return { root, imgs };
  }

  const hidden = (imgs: Element[]) => imgs.map((i) => i.getAttribute('aria-hidden'));
  /** Covered where x is under `edge`. */
  const under = (edge: number) => (x: number) => x < edge;

  test('7 a picture covered half or more, not loaded, or with no box is hidden from a screen reader', () => {
    const { root, imgs } = post(
      { left: 0, width: 100, loaded: true },
      { left: 100, width: 100, loaded: true },
      { left: 300, width: 100, loaded: true },
      { left: 400, width: 100, loaded: false },
      { left: 500, width: 0, loaded: true },
    );
    // The first is wholly covered, the second 60 of its 100, the others not at all.
    coverPictures(root, under(160));
    expect(hidden(imgs)).toEqual(['true', 'true', null, 'true', 'true']);
  });

  test('7 a picture covered less than half is given back, and so is every one when there is no cover', () => {
    const { root, imgs } = post({ left: 0, width: 100, loaded: true }, { left: 100, width: 100, loaded: true }, { left: 200, width: 100, loaded: false });
    coverPictures(root, under(160));
    expect(hidden(imgs)).toEqual(['true', 'true', 'true']);
    coverPictures(root, under(140));
    expect(hidden(imgs)).toEqual(['true', null, 'true']);
    coverPictures(root, null);
    expect(hidden(imgs)).toEqual([null, null, null]);
  });

  test('7 an aria-hidden it did not write is never taken away', () => {
    const { root, imgs } = post({ left: 0, width: 100, loaded: true }, { left: 100, width: 100, loaded: true });
    imgs[0]!.setAttribute('aria-hidden', 'true');
    coverPictures(root, under(1000));
    expect(hidden(imgs)).toEqual(['true', 'true']);
    coverPictures(root, under(0));
    expect(hidden(imgs)).toEqual(['true', null]);
    coverPictures(root, under(1000));
    coverPictures(root, null);
    expect(hidden(imgs)).toEqual(['true', null]);
  });
});
