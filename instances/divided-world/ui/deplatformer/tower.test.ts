/** Deplatformer's tower and body, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 1). */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  COLUMN, FLOOR, R, STEP, TALL,
  SLICE, body, chance, climbing, climbs, into, knock, outOf, pose, step, topAt, tower, turned,
  type Body, type Did, type Kind, type Platform, type Tower, type Want,
} from './tower.ts';

const STILL: Want = { x: 0, z: 0, jump: false };
const JUMP: Want = { x: 0, z: 0, jump: true };
const EAST: Want = { x: 1, z: 0, jump: false };
const WEST: Want = { x: -1, z: 0, jump: false };

const platform = (id: number, kind: Kind, y: number, over: Partial<Platform> = {}): Platform =>
  ({ id, kind, a: 0, y, r: 5, w: 3, d: 2, h: 0.5, phase: 0, dir: 1, sag: 0, load: 0, ...over });
const made = (platforms: Platform[] = [], top = 100): Tower => ({ seed: 1, platforms, top });
const place = (b: Body, x: number, y: number, z: number): Body => Object.assign(b, { x, y, z, vx: 0, vy: 0, vz: 0, on: null });
const speed = (b: Body) => Math.sqrt(b.vx * b.vx + b.vz * b.vz);
const out = (b: Body) => Math.sqrt(b.x * b.x + b.z * b.z);

/** A platform of a kind as a tower deals it, alone and fresh. */
function fromATower(kind: Kind): Platform {
  for (let seed = 1; seed <= 40; seed++) {
    const found = tower(seed, 36).platforms.find((p) => p.kind === kind);
    if (found) return { ...found, id: 0 };
  }
  return assert.fail(`no ${kind} in 40 towers`);
}

function world(w: Tower = made()) {
  const b = body();
  let n = 0;
  const time = () => n * STEP;
  const tick = (want: Want = STILL) => step(w, b, n++ * STEP, want);
  const ticks = (seconds: number, want: Want = STILL) => Array.from({ length: Math.round(seconds / STEP) }, () => tick(want));
  /** Put the body over a point of a platform's frame. */
  const over = (p: Platform, lx: number, lz: number, y: number) => {
    const [x, z] = outOf(pose(p, time()), lx, lz);
    return place(b, x, y, z);
  };
  const local = (p: Platform) => into(pose(p, time()), b.x, b.z);
  const land = (p: Platform, lx = 0, lz = 0, height = 0.3) => {
    over(p, lx, lz, (topAt(p, lx, lz, time()) ?? pose(p, time()).y) + height);
    for (let i = 0; i < 360 && b.on !== p.id; i++) tick();
    assert.equal(b.on, p.id, 'the body lands on the platform');
  };
  return { w, b, tick, ticks, time, over, local, land };
}

const jumps = (dids: readonly Did[]) => dids.flatMap((d) => (d.jumped ? [d.jumped] : []));

