/**
 * `bringClear`: a card's own screen furniture (a dock at the window's foot) and the sticky bar are held out of the window by the root's
 * `scroll-padding-top` and `scroll-padding-bottom`, so the clear area is what lies between them. An element not wholly in it is scrolled so its top
 * is at the clear area's top; one already there is left, so a second call does not jiggle the page.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { bringClear, bringFramed } from './clear.ts';

const root = document.documentElement;
const at = (top: number, height = 200): Element & { scrollIntoView: ReturnType<typeof vi.fn> } => {
  const el = document.createElement('div');
  el.getBoundingClientRect = () => ({ top, bottom: top + height, left: 0, right: 300, width: 300, height, x: 0, y: top, toJSON: () => ({}) });
  const scroll = vi.fn();
  el.scrollIntoView = scroll;
  return Object.assign(el, { scrollIntoView: scroll });
};

beforeEach(() => {
  vi.stubGlobal('innerHeight', 800);
  root.style.scrollPaddingTop = '60px';
  root.style.scrollPaddingBottom = '400px';
});
afterEach(() => {
  vi.unstubAllGlobals();
  root.style.removeProperty('scroll-padding-top');
  root.style.removeProperty('scroll-padding-bottom');
  root.removeAttribute('data-kb-motion');
});

describe('bringClear', () => {
  test('the clear area is read from the root: 60px to 400px here', () => {
    expect(getComputedStyle(root).scrollPaddingTop).toBe('60px');
    expect(getComputedStyle(root).scrollPaddingBottom).toBe('400px');
  });

  test('an element wholly inside the clear area is not scrolled', () => {
    const el = at(100, 200);
    bringClear(el);
    expect(el.scrollIntoView).not.toHaveBeenCalled();
  });

  test('an element whose bottom is behind the bottom padding is scrolled to the top of the clear area, at once', () => {
    const el = at(300, 200);
    bringClear(el);
    expect(el.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
  });

  test('an element above the clear area, or below the window, is scrolled', () => {
    const above = at(10, 100);
    const below = at(900, 100);
    bringClear(above);
    bringClear(below);
    expect(above.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(below.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  test('under reduced motion the scroll is instant too', () => {
    root.setAttribute('data-kb-motion', 'reduce');
    const el = at(300, 200);
    bringClear(el);
    expect(el.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
  });

  test('an element taller than the clear area is scrolled to its top, and not again once its top is there', () => {
    const tall = at(200, 900);
    bringClear(tall);
    expect(tall.scrollIntoView).toHaveBeenCalledTimes(1);
    const there = at(61, 900);
    bringClear(there);
    expect(there.scrollIntoView).not.toHaveBeenCalled();
  });

  test('padding that is auto or unparseable counts as none', () => {
    root.style.scrollPaddingTop = 'auto';
    root.style.scrollPaddingBottom = 'auto';
    const el = at(500, 250);
    bringClear(el);
    expect(el.scrollIntoView).not.toHaveBeenCalled();
    const low = at(700, 250);
    bringClear(low);
    expect(low.scrollIntoView).toHaveBeenCalledTimes(1);
  });
});

/* The caster's own play (issue #1833): the post is scrolled into view only where it is not already framed, 85% of its content area in the clear view (or 85% of the clear view, for a tall one). */
describe('bringFramed', () => {
  test('an area already framed is not scrolled, and says the page did not move', () => {
    const el = at(100, 200);
    expect(bringFramed(el)).toBe(false);
    expect(el.scrollIntoView).not.toHaveBeenCalled();
  });

  test('an area two thirds in the clear view is scrolled at once, and says so', () => {
    /* The clear view is 60 to 400: the area is 200 to 500, so about two thirds of it is in view. */
    const el = at(200, 300);
    expect(bringFramed(el)).toBe(true);
    expect(el.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
  });

  test('an area wholly out of the window is scrolled', () => {
    const el = at(900, 200);
    expect(bringFramed(el)).toBe(true);
    expect(el.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  test('an area taller than the clear view that fills it is framed, and not scrolled', () => {
    const el = at(0, 2000);
    expect(bringFramed(el)).toBe(false);
    expect(el.scrollIntoView).not.toHaveBeenCalled();
  });

  test('an area under a HUD taller than the bottom padding is scrolled, as the landing counts the HUD', () => {
    /* The padding leaves 60 to 700 clear, but the HUD's measured 400px covers the window from 400: the area at 250 to 550 is a half out of the clear view the landing's watch reads. */
    root.style.scrollPaddingBottom = '100px';
    root.style.setProperty('--kb-hud-measured', '400px');
    try {
      const el = at(250, 300);
      expect(bringFramed(el)).toBe(true);
      expect(el.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
    } finally {
      root.style.removeProperty('--kb-hud-measured');
    }
  });

  test('where the page cannot scroll an element, it says the page did not move', () => {
    const el = document.createElement('div');
    el.getBoundingClientRect = () => ({ top: 900, bottom: 1100, left: 0, right: 300, width: 300, height: 200, x: 0, y: 900, toJSON: () => ({}) });
    Object.defineProperty(el, 'scrollIntoView', { value: undefined });
    expect(bringFramed(el)).toBe(false);
  });

  test('no area, no scroll', () => {
    expect(bringFramed(null)).toBe(false);
  });
});
