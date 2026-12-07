/**
 * Fan Site's banner toy, drawn (docs/plans/2026-12-07-fan-site-banner-plan.md, Task 4): the level, a mushroom that is a button, a press
 * that walks, a second that jumps, no press taken in the air, a bumped block nudged, and no frames while the page is hidden.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { seededRng } from '../../../../engine/ui/shine/seeded.ts';
import FanSiteToy from './Toy.tsx';
import type { Level, Tile } from './level.ts';
import { FLOAT_ROW } from './numbers.ts';

let frames: FrameRequestCallback[] = [];
let now = 0;
beforeEach(() => {
  frames = [];
  now = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length; });
  vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/** Runs `n` frames of 1/60 s. */
function tick(n: number): void {
  act(() => {
    for (let i = 0; i < n; i++) {
      const due = frames;
      frames = [];
      now += 1000 / 60;
      for (const f of due) f(now);
    }
  });
}
/** The mushroom's place, from its transform: [x px, y px up]. */
function place(): [number, number] {
  const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/u.exec(screen.getByRole('button', { name: 'Mushroom' }).style.transform)!;
  return [Number(m[1]), -Number(m[2])];
}
/** A flat level of 40 columns with floating blocks over columns 30 to 32 and the mushroom under them. */
function flat(): Level & { tiles: Tile[][] } {
  const tiles: Tile[][] = Array.from({ length: 4 }, (_, r) => Array<Tile>(40).fill(r === 0 ? 'ground' : 'empty'));
  for (const c of [30, 31, 32]) tiles[FLOAT_ROW]![c] = 'block';
  return { cols: 40, offset: 0, tiles, start: { x: 30.75 } };
}

test('the level is drawn as one picture, each floating block on its own, and the mushroom is a button named Mushroom', () => {
  render(<FanSiteToy width={640} height={120} random={seededRng('t')} level={flat()} />);
  const ground = document.querySelector('.kb-toy-level') as HTMLImageElement;
  expect(ground.getAttribute('src')).toMatch(/^data:image\/svg\+xml,/u);
  expect(ground).toHaveAttribute('alt', '');
  expect(document.querySelectorAll('.kb-toy-float')).toHaveLength(3);
  expect(screen.getByRole('button', { name: 'Mushroom' })).toBeEnabled();
});

test('the toy draws the level makeLevel gives for its width: the same for the same chance, another for another width or chance', () => {
  const src = (width: number, seed: string) => {
    render(<FanSiteToy width={width} height={120} random={seededRng(seed)} />);
    const s = (document.querySelector('.kb-toy-level') as HTMLImageElement).src;
    cleanup();
    return s;
  };
  const a = src(1200, 'same');
  expect(src(1200, 'same')).toBe(a);
  expect(src(1440, 'same')).not.toBe(a);
  expect(src(1200, 'other')).not.toBe(a);
});

test('a press sets it walking; a second, while it walks, makes it jump and keep its speed across', () => {
  const level = flat();
  level.tiles[FLOAT_ROW]!.fill('empty');
  render(<FanSiteToy width={640} height={120} random={seededRng('t')} level={level} />);
  const [x0, y0] = place();
  fireEvent.click(screen.getByRole('button', { name: 'Mushroom' }));
  tick(30);
  const [x1, y1] = place();
  expect(x1).toBeLessThan(x0 - 16);
  expect(y1).toBe(y0);
  fireEvent.click(screen.getByRole('button', { name: 'Mushroom' }));
  tick(10);
  const [x2, y2] = place();
  expect(y2).toBeGreaterThan(y0 + 16);
  expect(x1 - x2).toBeCloseTo((x0 - x1) / 3, 0);
});

test('in the air the mushroom takes no press, so a press goes to what is under it', () => {
  const level = flat();
  level.tiles[FLOAT_ROW]!.fill('empty');
  render(<FanSiteToy width={640} height={120} random={seededRng('t')} level={level} />);
  const m = screen.getByRole('button', { name: 'Mushroom' });
  expect(m.style.pointerEvents).toBe('auto');
  fireEvent.click(m);
  tick(2);
  fireEvent.click(m);
  tick(5);
  expect(m.style.pointerEvents).toBe('none');
  tick(120);
  expect(m.style.pointerEvents).toBe('auto');
});

test('a jump into a floating block from below nudges that block', () => {
  render(<FanSiteToy width={640} height={120} random={seededRng('t')} level={flat()} />);
  const m = screen.getByRole('button', { name: 'Mushroom' });
  fireEvent.click(m);
  tick(1);
  fireEvent.click(m);
  tick(40);
  const bumped = [...document.querySelectorAll('.kb-toy-float')].filter((b) => b.hasAttribute('data-kb-bumped'));
  expect(bumped).toHaveLength(1);
});

test('while the page is hidden no frame is asked for, and the walk goes on when it shows again', () => {
  render(<FanSiteToy width={640} height={120} random={seededRng('t')} level={flat()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Mushroom' }));
  tick(2);
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  tick(1);
  expect(frames).toHaveLength(0);
  const [x] = place();
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  tick(10);
  expect(place()[0]).toBeLessThan(x);
  Reflect.deleteProperty(document, 'hidden');
});

test('standing still, it asks for no frames', () => {
  render(<FanSiteToy width={640} height={120} random={seededRng('t')} level={flat()} />);
  expect(frames).toHaveLength(0);
});

test('unmounted while it walks, it leaves no frame asked for', () => {
  const { unmount } = render(<FanSiteToy width={640} height={120} random={seededRng('t')} level={flat()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Mushroom' }));
  tick(2);
  expect(frames.length).toBeGreaterThan(0);
  unmount();
  expect(frames).toHaveLength(0);
});
