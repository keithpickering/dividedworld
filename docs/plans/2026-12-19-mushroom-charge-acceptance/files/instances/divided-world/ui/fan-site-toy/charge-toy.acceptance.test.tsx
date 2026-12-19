/**
 * Acceptance: the banner toy's mushroom, charged by a hold and turned in the air, drawn and heard
 * (docs/plans/2026-12-19-mushroom-charge-plan.md, Task 2). Read under jsdom as Toy.test.tsx reads the toy: frames run by hand at 1/60 s,
 * the page's audio faked. A case marked `[holds]` guards what already works and passes before the build.
 */
import type { ComponentProps } from 'react';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { sounds } from '../sounds.ts';
import Toy from './Toy.tsx';

type Props = ComponentProps<typeof Toy>;
type Level = NonNullable<Props['level']>;
type Tile = Level['tiles'][number][number];
type World = NonNullable<Props['world']>;

/* The toy's numbers as the spec gives them (numbers.ts is not this task's boundary): CHARGE_MS, a tile in px, and WALK in tiles a second. */
const CHARGE_MS = 2000;
const TILE = 16;
const WALK = 3;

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
/** 120 frames are CHARGE_MS; these are a few more. */
const CHARGE_FRAMES = CHARGE_MS / (1000 / 60) + 5;

/** A flat level of 40 columns with nothing floating, the mushroom starting right of the middle (so a first press walks it left). */
function open(): Level & { tiles: Tile[][] } {
  const tiles: Tile[][] = Array.from({ length: 4 }, (_, r) => Array<Tile>(40).fill(r === 0 ? 'ground' : 'empty'));
  return { cols: 40, offset: 0, tiles, start: { x: 30.75 } };
}
const mount = (level: Level = open(), world?: World) => {
  renderInWorld(<Toy width={640} height={120} random={() => 0.5} clear={[]} level={level} world={world} />);
  return screen.getByRole('button', { name: 'Mushroom' });
};
/** A world handed in with its one mushroom already in the air at (vx, vy), three tiles up. */
const flying = (level: Level, vy: number, vx: number): World => ({
  mushrooms: [{ id: 0, origin: null, body: { x: level.start.x, y: 3, vx, vy, mode: 'jumping', goneMs: 0, acc: 0 } }],
  spent: [], coin: null, coins: 0, next: 1, acc: 0,
});
const xy = (el: HTMLElement): [number, number] => {
  const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/u.exec(el.style.transform)!;
  return [Number(m[1]), -Number(m[2])];
};

/* Events made by hand, so their timeStamp is the one a test gives. */
function send(el: Element | Document, Ctor: new (type: string, init?: EventInit) => Event, type: string, at: number, init: Record<string, unknown> = {}): Event {
  const e = new Ctor(type, { bubbles: true, cancelable: true, ...init });
  Object.defineProperty(e, 'timeStamp', { value: at });
  act(() => { el.dispatchEvent(e); });
  return e;
}
const down = (el: Element, at: number, pointerId = 1) => send(el, PointerEvent, 'pointerdown', at, { pointerId, button: 0 });
const up = (el: Element, at: number, pointerId = 1) => send(el, PointerEvent, 'pointerup', at, { pointerId, button: 0 });
const cancelPointer = (el: Element, at: number, pointerId = 1) => send(el, PointerEvent, 'pointercancel', at, { pointerId });
const keyDown = (el: Element, at: number, k = ' ', repeat = false) => send(el, KeyboardEvent, 'keydown', at, { key: k, repeat });
const keyUp = (el: Element, at: number, k = ' ') => send(el, KeyboardEvent, 'keyup', at, { key: k });

/** The highest the mushroom is over its starting foot, in px, over `n` single frames. */
function rise(m: HTMLElement, n: number): number {
  const y0 = xy(m)[1];
  let top = 0;
  for (let i = 0; i < n; i++) {
    tick(1);
    top = Math.max(top, xy(m)[1] - y0);
  }
  return top;
}

