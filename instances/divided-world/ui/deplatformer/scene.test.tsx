/** Deplatformer's scene, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7), with a renderer stood in for the one jsdom cannot make. */
import { readFileSync } from 'node:fs';
import { type Mesh, type MeshLambertMaterial, type MeshPhongMaterial, type Object3D, type PerspectiveCamera, type Points, type Scene as ThreeScene, ShaderMaterial, type Texture, Vector3 } from 'three';
import { readMeshes } from '../steel-chair/mesh.ts';
import type { ChairArt } from './chair3d.ts';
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

const art = (): ChairArt => {
  const dir = 'instances/divided-world/ui/steel-chair/art';
  const bytes = readFileSync(`${dir}/meshes.bin`);
  return { meshes: readMeshes(JSON.parse(readFileSync(`${dir}/meshes.json`, 'utf8')), bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)), caps: document.createElement('img') };
};

/** A climb whose chair and events are the test's to say. */
function staged(over: Partial<SceneOptions> = {}) {
  const env = fake();
  const o = options({ reduced: () => false, ...over });
  const said: { chair: unknown; events: unknown[] } = { chair: null, events: [] };
  const run = Object.create(o.run, { chair: { get: () => said.chair }, tick: { value: () => said.events.splice(0) } }) as typeof o.run;
  const cameras: PerspectiveCamera[] = [];
  const make = env.renderer.bind(env);
  env.renderer = () => {
    const r = make()!;
    const draw = r.render.bind(r);
    r.render = (scene, camera) => {
      draw(scene, camera);
      cameras.push(camera.clone() as PerspectiveCamera);
    };
    return r;
  };
  return { env, o: { ...o, run }, said, cameras };
}

const all = (scene: ThreeScene) => {
  const out: Object3D[] = [];
  scene.traverse((x) => out.push(x));
  return out;
};
const drawn = (env: Fake) => env.renderers[0]!.seen.at(-1)!;
const dust = (env: Fake) => {
  const at = (all(drawn(env)).find((x) => (x as Points).isPoints) as Points).geometry.getAttribute('position');
  return Array.from({ length: at.count }, (_, i) => new Vector3(at.getX(i), at.getY(i), at.getZ(i))).filter((v) => v.y > -900);
};
const MARK_AT = { x: 3, y: 4, z: -2 };

test('a clang raises its dust at the run\'s mark though the chair\'s art never came', () => {
  const { env, o, said } = staged();
  const s = sceneOf(o, env)!;
  made.push(s);
  s.start();
  step();
  said.chair = { is: 'thrown', on: 0, mark: MARK_AT, through: 0 };
  said.events.push({ is: 'thrown' });
  step();
  said.chair = null;
  said.events.push({ is: 'clang' });
  step();
  expect(dust(env).length).toBeGreaterThan(0);
  for (const v of dust(env)) expect(v.distanceTo(new Vector3(MARK_AT.x, MARK_AT.y, MARK_AT.z))).toBeLessThan(1);
});

test('art that comes between the raise and the throw flies from the shoulder, not the world\'s middle', async () => {
  const { env, o, said, cameras } = staged();
  let come!: (a: ChairArt) => void;
  env.chair = () => new Promise((done) => { come = done; });
  const s = sceneOf(o, env)!;
  made.push(s);
  s.start();
  said.chair = { is: 'raised' };
  step();
  step();
  come(art());
  await Promise.resolve();
  said.chair = { is: 'thrown', on: 0, mark: MARK_AT, through: 0 };
  said.events.push({ is: 'thrown' });
  step();
  const mesh = all(drawn(env)).find((x) => (x as Mesh).material instanceof ShaderMaterial)!;
  const at = mesh.parent!.parent!.position;
  expect(at.length()).toBeGreaterThan(1);
  expect(at.distanceTo(cameras.at(-1)!.position)).toBeLessThan(8);
});

test('a theme read again repaints', () => {
  const { env, o } = staged();
  const s = sceneOf(o, env)!;
  made.push(s);
  s.draw();
  const reds = () => all(drawn(env)).flatMap((x) => [(x as Mesh).material].flat()).filter((m) => (m as MeshLambertMaterial | undefined)?.color?.getHexString() === 'ff0000').length;
  expect(reds()).toBe(0);
  o.host.style.setProperty('--kb-frame', '#ff0000');
  s.skin();
  expect(reds()).toBeGreaterThan(0);
});

describe('reduced motion', () => {
  const turns = (env: Fake) => all(drawn(env)).filter((x) => (x as Mesh).geometry?.type === 'ExtrudeGeometry').map((x) => x.quaternion.toArray());
  const climbed = (still: boolean) => {
    const { env, o, said, cameras } = staged({ reduced: () => still });
    const s = sceneOf(o, env)!;
    made.push(s);
    return { env, s, said, cameras };
  };

  for (const still of [false, true]) {
    test(`${still ? 'stills' : 'moves (the control)'} the gears, the star, the dust and the swoop`, () => {
      const { env, s, said, cameras } = climbed(still);
      s.title();
      s.start();
      step();
      const first = turns(env);
      const from = cameras.at(-1)!.position.clone();
      expect(first.length).toBeGreaterThan(1);
      said.events.push({ is: 'jump', how: 'kick' }, { is: 'skid' });
      for (let i = 0; i < 20; i++) step(50);
      expect(JSON.stringify(turns(env)) === JSON.stringify(first)).toBe(still);
      said.events.push({ is: 'skid' });
      step();
      expect(dust(env).length === 0).toBe(still);
      expect(from.distanceTo(cameras.at(-1)!.position) < 0.05).toBe(still);
    });
  }
});

test('let go, everything it made is disposed of, a second head and the chair with it', async () => {
  const { env, o, said } = staged({ wearing: { author: 'a', climber: 'b' } });
  const tower = o.tower;
  const items = [{ kind: 'like', platform: 1, lx: 0, lz: 0 }];
  const run = Object.create(climb({ tower, ads: adsOn(tower), items: items as never }), { chair: { get: () => said.chair }, tick: { value: () => said.events.splice(0) } }) as typeof o.run;
  env.chair = () => Promise.resolve(art());
  const s = sceneOf({ ...o, run }, env)!;
  s.start();
  await Promise.resolve();
  step();
  s.wear({ author: 'a', climber: 'c' });
  env.arrive.get('c')!(document.createElement('img'));
  said.chair = { is: 'raised' };
  step();
  const held = new Map<{ addEventListener(type: 'dispose', f: () => void): void }, string>();
  for (const x of all(drawn(env))) {
    const mesh = x as Mesh;
    /* Three shares one geometry among all sprites and keeps it. */
    if (mesh.geometry && !(x as { isSprite?: boolean }).isSprite) held.set(mesh.geometry as never, `${x.type} geometry`);
    for (const m of [mesh.material].flat()) {
      if (!m) continue;
      held.set(m as never, `${x.type} material`);
      const t = m as unknown as { map?: Texture; emissiveMap?: Texture; uniforms?: { caps?: { value: Texture } } };
      for (const map of [t.map, t.emissiveMap, t.uniforms?.caps?.value]) if (map) held.set(map as never, `${x.type} texture`);
    }
  }
  const left = new Set(held.keys());
  for (const thing of left) thing.addEventListener('dispose', () => left.delete(thing));
  expect(held.size).toBeGreaterThan(50);
  s.letGo();
  expect([...left].map((t) => held.get(t))).toEqual([]);
});
