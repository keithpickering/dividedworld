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
import { begin, counterBox, press, type World } from './world.ts';
import { EASY_COINS, FLOAT_ROW, JUMP, MULTI_CLICK_MS, TAP_MS, WALK } from './numbers.ts';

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

test('in the air the mushroom takes one press, a turn, and then none, so a press goes to what is under it', () => {
  const level = flat();
  level.tiles[FLOAT_ROW]!.fill('empty');
  render(<FanSiteToy width={640} height={120} random={seededRng('t')} clear={[]} level={level} />);
  const m = screen.getByRole('button', { name: 'Mushroom' });
  expect(m.style.pointerEvents).toBe('auto');
  fireEvent.click(m);
  tick(2);
  fireEvent.click(m);
  tick(5);
  expect(m.style.pointerEvents, 'it moves across, so it takes a turn').toBe('auto');
  fireEvent.click(m);
  expect(m.style.pointerEvents, 'turned, it takes no more').toBe('none');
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
  const world: World = { ...begin(l), coin: { col: 26, row: 1 } };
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

test('the first coin is on the banner from the start, before any press, and the mushroom still stands', () => {
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={flat()} />);
  expect(document.querySelector('.kb-toy-coin')).not.toBeNull();
  expect(frames, 'nothing moves, so no frames run').toHaveLength(0);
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

test('the toy\'s sounds: none for a first press, a jump for a jump, a bump for a block met from below, a rise an octave up as a mushroom comes out, and the seven warmed', () => {
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={question()} />);
  expect(hub.warm).toHaveBeenCalledWith(['banner-toy.jump', 'banner-toy.bump', 'banner-toy.rise', 'banner-toy.coin', 'banner-toy.bounce', 'banner-toy.charge', 'banner-toy.over']);
  fireEvent.click(mushrooms()[0]!);
  expect(played()).toEqual([]);
  tick(1);
  fireEvent.click(mushrooms()[0]!);
  expect(played()).toEqual([['banner-toy.jump']]);
  tick(1);
  fireEvent.click(mushrooms()[0]!);
  expect(played(), 'a press in the air jumps nothing, and a turn has no sound').toEqual([['banner-toy.jump']]);
  tick(20);
  expect(played()).toEqual([['banner-toy.jump'], ['banner-toy.bump'], ['banner-toy.rise', { rate: 2 }]]);
});

test('a plain block bumped plays the bump alone, nothing rising, and a coin collected plays the coin', () => {
  const l = flat();
  const world: World = { ...begin(l), coin: { col: 26, row: 1 } };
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
  const world: World = { ...begin(l), mushrooms: [{ id: 0, origin: null, body: { x: 12, y: 1, vx: -WALK, vy: 0, mode: 'walking', goneMs: 0, acc: 0 } }], coin: { col: 8, row: 1 }, coins };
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

/*
 * Holding (design, section 18; the plan's Task 15). A hold is timed by the event's own timeStamp, which a test cannot hand to fireEvent, so these
 * events are made by hand with the timeStamp set, and sent inside act.
 */
function send(el: Element | Document, Ctor: new (type: string, init?: EventInit) => Event, type: string, at: number, init: Record<string, unknown> = {}): Event {
  const e = new Ctor(type, { bubbles: true, cancelable: true, ...init });
  Object.defineProperty(e, 'timeStamp', { value: at });
  act(() => { el.dispatchEvent(e); });
  return e;
}
const down = (el: Element, at: number, pointerId = 1) => send(el, PointerEvent, 'pointerdown', at, { pointerId, button: 0 });
const up = (el: Element, at: number, pointerId = 1) => send(el, PointerEvent, 'pointerup', at, { pointerId, button: 0 });
const keyDown = (el: Element, at: number, k = ' ', repeat = false) => send(el, KeyboardEvent, 'keydown', at, { key: k, repeat });
const keyUp = (el: Element, at: number, k = ' ') => send(el, KeyboardEvent, 'keyup', at, { key: k });
const jumps = () => played().filter(([k]) => k === 'banner-toy.jump').length;
const yOf = (el: HTMLElement) => -Number(/translate\(([-\d.]+)px, ([-\d.]+)px\)/u.exec(el.style.transform)![2]);
const xOf = (el: HTMLElement) => Number(/translate\(([-\d.]+)px, ([-\d.]+)px\)/u.exec(el.style.transform)![1]);

/** The flat level with nothing floating over the mushroom. */
function open(): Level & { tiles: Tile[][] } {
  const l = flat();
  l.tiles[FLOAT_ROW]!.fill('empty');
  return l;
}
/** One mushroom, already walking (a bare click, as a screen reader's activation presses). */
function walker(): HTMLElement {
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={open()} />);
  fireEvent.click(mushrooms()[0]!);
  tick(5);
  return mushrooms()[0]!;
}

test('a pointer down and up within TAP_MS jumps a walker, and the click that follows does nothing more', () => {
  const m = walker();
  const y0 = yOf(m);
  down(m, 1000);
  up(m, 1000 + TAP_MS - 1);
  expect(jumps()).toBe(1);
  tick(3);
  expect(yOf(m)).toBeGreaterThan(y0);
  fireEvent.click(m);
  expect(jumps(), 'the click is swallowed').toBe(1);
});

test('the click after a quick tap on a stander does not press it a second time, and the one after that is a plain press', () => {
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={open()} />);
  const m = mushrooms()[0]!;
  const y0 = yOf(m);
  down(m, 1000);
  up(m, 1050);
  fireEvent.click(m);
  tick(10);
  expect(yOf(m), 'walking, not jumping').toBe(y0);
  expect(jumps()).toBe(0);
  fireEvent.click(m);
  tick(3);
  expect(yOf(m), 'a bare click presses').toBeGreaterThan(y0);
});

test('held for a second a walker stays where it is, and let go walks on the way it faced, with no jump', () => {
  const m = walker();
  const [x0, y0] = [xOf(m), yOf(m)];
  const e = down(m, 1000);
  expect(e.defaultPrevented).toBe(true);
  tick(60);
  expect(xOf(m)).toBe(x0);
  expect(yOf(m)).toBe(y0);
  up(m, 2000);
  tick(30);
  expect(xOf(m)).toBeLessThan(x0 - 8);
  expect(yOf(m)).toBe(y0);
  expect(jumps()).toBe(0);
});

test('two pointers on two mushrooms, both lifted before the next frame, jump both on that frame in step', () => {
  const l = open();
  const w0 = press(begin(l), 0, l);
  const first = w0.mushrooms[0]!;
  const world: World = { ...w0, mushrooms: [first, { id: 1, origin: null, body: { ...first.body, x: 10 } }] };
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={l} world={world} />);
  const [a, b] = mushrooms() as [HTMLElement, HTMLElement];
  const [ya, yb] = [yOf(a), yOf(b)];
  down(a, 1000, 1);
  down(b, 1010, 2);
  tick(10);
  expect(yOf(a)).toBe(ya);
  expect(yOf(b)).toBe(yb);
  up(a, 1100, 1);
  up(b, 1100, 2);
  expect(jumps()).toBe(2);
  for (let i = 0; i < 6; i++) {
    tick(1);
    /* The first frame after a rest has no elapsed time to step by (the loop's first dt is 0), so the rise shows from the second. */
    if (i > 0) expect(yOf(a) - ya, `frame ${i}`).toBeGreaterThan(0);
    expect(yOf(a) - ya).toBeCloseTo(yOf(b) - yb, 6);
  }
});

test('a second pointer on a mushroom already held is ignored, and the first still ends the hold', () => {
  const m = walker();
  const x0 = xOf(m);
  down(m, 1000, 1);
  down(m, 1010, 2);
  up(m, 1020, 2);
  tick(10);
  expect(xOf(m), 'still held by the first').toBe(x0);
  up(m, 3000, 1);
  tick(10);
  expect(xOf(m)).toBeLessThan(x0);
});

test('a pointer down on a mushroom over the banner\'s content does nothing: no hold, nothing prevented', () => {
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[{ x: 0, y: 0, width: 640, height: 130 }]} level={open()} />);
  const m = mushrooms()[0]!;
  const x0 = xOf(m);
  const e = down(m, 1000);
  expect(e.defaultPrevented).toBe(false);
  up(m, 1050);
  tick(10);
  expect(xOf(m)).toBe(x0);
  expect(frames, 'nothing moves').toHaveLength(0);
  expect(jumps()).toBe(0);
});

