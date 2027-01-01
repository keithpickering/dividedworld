// Acceptance for Task 4 of docs/plans/2027-01-01-picture-descriptions-plan.md, spec 7: the judging of a post's words hides a covered
// picture from a screen reader.
import { useState } from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import { useJudgedWords } from './judged.ts';
import { createCovers, type Covers } from './obscure.ts';
import type { Obscured } from './types.ts';

const undo: (() => void)[] = [];
const stub = (on: object, key: string, value: PropertyDescriptor) => {
  const had = Object.getOwnPropertyDescriptor(on, key);
  Object.defineProperty(on, key, { configurable: true, ...value });
  undo.push(() => { if (had) Object.defineProperty(on, key, had); else delete (on as Record<string, unknown>)[key]; });
};
const BOX = { left: 0, right: 100, x: 0, y: 0, top: 0, bottom: 100, width: 100, height: 100 } as DOMRect;
const NONE = { ...BOX, right: 0, bottom: 0, width: 0, height: 0 } as DOMRect;

afterEach(() => { for (const u of undo.splice(0).reverse()) u(); });

/** Every picture has one box, and has loaded when `loaded.now` says so. */
function layout(loaded: { now: boolean }): void {
  const picture = (node: Node | undefined) => node instanceof HTMLImageElement || (node instanceof Element && node.querySelector('img') !== null);
  stub(Range.prototype, 'getClientRects', {
    value(this: Range) {
      const one = this.startContainer === this.endContainer && this.endOffset === this.startOffset + 1 ? this.startContainer.childNodes[this.startOffset] : this.startContainer;
      return picture(one) ? [BOX] : [];
    },
  });
  stub(Range.prototype, 'getBoundingClientRect', { value(this: Range) { return Array.from(this.getClientRects())[0] ?? NONE; } });
  stub(Element.prototype, 'getClientRects', { value(this: Element) { return this instanceof HTMLImageElement ? [BOX] : []; } });
  stub(Element.prototype, 'getBoundingClientRect', { value(this: Element) { return picture(this) ? BOX : NONE; } });
  stub(HTMLImageElement.prototype, 'complete', { get: () => loaded.now });
  stub(HTMLImageElement.prototype, 'naturalWidth', { get: () => (loaded.now ? 100 : 0) });
  stub(HTMLImageElement.prototype, 'offsetWidth', { get: () => 100 });
  stub(HTMLImageElement.prototype, 'offsetHeight', { get: () => 100 });
}

function Words({ covers }: { readonly covers: Covers }) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  useJudgedWords(box, covers);
  return <div ref={setBox}><img className="kb-bb-img" src="https://x.example/a.png" alt="a picture" /></div>;
}

const all: Obscured = { at: () => true, version: 1 };
const nothing = (version: number): Obscured => ({ at: () => false, version });

function mount(loaded = true) {
  const state = { now: loaded };
  layout(state);
  const covers = createCovers();
  const view = render(<Words covers={covers} />);
  const img = view.container.querySelector('img')!;
  const say = (cover: Obscured | null) => act(() => covers.set('card', cover));
  return { state, img, say, hidden: () => img.getAttribute('aria-hidden') };
}

describe('a covered picture in a judged box', () => {
  test('7 it is hidden while covered, and announced again when it is cleared or the cover goes', () => {
    const { say, hidden } = mount();
    expect(hidden()).toBeNull();
    say(all);
    expect(hidden()).toBe('true');
    say(nothing(2));
    expect(hidden()).toBeNull();
    say({ ...all, version: 3 });
    expect(hidden()).toBe('true');
    say(null);
    expect(hidden()).toBeNull();
  });

  test('7 it is judged by what a screen reader follows, not by what a press does', () => {
    const { say, hidden } = mount();
    say({ at: () => false, reading: () => true, version: 1 });
    expect(hidden()).toBe('true');
    say(null);
    expect(hidden()).toBeNull();
  });

  test('7 it is hidden while not loaded, and judged again when it loads', async () => {
    const { state, img, say, hidden } = mount(false);
    say(nothing(1));
    expect(hidden()).toBe('true');
    state.now = true;
    await act(async () => { fireEvent.load(img); });
    expect(hidden()).toBeNull();
  });
});