describe('where the bench does not meet the spec', () => {
  test('two seeds near 2 to the 31 that a float multiply runs alike give different runs', () => {
    const run = (seed: number) => { const next = chance(seed); return Array.from({ length: 8 }, () => next()); };
    assert.notDeepEqual(run(2147483647), run(2144879575));
  });

  /** A jump held to its top, then jump pressed again so many steps before it lands. Gives the jumps said from that press on. */
  const pressedBeforeLanding = (steps: number) => {
    const rise = (until: (i: number, b: Body) => boolean) => {
      const s = world();
      let held = true;
      let i = 0;
      for (; !until(i, s.b); i++) {
        s.tick(held ? JUMP : STILL);
        if (i > 0 && s.b.vy <= 0) held = false;
      }
      return { ...s, steps: i };
    };
    const lands = rise((i, b) => i > 1 && b.on !== null).steps;
    /* The press is the next step taken, so the landing is `steps` after it. */
    const s = rise((i) => i === lands - 1 - steps);
    assert.equal(s.b.on, null);
    return jumps(s.ticks(0.5, JUMP));
  };
  test('a press up to a tenth of a second before the landing counts as made on it, and no earlier one', () => {
    assert.deepEqual(pressedBeforeLanding(12), ['double'], 'a tenth of a second before');
    assert.deepEqual(pressedBeforeLanding(13), [], 'a step more');
  });

  /** Jump pressed so many steps after running into the column in the air. */
  const pressedAfterWall = (steps: number) => {
    const { b, tick } = world();
    place(b, 0, 10, COLUMN + R + 0.01).vz = -3;
    tick();
    place(b, 0, 10, COLUMN + 2);
    for (let i = 1; i < steps; i++) tick();
    return tick(JUMP).jumped;
  };
  test('a press up to a tenth of a second after running into a wall is a kick, and no later one', () => {
    assert.equal(pressedAfterWall(12), 'kick', 'a tenth of a second after');
    assert.equal(pressedAfterWall(13), undefined, 'a step more');
  });
  test('a press just before running into a wall is a kick too', () => {
    const { b, ticks } = world();
    place(b, 0, 10, COLUMN + R + 0.3).vz = -6;
    assert.deepEqual(jumps(ticks(0.09, JUMP)), ['kick']);
  });

  test('run into a wall just after walking off an edge, a press is a kick, though a jump from the edge was still allowed', () => {
    const p = platform(0, 'slab', 5);
    const { b, land, tick } = world(made([p]));
    land(p);
    place(b, 0, 10, COLUMN + R + 0.01).vz = -3;
    b.on = 0;
    tick();
    assert.equal(b.on, null, 'it has just walked off');
    Object.assign(b, { x: 0, z: COLUMN + R + 0.01, vz: -3 });
    tick();
    assert.equal(tick(JUMP).jumped, 'kick');
  });
  test('walked off an edge it may still jump for a moment, but lifted off the ground to somewhere in the air it may not', () => {
    const p = platform(0, 'slab', 8);
    const walked = world(made([p]));
    walked.land(p);
    Object.assign(walked.b, { x: -9, z: 0 });
    walked.tick();
    assert.equal(walked.b.on, null);
    assert.equal(walked.tick(JUMP).jumped, 'jump');
    const put = world();
    put.tick();
    place(put.b, 0, 10, 9);
    assert.equal(put.tick(JUMP).jumped, undefined);
  });

  test('a wall kicked gives no second kick, though another wall was kicked since', () => {
    const p = platform(0, 'slab', 20, { h: 4 });
    const { b, tick, over } = world(made([p]));
    const kick = (aim: () => void) => {
      aim();
      tick();
      const how = tick(JUMP).jumped;
      tick();
      return how;
    };
    const column = () => { place(b, 0, 18, COLUMN + R + 0.01).vz = -3; };
    const side = () => {
      const q = pose(p, 0);
      const [ex, ez] = outOf(q, 1, 0);
      over(p, -p.w / 2 - R - 0.01, 0, 18);
      Object.assign(b, { vx: (ex - q.x) * 3, vz: (ez - q.z) * 3 });
    };
    assert.equal(kick(column), 'kick');
    assert.equal(kick(side), 'kick');
    assert.equal(kick(column), undefined, 'the column again');
  });

  for (const kind of ['roll', 'tick'] as const) {
    test(`a ${kind}'s end is a wall to kick off`, () => {
      const p = fromATower(kind);
      const { b, over, ticks } = world(made([p]));
      const q = pose(p, 0);
      const [ex, ez] = outOf(q, 1, 0);
      over(p, p.w / 2 + R + 0.1, 0, p.y - 0.8);
      Object.assign(b, { vx: -(ex - q.x) * 6, vz: -(ez - q.z) * 6 });
      assert.deepEqual(jumps(ticks(0.09, JUMP)), ['kick']);
    });
  }

  test('a body knocked near the floor\'s edge never flies past it', () => {
    const { b, tick } = world();
    Object.assign(b, { x: 0, z: FLOOR - 0.2 });
    knock(b, 0, 1);
    for (let i = 0; i < 240; i++) {
      tick();
      assert.ok(out(b) <= FLOOR + 1e-9, `step ${i}: ${out(b)} out, at height ${b.y}`);
    }
  });

  test('one who stood in goop first is told it slipped as it sets off', () => {
    const { b, tick } = world();
    Object.assign(b, { x: -6, z: 9, slick: true });
    const dids = Array.from({ length: 240 }, () => tick(EAST));
    assert.equal(dids.filter((d) => d.slipped).length, 1);
    assert.equal(dids[0]!.slipped, undefined, 'not while it still stands');
  });

  test('on goop it is never faster than 9, though it lands from a knock', () => {
    const { b, tick } = world();
    Object.assign(b, { x: 0, z: 5, slick: true });
    knock(b, 0, 1);
    let grounded = 0;
    for (let i = 0; i < 360; i++) {
      tick();
      if (b.on === null) continue;
      grounded++;
      assert.ok(speed(b) <= 9 + 1e-9, `step ${i}: ${speed(b)}`);
    }
    assert.ok(grounded > 0);
  });

  test('a knock at the very middle of the column\'s top still throws the body off outward', () => {
    const { b, ticks } = world(made([], 20));
    Object.assign(b, { x: 0, y: 20, z: 0, on: 'top' });
    knock(b, 0, 0);
    ticks(0.25);
    assert.ok(out(b) > 1, `it is ${out(b)} out`);
  });

  test('a skid does not go on over goop, so no flip off goop', () => {
    const { b, tick, ticks } = world();
    Object.assign(b, { x: -4, z: 9 });
    ticks(0.5, EAST);
    ticks(0.05, WEST);
    b.slick = true;
    tick(WEST);
    assert.equal(tick({ ...WEST, jump: true }).jumped, 'jump');
  });

  test('a top is told where the platform is at that time, and a fall how far below the last stand', () => {
    const p = platform(0, 'lift', 4);
    assert.ok(Math.abs((topAt(p, 0, 0, 1) ?? NaN) - pose(p, 1).y) < 1e-9);
    const { b, tick, ticks } = world();
    tick();
    Object.assign(b, { y: 6, z: 9, on: null });
    const landing = ticks(1).find((d) => d.landed !== undefined);
    assert.ok(landing?.below !== undefined && Math.abs(landing.below) < 0.01, JSON.stringify(landing));
  });

  test('a sink comes back and a bridge is mended though the body is far below', () => {
    const sink = platform(0, 'sink', 20, { sag: 1.5 });
    const bridge = { ...fromATower('bridge'), id: 1, y: 30, a: 2 };
    const { b, land, ticks } = world(made([sink, bridge]));
    land(bridge, 0, 0, 0.05);
    ticks(0.8);
    Object.assign(b, { x: 0, y: 0, z: 9, vx: 0, vy: 0, vz: 0, on: 'floor' });
    ticks(4);
    assert.ok(sink.sag < 0.01, `the sink has sagged ${sink.sag}`);
    assert.deepEqual(bridge.blocks!.map((k) => k.drop), [0, 0, 0, 0, 0]);
  });

  test('nothing takes a length with Math.hypot, which may differ between browsers', (t) => {
    t.mock.method(Math, 'hypot', () => { throw new Error('Math.hypot'); });
    const w = tower(3, 12);
    climbs(w, 2);
    const b = body();
    knock(b, 0, 1);
    for (let i = 0; i < 120; i++) step(w, b, i * STEP, EAST);
  });

  test('the bot leaves the tower it is handed as it was', () => {
    for (const seed of [1, 2, 3]) {
      const w = tower(seed, 36);
      const before = structuredClone(w);
      climbs(w);
      assert.deepEqual(w, before, `seed ${seed}`);
    }
  });
});