test('a cancelled pointer resumes the walker with no jump, and so does a lost capture', () => {
  const m = walker();
  const [x0, y0] = [xOf(m), yOf(m)];
  down(m, 1000);
  send(m, PointerEvent, 'pointercancel', 1050, { pointerId: 1 });
  tick(20);
  expect(xOf(m)).toBeLessThan(x0);
  expect(yOf(m)).toBe(y0);
  const x1 = xOf(m);
  down(m, 2000);
  send(m, PointerEvent, 'lostpointercapture', 2050, { pointerId: 1 });
  tick(20);
  expect(xOf(m)).toBeLessThan(x1);
  expect(yOf(m)).toBe(y0);
  expect(jumps()).toBe(0);
});

test('Space down and up quickly presses: a walker jumps, and Enter does the same; the key makes no click press', () => {
  const m = walker();
  const y0 = yOf(m);
  const e = keyDown(m, 1000);
  expect(e.defaultPrevented).toBe(true);
  expect(keyUp(m, 1100).defaultPrevented).toBe(true);
  expect(jumps()).toBe(1);
  tick(3);
  expect(yOf(m)).toBeGreaterThan(y0);
  fireEvent.click(m);
  expect(jumps(), 'the click after a handled key is swallowed').toBe(1);
  tick(200);
  keyDown(m, 5000, 'Enter');
  keyUp(m, 5050, 'Enter');
  expect(jumps()).toBe(2);
});