describe('holding a mushroom down', () => {
  test('[holds] before CHARGE_MS it is not charged and the charge has not sounded', () => {
    const m = mount();
    down(m, 1000);
    tick(90);
    expect(m).not.toHaveAttribute('data-kb-charged');
  });
  test('a pointer held for CHARGE_MS and a few frames more marks the button `data-kb-charged`', () => {
    const m = mount();
    down(m, 1000);
    tick(CHARGE_FRAMES);
    expect(m).toHaveAttribute('data-kb-charged');
  });
  test('a charged mushroom\'s button holds two pictures, the second the class `kb-toy-flash`', () => {
    const m = mount();
    down(m, 1000);
    tick(CHARGE_FRAMES);
    const pictures = m.querySelectorAll('img');
    expect(pictures).toHaveLength(2);
    expect(pictures[1]).toHaveClass('kb-toy-flash');
    expect(pictures[1]).toHaveAttribute('alt', '');
  });
  test('a charged mushroom\'s first picture is squashed: a scale(x, y) with y below 1', () => {
    const m = mount();
    down(m, 1000);
    tick(CHARGE_FRAMES);
    const t = /scale\(([\d.]+),\s*([\d.]+)\)/u.exec((m.querySelector('img') as HTMLElement).style.transform);
    expect(t, `transform "${(m.querySelector('img') as HTMLElement).style.transform}"`).not.toBeNull();
    expect(Number(t![2])).toBeLessThan(1);
  });
  test('the pointer up then makes the charged jump: the jump sounds, no longer charged, and it rises at least 4.5 tiles where a plain jump stays under 3', () => {
    const m = mount();
    down(m, 1000);
    tick(CHARGE_FRAMES);
    up(m, 1000 + CHARGE_MS + 100);
    expect(m).not.toHaveAttribute('data-kb-charged');
    expect(rise(m, 90)).toBeGreaterThanOrEqual(4.5 * TILE);
  });
  test('[holds] a plain jump, for comparison, rises under 3 tiles', () => {
    const m = mount();
    fireEvent.click(m);
    tick(2);
    fireEvent.click(m);
    const top = rise(m, 90);
    expect(top).toBeGreaterThan(2 * TILE);
    expect(top).toBeLessThan(3 * TILE);
  });
  test('a pointer cancel after the charge: no jump, no longer charged, and it stays where it was', () => {
    const m = mount();
    down(m, 1000);
    tick(CHARGE_FRAMES);
    expect(m).toHaveAttribute('data-kb-charged');
    const at = xy(m);
    cancelPointer(m, 3200);
    expect(m).not.toHaveAttribute('data-kb-charged');
    tick(30);
    expect(xy(m)[1]).toBe(at[1]);
  });
  test('Space held for the same frames charges it the same, and the key up makes the charged jump', () => {
    const m = mount();
    keyDown(m, 1000);
    tick(CHARGE_FRAMES);
    expect(m).toHaveAttribute('data-kb-charged');
    keyUp(m, 1000 + CHARGE_MS + 100);
    expect(m).not.toHaveAttribute('data-kb-charged');
    expect(rise(m, 90)).toBeGreaterThanOrEqual(4.5 * TILE);
  });
  test('a blur of the button while Space holds it charged: no jump', () => {
    const m = mount();
    keyDown(m, 1000);
    tick(CHARGE_FRAMES);
    expect(m).toHaveAttribute('data-kb-charged');
    fireEvent.blur(m);
    expect(m).not.toHaveAttribute('data-kb-charged');
    expect(rise(m, 30)).toBe(0);
    keyUp(m, 3200);
  });
  test('[holds] a hold that looked long but ran few frames (event times far apart) does not charge, and the release resumes it', () => {
    const m = mount();
    down(m, 1000);
    tick(10);
    up(m, 9000);
    expect(m).not.toHaveAttribute('data-kb-charged');
    expect(rise(m, 30)).toBe(0);
  });
});

