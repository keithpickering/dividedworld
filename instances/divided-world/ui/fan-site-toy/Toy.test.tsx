/**
 * Fan Site's banner toy, drawn (docs/plans/2026-12-07-fan-site-banner-plan.md, Task 4): the level, a mushroom that is a button, a press
 * that walks, a second that jumps, no press taken in the air, a bumped block nudged, and no frames while the page is hidden.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { seededRng } from '../../../../engine/ui/shine/seeded.ts';
import FanSiteToy from './Toy.tsx';
import type { Level, Tile } from './level.ts';
import { coinFrame, coinStrip } from './art.ts';
import { begin, counterBox, type World } from './world.ts';
import { EASY_COINS, FLOAT_ROW, WALK } from './numbers.ts';

/* The page's sound, faked as the cards' tests fake it: what is asked for is seen, and nothing sounds. */
const hub = vi.hoisted(() => ({ play: vi.fn(async (_key: string, _opts?: unknown) => null), warm: vi.fn() }));
vi.mock('../../../../engine/ui/audio/sound.ts', async (original) => {
  const actual = await original<typeof import('../../../../engine/ui/audio/sound.ts')>();
  return { ...actual, useSound: () => ({ play: hub.play, loop: vi.fn(), caption: vi.fn() }), useWarmSounds: hub.warm };
});
const played = () => hub.play.mock.calls.map(([key, opts]) => (opts ? [key, opts] : [key]));

let frames: FrameRequestCallback[] = [];
let now = 0;
beforeEach(() => {
  hub.play.mockClear();
  hub.warm.mockClear();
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
  render(<FanSiteToy width={640} height={120} random={seededRng('t')} clear={[]} level={flat()} />);
  const ground = document.querySelector('.kb-toy-level') as HTMLImageElement;
  expect(ground.getAttribute('src')).toMatch(/^data:image\/svg\+xml,/u);
  expect(ground).toHaveAttribute('alt', '');
  expect(document.querySelectorAll('.kb-toy-float')).toHaveLength(3);
  expect(screen.getByRole('button', { name: 'Mushroom' })).toBeEnabled();
});

test('the toy draws the level makeLevel gives for its width: the same for the same chance, another for another width or chance', () => {
  const src = (width: number, seed: string) => {
    render(<FanSiteToy width={width} height={120} random={seededRng(seed)} clear={[]} />);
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
  render(<FanSiteToy width={640} height={120} random={seededRng('t')} clear={[]} level={level} />);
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
  render(<FanSiteToy width={640} height={120} random={seededRng('t')} clear={[]} level={level} />);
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
  render(<FanSiteToy width={640} height={120} random={seededRng('t')} clear={[]} level={flat()} />);
  const m = screen.getByRole('button', { name: 'Mushroom' });
  fireEvent.click(m);
  tick(1);
  fireEvent.click(m);
  tick(40);
  const bumped = [...document.querySelectorAll('.kb-toy-float')].filter((b) => b.hasAttribute('data-kb-bumped'));
  expect(bumped).toHaveLength(1);
});

test('while the page is hidden no frame is asked for, and the walk goes on when it shows again', () => {
  render(<FanSiteToy width={640} height={120} random={seededRng('t')} clear={[]} level={flat()} />);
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
  render(<FanSiteToy width={640} height={120} random={seededRng('t')} clear={[]} level={flat()} />);
  expect(frames).toHaveLength(0);
});

test('unmounted while it walks, it leaves no frame asked for', () => {
  const { unmount } = render(<FanSiteToy width={640} height={120} random={seededRng('t')} clear={[]} level={flat()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Mushroom' }));
  tick(2);
  expect(frames.length).toBeGreaterThan(0);
  unmount();
  expect(frames).toHaveLength(0);
});

/** The flat level with its middle floating block a `?` block, and a pit at columns 36 and 37. */
function question(): Level & { tiles: Tile[][] } {
  const l = flat();
  l.tiles[FLOAT_ROW]![31] = 'question';
  l.tiles[0]![36] = 'empty';
  l.tiles[0]![37] = 'empty';
  return l;
}
const mushrooms = () => screen.getAllByRole('button', { name: 'Mushroom' });

test('a ? block bumped from below goes dim, and a second mushroom rises out of it, a button too, pressable once it walks', () => {
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={question()} />);
  fireEvent.click(mushrooms()[0]!);
  tick(1);
  fireEvent.click(mushrooms()[0]!);
  tick(20);
  const block = document.querySelector('.kb-toy-float[data-kb-col="31"]')!;
  expect(block).toHaveAttribute('data-kb-spent');
  expect(mushrooms()).toHaveLength(2);
  const risen = mushrooms()[1]!;
  expect(risen.style.pointerEvents).toBe('none');
  expect(risen.style.clipPath).toMatch(/^inset\(/u);
  tick(60);
  expect(risen.style.pointerEvents).toBe('auto');
  expect(risen.style.clipPath).toBe('none');
});

test('a risen mushroom lost to a pit is taken away and its block lights again; focus on it goes to the first mushroom', () => {
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={question()} />);
  fireEvent.click(mushrooms()[0]!);
  tick(1);
  fireEvent.click(mushrooms()[0]!);
  tick(80);
  const risen = mushrooms()[1]!;
  act(() => { risen.focus(); });
  tick(240);
  expect(mushrooms()).toHaveLength(1);
  expect(document.querySelector('.kb-toy-float[data-kb-col="31"]')).not.toHaveAttribute('data-kb-spent');
  expect(document.activeElement).toBe(mushrooms()[0]);
});

test('a coin appears a beat after the mushroom walks, and one collected leaves a sparkle and appears elsewhere', () => {
  const l = flat();
  const world: World = { ...begin(l), coin: { col: 26, row: 1 }, coinIn: 0 };
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={l} world={world} />);
  const coin = () => document.querySelector('.kb-toy-coin');
  expect(coin()).toHaveAttribute('data-kb-col', '26');
  expect(coin()).toHaveAttribute('alt', '');
  fireEvent.click(mushrooms()[0]!);
  tick(120);
  const sparkle = document.querySelector('.kb-toy-sparkle[data-kb-col="26"]');
  expect(sparkle).not.toBeNull();
  expect(sparkle!.querySelectorAll('img.kb-toy-twinkle[alt=""]').length).toBeGreaterThan(2);
  expect(coin()).not.toBeNull();
  expect(coin()!.getAttribute('data-kb-col') + ',' + coin()!.getAttribute('data-kb-row')).not.toBe('26,1');
});

test('the coin on the banner shows the four frames it turns through, the counter the front alone (design, section 15)', () => {
  const { l, world } = doomed();
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={l} world={world} />);
  const strip = decodeURIComponent(document.querySelector('.kb-toy-coin')!.getAttribute('src')!);
  expect(strip).toContain(`<svg xmlns='http://www.w3.org/2000/svg' width='64' height='16'`);
  expect(strip).toContain(coinStrip());
  expect(document.querySelector('.kb-toy-coin')).toHaveAttribute('width', '16');
  tick(75);
  const still = decodeURIComponent(screen.getByRole('status').querySelector('img')!.getAttribute('src')!);
  expect(still).toContain(`width='16' height='16'`);
  expect(still).toContain(coinFrame(0));
});