describe('what a platform does', () => {
  test('jumped into from below, its underside stops the head', () => {
    const p = platform(0, 'slab', 3);
    const { b, tick, over } = world(made([p]));
    over(p, 0, 0, 0.5).vy = 11;
    let high = 0;
    /* Jump held, so the rise is not cut short. */
    for (let i = 0; i < 120; i++) {
      tick(JUMP);
      high = Math.max(high, b.y);
    }
    assert.ok(Math.abs(high - (p.y - p.h - TALL)) < 0.01, `it rose to ${high}`);
    assert.equal(b.on, 'floor');
  });

  for (const kind of ['slab', 'roll', 'tick'] as const) {
    test(`run into from its end, a ${kind} stops the body beside it`, () => {
      const p: Platform = kind === 'slab' ? platform(0, 'slab', 2, { h: 1.9 }) : { ...fromATower(kind), y: 2.2 };
      const { b, local, over, ticks } = world(made([p]));
      const q = pose(p, 0);
      const [x, z] = outOf(q, 1, 0);
      over(p, -p.w / 2 - 1.5, 0, 0);
      ticks(1.5, { x: x - q.x, z: z - q.z, jump: false });
      assert.equal(b.on, 'floor');
      assert.ok(Math.abs(local(p)[0] - (-p.w / 2 - R)) < 0.06, `it is ${local(p)[0]} along, by an end at ${-p.w / 2}`);
    });
  }

  test('a turning block\'s underside stops the head too', () => {
    const p = { ...fromATower('tick'), y: 6 };
    const { b, tick, over } = world(made([p]));
    over(p, 0, 0, 1.5).vy = 14;
    let high = 0;
    for (let i = 0; i < 60; i++) {
      tick(JUMP);
      high = Math.max(high, b.y);
    }
    /* Its underside is from 0.95 to 1.35 under its axle, which is 0.95 under its top. */
    assert.ok(high + TALL < p.y - 1.8 && high + TALL > p.y - 2.4, `its head reached ${high + TALL}, under a block at ${p.y}`);
  });

  for (const kind of ['lift', 'sink'] as const) {
    test(`a ${kind} takes whoever stands on it up and down with it`, () => {
      const p = platform(0, kind, 6);
      const { b, land, ticks, time } = world(made([p]));
      land(p, 0, 0, 0.05);
      ticks(1.2);
      assert.ok(Math.abs(b.y - pose(p, time()).y) < 0.02, `it is at ${b.y}, the ${kind} at ${pose(p, time()).y}`);
      assert.ok(Math.abs(b.y - 6) > 0.3, `it has moved to ${b.y}`);
    });
  }

  test('a body stands with its middle a little past an edge, and falls with it farther', () => {
    const p = platform(0, 'slab', 3);
    for (const [lx, lz, on] of [[1.6, 0, 0], [1.85, 0, 'floor'], [0, 1.1, 0], [0, 1.35, 'floor']] as const) {
      const { b, over, ticks } = world(made([p]));
      over(p, lx, lz, 3.2);
      ticks(1.5);
      assert.equal(b.on, on, `let go at ${lx}, ${lz}`);
    }
  });
  test('it walks under a platform that is over its head', () => {
    const p = platform(0, 'slab', 2.5);
    const { b, local, over, ticks } = world(made([p]));
    const q = pose(p, 0);
    const [x, z] = outOf(q, 1, 0);
    over(p, -3, 0, 0);
    ticks(1.2, { x: x - q.x, z: z - q.z, jump: false });
    assert.equal(b.on, 'floor');
    assert.ok(local(p)[0] > 3, `it got to ${local(p)[0]}`);
  });
  test('the column\'s top ends a little past its rim', () => {
    for (const [z, on] of [[COLUMN + 0.15, 'top'], [COLUMN + 0.35, 'floor']] as const) {
      const { b, ticks } = world(made([], 5));
      place(b, 0, 5.2, z);
      ticks(1.5);
      assert.equal(b.on, on, `let go ${z} out`);
    }
  });
  test('a bridge\'s block falls faster and faster', () => {
    const p = fromATower('bridge');
    const { land, ticks } = world(made([p]));
    land(p, 0, 0, 0.05);
    const fallen = () => p.blocks![2]!.drop;
    while (fallen() === 0) ticks(STEP);
    ticks(0.1);
    const first = fallen();
    ticks(0.1);
    assert.ok(first > 0.1 && first < 0.2, `a tenth of a second on, it has fallen ${first}`);
    assert.ok(fallen() > 0.4 && fallen() < 0.6, `two tenths on, ${fallen()}`);
  });
  test('a body caught in the flank of one that turns is eased out, and not thrown out at once', () => {
    const p: Platform = { ...fromATower('roll'), phase: 0, pegs: [] };
    const { local, over, tick } = world(made([p]));
    over(p, 0, 0.9, p.y - 1.6);
    const first = local(p)[1];
    tick();
    const went = local(p)[1] - first;
    assert.ok(went > 0.05 && went < 0.1, `it went ${went} in a step`);
  });
  test('a roller reaches out to its farthest edge', () => {
    const p: Platform = { ...fromATower('roll'), phase: 0 };
    assert.notEqual(topAt(p, 0, 1.3, 0), null);
    assert.equal(topAt(p, 0, 1.35, 0), null);
  });
  test('goop spins whoever slides in it, and not whoever stands in it', () => {
    const { b, tick, ticks } = world();
    Object.assign(b, { x: -6, z: 9, slick: true });
    const face = b.face;
    ticks(0.5);
    assert.equal(b.face, face);
    b.vx = 5;
    tick();
    assert.ok(Math.abs(b.face - face) > 0.04, `it turned ${b.face - face}`);
  });
  test('brushing a wall is not running into it, and gives no kick', () => {
    for (const [vz, how] of [[-1, undefined], [-2, 'kick']] as const) {
      const { b, tick } = world();
      place(b, 0, 10, COLUMN + R + 0.001).vz = vz;
      tick();
      assert.equal(tick(JUMP).jumped, how, `met at ${-vz} a second`);
    }
  });
});