test('Space held past TAP_MS then released resumes the walker with no jump; the key held holds it', () => {
  const m = walker();
  const [x0, y0] = [xOf(m), yOf(m)];
  keyDown(m, 1000);
  tick(30);
  expect(xOf(m)).toBe(x0);
  keyUp(m, 1000 + TAP_MS + 1);
  tick(20);
  expect(xOf(m)).toBeLessThan(x0);
  expect(yOf(m)).toBe(y0);
  expect(jumps()).toBe(0);
});

test('a repeated keydown is ignored: it neither grabs again nor restarts the clock', () => {
  const m = walker();
  const y0 = yOf(m);
  keyDown(m, 1000);
  const again = keyDown(m, 1150, ' ', true);
  expect(again.defaultPrevented).toBe(true);
  keyUp(m, 1250);
  tick(5);
  expect(jumps(), 'held 250ms from the first down').toBe(0);
  expect(yOf(m)).toBe(y0);
});

test('the key\'s button losing focus while held resumes it with no press', () => {
  const m = walker();
  const [x0, y0] = [xOf(m), yOf(m)];
  keyDown(m, 1000);
  tick(5);
  expect(xOf(m)).toBe(x0);
  fireEvent.blur(m);
  tick(20);
  expect(xOf(m)).toBeLessThan(x0);
  expect(yOf(m)).toBe(y0);
  keyUp(m, 1050);
  expect(jumps(), 'the key up after a blur presses nothing').toBe(0);
});

test('a bare click, with no pointer or key before it, is a plain press', () => {
  const m = walker();
  const y0 = yOf(m);
  fireEvent.click(m);
  expect(jumps()).toBe(1);
  tick(3);
  expect(yOf(m)).toBeGreaterThan(y0);
});

test('the context menu on a mushroom is prevented', () => {
  const m = walker();
  expect(send(m, MouseEvent, 'contextmenu', 1000).defaultPrevented).toBe(true);
});

