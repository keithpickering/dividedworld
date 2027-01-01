/** Acceptance (docs/plans/2027-01-01-deplatformer-plan.md, Task 1): the tower, and the body that climbs it. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  COLUMN, FLOOR, STEP,
  body, chance, climbs, into, knock, outOf, platformsFor, pose, step, topAt, tower, turned, under, warns,
  type Body, type Did, type Kind, type Platform, type Tower, type Want,
} from './tower.ts';

const STILL: Want = { x: 0, z: 0, jump: false };
const JUMP: Want = { x: 0, z: 0, jump: true };
const SEEDS = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

const platform = (id: number, kind: Kind, y: number, over: Partial<Platform> = {}): Platform =>
  ({ id, kind, a: 0, y, r: 5, w: 3, d: 2, h: 0.5, phase: 0, dir: 1, sag: 0, load: 0, ...over });
const made = (platforms: Platform[] = [], top = 100): Tower => ({ seed: 1, platforms, top });
const place = (b: Body, x: number, y: number, z: number) => Object.assign(b, { x, y, z, vx: 0, vy: 0, vz: 0, on: null });

/** A platform as a tower deals it, alone in a world of its own: a bridge, a roll and a tick hold state the build chooses. Each call gives a fresh one. */
function fromATower(kind: Kind): Platform {
  for (const seed of SEEDS(40)) {
    const found = tower(seed, 36).platforms.find((p) => p.kind === kind);
    if (found) return { ...found, id: 0 };
  }
  return assert.fail(`no ${kind} in 40 towers`);
}
/** The angle from one angle to another, the short way. */
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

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
  /** Tick with nothing wanted until something is so. */
  const wait = (so: () => boolean) => {
    for (let i = 0; i < 1200 && !so(); i++) tick();
    assert.ok(so(), 'it comes to that within ten seconds');
  };
  /** Press jump, hold it to the top, let go and wait to land. Gives which jump it was and how high it went. */
  const leap = (move: Want = STILL) => {
    const from = b.y;
    let high = from;
    let held = true;
    let how: Did['jumped'];
    for (let i = 0; i < 600; i++) {
      how = tick({ ...move, jump: held }).jumped ?? how;
      high = Math.max(high, b.y);
      if (i > 0 && b.vy <= 0) held = false;
      if (!held && b.on !== null) break;
    }
    return { how, up: high - from };
  };
  return { w, b, floor, tick, ticks, time, drop, local, wait, leap };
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
    const share: Record<Kind, number> = { slab: 0, belt: 0.12, lift: 0.12, bridge: 0.16, slide: 0.22, sink: 0.3, roll: 0.34, spin: 0.4, tick: 0.45 };
    for (const count of [12, 36]) {
      for (const seed of SEEDS(40)) {
        for (const p of tower(seed, count).platforms) assert.ok(p.id / count >= share[p.kind], `seed ${seed}, ${count} platforms: a ${p.kind} at ${p.id}`);
      }
    }
  });
  test('all nine kinds are met over 40 towers of 36', () => {
    const met = new Set(SEEDS(40).flatMap((seed) => tower(seed, 36).platforms.map((p) => p.kind)));
    assert.deepEqual([...met].sort(), ['belt', 'bridge', 'lift', 'roll', 'sink', 'slab', 'slide', 'spin', 'tick']);
  });
  test('never has a lift right after a bridge', () => {
    for (const seed of SEEDS(200)) {
      const { platforms } = tower(seed, 36);
      for (let i = 1; i < platforms.length; i++) assert.ok(!(platforms[i - 1]!.kind === 'bridge' && platforms[i]!.kind === 'lift'), `seed ${seed}: a lift at ${i}`);
    }
  });
  test('gives blocks to a bridge alone, five of them and none fallen, and pegs to a roller alone', () => {
    for (const seed of SEEDS(20)) {
      for (const p of tower(seed, 36).platforms) {
        if (p.kind === 'bridge') assert.deepEqual(p.blocks?.map((k) => k.drop), [0, 0, 0, 0, 0], `seed ${seed}, platform ${p.id}`);
        else assert.equal(p.blocks, undefined, `seed ${seed}: a ${p.kind} has blocks`);
        if (p.kind === 'roll') assert.ok(p.pegs !== undefined, `seed ${seed}: a roller with no pegs`);
        else assert.equal(p.pegs, undefined, `seed ${seed}: a ${p.kind} has pegs`);
      }
    }
  });
});