describe('a tower\'s kinds', () => {
  test('come round evenly all the way up: a slab is about one in nine once every kind may stand', () => {
    const met = new Map<Kind, number>();
    let all = 0;
    for (let seed = 1; seed <= 60; seed++) {
      for (const p of tower(seed, 36).platforms.slice(18, -1)) {
        met.set(p.kind, (met.get(p.kind) ?? 0) + 1);
        all++;
      }
    }
    for (const [kind, n] of met) assert.ok(n / all > 0.06 && n / all < 0.17, `${kind}: ${n} of ${all}`);
    assert.equal(met.size, 9);
  });
});

describe('a roller\'s pegs', () => {
  /** A roller with one peg at its middle, on the side that is `side` sixths round from the top at time 0. */
  const pegged = (side: number, dir: 1 | -1 = 1): Platform => ({ ...fromATower('roll'), phase: 0, dir, pegs: [{ x: 0, side }] });
  /** A body standing on top of it at a place. */
  const on = (p: Platform, lx: number, lz = 0) => {
    const s = world(made([p]));
    s.over(p, lx, lz, topAt(p, lx, lz, 0)!).on = p.id;
    return s;
  };
  /** The speed in the world that is `speed` to the platform's right. */
  const rightward = (p: Platform, by: number): Want => {
    const q = pose(p, 0);
    const [x, z] = outOf(q, 1, 0);
    return { x: (x - q.x) * by, z: (z - q.z) * by, jump: false };
  };

  test('shove whoever they meet, along the roller', () => {
    const p = pegged(0);
    const { tick, local } = on(p, 0.3);
    tick();
    assert.ok(local(p)[0] >= 0.58, `it is ${local(p)[0]} along`);
  });
  test('shove whoever they meet, across the roller', () => {
    const p = pegged(0);
    const { tick, local } = on(p, 0, 0.3);
    tick();
    assert.ok(local(p)[1] >= 0.55, `it is ${local(p)[1]} across`);
  });
  test('one on the underside shoves nobody', () => {
    const p = pegged(3);
    const { tick, local } = on(p, 0.3);
    tick();
    assert.ok(Math.abs(local(p)[0] - 0.3) < 0.01, `it is ${local(p)[0]} along`);
  });
  test('can be jumped over', () => {
    const p = pegged(0);
    const { b, ticks, over, local } = world(made([p]));
    const want = rightward(p, 1);
    Object.assign(over(p, -0.7, 0, p.y + 1.5), { vx: want.x * 6, vz: want.z * 6 });
    ticks(0.22, want);
    assert.ok(local(p)[0] > 0.55, `it got to ${local(p)[0]}`);
    assert.equal(b.on, null);
  });
  for (const dir of [1, -1] as const) {
    for (const [what, from, by] of [['running against', -0.8, 1], ['standing still beside', 0.5, 0]] as const) {
      test(`a body ${what} one, turning ${dir}, is not held on the roller: it is off or past in a few seconds`, () => {
        for (let side = 0; side < 6; side++) {
          const p = pegged(side, dir);
          const { b, tick, ticks, local } = on(p, from);
          tick();
          assert.equal(b.on, p.id, `side ${side}: it stands on it first`);
          ticks(5, rightward(p, by));
          const past = by !== 0 && local(p)[0] > 0.55;
          assert.ok(b.on !== p.id || past, `side ${side}: still on it at ${local(p).join(', ')}`);
        }
      });
    }
  }
});

