/**
 * The things in Deplatformer's tower besides the climber and the platforms (docs/plans/2027-01-01-deplatformer-plan.md, Task 7):
 * the reactions, the star, AdFlock's windows, the thrown chair and its mark, and the dust. All of it is posed from `run`, which
 * decides everything; nothing here hits or takes anyone.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, DoubleSide, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, type PerspectiveCamera, Points, PointsMaterial, RingGeometry, type Scene as ThreeScene, Shape, Sprite, SpriteMaterial, type Texture, Vector3 } from 'three';
import type { Chair3d } from './chair3d.ts';
import { adTexture, ADS, dotTexture, emojiTexture } from './paint.ts';
import { MARK, type Run, type Spot } from './run.ts';
import { pose, type Tower } from './tower.ts';

/** An ad's window, as run.ts has it. */
const AD = { w: 1.4, h: 1.3, d: 0.3, turn: -0.35 };
/** How wide the ring is as the chair leaves the hand. */
const WIDE = 3.4;
const DUST_COLOR: readonly [number, number, number] = [0.93, 0.93, 0.9];
/** How fast a chair that has landed goes outward and up, and gravity on it. */
const OFF = { out: 5.5, up: 6.5, gravity: 20, most: 4 };
const DROPS = 260;

export interface Things {
  readonly star: Mesh;
  /** The star's own place, over the middle of the top. The title and the arrival borrow it, and put it back. */
  starHome(): void;
  /** `still` is reduced motion: what only decorates holds still, and what is over still goes. */
  update(run: Run, t: number, dt: number, camera: PerspectiveCamera, still?: boolean): void;
  /** Where the ad's X and a reaction are drawn now, in the world. */
  cross(ad: number): Vector3 | null;
  held(item: number): Vector3 | null;
  chair: Chair3d | null;
  setChair(chair: Chair3d): void;
  /** The chair is thrown from the hand at `mark`. */
  thrown(mark: Spot | null): void;
  /** It has landed: it bounces off outward from its mark, which is the answer, or null where none was thrown. */
  clang(): Spot | null;
  /** An ad slid off or shut, which its window shows. */
  gone(ad: number, how: 'off' | 'shut'): void;
  shoved(ad: number): void;
  dust(from: Spot, to: { x: number; y: number; z: number }, spread: number, n: number, color?: readonly [number, number, number]): void;
  /** Nothing of a finished climb is waited for: the chair and its mark go. */
  settle(): void;
  dispose(): void;
}

interface Window_ { mesh: Mesh; face: Texture; lean: number; gone: 'off' | 'shut' | null; age: number; v: [number, number, number]; at: [number, number, number] }

