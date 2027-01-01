/** Acceptance (docs/plans/2027-01-01-deplatformer-plan.md, Task 1): the tower, and the body that climbs it. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  COLUMN, FLOOR, STEP,
  body, chance, climbs, into, knock, outOf, platformsFor, pose, step, tower, under,
  type Body, type Kind, type Platform, type Tower, type Want,
} from './tower.ts';

const STILL: Want = { x: 0, z: 0, jump: false };
const JUMP: Want = { x: 0, z: 0, jump: true };
const SEEDS = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

const platform = (id: number, kind: Kind, y: number, over: Partial<Platform> = {}): Platform =>
  ({ id, kind, a: 0, y, r: 5, w: 3, d: 2, h: 0.5, phase: 0, dir: 1, sag: 0, load: 0, ...over });
const made = (platforms: Platform[] = [], top = 100): Tower => ({ seed: 1, platforms, top });
const place = (b: Body, x: number, y: number, z: number) => Object.assign(b, { x, y, z, vx: 0, vy: 0, vz: 0, on: null });

/** A tower, a body in it, and the time its steps have come to. */
function world(w: Tower = made()) {
  const b = body();
  const floor = b.y;
  let n = 0;
  const tick = (want: Want = STILL) => step(w, b, n++ * STEP, want);
  const time = () => n * STEP;
  const ticks = (seconds: number, want: Want = STILL) => Array.from({ length: Math.round(seconds / STEP) }, () => tick(want));
  /** Drop the body from `height` over a point of a platform's own frame, and wait until it is on it. */
  const drop = (p: Platform, lx = 0, lz = 0, height = 0.3) => {
    const q = pose(p, time());
    const [x, z] = outOf(q, lx, lz);
    place(b, x, q.y + height, z);
    for (let i = 0; i < 360 && b.on !== p.id; i++) tick();
    assert.equal(b.on, p.id, 'the body lands on the platform');
  };
  const local = (p: Platform) => into(pose(p, time()), b.x, b.z);
  return { w, b, floor, tick, ticks, time, drop, local };
}

describe('chance', () => {
  const run = (seed: number) => { const next = chance(seed); return Array.from({ length: 12 }, () => next()); };
  test('gives numbers from 0 up to 1', () => {
    const next = chance(7);
    for (let i = 0; i < 2000; i++) {
      const v = next();
      assert.ok(v >= 0 && v < 1, String(v));
    }
  });
  test('gives the same run for the same seed', () => {
    assert.deepEqual(run(41), run(41));
  });
  test('gives different runs for seeds 1 apart, over the whole range of seeds', () => {
    for (const seed of [0, 1, 2, 1000, 65535, 2 ** 24, 2 ** 31 - 3, 2147483646]) assert.notDeepEqual(run(seed), run(seed + 1), `seeds ${seed} and ${seed + 1}`);
  });
});

describe('platformsFor', () => {
  test('is 8 and one for every 88 characters, rounded, held from 12 to 36', () => {
    const said: [number, number][] = [[0, 12], [350, 12], [440, 13], [880, 18], [1320, 23], [2464, 36], [100000, 36]];
    for (const [length, count] of said) assert.equal(platformsFor(length), count, `${length} characters`);
  });
});