test('with no coin yet, one appears a beat after the first walk', () => {
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={flat()} />);
  expect(document.querySelector('.kb-toy-coin')).toBeNull();
  fireEvent.click(mushrooms()[0]!);
  tick(70);
  expect(document.querySelector('.kb-toy-coin')).not.toBeNull();
});

test('a mushroom whose drawing lies over the banner\'s content takes no press, though it walks', () => {
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[{ x: 0, y: 0, width: 640, height: 130 }]} level={flat()} />);
  expect(mushrooms()[0]!.style.pointerEvents).toBe('none');
});

test('a new width takes the risen mushrooms away; focus on one goes to the first mushroom', () => {
  const { rerender } = render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={question()} />);
  fireEvent.click(mushrooms()[0]!);
  tick(1);
  fireEvent.click(mushrooms()[0]!);
  tick(80);
  act(() => { mushrooms()[1]!.focus(); });
  rerender(<FanSiteToy width={656} height={144} random={seededRng('t')} clear={[]} level={{ ...question() }} />);
  expect(mushrooms()).toHaveLength(1);
  expect(document.activeElement).toBe(mushrooms()[0]);
});

test('a rising mushroom is drawn small enough to fit inside its block and grows to its size as it comes out', () => {
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={question()} />);
  fireEvent.click(mushrooms()[0]!);
  tick(1);
  fireEvent.click(mushrooms()[0]!);
  tick(6);
  const drawing = () => mushrooms()[1]!.querySelector('img')!;
  const scale = () => Number(/scale\(([\d.]+)\)/u.exec(drawing().style.transform)?.[1] ?? 1);
  expect(scale() * 24 * 1.3, 'about a block wide as it starts to show').toBeLessThanOrEqual(18);
  const early = scale();
  tick(20);
  expect(scale()).toBeGreaterThan(early);
  tick(60);
  expect(drawing().style.transform).toBe('');
});

test('the toy\'s sounds: none for a first press, a jump for a jump, a bump for a block met from below, a rise an octave up as a mushroom comes out, and the six warmed', () => {
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={question()} />);
  expect(hub.warm).toHaveBeenCalledWith(['banner-toy.jump', 'banner-toy.bump', 'banner-toy.rise', 'banner-toy.coin', 'banner-toy.bounce', 'banner-toy.over']);
  fireEvent.click(mushrooms()[0]!);
  expect(played()).toEqual([]);
  tick(1);
  fireEvent.click(mushrooms()[0]!);
  expect(played()).toEqual([['banner-toy.jump']]);
  tick(1);
  fireEvent.click(mushrooms()[0]!);
  expect(played(), 'a press in the air jumps nothing').toEqual([['banner-toy.jump']]);
  tick(20);
  expect(played()).toEqual([['banner-toy.jump'], ['banner-toy.bump'], ['banner-toy.rise', { rate: 2 }]]);
});