describe('pose', () => {
  const times = Array.from({ length: 400 }, (_, i) => i * 0.137);
  test('a slab, a belt, a bridge, a roll and a tick never move, and their height is their own', () => {
    for (const kind of ['slab', 'belt', 'bridge', 'roll', 'tick'] as const) {
      const p = kind === 'slab' || kind === 'belt' ? platform(0, kind, 4, { a: 1.2, phase: 0.7 }) : fromATower(kind);
      const first = pose(p, 0);
      assert.ok(Math.abs(first.y - p.y) < 1e-9, `a ${kind} at ${p.y} is posed at ${first.y}`);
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

describe('turned and warns', () => {
  /** The times, over eight seconds, at which a turning block starts and stops turning. */
  function turns(p: Platform) {
    const starts: number[] = [];
    const ends: number[] = [];
    let moving = false;
    for (let i = 0; i < 800; i++) {
      const t = i * 0.01;
      const now = Math.abs(turn(turned(p, t + 0.01) - turned(p, t))) > 1e-7;
      if (now !== moving && i > 0) (now ? starts : ends).push(t);
      moving = now;
    }
    return { starts, ends };
  }
  test('turned is 0 for every kind but a roller and a turning block, and none of them warns', () => {
    const others = [...(['slab', 'belt', 'lift', 'slide', 'sink', 'spin'] as const).map((kind) => platform(0, kind, 4, { phase: 1.3 })), fromATower('bridge')];
    for (const p of others) {
      for (const t of [0, 1.7, 9.4]) {
        assert.equal(turned(p, t), 0, `a ${p.kind} at ${t}`);
        assert.equal(warns(p, t), false, `a ${p.kind} at ${t}`);
      }
    }
  });
  test('a roller turns 0.55 radians a second, turned growing where dir is 1 and falling where it is -1', () => {
    const p = fromATower('roll');
    const other: Platform = { ...p, dir: p.dir === 1 ? -1 : 1 };
    for (const t of [0, 3.3, 20]) {
      const one = turn(turned(p, t + 1) - turned(p, t));
      const two = turn(turned(other, t + 1) - turned(other, t));
      assert.ok(Math.abs(one - p.dir * 0.55) < 1e-3, `dir ${p.dir} at ${t}: ${one}`);
      assert.ok(Math.abs(two - other.dir * 0.55) < 1e-3, `dir ${other.dir} at ${t}: ${two}`);
    }
  });
  test('a turning block turns a quarter in 0.42 seconds, once every 2.7, and holds still between', () => {
    const p = fromATower('tick');
    const { starts, ends } = turns(p);
    assert.ok(starts.length >= 2, `it started ${starts.length} times`);
    for (let i = 1; i < starts.length; i++) assert.ok(Math.abs(starts[i]! - starts[i - 1]! - 2.7) < 0.03, `started at ${starts.join(', ')}`);
    for (const start of starts.filter((at) => at < 7)) {
      const end = ends.find((at) => at > start)!;
      assert.ok(Math.abs(end - start - 0.42) < 0.03, `turned from ${start} to ${end}`);
      const by = turn(turned(p, end + 0.05) - turned(p, start - 0.05));
      assert.ok(Math.abs(by - (p.dir * Math.PI) / 2) < 0.01, `dir ${p.dir}: it turned ${by}`);
    }
  });
  test('a turning block\'s turned grows where dir is 1 and falls where it is -1', () => {
    const p = fromATower('tick');
    const other: Platform = { ...p, dir: p.dir === 1 ? -1 : 1 };
    const one = turn(turned(p, 2.7) - turned(p, 0));
    const two = turn(turned(other, 2.7) - turned(other, 0));
    assert.ok(Math.abs(one - (p.dir * Math.PI) / 2) < 0.01 && Math.abs(two - (other.dir * Math.PI) / 2) < 0.01, `${one} and ${two}`);
  });
  test('a turning block warns for the 0.55 seconds before it turns, and at no other time', () => {
    const p = fromATower('tick');
    const starts = turns(p).starts.filter((at) => at > 1);
    assert.ok(starts.length >= 2);
    for (const start of starts) {
      for (const before of [0.52, 0.3, 0.03]) assert.equal(warns(p, start - before), true, `${before} before the turn at ${start}`);
      for (const after of [-0.6, -1.5, 0.03, 0.2, 0.4, 0.6]) assert.equal(warns(p, start + after), false, `${after} from the turn at ${start}`);
    }
  });
});

describe('topAt', () => {
  test('is the platform\'s height anywhere on it, and null off its edge, for the kinds that stay flat', () => {
    for (const kind of ['slab', 'belt', 'lift', 'slide', 'sink', 'spin'] as const) {
      const p = platform(0, kind, 4, { phase: 1.3, sag: kind === 'sink' ? 0.4 : 0 });
      const y = pose(p, 2).y;
      for (const [lx, lz] of [[0, 0], [1.4, 0.9], [-1.4, -0.9]] as const) assert.ok(Math.abs(topAt(p, lx, lz, 2)! - y) < 1e-9, `a ${kind} at ${lx}, ${lz}: ${topAt(p, lx, lz, 2)}`);
      for (const [lx, lz] of [[1.6, 0], [-1.6, 0], [0, 1.1], [0, -1.1]] as const) assert.equal(topAt(p, lx, lz, 2), null, `a ${kind} at ${lx}, ${lz}`);
    }
  });
  test('is null off the edge of a bridge, a roller and a turning block', () => {
    for (const kind of ['bridge', 'roll', 'tick'] as const) {
      const p = fromATower(kind);
      /* The two that turn reach no farther out than 1.34 from their axle. */
      const out = kind === 'bridge' ? p.d / 2 + 0.1 : 1.45;
      for (const t of [0, 0.7, 1.9]) {
        for (const [lx, lz] of [[p.w / 2 + 0.1, 0], [-p.w / 2 - 0.1, 0], [0, out], [0, -out]] as const) assert.equal(topAt(p, lx, lz, t), null, `a ${kind} at ${lx}, ${lz}, at ${t}`);
      }
    }
  });
  test('at a roller\'s middle is never under its height, and at most 0.2 over it', () => {
    const p = fromATower('roll');
    for (let i = 0; i < 1200; i++) {
      const top = topAt(p, 0, 0, i * 0.01);
      assert.ok(top !== null && top >= p.y - 1e-6 && top <= p.y + 0.2 + 1e-6, `at ${i * 0.01}: ${top}, for a height of ${p.y}`);
    }
  });
  test('at a turning block\'s middle is its height while it holds still, and at most 0.45 over it', () => {
    const p = fromATower('tick');
    let still = 0;
    for (let i = 1; i < 600; i++) {
      const t = i * 0.01;
      const top = topAt(p, 0, 0, t);
      assert.ok(top !== null && top <= p.y + 0.45 + 1e-6, `at ${t}: ${top}, for a height of ${p.y}`);
      if (Math.abs(turn(turned(p, t + 0.005) - turned(p, t - 0.005))) < 1e-9) {
        still++;
        assert.ok(Math.abs(top - p.y) < 0.01, `still at ${t}: ${top}, for a height of ${p.y}`);
      }
    }
    assert.ok(still > 300, `it was still at ${still} of 599 times`);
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
      const how = tick(held(i) ? JUMP : STILL).jumped;
      if (how) {
        jumps++;
        assert.equal(how, 'jump');
      }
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

/** The speed of a full run. */
const FULL = 6.2;

describe('a run', () => {
  test('comes to 6.2 a second', () => {
    const { b, ticks } = world();
    Object.assign(b, { x: -8, z: 9 });
    ticks(1.5, { x: 1, z: 0, jump: false });
    assert.ok(Math.abs(Math.hypot(b.vx, b.vz) - FULL) < 0.05, `it runs at ${Math.hypot(b.vx, b.vz)}`);
  });
});

describe('a second and a third jump', () => {
  /** A run along the floor toward +x, from far enough back for three jumps. */
  const running = () => {
    const s = world();
    const east: Want = { x: 1, z: 0, jump: false };
    Object.assign(s.b, { x: -13, z: 5 });
    s.ticks(0.4, east);
    return { ...s, east };
  };
  for (const late of [0, 0.15]) {
    test(`pressed ${late} seconds after landing from a jump is a double, which rises from 2.6 to 2.9`, () => {
      const { leap, ticks } = world();
      assert.equal(leap().how, 'jump');
      ticks(late);
      const second = leap();
      assert.equal(second.how, 'double');
      assert.ok(second.up >= 2.6 && second.up <= 2.9, `it rose ${second.up}`);
    });
  }
  test('pressed later than 0.2 after landing is a jump again', () => {
    const { leap, ticks } = world();
    leap();
    ticks(0.3);
    const second = leap();
    assert.equal(second.how, 'jump');
    assert.ok(second.up >= 2.1 && second.up <= 2.4, `it rose ${second.up}`);
  });
  test('the third, at a run, is a triple, which rises from 3.6 to 4, and the one after it is a jump', () => {
    const { leap, east } = running();
    assert.equal(leap(east).how, 'jump');
    assert.equal(leap(east).how, 'double');
    const third = leap(east);
    assert.equal(third.how, 'triple');
    assert.ok(third.up >= 3.6 && third.up <= 4, `it rose ${third.up}`);
    assert.equal(leap().how, 'jump');
  });
  for (const [part, how] of [[0.4, 'jump'], [0.8, 'triple']] as const) {
    test(`the third, at ${part} of a full run, is a ${how}`, () => {
      const { b, leap } = world();
      Object.assign(b, { x: -8, z: 9 });
      leap();
      assert.equal(leap().how, 'double');
      b.vx = part * FULL;
      assert.equal(leap({ x: part, z: 0, jump: false }).how, how);
    });
  }
  /** The step at which a jump held to its top, then let go of, lands. */
  const landsAt = () => {
    const { b, tick } = world();
    let held = true;
    for (let i = 0; i < 600; i++) {
      tick(held ? JUMP : STILL);
      if (i > 0 && b.vy <= 0) held = false;
      if (i > 0 && b.on !== null) return i;
    }
    return assert.fail('it does not land');
  };
  /** The same jump, with jump pressed again `early` seconds before it lands and held from then. Gives the jumps said after that press. */
  const pressedEarly = (early: number) => {
    const press = landsAt() - Math.round(early / STEP);
    const { b, tick, ticks } = world();
    let held = true;
    for (let i = 0; i < press; i++) {
      tick(held ? JUMP : STILL);
      if (i > 0 && b.vy <= 0) held = false;
    }
    assert.equal(b.on, null);
    return ticks(early + 0.3, JUMP).flatMap((d) => (d.jumped ? [d.jumped] : []));
  };
  test('a press just under a tenth of a second before the landing counts as made on it', () => {
    assert.deepEqual(pressedEarly(0.08), ['double']);
  });
  test('a press a quarter of a second before the landing does not', () => {
    assert.deepEqual(pressedEarly(0.25), []);
  });
  test('the third, standing, is a jump again', () => {
    const { leap } = world();
    leap();
    assert.equal(leap().how, 'double');
    assert.equal(leap().how, 'jump');
  });
  test('the third, pressed later than 0.2 after landing, is a jump again', () => {
    const { leap, ticks, east } = running();
    leap(east);
    assert.equal(leap(east).how, 'double');
    ticks(0.3, east);
    assert.equal(leap(east).how, 'jump');
  });
});

describe('a skid', () => {
  const EAST: Want = { x: 1, z: 0, jump: false };
  const WEST: Want = { x: -1, z: 0, jump: false };
  const running = () => {
    const s = world();
    Object.assign(s.b, { x: -4, z: 9 });
    s.ticks(0.5, EAST);
    return s;
  };
  test('is said once, as a run is turned about', () => {
    const { ticks } = running();
    const dids = ticks(0.6, WEST);
    assert.equal(dids.filter((d) => d.skidded).length, 1);
    assert.ok(dids.findIndex((d) => d.skidded) < 4, 'it starts at once');
  });
  for (const [part, said] of [[0.4, 0], [0.8, 1]] as const) {
    test(`is ${said ? '' : 'not '}said turning about at ${part} of a full run`, () => {
      const { b, ticks } = world();
      Object.assign(b, { x: 0, z: 9, vx: part * FULL });
      assert.equal(ticks(0.5, WEST).filter((d) => d.skidded).length, said);
    });
  }
  test('is not said from a stand', () => {
    const { b, ticks } = world();
    Object.assign(b, { x: 0, z: 9 });
    assert.deepEqual(ticks(0.5, WEST).filter((d) => d.skidded), []);
  });
  test('is not skidded on goop', () => {
    const { b, tick } = running();
    for (let i = 0; i < 60; i++) {
      b.slick = true;
      assert.equal(tick(WEST).skidded, undefined, `step ${i}`);
    }
  });
  test('a jump pressed in it is a flip, which goes the way wanted and rises from 3 to 3.3, and the one after is a jump', () => {
    const { b, ticks, leap } = running();
    ticks(0.1, WEST);
    const from = b.x;
    const flip = leap(WEST);
    assert.equal(flip.how, 'flip');
    assert.ok(flip.up >= 3 && flip.up <= 3.3, `it rose ${flip.up}`);
    assert.ok(b.x < from - 1, `it went from ${from} to ${b.x}`);
    assert.equal(leap().how, 'jump');
  });
  test('is over in about a quarter of a second: a jump pressed half a second on is no flip', () => {
    const { ticks, leap } = running();
    ticks(0.5, WEST);
    assert.equal(leap(WEST).how, 'jump');
  });
});

describe('a kick', () => {
  const IN: Want = { x: 0, z: -1, jump: false };
  /** A body that has run into the column, and stands against it. `touch` is where that is. */
  const against = () => {
    const s = world();
    Object.assign(s.b, { x: 0, z: COLUMN + 2 });
    s.ticks(1.5, IN);
    return { ...s, touch: s.b.z };
  };
  /** Jump against the column and hold, then press again in the air. */
  const pressed = (s: ReturnType<typeof against>) => {
    assert.equal(s.tick({ ...IN, jump: true }).jumped, 'jump');
    assert.deepEqual(s.ticks(0.25, { ...IN, jump: true }).filter((d) => d.jumped), [], 'a jump held from the ground is not pressed again');
    s.tick(IN);
    assert.equal(s.b.on, null);
    return s.tick({ ...IN, jump: true }).jumped;
  };
  test('off the column goes away from it and rises from 2.5 to 2.9 from there, and the jump after it is a jump', () => {
    const s = against();
    assert.equal(pressed(s), 'kick');
    const from = s.b.y;
    let high = from;
    let held = true;
    for (let i = 0; i < 600 && s.b.on === null; i++) {
      s.tick(held ? JUMP : STILL);
      high = Math.max(high, s.b.y);
      if (i === 12) assert.ok(s.b.z > s.touch + 0.2, `it is at ${s.b.z}, from ${s.touch}`);
      if (s.b.vy <= 0) held = false;
    }
    assert.ok(high - from >= 2.5 && high - from <= 2.9, `it rose ${high - from}`);
    assert.equal(s.leap().how, 'jump');
  });
  test('is not given twice by the same wall until the body has landed', () => {
    const s = against();
    assert.equal(pressed(s), 'kick');
    s.ticks(0.2, JUMP);
    Object.assign(s.b, { z: s.touch, vz: -3 });
    s.tick(IN);
    assert.equal(s.b.on, null);
    assert.equal(s.tick({ ...IN, jump: true }).jumped, undefined);
    s.wait(() => s.b.on === 'floor');
    s.ticks(1, IN);
    assert.equal(pressed(s), 'kick');
  });
  test('is not given a while after the body has left the wall', () => {
    const s = against();
    s.tick({ ...IN, jump: true });
    s.ticks(0.3, { x: 0, z: 1, jump: false });
    assert.equal(s.b.on, null);
    assert.equal(s.tick(JUMP).jumped, undefined);
  });
  test('off the side of a platform goes away from it', () => {
    const p = platform(0, 'slab', 5, { h: 2 });
    const { b, tick, ticks } = world(made([p]));
    const q = pose(p, 0);
    const [x, z] = outOf(q, -p.w / 2 - 0.47, 0);
    const [ex, ez] = outOf(q, 1, 0);
    const toward: Want = { x: ex - q.x, z: ez - q.z, jump: false };
    place(b, x, 3.4, z);
    Object.assign(b, { vx: toward.x * 5, vz: toward.z * 5 });
    ticks(0.04, toward);
    assert.equal(tick({ ...toward, jump: true }).jumped, 'kick');
    const from = into(q, b.x, b.z)[0];
    ticks(0.1, JUMP);
    assert.ok(into(q, b.x, b.z)[0] < from - 0.1, `it went from ${from} to ${into(q, b.x, b.z)[0]}`);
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
  test('walked off a platform at 8, it has fallen 8 and is 8 below where it last stood', () => {
    const p = platform(0, 'slab', 8);
    const { b, drop, tick } = world(made([p]));
    drop(p, 0, 0, 0.1);
    const q = pose(p, 0);
    const [ex, ez] = outOf(q, 1, 0);
    const landings: Did[] = [];
    for (let i = 0; i < 600 && b.on !== 'floor'; i++) {
      const did = tick({ x: ex - q.x, z: ez - q.z, jump: false });
      if (did.landed !== undefined) landings.push(did);
    }
    assert.equal(landings.length, 1);
    assert.ok(Math.abs(landings[0]!.landed! - 8) < 0.1, `it fell ${landings[0]!.landed}`);
    assert.ok(Math.abs(landings[0]!.below! - 8) < 0.1, `it is ${landings[0]!.below} below`);
  });
  test('jumped up from a platform and back down on it, it is 0 below, and has fallen from its highest', () => {
    const p = platform(0, 'slab', 3);
    const { drop, ticks } = world(made([p]));
    drop(p, 0, 0, 0.1);
    ticks(0.25);
    const landings = ticks(2, JUMP).filter((d) => d.landed !== undefined);
    assert.equal(landings.length, 1);
    assert.ok(Math.abs(landings[0]!.below!) < 0.01, `it is ${landings[0]!.below} below`);
    assert.ok(landings[0]!.landed! >= 2.05 && landings[0]!.landed! <= 2.45, `it fell ${landings[0]!.landed}`);
  });
  test('come down higher than it last stood, it is less than 0 below', () => {
    const p = platform(0, 'slab', 3);
    const { b, tick, ticks } = world(made([p]));
    tick();
    const q = pose(p, 0);
    place(b, q.x, 3.5, q.z);
    const landings = ticks(1).filter((d) => d.landed !== undefined);
    assert.equal(landings.length, 1);
    assert.ok(Math.abs(landings[0]!.below! + 3) < 0.05, `it is ${landings[0]!.below} below`);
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

describe('a roller', () => {
  test('says how far along it each peg is from its middle', () => {
    for (const peg of fromATower('roll').pegs!) assert.ok(Math.abs(peg.x) <= fromATower('roll').w / 2, `a peg at ${peg.x}`);
    const along = SEEDS(20).flatMap((seed) => tower(seed, 36).platforms.flatMap((p) => (p.pegs ?? []).map((peg) => peg.x)));
    assert.ok(along.some((x) => x < 0) && along.some((x) => x > 0), 'pegs stand on both sides of the middle');
  });
  /** The place along it that is farthest from any peg. */
  const clear = (p: Platform) => {
    const far = (x: number) => Math.min(99, ...(p.pegs ?? []).map((peg) => Math.abs(peg.x - x)));
    return Array.from({ length: 21 }, (_, i) => (i / 20 - 0.5) * (p.w - 1)).reduce((best, x) => (far(x) > far(best) ? x : best));
  };
  test('a body on it stands at its top and goes round with it', () => {
    const p = fromATower('roll');
    const { b, drop, local, tick, time } = world(made([p]));
    drop(p, clear(p), 0, 0.3);
    const from = local(p);
    const angle = turned(p, time());
    for (let i = 0; i < 60; i++) {
      tick();
      assert.equal(b.on, 0, `step ${i}`);
      const [lx, lz] = local(p);
      const top = topAt(p, lx, lz, time());
      assert.ok(top !== null && Math.abs(b.y - top) < 0.03, `step ${i}: it is at ${b.y}, the top at ${top}`);
    }
    const went = (local(p)[1] - from[1]) * Math.sign(turn(turned(p, time()) - angle));
    assert.ok(went > 0.1, `it went ${went} the way the top goes`);
  });
  test('with nothing wanted it is off within four seconds', () => {
    const p = fromATower('roll');
    const { b, drop, ticks } = world(made([p]));
    drop(p, clear(p), 0, 0.3);
    ticks(4);
    assert.notEqual(b.on, 0);
    assert.ok(b.y < p.y - 0.5, `it is at ${b.y}, by a roller at ${p.y}`);
  });
});

describe('a turning block', () => {
  /** A body put on it just as a turn has ended. */
  const onIt = () => {
    const p = fromATower('tick');
    const s = world(made([p]));
    s.wait(() => warns(p, s.time()));
    s.wait(() => !warns(p, s.time()));
    s.wait(() => turned(p, s.time()) === turned(p, s.time() + STEP));
    s.drop(p, 0, 0, 0.1);
    return { ...s, p };
  };
  test('a body on it keeps its place while it holds still', () => {
    const { b, p, local, tick, ticks, time } = onIt();
    ticks(0.1);
    const at = local(p);
    let steps = 0;
    for (; !warns(p, time() + STEP) && steps < 600; steps++) {
      tick();
      assert.equal(b.on, 0, `step ${steps}`);
      const now = local(p);
      assert.ok(Math.hypot(now[0] - at[0], now[1] - at[1]) <= 0.05 && Math.abs(b.y - p.y) < 0.02, `step ${steps}: at ${now.join(', ')}, height ${b.y}`);
    }
    assert.ok(steps > 120 && steps < 600, `it held still for ${steps} steps`);
  });
  test('with nothing wanted it is tipped off within four seconds', () => {
    const { b, p, ticks } = onIt();
    ticks(4);
    assert.notEqual(b.on, 0);
    assert.ok(b.y < p.y - 0.5, `it is at ${b.y}, by a block at ${p.y}`);
  });
});

describe('a bridge', () => {
  const across = (p: Platform, i: number) => ((i - 2) * p.w) / 5;
  /** A body that has just come to stand on one of a bridge's blocks. */
  const onBlock = (i: number) => {
    const p = fromATower('bridge');
    const s = world(made([p]));
    s.drop(p, across(p, i), 0, 0.05);
    return { ...s, p, stood: s.time() };
  };
  const top = (p: Platform, i: number, t: number) => topAt(p, across(p, i), 0, t);
  test('a block gives way 0.55 seconds after it is stood on, and no longer holds the body up', () => {
    const { b, p, ticks, time } = onBlock(2);
    ticks(0.45);
    assert.equal(b.on, 0);
    assert.ok(Math.abs(b.y - p.y) < 0.01, `it is at ${b.y}`);
    assert.equal(p.blocks![2]!.drop, 0);
    ticks(0.35);
    assert.ok(p.blocks![2]!.drop > 0, 'the block is falling');
    assert.ok(b.y < p.y - 0.05, `it is at ${b.y}, by a bridge at ${p.y}`);
    ticks(0.85);
    assert.equal(top(p, 2, time()), null);
  });
  test('the other blocks stay', () => {
    const { p, ticks, time } = onBlock(2);
    ticks(2);
    for (const i of [0, 1, 3, 4]) {
      assert.equal(p.blocks![i]!.drop, 0, `block ${i}`);
      assert.ok(Math.abs(top(p, i, time())! - p.y) < 1e-6, `block ${i}: ${top(p, i, time())}`);
    }
  });
  test('only the block under the body\'s middle is stood on', () => {
    const p = fromATower('bridge');
    const { drop, ticks } = world(made([p]));
    /* Its middle on block 2, near enough to block 3 to reach over it. */
    drop(p, across(p, 2) + p.w / 10 - 0.1, 0, 0.05);
    ticks(1);
    assert.ok(p.blocks![2]!.drop > 0, 'the block under its middle is falling');
    assert.equal(p.blocks![3]!.drop, 0);
  });
  test('a block is back at its height from 3.4 to 4.5 seconds after it gave way', () => {
    const { p, tick, time, stood } = onBlock(1);
    let gone = false;
    let back: number | null = null;
    for (let i = 0; i < 960 && back === null; i++) {
      tick();
      const now = top(p, 1, time());
      if (now === null) gone = true;
      else if (gone && Math.abs(now - p.y) < 1e-3) back = time() - stood - 0.55;
    }
    assert.ok(back !== null && back >= 3.35 && back <= 4.55, `it was back after ${back}`);
  });
  test('a block never comes back into a body, and does as soon as the body is out of it', () => {
    const { b, p, tick, ticks, time } = onBlock(2);
    ticks(1.7);
    assert.equal(top(p, 2, time()), null);
    const [x, z] = outOf(pose(p, time()), across(p, 2), 0);
    for (let i = 0; i < 720; i++) {
      place(b, x, p.y - 0.3, z);
      tick();
      const now = top(p, 2, time());
      assert.ok(now === null || now < p.y - 0.01, `step ${i}: the block is at ${now}, with the body in its place`);
    }
    place(b, -x, p.y, -z);
    ticks(0.5);
    const back = top(p, 2, time());
    assert.ok(back !== null && Math.abs(back - p.y) < 1e-3, `half a second after the body left, the block is at ${back}`);
  });
  for (const way of [1, -1] as const) {
    test(`a body that runs ${way === 1 ? 'left to right' : 'right to left'} without stopping gets across`, () => {
      const p = fromATower('bridge');
      const { b, drop, local, tick } = world(made([p]));
      drop(p, -way * (p.w / 2 - 0.3), 0, 0.05);
      const q = pose(p, 0);
      const [ex, ez] = outOf(q, way, 0);
      const want: Want = { x: ex - q.x, z: ez - q.z, jump: false };
      for (let i = 0; i < 360 && local(p)[0] * way < p.w / 2 - 0.3; i++) {
        tick(want);
        assert.ok(b.y > p.y - 0.1, `step ${i}: at ${local(p).join(', ')}, height ${b.y}`);
      }
      assert.ok(local(p)[0] * way >= p.w / 2 - 0.3, `it got to ${local(p)[0]}`);
      assert.equal(b.on, 0);
    });
  }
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
  test('is a roller\'s top as it stands at that time', () => {
    const roll = fromATower('roll');
    const o = pose(roll, 0);
    const b = body();
    place(b, o.x, roll.y + 2, o.z);
    for (const t of [0, 0.7, 1.9]) assert.ok(Math.abs(under(made([roll]), b, t) - topAt(roll, 0, 0, t)!) < 1e-9, `at ${t}`);
  });
  test('is the floor\'s 0 where a bridge\'s block has fallen away', () => {
    const bridge = fromATower('bridge');
    const { b, drop, ticks, time, w } = world(made([bridge]));
    drop(bridge, 0, 0, 0.05);
    ticks(1.7);
    const o = pose(bridge, time());
    place(b, o.x, bridge.y + 1, o.z);
    assert.equal(under(w, b, time()), 0);
  });
});

describe('climbs', () => {
  /** Every platform made a slab 2.7 deep and 0.7 thick, and 2.9 wide where it was a spin. */
  const slabs = (w: Tower): Tower => ({ ...w, platforms: w.platforms.map(({ blocks: _blocks, pegs: _pegs, ...p }) => ({ ...p, kind: 'slab' as const, w: p.kind === 'spin' ? 2.9 : p.w, d: 2.7, h: 0.7 })) });
  test('always gets up a tower whose every platform is made a slab', () => {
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