/** Is the body's middle well within a platform's solid. */
function within(p: Platform, b: Body, t: number): boolean {
  const q = pose(p, t);
  const [lx, lz] = into(q, b.x, b.z);
  if (Math.abs(lx) > p.w / 2 - 0.1) return false;
  const top = topAt(p, lx, lz, t);
  if (top === null) return false;
  const turner = p.kind === 'roll' || p.kind === 'tick';
  const thick = turner ? p.d - 0.3 : p.h;
  const margin = turner ? 0.3 : 0.1;
  if (!turner && Math.abs(lz) > p.d / 2 - 0.1) return false;
  return b.y < top - margin && b.y + TALL > top - thick + margin;
}

describe('whatever is wanted, on real towers', () => {
  const SEEDS = [1, 2, 3, 4];
  /** Numbers of its own, so that what is wanted does not turn on `chance`. */
  const numbers = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

  test('it stays out of the platforms and in bounds', () => {
    for (const seed of SEEDS) {
      const w = tower(seed, 36);
      const { b, tick, over, time } = world(w);
      const next = numbers(seed);
      let want = STILL;
      const inside = w.platforms.map(() => 0);
      for (let i = 0; i < 7200; i++) {
        if (i % 360 === 0) {
          const p = w.platforms[Math.floor(next() * w.platforms.length)]!;
          over(p, (next() - 0.5) * p.w, 0, pose(p, time()).y + 0.5);
        }
        if (i % 30 === 0) {
          const a = next() * Math.PI * 2;
          want = { x: Math.cos(a), z: Math.sin(a), jump: next() < 0.5 };
        }
        tick(want);
        const at = `seed ${seed}, step ${i}`;
        assert.ok(out(b) <= FLOOR + 1e-6 && b.y >= 0 && (b.y >= w.top - 1e-6 || out(b) >= COLUMN - 1e-6), `${at}: ${out(b)} out at ${b.y}`);
        for (const p of w.platforms) {
          inside[p.id] = within(p, b, time()) ? inside[p.id]! + 1 : 0;
          assert.ok(inside[p.id]! <= 12, `${at}: a tenth of a second inside the ${p.kind} at ${p.id}`);
        }
      }
    }
  });

  test('left alone on a roller or a turning block, it comes off and comes down', () => {
    for (const seed of SEEDS) {
      const w = tower(seed, 36);
      for (const p of w.platforms.filter((one) => one.kind === 'roll' || one.kind === 'tick')) {
        for (const part of [-0.4, -0.2, 0, 0.2, 0.4]) {
          const alone = made([{ ...p, id: 0 }]);
          const { b, ticks, over } = world(alone);
          over(alone.platforms[0]!, part * p.w, 0, p.y + 0.8);
          ticks(8);
          assert.equal(b.on, 'floor', `seed ${seed}: the ${p.kind} at ${p.id}, ${part} along: on ${b.on} at ${b.y}`);
        }
      }
    }
  });
});