test('a mouse down that is a double click inside the toy just after a mushroom press selects nothing; a single click, a late one or one outside does', () => {
  const m = walker();
  vi.spyOn(document.querySelector('.kb-toy')!, 'getBoundingClientRect').mockReturnValue(
    { x: 0, y: 0, left: 0, top: 0, right: 640, bottom: 144, width: 640, height: 144, toJSON: () => ({}) });
  down(m, 1000);
  up(m, 1050);
  const at = (t: number, detail: number, clientX = 100, clientY = 50) => send(document.body, MouseEvent, 'mousedown', t, { detail, clientX, clientY });
  expect(at(1100, 2).defaultPrevented, 'second click').toBe(true);
  expect(at(1200, 3).defaultPrevented, 'third click').toBe(true);
  expect(at(1100, 1).defaultPrevented, 'a single click').toBe(false);
  expect(at(1000 + MULTI_CLICK_MS + 1, 2).defaultPrevented, 'long after').toBe(false);
  expect(at(1100, 2, 900, 50).defaultPrevented, 'outside the toy').toBe(false);
  expect(at(1100, 2, 100, 500).defaultPrevented, 'below the toy').toBe(false);
});

test('a double click with no mushroom pressed before it is left alone', () => {
  walker();
  vi.spyOn(document.querySelector('.kb-toy')!, 'getBoundingClientRect').mockReturnValue(
    { x: 0, y: 0, left: 0, top: 0, right: 640, bottom: 144, width: 640, height: 144, toJSON: () => ({}) });
  expect(send(document.body, MouseEvent, 'mousedown', 1100, { detail: 2, clientX: 100, clientY: 50 }).defaultPrevented).toBe(false);
});

test('the page hidden lets go every hold with no press, and showing it again walks them on', () => {
  const m = walker();
  const [x0, y0] = [xOf(m), yOf(m)];
  down(m, 1000);
  tick(5);
  expect(xOf(m)).toBe(x0);
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  tick(20);
  expect(xOf(m)).toBeLessThan(x0);
  expect(yOf(m)).toBe(y0);
  up(m, 1050);
  expect(jumps(), 'the release after it presses nothing').toBe(0);
  Reflect.deleteProperty(document, 'hidden');
});

test('a new level starts the world again with no hold left over', () => {
  const l = open();
  const { rerender } = render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={l} />);
  down(mushrooms()[0]!, 1000);
  rerender(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={open()} />);
  up(mushrooms()[0]!, 1050);
  expect(jumps(), 'a release with nothing held presses nothing').toBe(0);
  expect(frames, 'the new world stands').toHaveLength(0);
});

test('a pointer down with a button other than the main one does not hold or press a walker', () => {
  const m = walker();
  const x0 = xOf(m);
  const e = send(m, PointerEvent, 'pointerdown', 1000, { pointerId: 1, button: 2 });
  expect(e.defaultPrevented).toBe(false);
  tick(10);
  expect(xOf(m), 'not held').toBeLessThan(x0);
  send(m, PointerEvent, 'pointerup', 1050, { pointerId: 1, button: 2 });
  expect(jumps()).toBe(0);
});

test('a key down and up on a mushroom in the air turns it and holds nothing: the key up makes no press, and the bare click once it walks again presses', () => {
  const m = walker();
  fireEvent.click(m);
  tick(3);
  expect(m.style.pointerEvents, 'in the air, with its turn').toBe('auto');
  const x0 = xOf(m);
  keyDown(m, 1000);
  expect(m.style.pointerEvents, 'turned at the key down').toBe('none');
  keyUp(m, 1050);
  tick(3);
  expect(xOf(m), 'it turned: its x now grows').toBeGreaterThan(x0);
  tick(200);
  expect(m.style.pointerEvents).toBe('auto');
  fireEvent.click(m);
  expect(jumps(), 'the click is a plain press').toBe(2);
});

