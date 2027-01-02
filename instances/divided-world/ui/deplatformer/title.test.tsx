/** Deplatformer's title picture, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { dealt } from './deal.ts';
import { run as climb } from './run.ts';
import type { Renderer, SceneEnv } from './scene.ts';

const hide = (hidden: boolean) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
};
import { lettering, titleOf, type TitleOptions } from './title.ts';

const pen: CanvasRenderingContext2D = new Proxy({} as Record<string | symbol, unknown>, {
  get: (kept, k) => kept[k] ?? (() => ({ addColorStop: () => {}, width: 1 })),
  set: (kept, k, v) => { kept[k] = v; return true; },
}) as never;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as never);
});
afterEach(() => {
  vi.useRealTimers();
  hide(false);
  vi.restoreAllMocks();
});

function fake() {
  const released: ReturnType<typeof vi.fn>[] = [];
  const arrive: ((image: null) => void)[] = [];
  const env: SceneEnv = {
    renderer() {
      const forceContextLoss = vi.fn();
      released.push(forceContextLoss);
      return { domElement: document.createElement('canvas'), render: () => {}, setSize: () => {}, setPixelRatio: () => {}, dispose: () => {}, forceContextLoss } as unknown as Renderer;
    },
    load: () => new Promise((done) => { arrive.push(done); }),
    chair: () => Promise.resolve(null),
  };
  return { env, released, arrive };
}

function options(over: Partial<TitleOptions> = {}): TitleOptions {
  const host = document.createElement('div');
  document.body.append(host);
  const tower = dealt(5, 600);
  return { host, tower, run: climb({ tower }), picture: null, pieces: [], emoji: () => 'x', wearing: { author: null, climber: null }, chance: () => 0.5, by: 'Someone', size: { width: 400, height: 300 }, ...over };
}

test('an avatar that never answers still gives the title, lets the context go, and holds up no other title', async () => {
  const { env, released } = fake();
  let first: unknown, second: unknown;
  void titleOf(options({ wearing: { author: null, climber: 'never' } }), env).then((c) => { first = c; });
  void titleOf(options(), env).then((c) => { second = c; });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(first).toBeInstanceOf(HTMLCanvasElement);
  expect(second).toBeInstanceOf(HTMLCanvasElement);
  expect(released).toHaveLength(2);
  for (const let_ of released) expect(let_).toHaveBeenCalled();
});

test('an avatar that comes in later is told of, so the title can be drawn again', async () => {
  const { env, arrive } = fake();
  const late = vi.fn();
  void titleOf(options({ wearing: { author: 'slow', climber: null }, late }), env);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(late).not.toHaveBeenCalled();
  arrive[0]!(null);
  await vi.advanceTimersByTimeAsync(0);
  expect(late).toHaveBeenCalledTimes(1);
});

/** A renderer that counts the contexts held at once. */
function counting() {
  const count = { held: 0, most: 0, made: 0 };
  const env: SceneEnv = {
    renderer() {
      count.made++;
      count.most = Math.max(count.most, ++count.held);
      return { domElement: document.createElement('canvas'), render: () => {}, setSize: () => {}, setPixelRatio: () => {}, dispose: () => {}, forceContextLoss: () => { count.held--; } } as unknown as Renderer;
    },
    load: () => Promise.resolve(null),
    chair: () => Promise.resolve(null),
  };
  return { env, count };
}

test('two asked for at once hold one context at a time, and no context is made while an avatar is waited for', async () => {
  const { env, count } = counting();
  let come!: (image: null) => void;
  const slow: SceneEnv = { ...env, load: () => new Promise((done) => { come = done; }) };
  const both = Promise.all([titleOf(options({ wearing: { author: 'slow', climber: null } }), slow), titleOf(options(), env)]);
  await vi.advanceTimersByTimeAsync(100);
  expect(count.made).toBe(1);
  come(null);
  await vi.advanceTimersByTimeAsync(100);
  expect((await both).every((c) => c instanceof HTMLCanvasElement)).toBe(true);
  expect(count.most).toBe(1);
});

test('two with nothing to wait for hold one context at a time', async () => {
  const { env, count } = counting();
  const both = Promise.all([titleOf(options(), env), titleOf(options(), env)]);
  await vi.advanceTimersByTimeAsync(100);
  await both;
  expect(count.made).toBe(2);
  expect(count.most).toBe(1);
});

test('a page of towers is painted before the first is drawn and between each two', async () => {
  const { env } = counting();
  const order: string[] = [];
  const noting: SceneEnv = { ...env, renderer: () => { order.push('draw'); return env.renderer(); } };
  /* What is set in a frame and runs after it runs once the frame is painted. */
  const paint = () => { requestAnimationFrame(() => { if (order.at(-1) !== 'paint') order.push('paint'); paint(); }); };
  paint();
  /* One after another, as the Twenty story asks, and all at once, as a thread's covers do. */
  for (let i = 0; i < 3; i++) {
    const one = titleOf(options(), noting);
    await vi.advanceTimersByTimeAsync(100);
    await one;
  }
  const all = Promise.all([titleOf(options(), noting), titleOf(options(), noting), titleOf(options(), noting)]);
  await vi.advanceTimersByTimeAsync(300);
  await all;
  expect(order.slice(0, 12)).toEqual(Array.from({ length: 6 }, () => ['paint', 'draw']).flat());
});

test('the picture is drawn after the frame, not in it', async () => {
  const { env, count } = counting();
  let frame: FrameRequestCallback = () => {};
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((f) => { frame = f; return 1; });
  void titleOf(options(), env);
  await vi.advanceTimersByTimeAsync(0);
  frame(0);
  for (let i = 0; i < 20; i++) await Promise.resolve();
  expect(count.made).toBe(0);
  await vi.advanceTimersByTimeAsync(0);
  expect(count.made).toBe(1);
});