describe('tower', () => {
  test('has as many platforms as asked, numbered from 0 up', () => {
    for (const count of [12, 18, 36]) assert.deepEqual(tower(3, count).platforms.map((p) => p.id), Array.from({ length: count }, (_, i) => i));
  });
  test('is the same for the same seed and count, and different for different seeds', () => {
    assert.deepEqual(tower(9, 24), tower(9, 24));
    const shapes = SEEDS(20).map((seed) => JSON.stringify(tower(seed, 24).platforms));
    assert.equal(new Set(shapes).size, shapes.length);
  });
  test('starts with two slabs and ends with one', () => {
    for (const seed of SEEDS(20)) {
      const { platforms } = tower(seed, 24);
      assert.deepEqual([platforms[0]!.kind, platforms[1]!.kind, platforms.at(-1)!.kind], ['slab', 'slab', 'slab'], `seed ${seed}`);
    }
  });
  test('rises from 1.1, by 1.15 to 1.65 a platform, to a top 1.35 to 1.85 above the last', () => {
    for (const seed of SEEDS(40)) {
      const { platforms, top } = tower(seed, 36);
      assert.ok(Math.abs(platforms[0]!.y - 1.1) < 1e-9, `seed ${seed}: the first is at ${platforms[0]!.y}`);
      for (let i = 1; i < platforms.length; i++) {
        const rise = platforms[i]!.y - platforms[i - 1]!.y;
        assert.ok(rise >= 1.15 - 1e-9 && rise <= 1.65 + 1e-9, `seed ${seed}: platform ${i} rises ${rise}`);
      }
      const last = top - platforms.at(-1)!.y;
      assert.ok(last >= 1.35 - 1e-9 && last <= 1.85 + 1e-9, `seed ${seed}: the top is ${last} above the last`);
    }
  });
  test('brings in each kind no lower than its share of the way up', () => {
    const share: Record<Kind, number> = { slab: 0, belt: 0.12, lift: 0.12, slide: 0.22, sink: 0.3, spin: 0.4 };
    for (const count of [12, 36]) {
      for (const seed of SEEDS(40)) {
        for (const p of tower(seed, count).platforms) assert.ok(p.id / count >= share[p.kind], `seed ${seed}, ${count} platforms: a ${p.kind} at ${p.id}`);
      }
    }
  });
  test('all six kinds are met over 40 towers of 36', () => {
    const met = new Set(SEEDS(40).flatMap((seed) => tower(seed, 36).platforms.map((p) => p.kind)));
    assert.deepEqual([...met].sort(), ['belt', 'lift', 'sink', 'slab', 'slide', 'spin']);
  });
});

describe('pose', () => {
  const times = Array.from({ length: 400 }, (_, i) => i * 0.137);
  const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  test('a slab and a belt never move', () => {
    for (const kind of ['slab', 'belt'] as const) {
      const p = platform(0, kind, 4, { a: 1.2, phase: 0.7 });
      const first = pose(p, 0);
      for (const t of times) assert.deepEqual(pose(p, t), first, `a ${kind} at ${t}`);
    }
  });
  /** One value of a platform's pose goes to `reach` either side of its middle and back, once in `period` seconds. */
  function swings(value: (t: number) => number, reach: number, period: number) {
    const got = Array.from({ length: 1400 }, (_, i) => value(i * 0.01));
    assert.ok(Math.abs(Math.min(...got) + reach) < 0.005, `its least is ${Math.min(...got)}`);
    assert.ok(Math.abs(Math.max(...got) - reach) < 0.005, `its most is ${Math.max(...got)}`);
    for (const t of times) assert.ok(Math.abs(value(t + period) - value(t)) < 0.01 * reach, `a period on from ${t}`);
    assert.ok(times.some((t) => Math.abs(value(t + period / 2) - value(t)) > reach), 'half a period on is somewhere else');
  }
  test('a lift goes from 0.85 under its height to 0.85 over it and back in 2π / 1.15 seconds', () => {
    for (const phase of [0, 0.3, 2, 5]) {
      const p = platform(0, 'lift', 4, { phase });
      swings((t) => pose(p, t).y - 4, 0.85, (2 * Math.PI) / 1.15);
    }
  });
  test('a slide goes from 1 / 6.4 one side of its angle to as much the other and back in 2π / 0.95 seconds', () => {
    for (const phase of [0, 2, 5]) {
      const p = platform(0, 'slide', 4, { a: 2, phase });
      const rest = pose({ ...p, kind: 'slab' }, 0);
      swings((t) => { const q = pose(p, t); return turn(Math.atan2(q.z, q.x) - Math.atan2(rest.z, rest.x)); }, 1 / 6.4, (2 * Math.PI) / 0.95);
    }
  });
  test('a spin\'s yaw grows by 0.65 a second where its dir is 1, and falls by as much where it is -1', () => {
    for (const dir of [1, -1] as const) {
      const p = platform(0, 'spin', 4, { dir });
      for (const t of [0, 3.3, 20]) {
        const turned = turn(pose(p, t + 0.5).yaw - pose(p, t).yaw);
        assert.ok(Math.abs(turned - dir * 0.325) < 1e-6, `dir ${dir} at ${t}: ${turned}`);
      }
    }
  });
  test('a sink is its sag lower than its height', () => {
    const p = platform(0, 'sink', 4, { sag: 0.4 });
    assert.ok(Math.abs(pose(p, 2).y - 3.6) < 1e-9);
  });
});

