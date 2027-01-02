/** Deplatformer's scene, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7), with a renderer stood in for the one jsdom cannot make. */
import { type Mesh, type MeshPhongMaterial, type Scene as ThreeScene, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { adsOn, dealt } from './deal.ts';
import { hands } from './hands.ts';
import { run as climb } from './run.ts';
import { sceneOf, type Renderer, type Scene, type SceneEnv, type SceneOptions } from './scene.ts';

const frames = new Map<number, FrameRequestCallback>();
let asked = 0, now = 0;
const made: Scene[] = [];

/** One frame, `ms` after the last. */
function step(ms = 16): void {
  now += ms;
  const due = [...frames.values()];
  frames.clear();
  for (const f of due) f(now);
}

interface Fake extends SceneEnv {
  renderers: (Renderer & { seen: ThreeScene[]; stars: Vector3[]; ratios: number[]; dispose: ReturnType<typeof vi.fn>; forceContextLoss: ReturnType<typeof vi.fn> })[];
  arrive: Map<string, (image: CanvasImageSource | null) => void>;
}

function fake(none = false): Fake {
  const env: Fake = {
    renderers: [],
    arrive: new Map(),
    renderer() {
      if (none) return null;
      const seen: ThreeScene[] = [], stars: Vector3[] = [], ratios: number[] = [];
      const r = {
        seen, stars, ratios,
        domElement: document.createElement('canvas'),
        render: (scene: ThreeScene) => {
          seen.push(scene);
          stars.push(scene.getObjectByName('star')!.position.clone());
        },
        setSize: () => {},
        setPixelRatio: (v: number) => { ratios.push(v); },
        dispose: vi.fn(),
        forceContextLoss: vi.fn(),
      };
      env.renderers.push(r as never);
      return r as never;
    },
    load: (url) => new Promise((done) => { env.arrive.set(url, done); }),
    chair: () => Promise.resolve(null),
  };
  return env;
}

function options(over: Partial<SceneOptions> = {}): SceneOptions {
  const host = document.createElement('div');
  Object.defineProperties(host, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  document.body.append(host);
  const tower = dealt(5, 600);
  return {
    host, tower, run: climb({ tower, ads: adsOn(tower) }), picture: null, pieces: [], emoji: () => 'x',
    wearing: { author: null, climber: null }, chance: () => 0.5, ...over,
  };
}

function scene(env: Fake, over: Partial<SceneOptions> = {}): Scene {
  const s = sceneOf(options(over), env)!;
  made.push(s);
  return s;
}

const hide = (hidden: boolean) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
};

const head = (r: Fake['renderers'][number]) => ((r.seen.at(-1)!.getObjectByName('head') as Mesh).material as MeshPhongMaterial).map!;

beforeEach(() => {
  frames.clear();
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { frames.set(++asked, f); return asked; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
});
afterEach(() => {
  for (const s of made.splice(0)) s.letGo();
  hide(false);
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

test('where no renderer can be made there is no scene, and nothing is left in the host', () => {
  const o = options();
  expect(sceneOf(o, fake(true))).toBeNull();
  expect(o.host.childElementCount).toBe(0);
});

test('a scene let go leaves no frame asked for and no context held', () => {
  const env = fake();
  const s = scene(env);
  s.start();
  step();
  expect(frames.size).toBe(1);
  s.letGo();
  expect(frames.size).toBe(0);
  expect(env.renderers[0]!.dispose).toHaveBeenCalled();
  expect(env.renderers[0]!.forceContextLoss).toHaveBeenCalled();
  expect(env.renderers[0]!.domElement.isConnected).toBe(false);
});

test('starting a second stops the first, and tells it', () => {
  const env = fake(), stopped = vi.fn();
  const first = scene(env, { stopped }), second = scene(env);
  first.start();
  second.start();
  expect(first.running).toBe(false);
  expect(stopped).toHaveBeenCalledTimes(1);
  expect(second.running).toBe(true);
  expect(frames.size).toBe(1);
});

test('a lost context is told, and nothing is drawn after it', () => {
  const env = fake(), lost = vi.fn();
  const s = scene(env, { lost });
  s.start();
  env.renderers[0]!.domElement.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  expect(lost).toHaveBeenCalledTimes(1);
  expect(s.running).toBe(false);
  expect(frames.size).toBe(0);
  const drawn = env.renderers[0]!.seen.length;
  s.draw();
  s.start();
  expect(env.renderers[0]!.seen.length).toBe(drawn);
  expect(frames.size).toBe(0);
});

test('a hidden page draws nothing and asks no frame, and goes on when it is back', () => {
  const env = fake();
  const s = scene(env);
  s.start();
  step();
  hide(true);
  const drawn = env.renderers[0]!.seen.length;
  s.draw();
  s.title();
  step();
  expect(frames.size).toBe(0);
  expect(env.renderers[0]!.seen.length).toBe(drawn);
  hide(false);
  expect(frames.size).toBe(1);
});

test('frames that run long bring the density down', () => {
  vi.stubGlobal('devicePixelRatio', 2);
  const env = fake();
  const s = scene(env);
  s.start();
  for (let i = 0; i < 40; i++) step(60);
  expect(env.renderers[0]!.ratios.at(-1)).toBeLessThan(2);
});

test('the old head stays until the new one is in, and a late one touches nothing once let go', async () => {
  const env = fake();
  const s = scene(env, { wearing: { author: null, climber: 'a' } });
  s.draw();
  env.arrive.get('a')!({} as CanvasImageSource);
  await s.ready;
  const map = head(env.renderers[0]!), version = map.version;
  s.wear({ author: null, climber: 'b' });
  s.draw();
  expect(map.version).toBe(version);
  env.arrive.get('b')!({} as CanvasImageSource);
  await s.ready;
  expect(map.version).toBeGreaterThan(version);
  s.wear({ author: null, climber: 'c' });
  const held = map.version;
  s.letGo();
  env.arrive.get('c')!({} as CanvasImageSource);
  await Promise.resolve();
  expect(map.version).toBe(held);
});

describe('the star', () => {
  test('is moved by the title\'s pose and is home again after it', () => {
    const env = fake();
    const o = options();
    const s = sceneOf(o, env)!;
    made.push(s);
    s.title();
    const home = new Vector3(0, o.tower.top + 1.5, 0);
    const r = env.renderers[0]!;
    expect(r.stars.at(-1)!.distanceTo(home)).toBeGreaterThan(1);
    expect(r.seen.at(-1)!.getObjectByName('star')!.position.distanceTo(home)).toBeLessThan(1e-6);
  });
});

test('events the run gave to a press are heard and passed on', () => {
  const env = fake(), heard = vi.fn(), happened = vi.fn();
  const s = scene(env, { heard, happened });
  s.tell([{ is: 'called' }]);
  expect(heard.mock.calls.map(([h]) => h.noise)).toEqual(['bell']);
  expect(happened).toHaveBeenCalledWith({ is: 'called' });
});

test('a pause and a hidden page let go of what the reader holds', () => {
  const held = hands();
  const s = scene(fake(), { hands: held });
  s.start();
  held.down({ code: 'ArrowRight', ctrlKey: false, altKey: false, metaKey: false });
  s.pause();
  expect(held.lean.x).toBe(0);
  s.start();
  held.down({ code: 'ArrowRight', ctrlKey: false, altKey: false, metaKey: false });
  hide(true);
  expect(held.lean.x).toBe(0);
});