describe('the bot', () => {
  /** Every platform a slab, as the plan says a tower is made that the bot always gets up. */
  const slabbed = (w: Tower): Tower => ({ ...w, platforms: w.platforms.map(({ blocks: _blocks, pegs: _pegs, ...p }) => ({ ...p, kind: 'slab' as const, w: p.kind === 'spin' ? 2.9 : p.w, d: 2.7, h: 0.7 })) });
  test('leaps the widest gaps between slabs, and never waits at an edge for a slab to come nearer', () => {
    /* In these two the next slab is 3.62 and 3.66 from where it stands at the edge of a wide one, too far for the bench's bot, which waits there for good. */
    for (const seed of [726426342, 1457163359]) assert.ok(climbs(slabbed(tower(seed, 24))) !== null, `seed ${seed}`);
  });
  test('climbs nearly every tower', (t) => {
    let all = 0;
    for (const count of [12, 18, 24, 36]) {
      let got = 0;
      for (let seed = 1; seed <= 100; seed++) if (climbs(tower(seed, count)) !== null) got++;
      t.diagnostic(`${got} of 100 towers of ${count} climbed`);
      assert.ok(got >= 95, `${got} of 100 towers of ${count}`);
      all += got;
    }
    assert.ok(all >= 388, `${all} of 400`);
  });
});