describe('into and outOf', () => {
  test('outOf gives back the point into was given', () => {
    for (const p of [platform(0, 'slab', 4, { a: 0.9 }), platform(0, 'spin', 4, { a: 4 }), platform(0, 'slide', 4, { a: 2.5 })]) {
      const q = pose(p, 3.7);
      for (const [x, z] of [[0, 0], [4, -2], [-6.5, 7]] as const) {
        const back = outOf(q, ...into(q, x, z));
        assert.ok(Math.hypot(back[0] - x, back[1] - z) < 1e-9, `${x}, ${z} came back ${back.join(', ')}`);
      }
    }
  });
  test('the platform\'s middle is the frame\'s origin, and z points outward from the column', () => {
    for (const a of [0, 1.3, 3, 5]) {
      const q = pose(platform(0, 'slab', 4, { a }), 0);
      const middle = into(q, q.x, q.z);
      assert.ok(Math.hypot(middle[0], middle[1]) < 1e-9, `the middle is at ${middle.join(', ')}`);
      const [lx, lz] = into(q, q.x * 1.2, q.z * 1.2);
      assert.ok(lz > 0 && Math.abs(lx) < 1e-6, `farther out is at ${lx}, ${lz}`);
    }
  });
  test('x is to the right of someone outside who looks in at the column', () => {
    for (const a of [0, 1.3, 3, 5]) {
      const q = pose(platform(0, 'slab', 4, { a }), 0);
      const out = Math.hypot(q.x, q.z);
      /* With y up, whoever looks the way (-nx, -nz) has (nz, -nx) on their right. */
      const [lx, lz] = into(q, q.x + q.z / out, q.z - q.x / out);
      assert.ok(Math.abs(lx - 1) < 1e-6 && Math.abs(lz) < 1e-6, `one to the right is at ${lx}, ${lz}`);
    }
  });
});

describe('body', () => {
  test('stands on the floor, at height 0, outside the tower', () => {
    const b = body();
    assert.equal(b.on, 'floor');
    assert.equal(b.y, 0);
    const out = Math.hypot(b.x, b.z);
    assert.ok(out > COLUMN && out <= FLOOR, `it stands ${out} out`);
  });
  test('stays where it is with nothing wanted', () => {
    const { b, ticks } = world(tower(1, 12));
    const at = [b.x, b.y, b.z];
    ticks(5);
    assert.ok(Math.hypot(b.x - at[0]!, b.y - at[1]!, b.z - at[2]!) < 0.01);
    assert.equal(b.on, 'floor');
  });
});

describe('a jump', () => {
  const rise = (held: (i: number) => boolean) => {
    const { b, floor, tick } = world();
    let high = floor;
    let jumps = 0;
    for (let i = 0; i < 360; i++) {
      if (tick(held(i) ? JUMP : STILL).jumped) jumps++;
      high = Math.max(high, b.y);
    }
    assert.equal(jumps, 1);
    return high - floor;
  };
  test('held to its top rises from 2.1 to 2.4', () => {
    const up = rise(() => true);
    assert.ok(up >= 2.1 && up <= 2.4, `it rose ${up}`);
  });
  test('let go of at once rises less than 1', () => {
    const up = rise((i) => i === 0);
    assert.ok(up > 0 && up < 1, `it rose ${up}`);
  });
  test('is one to a press: held through the landing, it does not jump again', () => {
    const { b, ticks } = world();
    assert.equal(ticks(4, JUMP).filter((d) => d.jumped).length, 1);
    assert.equal(b.on, 'floor');
    ticks(0.2);
    assert.equal(ticks(1, JUMP).filter((d) => d.jumped).length, 1);
  });
});