describe('a tap on a mushroom in the air turns it', () => {
  /** A mushroom started walking left and jumping, a few frames up; its x as it goes. */
  function jumpingLeft(): { m: HTMLElement; x: () => number } {
    const m = mount();
    fireEvent.click(m);
    tick(3);
    fireEvent.click(m);
    tick(3);
    return { m, x: () => xy(m)[0] };
  }
  test('[holds] a walking mushroom is going left before it is turned', () => {
    const { m, x } = jumpingLeft();
    const x0 = x();
    tick(5);
    expect(x()).toBeLessThan(x0);
    expect(xy(m)[1]).toBeGreaterThan(TILE);
  });
  test('a pointer down on it in the air takes the press (pointer-events auto), and over the next frames its x grows', () => {
    const { m, x } = jumpingLeft();
    expect(m.style.pointerEvents).toBe('auto');
    const x0 = x();
    down(m, 5000);
    tick(10);
    expect(x()).toBeGreaterThan(x0);
  });
  test('the click that follows does nothing more', () => {
    const { m, x } = jumpingLeft();
    const x0 = x();
    down(m, 5000);
    up(m, 5030);
    fireEvent.click(m);
    tick(10);
    const x1 = x();
    expect(x1).toBeGreaterThan(x0);
    tick(10);
    expect(x()).toBeGreaterThan(x1);
  });
  test('it holds nothing: the mushroom goes on up and comes down', () => {
    const { m, x } = jumpingLeft();
    const x0 = x();
    down(m, 5000);
    const y0 = xy(m)[1];
    tick(5);
    expect(x(), 'it turned').toBeGreaterThan(x0);
    expect(xy(m)[1]).not.toBe(y0);
    tick(90);
    expect(xy(m)[1]).toBe(TILE);
  });
  test('a second pointer down in the same jump does not turn it back, and the button\'s pointer-events are none once it has turned', () => {
    const { m, x } = jumpingLeft();
    const x0 = x();
    down(m, 5000);
    up(m, 5030);
    fireEvent.click(m);
    tick(4);
    expect(x()).toBeGreaterThan(x0);
    expect(m.style.pointerEvents).toBe('none');
    const x1 = x();
    down(m, 5200, 2);
    up(m, 5230, 2);
    fireEvent.click(m);
    tick(6);
    expect(x()).toBeGreaterThan(x1);
    tick(4);
    expect(m.style.pointerEvents).toBe('none');
  });
  test('once it lands and jumps again, a pointer down turns it again', () => {
    const { m, x } = jumpingLeft();
    down(m, 5000);
    up(m, 5030);
    fireEvent.click(m);
    tick(80);
    expect(m.style.pointerEvents).toBe('auto');
    fireEvent.click(m);
    tick(3);
    expect(m.style.pointerEvents).toBe('auto');
    const x0 = x();
    tick(3);
    expect(x()).toBeGreaterThan(x0);
    const x1 = x();
    down(m, 9000);
    up(m, 9030);
    fireEvent.click(m);
    tick(10);
    expect(x()).toBeLessThan(x1);
  });
  test('a bare click on a mushroom in the air, no pointer or key before it, turns it', () => {
    const { m, x } = jumpingLeft();
    const x0 = x();
    fireEvent.click(m);
    tick(10);
    expect(x()).toBeGreaterThan(x0);
  });
  test('a key down of Space on a mushroom in the air turns it, holds nothing, and the key up makes no press', () => {
    const { m, x } = jumpingLeft();
    const x0 = x();
    keyDown(m, 5000);
    tick(6);
    expect(x()).toBeGreaterThan(x0);
    keyUp(m, 5050);
    const x1 = x();
    tick(6);
    expect(x()).toBeGreaterThan(x1);
    tick(90);
    expect(xy(m)[1]).toBe(TILE);
  });
  test('a repeated key down does not turn it back', () => {
    const { m, x } = jumpingLeft();
    keyDown(m, 5000);
    tick(4);
    const x1 = x();
    keyDown(m, 5100, ' ', true);
    tick(4);
    expect(x()).toBeGreaterThan(x1);
  });
  test('[holds] a mushroom in the air with no speed across takes no press: pointer-events none, and a pointer down does nothing', () => {
    const level = open();
    const m = mount(level, flying(level, 0, 0));
    tick(2);
    expect(m.style.pointerEvents).toBe('none');
    const x0 = xy(m)[0];
    down(m, 5000);
    tick(5);
    expect(xy(m)[0]).toBe(x0);
  });
  test('a mushroom in the air with speed across (a world handed in moving) takes a press', () => {
    const level = open();
    const m = mount(level, flying(level, 2, -WALK));
    tick(1);
    expect(m.style.pointerEvents).toBe('auto');
    const x0 = xy(m)[0];
    down(m, 5000);
    tick(6);
    expect(xy(m)[0]).toBeGreaterThan(x0);
  });
});

describe('the charge sound', () => {
  test('sounds.slots has banner-toy.charge: interface bus, captioned `Mushroom powers up`, the rise\'s own file, not a loop', () => {
    const slot = sounds.slots.find((s) => s.key === 'banner-toy.charge');
    expect(slot).toBeDefined();
    expect(slot!.bus).toBe('interface');
    expect(slot!.caption).toBe('Mushroom powers up');
    expect(slot!.src).toBe(sounds.slots.find((s) => s.key === 'banner-toy.rise')!.src);
    expect(slot!.loop).toBeUndefined();
  });
});