describe('the bot, a slice at a time', () => {
  function slices(going: Generator<void, number | null>) {
    let n = 0;
    let at = going.next();
    for (; !at.done; at = going.next()) n++;
    return { n, value: at.value };
  }
  test('can be left every 240 steps', () => {
    assert.equal(SLICE, 240);
    /* Eight seconds are 960 steps, and nothing is up in that. */
    assert.deepEqual(slices(climbing(tower(1, 24), 8)), { n: 3, value: null });
  });
  test('answers what climbs does', () => {
    for (const seed of [1, 2, 3]) {
      const w = tower(seed, 24);
      const got = slices(climbing(w));
      assert.equal(got.value, climbs(w), `seed ${seed}`);
      assert.equal(got.n, Math.floor(Math.round(got.value! / STEP) / SLICE), `seed ${seed}`);
    }
  });
  test('left half way, it has changed nothing it was handed', () => {
    const w = tower(3, 36);
    const going = climbing(w);
    for (let i = 0; i < 10; i++) assert.equal(going.next().done, false);
    assert.deepEqual(w, tower(3, 36));
  });
});

describe('the bot off a turning platform', () => {
  /* The seconds are measured. They hold the bot to its way along a roller and a turning block: a changed length there takes it another way up. */
  test('takes the time it took', () => {
    for (const [seed, seconds] of [[1, 36.37], [5, 34.38]] as const) assert.ok(Math.abs(climbs(tower(seed, 36))! - seconds) < 0.1, `seed ${seed}: ${climbs(tower(seed, 36))}`);
  });
});

describe('a body is never moved across faster than a small bound', () => {
  const PEGGED = 0.6;
  /** A body put anywhere about the platforms of 40 towers, at any speed a run or a throw gives, and driven at random. */
  function driven(each: (w: Tower, b: Body, t: number, n: number, moved: number, pegged: boolean) => void, still: number): void {
    for (let seed = 1; seed <= 40; seed++) {
      const w = tower(seed, 36);
      const next = chance(seed);
      const b = body();
      let want = STILL;
      for (let n = 0; n < 60 * 120; n++) {
        const t = n * STEP;
        const since = n % 240;
        if (since === 0) {
          const p = w.platforms[Math.floor(next() * w.platforms.length)]!;
          const q = pose(p, t);
          place(b, q.x + (next() - 0.5) * 5, q.y - 1.6 + 3.2 * next(), q.z + (next() - 0.5) * 5);
          /* Not into the column, which puts it out at once. */
          const clear = Math.max(1, (COLUMN + R) / out(b));
          Object.assign(b, { x: b.x * clear, z: b.z * clear });
          Object.assign(b, { vx: (next() - 0.5) * 12, vy: (next() - 0.5) * 16, vz: (next() - 0.5) * 12 });
        }
        if (since % 40 === 0) want = since < still ? STILL : { x: next() * 2 - 1, z: next() * 2 - 1, jump: next() < 0.5 };
        const { x, z, on } = b;
        step(w, b, t, want);
        /* One standing on a roller is shoved by its pegs at once, as far as a peg and a body are thick (PEGGED). */
        const pegged = typeof on === 'number' && w.platforms[on]!.kind === 'roll';
        each(w, b, t, since, Math.sqrt((b.x - x) ** 2 + (b.z - z) ** 2) - speed(b) * STEP, pegged);
      }
    }
  }

  test('by a roller, a turning block, a bridge or any other platform, in the air or on it', () => {
    let most = 0;
    let over = 0;
    driven((_w, _b, _t, _n, beyond, pegged) => {
      const bound = pegged ? PEGGED : 0.1;
      most = Math.max(most, beyond - bound);
      if (beyond > bound) over++;
    }, 0);
    /* 0.075 out of what it is in, and up to 3 a second that a platform carries it. */
    assert.ok(over === 0, `${over} steps over the bound, the worst ${most.toFixed(2)} over it`);
  });

  test('and is not left inside one: a second and a half on, it is out', () => {
    const inside: string[] = [];
    driven((w, b, t, n) => {
      if (n !== 179) return;
      for (const p of w.platforms) {
        const [lx, lz] = into(pose(p, t + STEP), b.x, b.z);
        const top = topAt(p, lx, lz, t + STEP);
        if (top !== null && b.y < top - 0.35 && b.y + TALL > top - p.h + 0.35) inside.push(`${p.kind} at ${t.toFixed(2)}, ${(top - b.y).toFixed(2)} under its top`);
      }
    }, 180);
    assert.deepEqual(inside, []);
  });
});