describe('landing', () => {
  test('a body falling onto a platform\'s top is on it, and says how far it fell', () => {
    const p = platform(0, 'slab', 3);
    const { b, tick } = world(made([p]));
    const q = pose(p, 0);
    place(b, q.x, 5, q.z);
    const landings = [];
    for (let i = 0; i < 360; i++) {
      const did = tick();
      if (did.landed !== undefined) landings.push(did);
    }
    assert.equal(b.on, 0);
    assert.equal(b.vy, 0);
    assert.ok(Math.abs(b.y - 3) < 1e-6, `it is at ${b.y}`);
    assert.equal(landings.length, 1);
    assert.equal(landings[0]!.on, 0);
    assert.ok(Math.abs(landings[0]!.landed! - 2) < 0.1, `it fell ${landings[0]!.landed}`);
  });
  test('a body falling beside every platform lands on the floor', () => {
    const p = platform(0, 'slab', 3);
    const { b, floor, ticks } = world(made([p]));
    const q = pose(p, 0);
    place(b, -q.x, floor + 5, -q.z);
    const landed = ticks(3).filter((d) => d.landed !== undefined);
    assert.equal(b.on, 'floor');
    assert.ok(Math.abs(b.y - floor) < 1e-6);
    assert.equal(landed.length, 1);
    assert.ok(Math.abs(landed[0]!.landed! - 5) < 0.1, `it fell ${landed[0]!.landed}`);
  });
});

describe('carried', () => {
  for (const [kind, lx, lz] of [['lift', 0.5, 0.3], ['slide', 0.5, 0.3], ['spin', 0.8, 0.4]] as const) {
    test(`a body standing on a ${kind} keeps its place on it`, () => {
      const p = platform(0, kind, 4);
      const { b, drop, local, tick, ticks } = world(made([p]));
      drop(p, lx, lz);
      ticks(0.25);
      const at = local(p);
      for (let i = 0; i < 600; i++) {
        tick();
        assert.equal(b.on, 0, `step ${i}`);
        const now = local(p);
        assert.ok(Math.hypot(now[0] - at[0], now[1] - at[1]) <= 0.05, `step ${i}: from ${at.join(', ')} to ${now.join(', ')}`);
      }
    });
  }
  test('a belt moves it 2 a second along its x, right where dir is 1 and left where it is -1, until it is off the end', () => {
    for (const dir of [1, -1] as const) {
      const p = platform(0, 'belt', 4, { dir });
      const { b, drop, local, ticks } = world(made([p]));
      drop(p, 0, 0, 0.1);
      ticks(0.1);
      const from = local(p);
      ticks(0.3);
      const to = local(p);
      assert.ok(Math.abs(to[0] - from[0] - dir * 0.6) < 0.06 && Math.abs(to[1] - from[1]) < 0.06, `dir ${dir}: it moved ${to[0] - from[0]}, ${to[1] - from[1]} in 0.3 s`);
      ticks(3);
      assert.notEqual(b.on, 0, `dir ${dir}: still on the belt`);
    }
  });
});

describe('a sink', () => {
  test('starts down 0.35 seconds after it is stood on, 1.5 a second, and comes back at 2.2 once left', () => {
    const p = platform(0, 'sink', 6);
    const { b, drop, ticks } = world(made([p]));
    drop(p, 0, 0, 0.1);
    ticks(0.3);
    assert.ok(p.sag < 0.02, `0.3 s on, it has sagged ${p.sag}`);
    ticks(1.05);
    assert.equal(b.on, 0);
    assert.ok(Math.abs(p.sag - 1.5) < 0.1, `1.35 s on, it has sagged ${p.sag}`);
    const low = p.sag;
    const q = pose(p, 0);
    knock(b, q.x / 5, q.z / 5);
    ticks(0.5);
    assert.ok(Math.abs(low - p.sag - 1.1) < 0.15, `half a second after, it had come back ${low - p.sag}`);
  });
  test('never takes its underside under the floor', () => {
    const p = platform(0, 'sink', 1.1);
    const { floor, drop, time, tick } = world(made([p]));
    drop(p, 0, 0, 0.1);
    let most = 0;
    for (let i = 0; i < 480; i++) {
      tick();
      most = Math.max(most, p.sag);
      assert.ok(pose(p, time()).y - p.h >= floor - 1e-6, `its underside is at ${pose(p, time()).y - p.h}`);
    }
    assert.ok(most > 0, 'it sank at all');
  });
});