test('a page that is given no frames still gets its titles', async () => {
  const { env, count } = counting();
  vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1);
  const got: unknown[] = [];
  for (let i = 0; i < 2; i++) void titleOf(options(), env).then((c) => { got.push(c); });
  await vi.advanceTimersByTimeAsync(1000);
  expect(got).toEqual([expect.any(HTMLCanvasElement), expect.any(HTMLCanvasElement)]);
  expect(count.made).toBe(2);
});

test('a title taken back is told of no avatar that comes later, and ends though the page is hidden', async () => {
  const { env, arrive } = fake();
  const late = vi.fn();
  const taken = new AbortController();
  void titleOf(options({ wearing: { author: 'slow', climber: null }, late, signal: taken.signal }), env);
  await vi.advanceTimersByTimeAsync(10_000);
  taken.abort();
  arrive[0]!(null);
  await vi.advanceTimersByTimeAsync(0);
  expect(late).not.toHaveBeenCalled();
  hide(true);
  let got: unknown = 'waiting';
  void titleOf(options({ signal: taken.signal }), env).then((c) => { got = c; });
  await vi.advanceTimersByTimeAsync(0);
  expect(got).toBeNull();
});

test('twenty on one avatar that never answers wait for it once, not in turn', async () => {
  const { env } = counting();
  const never: SceneEnv = { ...env, load: () => new Promise(() => {}) };
  let done = 0;
  for (let i = 0; i < 20; i++) void titleOf(options({ wearing: { author: 'never', climber: null } }), never).then(() => { done++; });
  await vi.advanceTimersByTimeAsync(5000);
  expect(done).toBe(20);
});

test('a title taken back while it waits makes no context', async () => {
  const { env, count } = counting();
  const never: SceneEnv = { ...env, load: () => new Promise(() => {}) };
  const taken = new AbortController();
  let got: unknown = 'waiting';
  void titleOf(options({ wearing: { author: 'never', climber: null }, signal: taken.signal }), never).then((c) => { got = c; });
  await vi.advanceTimersByTimeAsync(100);
  taken.abort();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(got).toBeNull();
  expect(count.made).toBe(0);
});

test('a title that throws does not hold up the next', async () => {
  const { env } = counting();
  const broken: SceneEnv = { ...env, renderer: () => { throw new Error('broken'); } };
  const first = titleOf(options(), broken);
  const rejected = expect(first).rejects.toThrow('broken');
  const second = titleOf(options(), env);
  await vi.advanceTimersByTimeAsync(100);
  await rejected;
  expect(await second).toBeInstanceOf(HTMLCanvasElement);
});

test('a hidden page is waited for, and is not a device that cannot draw', async () => {
  const { env, count } = counting();
  hide(true);
  let got: unknown = 'waiting';
  void titleOf(options(), env).then((c) => { got = c; });
  await vi.advanceTimersByTimeAsync(20_000);
  expect(got).toBe('waiting');
  expect(count.made).toBe(0);
  hide(false);
  await vi.advanceTimersByTimeAsync(100);
  expect(got).toBeInstanceOf(HTMLCanvasElement);
});

test('a context lost while it is drawn gives no picture, and so does a host with no size', async () => {
  const { env, count } = counting();
  const losing: SceneEnv = {
    ...env,
    renderer() {
      const r = env.renderer()!;
      return { ...r, render: () => { r.domElement.dispatchEvent(new Event('webglcontextlost', { cancelable: true })); } } as Renderer;
    },
  };
  const first = titleOf(options(), losing);
  await vi.advanceTimersByTimeAsync(100);
  expect(await first).toBeNull();
  const made = count.made;
  const second = titleOf(options({ size: { width: 0, height: 0 } }), env);
  await vi.advanceTimersByTimeAsync(100);
  expect(await second).toBeNull();
  expect(count.made).toBe(made);
});

test('each letter stands on a block of ink, drawn under its white edge', () => {
  const strokes: [unknown, number][] = [];
  const kept: Record<string | symbol, unknown> = {};
  const pen = new Proxy(kept, {
    get: (_, key) => key === 'strokeText' ? (_l: string, _x: number, y: number) => { strokes.push([kept.strokeStyle, y]); }
      : key === 'measureText' ? () => ({ width: 10 }) : key === 'createLinearGradient' ? () => ({ addColorStop: () => {} }) : () => {},
    set: (_, k, v) => { kept[k] = v; return true; },
  });
  lettering(pen as never, 'D', 100, 40, 40);
  const white = strokes.findIndex(([style]) => style === '#fff');
  const ink = strokes.slice(0, white).map(([, y]) => y);
  expect(Math.max(...ink)).toBeCloseTo(40 * 0.128, 5);
  expect(ink.at(-1)).toBe(0);
});

test('the lettering of two words leaves the space between them undrawn', () => {
  const drawnLetters: string[] = [];
  const pen = new Proxy({}, {
    get: (_, key) => key === 'strokeText' || key === 'fillText' ? (l: string) => { drawnLetters.push(l); }
      : key === 'measureText' ? () => ({ width: 10 }) : key === 'createLinearGradient' ? () => ({ addColorStop: () => {} }) : () => {},
    set: () => true,
  });
  lettering(pen as never, 'POST GET!', 100, 40, 40);
  expect([...new Set(drawnLetters)].sort()).toEqual([...new Set('POSTGET!')].sort());
});