test('a pointer id that goes down again before it came up lets go of the hold it left behind', () => {
  const l = open();
  const w0 = press(begin(l), 0, l);
  const first = w0.mushrooms[0]!;
  const world: World = { ...w0, mushrooms: [first, { id: 1, origin: null, body: { ...first.body, x: 10 } }] };
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={l} world={world} />);
  const [a, b] = mushrooms() as [HTMLElement, HTMLElement];
  const xa = xOf(a);
  down(a, 1000, 1);
  down(b, 1500, 1);
  tick(10);
  expect(xOf(a), 'a walks on, not orphaned').toBeLessThan(xa);
  expect(jumps()).toBe(0);
});

test('a mushroom held on a block that a bump launches is no longer held: it hops and lands standing, and the release and click after press nothing (design, section 19)', () => {
  const l = flat();
  const world: World = { ...begin(l), mushrooms: [
    { id: 0, origin: null, body: { x: 30.5, y: FLOAT_ROW + 1, vx: 0, vy: 0, mode: 'standing', goneMs: 0, acc: 0 } },
    { id: 1, origin: null, body: { x: 30.5, y: 1, vx: 0, vy: JUMP, mode: 'jumping', goneMs: 0, acc: 0 } },
  ], next: 2 };
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={l} world={world} />);
  const [held] = mushrooms() as [HTMLElement];
  const [x0, y0] = [xOf(held), yOf(held)];
  down(held, 1000);
  let top = y0;
  for (let i = 0; i < 90; i++) { tick(1); top = Math.max(top, yOf(held)); }
  expect(top, 'the bump launched it').toBeGreaterThan(y0 + 4);
  expect(yOf(held), 'it came back down onto the block').toBeCloseTo(y0, 6);
  expect(played().filter(([k]) => k === 'banner-toy.bump')).toHaveLength(1);
  up(held, 1000 + TAP_MS - 1);
  fireEvent.click(held);
  tick(30);
  expect(jumps(), 'no jump for the release').toBe(0);
  expect(xOf(held), 'neither the quick release nor the click set it walking').toBe(x0);
  expect(yOf(held)).toBeCloseTo(y0, 6);
});

test('a pointer down focuses the mushroom it holds without asking for a focus ring, and does not scroll to it (design, section 20)', () => {
  const m = walker();
  const focus = vi.spyOn(m, 'focus');
  down(m, 1000);
  expect(document.activeElement).toBe(m);
  expect(focus).toHaveBeenCalledWith({ preventScroll: true, focusVisible: false });
  up(m, 1000 + TAP_MS - 1);
});

/*
 * The charge and the turn drawn and heard (docs/plans/2026-12-19-mushroom-charge-plan.md, Task 2; the design's sections 1 to 3).
 */
const cancelled = (el: Element, at: number, pointerId = 1) => send(el, PointerEvent, 'pointercancel', at, { pointerId, button: 0 });
const charges = () => played().filter(([k]) => k === 'banner-toy.charge');
const flashOf = (el: HTMLElement) => el.querySelector<HTMLElement>('.kb-toy-flash');