test('a plain block bumped plays the bump alone, nothing rising, and a coin collected plays the coin', () => {
  const l = flat();
  const world: World = { ...begin(l), coin: { col: 26, row: 1 }, coinIn: 0 };
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={l} world={world} />);
  fireEvent.click(mushrooms()[0]!);
  tick(1);
  fireEvent.click(mushrooms()[0]!);
  tick(120);
  expect(played().map(([k]) => k)).toEqual(['banner-toy.jump', 'banner-toy.bump', 'banner-toy.coin']);
});

test('a mushroom that lands on another sinks with it as it squashes, then bounces with its own sound', () => {
  const l = flat();
  l.tiles[FLOAT_ROW]!.fill('empty');
  const world: World = { ...begin(l), mushrooms: [
    { id: 0, origin: null, body: { x: 20, y: 1, vx: 0, vy: 0, mode: 'standing', goneMs: 0, acc: 0 } },
    { id: 1, origin: null, body: { x: 20.2, y: 3, vx: 0, vy: 0, mode: 'falling', goneMs: 0, acc: 0 } },
  ], next: 2 };
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={l} world={world} />);
  const [under, top] = mushrooms();
  expect(frames.length, 'a world handed in moving runs at once').toBeGreaterThan(0);
  let squashed = false, sank = false;
  for (let i = 0; i < 40; i++) {
    tick(1);
    const m = /scale\(([\d.]+), ([\d.]+)\)/u.exec(under!.querySelector('img')!.style.transform);
    if (m && Number(m[2]) < 0.95 && Number(m[1]) > 1) squashed = true;
    const y = -Number(/translate\([-\d.]+px, ([-\d.]+)px\)/u.exec(top!.style.transform)![1]);
    if (y < (1 + 1.625) * 16 - 1 && y > 16 && top!.style.pointerEvents === 'none') sank = true;
  }
  expect(squashed, 'the one under it squashed').toBe(true);
  expect(sank, 'the one on top sank with it').toBe(true);
  expect(played().map(([k]) => k)).toContain('banner-toy.bounce');
  expect(played().map(([k]) => k), 'a bounce is not a jump').not.toContain('banner-toy.jump');
});

/* Section 14: the coin count and the game over. */

/** A walker at x 12 heading left, over a coin at column 8 and then a pit at columns 3 and 4. */
function doomed(coins = 0): { l: Level; world: World } {
  const l = flat();
  l.tiles[0]![3] = 'empty';
  l.tiles[0]![4] = 'empty';
  const world: World = { ...begin(l), mushrooms: [{ id: 0, origin: null, body: { x: 12, y: 1, vx: -WALK, vy: 0, mode: 'walking', goneMs: 0, acc: 0 } }], coin: { col: 8, row: 1 }, coinIn: 0, coins };
  return { l, world };
}

test('the counter: nothing before a coin; "Coins: 1" in a polite status at the first; gone at the game over, which boos', () => {
  const { l, world } = doomed();
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={l} world={world} />);
  const status = screen.getByRole('status');
  expect(status).toHaveAttribute('aria-live', 'polite');
  expect(status.textContent, 'empty before a coin').toBe('');
  tick(75);
  expect(played().map(([k]) => k)).toContain('banner-toy.coin');
  expect(status.querySelector('.kb-visually-hidden')?.textContent).toBe('Coins: 1');
  expect(status.querySelector('[aria-hidden="true"]')?.textContent, 'the drawn count').toBe('\u00d71');
  tick(180);
  expect(played().map(([k]) => k)).toContain('banner-toy.over');
  expect(status.textContent, 'gone with the game').toBe('');
});

test('no coin is put under the counter: with the rest of the sky cleared, the only open tiles are under it, and none is used', () => {
  const width = 640;
  const box = counterBox(width);
  /*
   * Everything is the banner's content but the starting coin's tile (column 8, row 1: x 128 to 144, y 112 to 128, each box CLEAR_PAD from it)
   * and the top-right corner over the counter (columns 35 to 39, rows 7 and 8).
   */
  const clear = [
    { x: 0, y: 0, width: width - 96, height: 104 },
    { x: 0, y: 104, width: 120, height: 40 },
    { x: 152, y: 104, width: width - 252, height: 40 },
    { x: 120, y: 136, width: 32, height: 8 },
    { x: width - 100, y: 40, width: 100, height: 104 },
  ];
  const { l, world } = doomed(EASY_COINS);
  render(<FanSiteToy width={width} height={144} random={seededRng('t')} clear={clear} level={l} world={world} />);
  tick(75);
  expect(played().map(([k]) => k)).toContain('banner-toy.coin');
  const coin = document.querySelector('.kb-toy-coin');
  expect(coin, `no coin under the counter at ${JSON.stringify(box)}`).toBeNull();
});
