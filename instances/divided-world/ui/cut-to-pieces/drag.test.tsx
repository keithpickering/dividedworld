/** The builder's tests of the drag (drag.ts): what the acceptance tests do not ask of a pointer. */
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { mount, pointers, report, tick } from './mount.test.helpers.tsx';

const at = Array.from({ length: 12 }, (_, i) => (i === 5 ? null : [0.4, 0.4]));
const laid = (id: string) => { localStorage.setItem(`kb-reader:${id}`, JSON.stringify({ cols: 4, rows: 3, seed: 11, at })); return mount({ id }); };
const hit = (m: ReturnType<typeof mount>, n: number) => m.piece(n).querySelector<HTMLElement>('[data-dw-hit]')!;

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); pointers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('a drag', () => {
  test('moves the one element, once a frame, and React draws nothing until the drop', () => {
    const m = laid('drag-frame');
    const was = m.piece(6).style.transform;
    const others = m.pieces().map((p) => p.style.transform);
    report(hit(m, 6), 'pointerdown');
    report(hit(m, 6), 'pointermove', 30, 20);
    report(hit(m, 6), 'pointermove', 40, 30);
    expect(m.piece(6).style.transform, 'not before the frame').toBe(was);
    tick(20);
    expect(m.piece(6).style.transform).not.toBe(was);
    expect(m.piece(6).hasAttribute('data-held')).toBe(true);
    expect(m.stored()!.at[6]).toEqual([0.4, 0.4]);
    report(hit(m, 6), 'pointerup', 40, 30);
    expect(m.piece(6).hasAttribute('data-held')).toBe(false);
    expect(m.pieces().filter((p, i) => p.style.transform !== others[i])).toEqual([m.piece(6)]);
  });

  test('a drop held at the edge, then another past it: the element is where the piece is, though it lies where it lay', () => {
    const m = laid('drag-edge');
    for (let i = 0; i < 2; i++) {
      report(hit(m, 6), 'pointerdown');
      report(hit(m, 6), 'pointermove', 3000, 3000);
      tick(20);
      report(hit(m, 6), 'pointerup', 3000, 3000);
    }
    const [x, y] = m.stored()!.at[6]!;
    const pad = -Number(/translate\((-?[\d.]+)px/.exec(m.piece(5).style.transform)![1]) + 150;
    expect(m.piece(6).style.transform).toBe(`translate(${x * 600 - pad}px, ${y * 300 - pad}px)`);
  });

  test('a click in pops and comes to lie under the loose; the last lifted is over the others', () => {
    const m = laid('drag-z');
    report(hit(m, 3), 'pointerdown'); report(hit(m, 3), 'pointerup', 20, 20);
    report(hit(m, 2), 'pointerdown'); report(hit(m, 2), 'pointerup', 20, 20);
    expect(Number(m.piece(2).style.zIndex)).toBeGreaterThan(Number(m.piece(3).style.zIndex));
    report(hit(m, 6), 'pointerdown'); report(hit(m, 6), 'pointerup', 60, -20);
    expect(m.piece(6).getAttribute('data-in')).toBe('true');
    expect(m.piece(6).hasAttribute('data-pop')).toBe(true);
    expect(m.piece(5).hasAttribute('data-pop'), 'what was in already does not').toBe(false);
  });

  test('a capture lost without an up lets the piece go where it was', () => {
    const m = laid('drag-lost');
    report(hit(m, 6), 'pointerdown');
    report(hit(m, 6), 'pointermove', -40, -30);
    report(hit(m, 6), 'lostpointercapture');
    expect(m.stored()!.at[6]![0]).toBeCloseTo(0.4 - 40 / 600, 9);
    report(hit(m, 6), 'pointerdown'); report(hit(m, 6), 'pointerup', 10, 0);
    expect(m.stored()!.at[6]![0], 'and the next press is a first one').toBeCloseTo(0.4 - 30 / 600, 9);
  });

  test('the page hidden mid-drag lets it go', () => {
    const m = laid('drag-hidden');
    report(hit(m, 6), 'pointerdown');
    report(hit(m, 6), 'pointermove', -40, -30);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    tick();
    expect(m.stored()!.at[6]![0]).toBeCloseTo(0.4 - 40 / 600, 9);
  });

  test('a piece held by words and then dragged keeps the look of one in hand until it is let go', () => {
    const m = laid('drag-carried');
    m.tap('ArrowRight');
    m.tap('Enter');
    const n = m.pieces().findIndex((p) => p.hasAttribute('data-carried'));
    expect(n).toBeGreaterThan(-1);
    report(hit(m, n), 'pointerdown');
    report(hit(m, n), 'pointermove', 40, 30);
    tick(20);
    expect(m.piece(n).hasAttribute('data-held')).toBe(true);
    expect(m.piece(n).hasAttribute('data-carried')).toBe(false);
    report(hit(m, n), 'pointerup', 40, 30);
    expect(m.piece(n).hasAttribute('data-held')).toBe(false);
  });

  test('a long press or a right click on the puzzle opens no menu', () => {
    const m = laid('drag-menu');
    const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    hit(m, 6).dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });

  test('a right button takes nothing up', () => {
    const m = laid('drag-right');
    const el = hit(m, 6);
    el.dispatchEvent(new (window.PointerEvent)('pointerdown', { bubbles: true, button: 2, pointerId: 1 }));
    report(el, 'pointerup', 40, 30);
    expect(m.stored()!.at[6]).toEqual([0.4, 0.4]);
  });

  test('held near the window\'s foot it scrolls the page, and the piece goes with it', () => {
    const m = laid('drag-scroll');
    let y = 0;
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => y);
    const by = vi.spyOn(window, 'scrollBy').mockImplementation(((_x: number, d: number) => { y += d; }) as typeof window.scrollBy);
    report(hit(m, 6), 'pointerdown');
    report(hit(m, 6), 'pointermove', 0, window.innerHeight - 150 - 10);
    tick(100);
    expect(by).toHaveBeenCalled();
    report(hit(m, 6), 'pointerup', 0, window.innerHeight - 150 - 10);
    expect(y).toBeGreaterThan(0);
    const after = by.mock.calls.length;
    tick(100);
    expect(by.mock.calls.length).toBe(after);
  });

  test('a touch on a loose piece never scrolls the page; one on a placed piece or the table does', () => {
    const m = laid('drag-touch');
    const touch = (el: Element) => { const e = new Event('touchstart', { bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; };
    expect(touch(hit(m, 6))).toBe(true);
    expect(touch(hit(m, 5))).toBe(false);
    expect(touch(m.app())).toBe(false);
  });
});
