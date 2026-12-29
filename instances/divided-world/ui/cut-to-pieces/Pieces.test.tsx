/** The builder's tests of a piece as it is drawn (Pieces.tsx). */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { Pieces } from './Pieces.tsx';
import { outline, padOf, sidesOf, type Kept } from './puzzle.ts';

afterEach(cleanup);
const kept: Kept = { cols: 4, rows: 3, seed: 11, at: Array.from({ length: 12 }, (_, i) => (i === 0 ? null : [0.5, 0.25])) };
const size = { w: 600, h: 300 };
const drawn = (props: Partial<Parameters<typeof Pieces>[0]> = {}) => render(<Pieces kept={kept} size={size} home={false} at={null} held={null} {...props} />).container;
const piece = (el: HTMLElement, n: number) => el.querySelector<HTMLElement>(`[data-dw-piece="${n}"]`)!;

describe('the pieces', () => {
  test('each is its cell and its pad, cut by one path: the shadow, the hole for the copy, the two strokes and the box that takes the press', () => {
    const p = piece(drawn(), 5);
    const pad = padOf({ w: 150, h: 100 });
    const d = outline({ w: 150, h: 100 }, sidesOf(kept, 5), pad);
    expect([p.style.width, p.style.height]).toEqual([`${150 + 2 * pad}px`, `${100 + 2 * pad}px`]);
    expect([...p.querySelectorAll('path')].map((path) => path.getAttribute('d'))).toEqual([d, d, d]);
    for (const part of ['.dw-cut-hole', '[data-dw-hit]']) expect(p.querySelector<HTMLElement>(part)!.style.clipPath).toContain(d.slice(0, 20));
  });

  test('a loose one lies where it is kept, one in place at its cell, and all at their cells while the picture is whole', () => {
    const pad = padOf({ w: 150, h: 100 });
    const el = drawn();
    expect(piece(el, 5).style.transform).toBe(`translate(${300 - pad}px, ${75 - pad}px)`);
    expect(piece(el, 0).style.transform).toBe(`translate(${-pad}px, ${-pad}px)`);
    cleanup();
    expect(piece(drawn({ home: true }), 5).style.transform).toBe(`translate(${150 - pad}px, ${100 - pad}px)`);
  });

  test('the cut runs from the top left', () => {
    const el = drawn();
    const delay = (n: number) => Number(piece(el, n).style.getPropertyValue('--cut'));
    expect(delay(0)).toBe(0);
    expect(delay(11)).toBeGreaterThan(delay(5));
    expect(delay(11)).toBeLessThanOrEqual(450);
  });
});