describe('goop', () => {
  /** A full run along the floor toward +x, then 60 steps with -x wanted. */
  const turnAbout = (slick: boolean) => {
    const { b, ticks, tick } = world();
    Object.assign(b, { x: -6, z: 9 });
    ticks(0.8, { x: 1, z: 0, jump: false });
    assert.ok(b.vx > 1, `it is running at ${b.vx}`);
    const dids = [];
    let fastest = 0;
    for (let i = 0; i < 60; i++) {
      b.slick = slick;
      dids.push(tick({ x: -1, z: 0, jump: false }));
      fastest = Math.max(fastest, Math.hypot(b.vx, b.vz));
    }
    return { vx: b.vx, dids, fastest };
  };
  test('a slick run keeps its way half a second on, no faster than 9', () => {
    const slick = turnAbout(true);
    assert.ok(slick.vx > 0, `it is going ${slick.vx}`);
    assert.ok(slick.fastest <= 9 + 1e-6, `it reached ${slick.fastest}`);
  });
  test('the first slick step gives slipped', () => {
    const { dids } = turnAbout(true);
    assert.equal(dids[0]!.slipped, true);
    assert.equal(dids.filter((d) => d.slipped).length, 1);
  });
  test('with slick false the same body has turned round by then', () => {
    const dry = turnAbout(false);
    assert.ok(dry.vx < 0, `it is going ${dry.vx}`);
  });
});

describe('knock', () => {
  test('throws the body up and away from the column, off what it stood on, stunned', () => {
    const p = platform(0, 'slab', 3);
    const { b, drop, tick, ticks } = world(made([p]));
    drop(p);
    const out = Math.hypot(b.x, b.z);
    knock(b, b.x / out, b.z / out);
    assert.ok(b.stun > 0);
    for (let i = 0; i < 12; i++) tick();
    assert.equal(b.on, null);
    assert.ok(b.y > 3, `it is at ${b.y}`);
    assert.ok(Math.hypot(b.x, b.z) > out, 'it went outward');
    ticks(3);
    assert.notEqual(b.on, 0);
  });
  test('throws the body away from the column whichever way the thing that hit it was going', () => {
    for (const [dx, dz] of [[0, -1], [0, 1], [1, 0], [-1, 0]] as const) {
      const { b, ticks } = world();
      Object.assign(b, { x: 0, z: 9 });
      knock(b, dx, dz);
      ticks(0.25);
      assert.ok(b.y > 0 && Math.hypot(b.x, b.z) > 9, `hit going ${dx}, ${dz}: at ${b.x}, ${b.y}, ${b.z}`);
    }
  });
  test('nothing wanted moves a stunned body or makes it jump, and the stun ends within two seconds', () => {
    const pushed = world();
    const left = world();
    for (const { b } of [pushed, left]) {
      Object.assign(b, { x: 0, z: 9 });
      knock(b, 0, 1);
    }
    /* A step that ends with the stun still on was a stunned one, whatever unit it is counted in. */
    let stunned = 0;
    for (;;) {
      const did = pushed.tick({ x: 1, z: 0, jump: true });
      left.tick();
      if (!(pushed.b.stun > 0)) break;
      assert.ok(++stunned < 240, 'the stun ends by itself');
      assert.equal(did.jumped, undefined);
      assert.deepEqual([pushed.b.x, pushed.b.y, pushed.b.z], [left.b.x, left.b.y, left.b.z], `step ${stunned}`);
    }
    assert.ok(stunned > 0);
    pushed.ticks(2);
    const x = pushed.b.x;
    pushed.ticks(0.3, { x: 1, z: 0, jump: false });
    assert.ok(pushed.b.x > x + 0.2, 'it runs again');
  });
});