test('a hold that charges plays the power-up once, at three times its rate, shows the flash picture on the same transform, and sets data-kb-charged', () => {
  const m = walker();
  expect(m.querySelectorAll('img')).toHaveLength(2);
  expect(flashOf(m)).not.toBeNull();
  expect(flashOf(m)!.getAttribute('alt')).toBe('');
  expect(flashOf(m)!.getAttribute('src')).not.toBe(m.querySelector('img')!.getAttribute('src'));
  down(m, 1000);
  tick(90);
  expect(m.hasAttribute('data-kb-charged')).toBe(false);
  expect(charges()).toEqual([]);
  tick(40);
  expect(m.hasAttribute('data-kb-charged')).toBe(true);
  expect(charges()).toEqual([['banner-toy.charge', { rate: 3 }]]);
  expect(flashOf(m)!.style.transform).toBe(m.querySelector('img')!.style.transform);
  expect(m.querySelector('img')!.style.transform).toMatch(/^scale\(/u);
  tick(60);
  expect(charges(), 'once for the hold').toHaveLength(1);
});

test('a charged hold let go jumps with the jump sound, is no longer charged, and rises', () => {
  const m = walker();
  down(m, 1000);
  tick(125);
  const y0 = yOf(m);
  hub.play.mockClear();
  up(m, 3500);
  expect(m.hasAttribute('data-kb-charged')).toBe(false);
  expect(played()).toEqual([['banner-toy.jump']]);
  tick(10);
  expect(yOf(m)).toBeGreaterThan(y0);
});

test('a cancelled charged hold resumes with no jump and no sound, for a cancel, a lost capture, a blur and the page hidden', () => {
  for (const how of ['cancel', 'lost', 'blur', 'hidden'] as const) {
    cleanup();
    hub.play.mockClear();
    const m = walker();
    const key = how === 'blur';
    if (key) keyDown(m, 1000); else down(m, 1000);
    tick(125);
    hub.play.mockClear();
    if (how === 'cancel') cancelled(m, 3500);
    else if (how === 'lost') send(m, PointerEvent, 'lostpointercapture', 3500, { pointerId: 1 });
    else if (how === 'blur') act(() => { fireEvent.blur(m); });
    else {
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      act(() => { document.dispatchEvent(new Event('visibilitychange')); });
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    }
    expect(m.hasAttribute('data-kb-charged'), how).toBe(false);
    expect(played(), how).toEqual([]);
    const y0 = yOf(m);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    tick(10);
    expect(yOf(m), how).toBe(y0);
    vi.restoreAllMocks();
  }
});

test('the toy warms the power-up with the rest', () => {
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[]} level={open()} />);
  expect(hub.warm.mock.calls[0]![0]).toContain('banner-toy.charge');
});

test('a pointer down on a mushroom in the air turns it at once with no sound and no hold; the click after does nothing more, and a second down does not turn it back', () => {
  const m = walker();
  fireEvent.click(m);
  tick(3);
  hub.play.mockClear();
  const x0 = xOf(m);
  down(m, 1000);
  expect(played(), 'a turn is silent').toEqual([]);
  tick(3);
  expect(xOf(m), 'turned').toBeGreaterThan(x0);
  fireEvent.click(m);
  expect(played()).toEqual([]);
  const x1 = xOf(m);
  down(m, 1100, 2);
  tick(3);
  expect(xOf(m)).toBeGreaterThan(x1);
  up(m, 1150);
  tick(120);
  expect(m.hasAttribute('data-kb-charged'), 'nothing was held').toBe(false);
});

test('a pointer down that turned it in the air and comes up after it landed: the click that follows presses nothing', async () => {
  const m = walker();
  fireEvent.click(m);
  tick(3);
  expect(jumps()).toBe(1);
  down(m, 1000);
  /* The swallow mark of a handled release lasts 100ms; the one made at the down would be gone by the up. */
  await new Promise((r) => setTimeout(r, 150));
  tick(80);
  expect(m.style.pointerEvents, 'landed').toBe('auto');
  const x0 = xOf(m);
  up(m, 2500);
  fireEvent.click(m);
  expect(jumps(), 'the click is not a press').toBe(1);
  tick(3);
  expect(Math.abs(xOf(m) - x0), 'it keeps walking, not held or reset').toBeLessThan(5);
  fireEvent.click(m);
  expect(jumps(), 'a later bare click is a plain press').toBe(2);
});

test('a key down on a mushroom in the air over the banner\'s content turns nothing: it takes no press there, by key as by pointer', () => {
  const level = open();
  const w0 = begin(level);
  const flying: World = { ...w0, mushrooms: [{ ...w0.mushrooms[0]!, body: { ...w0.mushrooms[0]!.body, y: 2, vx: -WALK, vy: 2, mode: 'jumping' } }] };
  render(<FanSiteToy width={640} height={144} random={seededRng('t')} clear={[{ x: 0, y: 0, width: 640, height: 130 }]} level={level} world={flying} />);
  const m = screen.getByRole('button', { name: 'Mushroom' });
  tick(1);
  const [x0] = place();
  keyDown(m, 1000);
  tick(10);
  expect(place()[0], 'still going left').toBeLessThan(x0);
});
