/** Deplatformer's title picture, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { dealt } from './deal.ts';
import { run as climb } from './run.ts';
import type { Renderer, SceneEnv } from './scene.ts';
import { titleOf, type TitleOptions } from './title.ts';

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