describe('bounds', () => {
  function inside(w: Tower, b: Body, floor: number, at: string) {
    const out = Math.hypot(b.x, b.z);
    assert.ok(out <= FLOOR + 1e-6, `${at}: ${out} out`);
    assert.ok(b.y >= floor - 1e-6, `${at}: at height ${b.y}`);
    if (b.y < w.top - 1e-6) assert.ok(out >= COLUMN - 1e-6, `${at}: ${out} from the middle, at height ${b.y}`);
  }
  test('whatever is wanted, for a minute, the body stays on the floor\'s disc, above the floor and outside the column', () => {
    for (const seed of [2, 8, 31]) {
      const { w, b, floor, tick } = world(tower(seed, 24));
      let x = 0;
      let z = 0;
      let jump = false;
      /* Its own run of numbers, so what is wanted does not turn on `chance`. */
      let n = seed;
      const next = () => (n = (n * 48271) % 2147483647) / 2147483647;
      for (let i = 0; i < 7200; i++) {
        if (i % 40 === 0) {
          const a = next() * Math.PI * 2;
          const inward = next() < 0.5;
          const out = Math.hypot(b.x, b.z) || 1;
          x = inward ? -b.x / out : Math.cos(a);
          z = inward ? -b.z / out : Math.sin(a);
          jump = next() < 0.6;
        }
        tick({ x, z, jump: jump && i % 40 < 30 });
        inside(w, b, floor, `seed ${seed}, step ${i}`);
      }
    }
  });
  test('running straight at the column or away from it does not get through either edge', () => {
    const { w, b, floor, tick } = world();
    Object.assign(b, { x: 0, z: 9 });
    for (let i = 0; i < 2400; i++) {
      tick({ x: 0, z: i < 600 ? -1 : 1, jump: false });
      inside(w, b, floor, `step ${i}`);
    }
  });
  test('come down on the column\'s top, it is on the top', () => {
    const { b, ticks } = world(made([platform(0, 'slab', 3)], 20));
    place(b, 0, 22, 0);
    ticks(3);
    assert.equal(b.on, 'top');
    assert.ok(Math.abs(b.y - 20) < 1e-6, `it is at ${b.y}`);
  });
});

describe('under', () => {
  const p = platform(0, 'slab', 3);
  const higher = platform(1, 'slab', 6);
  const q = () => pose(p, 0);
  const at = (x: number, y: number, z: number, platforms = [p, higher]) => {
    const b = body();
    place(b, x, y, z);
    return under(made(platforms, 20), b, 0);
  };
  test('is the top of the platform right under the body, the higher one where two are', () => {
    assert.ok(Math.abs(at(q().x, 5, q().z) - 3) < 1e-9);
    assert.ok(Math.abs(at(q().x, 8, q().z) - 6) < 1e-9);
  });
  test('is the floor\'s 0 beside every platform, and beneath one', () => {
    assert.equal(at(-q().x, 5, -q().z), 0);
    assert.equal(at(q().x, 1, q().z), 0);
  });
  test('is the column\'s top over the column', () => {
    assert.ok(Math.abs(at(0, 22, 0) - 20) < 1e-9);
  });
  test('follows a sunk platform down', () => {
    assert.ok(Math.abs(at(q().x, 5, q().z, [platform(0, 'sink', 3, { sag: 0.4 })]) - 2.6) < 1e-9);
  });
});

describe('climbs', () => {
  const slabs = (w: Tower): Tower => ({ ...w, platforms: w.platforms.map((p) => ({ ...p, kind: 'slab' as const })) });
  test('always gets up a tower of slabs alone', () => {
    for (const count of [12, 36]) {
      for (const seed of SEEDS(12)) {
        const took = climbs(slabs(tower(seed, count)));
        assert.ok(took !== null && took > 0 && took <= 120, `seed ${seed}, ${count} platforms: ${took}`);
      }
    }
  });
  test('gives the same answer for the same tower, and changes nothing in it', () => {
    for (const seed of SEEDS(8)) {
      const w = tower(seed, 36);
      const before = structuredClone(w);
      const first = climbs(w);
      assert.deepEqual(w, before, `seed ${seed}`);
      assert.equal(climbs(w), first, `seed ${seed}`);
    }
  });
  test('is null where it has not got there in the time given', () => {
    assert.equal(climbs(slabs(tower(4, 36)), 0.5), null);
  });
});