export function things(scene: ThreeScene, tower: Tower, o: { emoji: (kind: string) => string; faint?: (kind: string) => boolean; chance: () => number }): Things {
  const made: { dispose(): void }[] = [];
  const keep = <D extends { dispose(): void }>(d: D): D => { made.push(d); return d; };

  const ss = new Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i / 10) * Math.PI * 2, k = i % 2 ? 0.46 : 1.05;
    ss[i ? 'lineTo' : 'moveTo'](Math.cos(a) * k, Math.sin(a) * k);
  }
  const star = new Mesh(
    keep(new ExtrudeGeometry(ss, { depth: 0.3, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.1, bevelSegments: 2 }).translate(0, 0, -0.15)),
    keep(new MeshPhongMaterial({ color: '#ffc400', emissive: '#a65a00', shininess: 90 })),
  );
  const starHome = () => {
    star.position.set(0, tower.top + 1.5, 0);
    star.scale.setScalar(1);
    star.rotation.set(0, 0, 0);
  };
  starHome();
  scene.add(star);

  /* The reactions, one sprite to an item, and one texture to a kind. */
  const glyphs = new Map<string, Texture>();
  const sprites: Sprite[] = [];
  const pops: number[] = [];
  const states: string[] = [];
  function sprite(i: number, kind: string): Sprite {
    let s = sprites[i];
    if (s) return s;
    const emoji = o.emoji(kind);
    let map = glyphs.get(emoji);
    if (!map) {
      map = keep(emojiTexture(emoji));
      glyphs.set(emoji, map);
    }
    s = new Sprite(keep(new SpriteMaterial({ map, transparent: true })));
    scene.add(s);
    sprites[i] = s;
    return s;
  }

  const windows: Window_[] = [];
  const sides = keep(new MeshLambertMaterial({ color: '#808080' }));
  const box = keep(new BoxGeometry(AD.w, AD.h, AD.d * 0.6));
  function window_(i: number, n: number): Window_ {
    let w = windows[i];
    if (w) return w;
    const face = keep(adTexture(n));
    const front = keep(new MeshBasicMaterial({ map: face }));
    const edge = keep(new MeshLambertMaterial({ color: ADS[n % ADS.length]!.look[4] }));
    const mesh = new Mesh(box, [edge, edge, edge, edge, front, sides]);
    scene.add(mesh);
    w = { mesh, face, lean: 0, gone: null, age: 0, v: [0, 0, 0], at: [0, 0, 0] };
    windows[i] = w;
    return w;
  }

  const red = (opacity: number) => keep(new MeshBasicMaterial({ color: '#ff2a2a', transparent: true, opacity, side: DoubleSide, depthWrite: false }));
  const flat = <G extends BufferGeometry>(g: G): G => keep(g).rotateX(-Math.PI / 2) as G;
  const ring = new Group();
  const closing = new Mesh(flat(new RingGeometry(0.95, 1.01, 48)), red(1));
  const disc = new Mesh(flat(new CircleGeometry(MARK, 32)), red(0.3));
  const edge = new Mesh(flat(new RingGeometry(MARK - 0.05, MARK + 0.02, 40)), keep(new MeshBasicMaterial({ color: '#ffffff', transparent: true, side: DoubleSide, depthWrite: false })));
  ring.add(closing, disc, edge);
  ring.visible = false;
  scene.add(ring);

  /* Water and dust: one cloud of points, used round. */
  const cloud = keep(new BufferGeometry());
  cloud.setAttribute('position', new BufferAttribute(new Float32Array(DROPS * 3).fill(-999), 3));
  cloud.setAttribute('color', new BufferAttribute(new Float32Array(DROPS * 3), 3));
  const dotMap = keep(dotTexture());
  const points = new Points(cloud, keep(new PointsMaterial({ size: 0.24, vertexColors: true, map: dotMap, alphaTest: 0.5 })));
  points.frustumCulled = false;
  scene.add(points);
  const drops = Array.from({ length: DROPS }, () => ({ life: 0, x: 0, y: 0, z: 0 }));
  let next = 0;

  /* The chair: held, in the air from the hand to the mark, or bouncing away. */
  let chair: Chair3d | null = null;
  const hand = new Vector3(), from = new Vector3(), off = { on: false, age: 0, v: new Vector3(), at: new Vector3() };
  /* Which shoulder: drawn each time it is called. */
  let shoulder = 1, was: string | null = null, age = 0;
  const held: number[] = [];
  /* Where the chair in the air is to land, kept past the landing, when the run has no chair any more. */
  let mark: Spot | null = null;

  /** Over one of the reader's shoulders, at the lower corner of the view, nearer the middle on a narrow screen. */
  function shoulderAt(camera: PerspectiveCamera): Vector3 {
    camera.updateMatrixWorld();
    const far = 6, half = Math.tan((camera.fov * Math.PI) / 360) * far;
    return hand.set(shoulder * 0.62 * Math.min(1, camera.aspect / 1.35) * half * camera.aspect, -0.52 * half, -far).applyMatrix4(camera.matrixWorld);
  }

  function chairNow(run: Run, dt: number, camera: PerspectiveCamera, still: boolean): void {
    const c = run.chair;
    if (c?.is === 'raised' && was !== 'raised') {
      shoulder = o.chance() < 0.5 ? -1 : 1;
      off.on = false;
      age = 0;
    }
    was = c?.is ?? null;
    age += dt;
    ring.visible = c?.is === 'thrown' && !run.won;
    const o3 = chair?.object;
    if (run.won) {
      /* Once the star is touched nothing is waited for: a chair in the air stays as it is drawn. */
      return;
    }
    if (c?.is === 'raised') {
      /* The hand is where it is whether or not the chair's art is in. */
      const at = shoulderAt(camera);
      if (o3) {
        o3.visible = true;
        o3.position.copy(at);
        o3.quaternion.copy(camera.quaternion);
        o3.rotateZ(0.2);
        o3.rotateX((still ? 0 : Math.sin(age * 16) * 0.25) - 0.3);
      }
    } else if (c?.is === 'thrown') {
      const u = Math.min(1, c.through);
      mark = c.mark;
      if (o3) {
        o3.visible = true;
        o3.position.set(from.x + (c.mark.x - from.x) * u, from.y + (c.mark.y + 0.45 - from.y) * u + 6 * u * (1 - u), from.z + (c.mark.z - from.z) * u);
        o3.rotation.set(run.t * 8, Math.atan2(camera.position.x, camera.position.z), run.t * 5);
      }
      ring.position.set(c.mark.x, c.mark.y + 0.06, c.mark.z);
      closing.scale.setScalar(MARK + (WIDE - MARK) * (1 - u));
      (disc.material as MeshBasicMaterial).opacity = 0.22 + 0.4 * u;
    } else if (off.on && o3) {
      off.age += dt;
      off.v.y -= OFF.gravity * dt;
      off.at.addScaledVector(off.v, dt);
      o3.position.copy(off.at);
      o3.rotation.x += dt * 8;
      if (off.at.y < 0 || off.age > OFF.most) off.on = false;
      o3.visible = off.on;
    } else if (o3) o3.visible = false;
  }

  return {
    star,
    starHome,
    get chair() { return chair; },
    setChair(next_) {
      chair = next_;
      chair.object.visible = false;
      scene.add(chair.object);
    },
    thrown(at) {
      from.copy(hand);
      mark = at;
    },
    clang() {
      const at = mark;
      if (!at) return null;
      const out = Math.hypot(at.x, at.z) || 1;
      off.on = true;
      off.age = 0;
      off.at.set(at.x, at.y + 0.45, at.z);
      off.v.set((at.x / out) * OFF.out, OFF.up, (at.z / out) * OFF.out);
      return at;
    },
    gone(i, how) {
      const w = windows[i];
      if (!w || w.gone) return;
      w.gone = how;
      w.age = 0;
      if (how === 'off') w.v = [(w.mesh.position.x - 0) * 0.4, 1.5, w.mesh.position.z * 0.4];
      w.at = [w.mesh.position.x, w.mesh.position.y, w.mesh.position.z];
    },
    shoved(i) {
      const w = windows[i];
      if (w) w.lean = 1;
    },
    dust(at, to, spread, n, color = DUST_COLOR) {
      const position = cloud.getAttribute('position') as BufferAttribute, tint = cloud.getAttribute('color') as BufferAttribute;
      for (let i = 0; i < n; i++) {
        next = (next + 1) % DROPS;
        const d = drops[next]!;
        position.setXYZ(next, at.x, at.y, at.z);
        const k = 0.75 + o.chance() * 0.35;
        tint.setXYZ(next, color[0] * k, color[1] * k, color[2] * k);
        d.x = to.x + (o.chance() - 0.5) * spread;
        d.y = to.y + (o.chance() - 0.5) * spread;
        d.z = to.z + (o.chance() - 0.5) * spread;
        d.life = 0.45 + o.chance() * 0.2;
      }
      position.needsUpdate = tint.needsUpdate = true;
    },
    settle() {
      ring.visible = false;
      off.on = false;
    },
    update(run, t, dt, camera, still = false) {
      star.rotation.y = t * 2;

      /* The held ones go round the climber in the order they were taken. */
      held.length = 0;
      run.items.forEach((it, i) => { if (it.state === 'held') held.push(i); });
      run.items.forEach((it, i) => {
        const s = sprite(i, it.kind);
        if (states[i] === 'loose' && it.state === 'there') pops[i] = 1;
        states[i] = it.state;
        s.visible = it.state !== 'sent';
        if (it.state === 'sent') return;
        if (it.state === 'held') {
          const k = held.indexOf(i), a = t * 1.7 + k * 2.1, b = run.body;
          s.position.set(b.x + Math.cos(a) * 0.95, b.y + 0.9 + Math.sin(a * 1.4) * 0.15, b.z + Math.sin(a) * 0.95);
          s.scale.setScalar(0.62);
          s.material.opacity = 1;
          return;
        }
        const at = run.spot(i);
        s.position.set(at.x, at.y, at.z);
        pops[i] = still ? 0 : Math.max(0, (pops[i] ?? 0) - dt * 3);
        s.scale.setScalar(it.state === 'loose' ? 0.7 : 0.95 + Math.sin(pops[i]! * Math.PI) * 0.35);
        s.material.opacity = it.state === 'loose' ? 0.8 : o.faint?.(it.kind) || held.some((h) => run.items[h]!.kind === it.kind) ? 0.25 : 1;
      });

      run.ads.forEach((a, i) => {
        const w = window_(i, a.n);
        if (a.state !== 'up' && !w.gone) this.gone(i, a.state);
        if (w.gone === 'off') {
          w.age += dt;
          w.v[1] -= 22 * dt;
          w.at = [w.at[0] + w.v[0] * dt, w.at[1] + w.v[1] * dt, w.at[2] + w.v[2] * dt];
          w.mesh.position.set(...w.at);
          w.mesh.rotateX(dt * 5);
          w.mesh.visible = w.age <= 2.2;
          return;
        }
        if (w.gone) w.age += dt;
        const p = tower.platforms[a.platform]!, q = pose(p, run.t), c = Math.cos(q.yaw), s = Math.sin(q.yaw);
        const k = w.gone === 'shut' ? Math.max(0.02, 1 - w.age / 0.16) : 1;
        w.lean = Math.max(0, w.lean - dt * 3);
        w.mesh.visible = !(w.gone === 'shut' && w.age > 0.16);
        w.mesh.position.set(q.x + a.lx * c + a.lz * s, q.y + (AD.h / 2) * k, q.z - a.lx * s + a.lz * c);
        w.mesh.rotation.set(0, q.yaw + AD.turn, Math.sin(t * 30) * 0.05 * w.lean);
        w.mesh.scale.set(1, k, 1);
        w.mesh.updateMatrixWorld();
      });

      chairNow(run, dt, camera, still);

      if (dt) {
        const position = cloud.getAttribute('position') as BufferAttribute;
        drops.forEach((d, i) => {
          if (d.life <= 0) return;
          d.life -= dt;
          d.y -= 20 * dt;
          if (d.life <= 0) position.setXYZ(i, 0, -999, 0);
          else position.setXYZ(i, position.getX(i) + d.x * dt, position.getY(i) + d.y * dt, position.getZ(i) + d.z * dt);
        });
        position.needsUpdate = true;
      }
    },
    cross(i) {
      const w = windows[i];
      if (!w || w.gone) return null;
      return w.mesh.localToWorld(new Vector3(AD.w * 0.39, AD.h * 0.39, AD.d * 0.3));
    },
    held(i) {
      return sprites[i]?.position ?? null;
    },
    dispose() {
      chair?.dispose();
      for (const d of made) d.dispose();
    },
  };
}
