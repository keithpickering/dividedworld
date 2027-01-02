/** Deplatformer's climb in 3D, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 3): what the acceptance tests do not hold. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { adsOn, dealt, itemsOn, type AdSpot, type Item } from './deal.ts';
import { MARK, run, type Chair, type Run, type RunEvent, type RunOptions } from './run.ts';
import { COLUMN, R, STEP, TALL, botWant, chance, into, outOf, pose, topAt, tower, type Kind, type Platform, type Tower, type Want } from './tower.ts';

const STILL: Want = { x: 0, z: 0, jump: false };
const platform = (id: number, kind: Kind, y: number, over: Partial<Platform> = {}): Platform =>
  ({ id, kind, a: 0, y, r: 6, w: 6, d: 3, h: 0.5, phase: 0, dir: 1, sag: 0, load: 0, ...over });
const made = (platforms: Platform[] = [platform(0, 'slab', 3)], top = 100): Tower => ({ seed: 1, platforms, top });
const start = (o: Partial<RunOptions> = {}) => run({ tower: made(), ...o });
const item = (lx = 0, over: Partial<Item> = {}): Item => ({ platform: 0, kind: 'fire', lx, lz: 0, near: lx < 0, ...over });
const ad = (n = 0, lx = 0, lz = 0): AdSpot => ({ platform: 0, n, lx, lz });

const place = (r: Run, x: number, y: number, z: number, on: number | null = null) => Object.assign(r.body, { x, y, z, vx: 0, vy: 0, vz: 0, on });
const ticks = (r: Run, seconds: number, want: Want = STILL): RunEvent[] => Array.from({ length: Math.round(seconds / STEP) }, () => r.tick(want)).flat();
const of = <K extends RunEvent['is']>(events: readonly RunEvent[], is: K) => events.filter((e): e is Extract<RunEvent, { is: K }> => e.is === is);
const over = (r: Run, p: Platform, lx: number, lz = 0) => {
  const q = pose(p, r.t);
  const [x, z] = outOf(q, lx, lz);
  return { x, y: q.y, z };
};
/** Hold the body on a point of a platform's top, as one that stands there. */
const pin = (r: Run, p: Platform, lx = 0, lz = 0) => {
  const at = over(r, p, lx, lz);
  place(r, at.x, topAt(p, lx, lz, r.t) ?? at.y, at.z, p.id);
};
function stand(r: Run, p: Platform, lx = 0, lz = 0): RunEvent[] {
  const at = over(r, p, lx, lz);
  place(r, at.x, at.y + 0.05, at.z);
  const events = ticks(r, 0.25);
  assert.equal(r.body.on, p.id, 'the body stands on the platform');
  return events;
}
function touch(r: Run, i: number, p: Platform): RunEvent[] {
  const s = r.spot(i);
  place(r, s.x, Math.max(pose(p, r.t).y, s.y - 0.75), s.z);
  return [...r.tick(STILL), ...r.tick(STILL)];
}
/** Tick, doing `each` first, until an event of a kind. */
function until(r: Run, is: RunEvent['is'], each: () => void = () => {}, seconds = 60) {
  const events: RunEvent[] = [];
  for (let i = 0; i < seconds / STEP; i++) {
    each();
    const now = r.tick(STILL);
    events.push(...now);
    if (now.some((e) => e.is === is)) return events;
  }
  return assert.fail(`no ${is} in ${seconds} seconds`);
}
const thrown = (r: Run): Extract<Chair, { is: 'thrown' }> => {
  const chair = r.chair;
  if (chair?.is !== 'thrown') return assert.fail(`the chair is ${JSON.stringify(chair)}`);
  return chair;
};
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z));

describe('a reaction', () => {
  test('bobs, and not in step with the next platform\'s', () => {
    const ps = [platform(0, 'slab', 3), platform(1, 'slab', 3, { a: Math.PI })];
    const r = run({ tower: made(ps), items: [item(), item(0, { platform: 1 })] });
    const heights = Array.from({ length: 360 }, () => { r.tick(STILL); return [r.spot(0).y, r.spot(1).y] as const; });
    for (const i of [0, 1] as const) {
      const its = heights.map((h) => h[i]);
      assert.ok(Math.max(...its) - Math.min(...its) > 0.19, `${i} bobs by ${Math.max(...its) - Math.min(...its)}`);
    }
    assert.ok(heights.some(([a, b]) => Math.abs(a - b) > 0.05));
  });
  test('knocked loose by a hit or a fall flies higher than one let go', () => {
    const p = platform(0, 'slab', 8);
    const rises = (why: 'fall' | 'hit' | 'let go') => {
      const r = run({ tower: made([p]), items: [item()], chairs: why === 'hit' ? 1 : 0 });
      stand(r, p, 1.5);
      touch(r, 0, p);
      assert.equal(r.items[0]!.state, 'held');
      if (why === 'let go') r.letGo(0);
      else if (why === 'hit') until(r, 'hit', () => pin(r, p, 2));
      else {
        place(r, 0, 1, 12);
        until(r, 'fall');
      }
      assert.equal(r.items[0]!.state, 'loose', why);
      const from = r.spot(0).y;
      ticks(r, 0.25);
      return r.spot(0).y - from;
    };
    const gently = rises('let go');
    for (const why of ['hit', 'fall'] as const) assert.ok(rises(why) > gently + 0.15, `${why}: ${rises(why)}, and ${gently}`);
  });
  test('comes loose to any side', () => {
    const p = platform(0, 'slab', 3);
    const r = run({ tower: made([p]), items: [item()] });
    const ways: [number, number][] = [];
    for (let n = 0; n < 12; n++) {
      touch(r, 0, p);
      r.letGo(0);
      const from = r.spot(0);
      assert.deepEqual(from, { x: r.body.x, y: r.body.y + 1, z: r.body.z }, 'it leaves from the body');
      ticks(r, 0.25);
      ways.push([r.spot(0).x - from.x, r.spot(0).z - from.z]);
      place(r, 0, 0, 12);
      ticks(r, 5);
    }
    for (const i of [0, 1] as const) assert.ok(ways.some((w) => w[i] > 0.05) && ways.some((w) => w[i] < -0.05), JSON.stringify(ways));
  });
  test('moves as its platform does', () => {
    for (const kind of ['slide', 'lift', 'spin'] as const) {
      const p = platform(0, kind, 5);
      const r = run({ tower: made([p]), items: [item(2, { lz: 0.5 })] });
      ticks(r, 1.7);
      const at = over(r, p, 2, 0.5);
      assert.ok(dist(r.spot(0), at) < 0.01, `${kind}: ${JSON.stringify(r.spot(0))}`);
      assert.ok(Math.abs(r.spot(0).y - (at.y + 0.95)) < 0.11, `${kind}: at height ${r.spot(0).y}`);
    }
  });
  for (const kind of ['slide', 'spin', 'sink', 'roll'] as const) {
    for (const why of ['let go', 'refused'] as const) {
      test(`${why} on a ${kind}, flies clear and then home to where the platform is`, () => {
        const p: Platform = kind === 'roll' ? { ...tower(1, 36).platforms.find((one) => one.kind === 'roll')!, id: 0, y: 5 } : platform(0, kind, 5);
        const r = run({ tower: made([p]), items: [item()] });
        assert.equal(of(touch(r, 0, p), 'take').length, 1);
        assert.equal((why === 'let go' ? r.letGo(0) : r.refused(0)).length, 1);
        const from = r.spot(0);
        ticks(r, 0.3);
        assert.ok(Math.abs(r.spot(0).y - from.y) > 0.5, 'it has flown clear');
        place(r, 0, 0, 12);
        const events = ticks(r, 4.7);
        assert.deepEqual(of(events, 'back'), [{ is: 'back', item: 0 }]);
        assert.equal(r.items[0]!.state, 'there');
        assert.ok(dist(r.spot(0), over(r, p, 0)) < 0.05);
      });
    }
  }
  test('is held for as long as nobody says otherwise', () => {
    const r = start({ items: [item()] });
    touch(r, 0, made().platforms[0]!);
    ticks(r, 60);
    assert.equal(r.items[0]!.state, 'held');
  });
  test('only a held one is sent, refused or let go', () => {
    const p = platform(0, 'slab', 3);
    const r = run({ tower: made([p]), items: [item()] });
    r.sent(0);
    assert.deepEqual([...r.letGo(0), ...r.refused(0)], []);
    assert.equal(r.items[0]!.state, 'there');
    touch(r, 0, p);
    r.letGo(0);
    r.sent(0);
    assert.equal(r.items[0]!.state, 'loose');
    assert.deepEqual([...r.letGo(0), ...r.refused(0)], []);
  });
  test('whether its kind can be taken is asked only at a touch', () => {
    let asked = 0;
    const r = start({ items: [item()], can: () => { asked++; return true; } });
    ticks(r, 2);
    assert.equal(asked, 0);
    touch(r, 0, made().platforms[0]!);
    assert.equal(asked, 1);
    ticks(r, 2);
    assert.equal(asked, 1);
  });
});

describe('what the caller hands in', () => {
  test('is left as it was, but for what a step does to the tower', () => {
    const p = platform(0, 'slab', 3);
    const items = [item()];
    const ads = [ad(1, -2)];
    const tapes = [{ platform: 0, lx: 0, lz: 0, w: 1, d: 1 }];
    const w = made([p]);
    const before = structuredClone({ w, items, ads, tapes });
    const r = run({ tower: w, items, ads, tapes, chairs: 3 });
    touch(r, 0, p);
    r.letGo(0);
    r.close(0);
    ticks(r, 10);
    assert.deepEqual({ w, items, ads, tapes }, before);
  });
  test('the same letting go scatters the same way', () => {
    const told = () => {
      const p = platform(0, 'slab', 3);
      const r = run({ tower: made([p]), items: [item()], chairs: 3 });
      touch(r, 0, p);
      r.letGo(0);
      ticks(r, 0.5);
      return r.spot(0);
    };
    assert.deepEqual(told(), told());
  });
});

describe('a landing', () => {
  test('from just under 0.5 up says nothing, and from just over it is a landing', () => {
    for (const [height, n] of [[0.48, 0], [0.52, 1]] as const) {
      const r = start();
      place(r, 0, height, 12);
      assert.equal(of(ticks(r, 1), 'land').length, n, `from ${height}`);
    }
  });
  test('after a bounce off an ad is measured from where the body last stood', () => {
    const p = platform(0, 'slab', 8);
    const r = run({ tower: made([p]), ads: [ad(0, 1.5)] });
    stand(r, p, -1);
    const at = over(r, p, 1.5);
    place(r, at.x, at.y + 2, at.z);
    until(r, 'shut');
    Object.assign(r.body, { x: 0, z: 12 });
    const events = ticks(r, 2);
    assert.equal(of(events, 'fall').length, 1);
    assert.equal(r.falls, 1);
  });
});

describe('footfalls', () => {
  test('come about one for every 1.25 run', () => {
    const r = start();
    place(r, -6, 0, 12);
    ticks(r, 0.5, { x: 1, z: 0, jump: false });
    /* At 6.2 a second, a second and a half is 9.3: seven footfalls, or one either side. */
    const n = of(ticks(r, 1.5, { x: 1, z: 0, jump: false }), 'step').length;
    assert.ok(n >= 6 && n <= 8, `${n}`);
  });
  test('are not heard of one who slides on goop', () => {
    const p = platform(0, 'slab', 3, { w: 16 });
    const r = run({ tower: made([p]), wet: () => true });
    stand(r, p, -3);
    const events = ticks(r, 1.5, toward(r, p, 1));
    assert.ok(into(pose(p, r.t), r.body.x, r.body.z)[0] > 0, 'it has gone a way');
    assert.deepEqual(of(events, 'step'), []);
  });
});

describe('goop on the shoes', () => {
  const wet = (id: number) => id === 0;
  test('lasts 0.9 seconds to the step', () => {
    const p = platform(0, 'slab', 3);
    let goopy = true;
    const r = run({ tower: made([p]), wet: () => goopy });
    stand(r, p);
    goopy = false;
    let n = 0;
    for (; r.tick(STILL), r.body.slick; n++);
    assert.equal(n, Math.round(0.9 / STEP) - 1, 'the 108th step is the first dry one');
  });
  test('wears off on the floor too, and not in the air', () => {
    const p = platform(0, 'slab', 3);
    const r = run({ tower: made([p]), wet });
    stand(r, p);
    for (let i = 0; i < 240; i++) {
      place(r, 0, 30, 12);
      r.tick(STILL);
    }
    assert.equal(r.body.slick, true, 'two seconds in the air');
    place(r, 0, 0, 12, null);
    ticks(r, 1);
    assert.equal(r.body.slick, false, 'a second on the floor');
  });
});

describe('tape', () => {
  test('comes off for one who stands a little way off it, and not farther', () => {
    const p = platform(0, 'slab', 3);
    const tapes = [{ platform: 0, lx: 0, lz: 0, w: 1, d: 0.8 }];
    const at = (lx: number, lz: number) => of(stand(run({ tower: made([p]), tapes }), p, lx, lz), 'peel').length;
    assert.equal(at(0.8, 0), 1, 'within half its width and 0.35');
    assert.equal(at(0.9, 0), 0);
    assert.equal(at(0, 0.75), 1, 'within half its depth and 0.4');
    assert.equal(at(0, 0.85), 0);
  });
});

describe('an ad', () => {
  /** A point by an ad at the middle, in its own turned frame: along its face, and out from it. */
  const by = (along: number, out: number) => [along * Math.cos(0.35) - out * Math.sin(0.35), along * Math.sin(0.35) + out * Math.cos(0.35)] as const;
  test('is in the way out to its turned end, and not past it', () => {
    const p = platform(0, 'slab', 3);
    for (const [along, out, meets] of [[1.05, 0, true], [1.2, 0, false], [0, 0.5, true], [0, 0.65, false]] as const) {
      const r = run({ tower: made([p]), ads: [ad()] });
      pin(r, p, ...by(along, out));
      const { x, z } = r.body;
      r.tick(STILL);
      assert.equal(dist(r.body, { x, z }) > 0.01, meets, `${along} along, ${out} out`);
    }
  });
  test('slides for one who runs into its end aslant', () => {
    const p = platform(0, 'slab', 3);
    const r = run({ tower: made([p]), ads: [ad()] });
    pin(r, p, ...by(-1.1, -0.4));
    /* Up to speed already, so that the end is met well before the corner. */
    const { x: vx, z: vz } = toward(r, p, 2.1, 5.8);
    const q = pose(p, r.t);
    const [hx, hz] = outOf(q, 0.34, 0.94);
    Object.assign(r.body, { vx: (hx - q.x) * 5, vz: (hz - q.z) * 5 });
    assert.ok(of(ticks(r, 0.05, { x: vx, z: vz, jump: false }), 'shove').length > 2);
  });
  test('opened is numbered so that closing it opens no other', () => {
    const r = start({ ads: [ad(1)] });
    r.close(0);
    assert.equal(r.ads[1]!.n, 3);
    assert.deepEqual(r.close(1), [{ is: 'shut', ad: 1, opened: null }]);
  });
  test('off its edge is gone: it does not shove, shut or come back', () => {
    const p = platform(0, 'slab', 3);
    const r = run({ tower: made([p]), ads: [ad(0, 2.9)] });
    stand(r, p, 0.5);
    const events = ticks(r, 1.5, { ...toward(r, p, 1), jump: false });
    assert.equal(of(events, 'off').length, 1);
    assert.equal(r.ads[0]!.state, 'off');
    assert.deepEqual(of(events.slice(events.findIndex((e) => e.is === 'off') + 1), 'shove'), []);
    assert.deepEqual(r.close(0), []);
  });
  test('opened on a narrow platform stands on it', () => {
    const p = platform(0, 'slab', 3, { w: 3 });
    const r = run({ tower: made([p]), ads: [ad(1, 1.5)] });
    r.close(0);
    ticks(r, 0.1);
    assert.ok(Math.abs(r.ads[1]!.lx) <= 1.5, `at ${r.ads[1]!.lx}`);
    assert.equal(r.ads[1]!.state, 'up');
  });
  test('opens no more than three, however many are closed', () => {
    const r = start({ ads: Array.from({ length: 6 }, (_, i) => ad(3 * i + 1)) });
    const opened = Array.from({ length: 6 }, (_, i) => of(r.close(i), 'shut')[0]!.opened);
    assert.equal(opened.filter((n) => n !== null).length, 3);
    assert.equal(r.ads.length, 9);
  });
  test('slides at 3.7 a second and no faster, and jerks no body about nor puts it off its platform', () => {
    const p = platform(0, 'slab', 3);
    let fastest = 0;
    for (let way = 0; way < 16; way++) {
      const r = run({ tower: made([p]), ads: [ad()] });
      stand(r, p, -1.6);
      const want = toward(r, p, Math.cos((way / 16) * 2 * Math.PI) + 1, Math.sin((way / 16) * 2 * Math.PI));
      for (let i = 0; i < 40; i++) {
        const { x, z } = r.body;
        const was = { x: r.ads[0]!.lx, z: r.ads[0]!.lz };
        r.tick(want);
        fastest = Math.max(fastest, dist({ x: r.ads[0]!.lx, z: r.ads[0]!.lz }, was) / STEP);
        assert.ok(dist(r.body, { x, z }) < 0.1, `way ${way}, step ${i}: ${dist(r.body, { x, z })}`);
        const [lx, lz] = into(pose(p, r.t), r.body.x, r.body.z);
        assert.ok(Math.abs(lx) <= p.w / 2 + R && Math.abs(lz) <= p.d / 2 + R, `way ${way}, step ${i}`);
        assert.ok(Math.sqrt(r.body.x * r.body.x + r.body.z * r.body.z) >= COLUMN);
      }
    }
    assert.ok(Math.abs(fastest - 3.7) < 0.01, `${fastest} a second at the fastest`);
  });
  test('above or below its platform is not met', () => {
    const p = platform(0, 'slab', 3);
    const r = run({ tower: made([p]), ads: [ad()] });
    const at = over(r, p, 0);
    for (const y of [at.y + 1.4, at.y - TALL - 0.1]) {
      place(r, at.x, y, at.z);
      r.tick(STILL);
      assert.ok(dist(r.body, at) < 1e-9, `put aside from ${y}`);
      assert.equal(r.ads[0]!.state, 'up');
    }
  });
});

/** The way along a platform's frame, from its middle, as a want of length at most 1. */
function toward(r: Run, p: Platform, lx: number, lz = 0): Want {
  const from = over(r, p, 0);
  const to = over(r, p, lx, lz);
  const n = Math.max(1, dist(from, to));
  return { x: (to.x - from.x) / n, z: (to.z - from.z) / n, jump: false };
}

describe('chairs', () => {
  const wide = (kind: Kind, over_: Partial<Platform> = {}) => platform(0, kind, 3, { w: 16, ...over_ });
  /** Run with a body pinned on a platform up to the throw, and give the run. */
  const thrownAt = (p: Platform, lx = 0, more: Partial<RunOptions> = {}) => {
    const r = run({ tower: made([p]), chairs: 1, ...more });
    until(r, 'thrown', () => pin(r, p, lx), 30);
    return r;
  };
  test('its mark rides a platform that turns', () => {
    const p = wide('spin');
    const r = thrownAt(p, 2);
    const at = into(pose(p, r.t), thrown(r).mark.x, thrown(r).mark.z);
    for (let i = 0; i < 60; i++) {
      pin(r, p, -3);
      r.tick(STILL);
      const now = into(pose(p, r.t), thrown(r).mark.x, thrown(r).mark.z);
      assert.ok(Math.abs(now[0] - at[0]) < 1e-6 && Math.abs(now[1] - at[1]) < 1e-6, `step ${i}: ${now} from ${at}`);
    }
  });
  test('its mark goes down with a bridge\'s fallen block, by 1 at the most', () => {
    const found = tower(1, 36).platforms.find((p) => p.kind === 'bridge')!;
    const p: Platform = { ...found, id: 0, y: 5, blocks: found.blocks!.map((block) => ({ ...block })) };
    const r = thrownAt(p);
    const heights: number[] = [];
    while (r.chair !== null) {
      pin(r, p);
      r.tick(STILL);
      if (r.chair !== null) heights.push(5 - thrown(r).mark.y);
    }
    assert.ok(Math.max(...heights) > 0.9, `it went down ${Math.max(...heights)}`);
    assert.ok(Math.max(...heights) <= 1 + 1e-9, `it went down ${Math.max(...heights)}`);
  });
  test('its mark stays 1 down where the block has gone altogether', () => {
    const found = tower(1, 36).platforms.find((p) => p.kind === 'bridge')!;
    const bridge: Platform = { ...found, id: 0, y: 5, blocks: found.blocks!.map((block) => ({ ...block })) };
    const slab = platform(1, 'slab', 5, { a: bridge.a + Math.PI });
    const r = run({ tower: made([bridge, slab]), chairs: 1 });
    until(r, 'called', () => pin(r, slab));
    until(r, 'thrown', () => pin(r, bridge));
    for (let i = 0; i < 0.75 / STEP; i++) {
      pin(r, bridge);
      r.tick(STILL);
    }
    assert.ok(bridge.blocks!.some((block) => block.drop > 1.2), 'the block is gone');
    assert.equal(thrown(r).mark.y, 4);
  });
  test('a hit throws the body out from the column', () => {
    const p = wide('slab');
    const r = thrownAt(p);
    until(r, 'hit', () => {}, 2);
    assert.ok(r.body.vx > 3 && Math.abs(r.body.vz) < 0.5, `${r.body.vx}, ${r.body.vz}`);
  });
  test('called to a body up high, is thrown at it on a level platform however low', () => {
    const high = platform(0, 'slab', 3);
    const low = platform(1, 'slab', 1, { a: Math.PI });
    const r = run({ tower: made([high, low]), chairs: 1 });
    until(r, 'called', () => pin(r, high));
    assert.equal(of(until(r, 'thrown', () => pin(r, low), 1), 'thrown').length, 1);
    assert.equal(thrown(r).on, 1);
  });
  test('none is called to a body held standing under 2.5 up, however long', () => {
    const p = wide('slab', { y: 2.4 });
    const r = run({ tower: made([p]), chairs: 3 });
    for (let i = 0; i < 30 / STEP; i++) {
      pin(r, p);
      assert.deepEqual(of(r.tick(STILL), 'called'), [], `at ${r.clock}`);
    }
  });
  test('the waits spread over their range and turn on the seed', () => {
    const waits = (seed: number) => {
      const p = wide('slab');
      const r = run({ tower: { ...made([p]), seed }, chairs: 1 });
      const out: number[] = [];
      let landed = 0;
      while (out.length < 20) {
        pin(r, p, r.chair?.is === 'thrown' ? 3 : -3);
        const events = r.tick(STILL);
        if (of(events, 'clang').length) landed = r.clock;
        if (of(events, 'called').length && landed) out.push(r.clock - landed);
      }
      return out;
    };
    const first = waits(1);
    assert.ok(Math.min(...first) >= 5 - STEP && Math.max(...first) <= 10 + STEP, `${first}`);
    assert.ok(Math.max(...first) - Math.min(...first) > 2.5, `${first}`);
    assert.notDeepEqual(waits(2), first);
  });
  test('paused with nothing up, the next is still at least 3 seconds on', () => {
    const p = wide('slab');
    const r = run({ tower: made([p]), chairs: 1 });
    until(r, 'clang', () => pin(r, p, r.chair?.is === 'thrown' ? 3 : -3));
    /* The next comes 5 to 10 seconds on, so 4.5 on it is still to come and under 3 seconds may be left. */
    let left = 0;
    for (; r.chair === null && left < 4.5 / STEP; left++) {
      pin(r, p);
      r.tick(STILL);
    }
    r.pause();
    const paused = r.clock;
    until(r, 'called', () => pin(r, p));
    assert.ok(r.clock - paused >= 3 - STEP, `${r.clock - paused}`);
  });
  test('paused in the air, it does not land', () => {
    const p = wide('slab');
    const r = thrownAt(p);
    r.pause();
    const events: RunEvent[] = [];
    for (let i = 0; i < 2 / STEP; i++) {
      pin(r, p);
      events.push(...r.tick(STILL));
    }
    assert.deepEqual([...of(events, 'clang'), ...of(events, 'hit')], []);
    assert.equal(r.chair, null);
  });
  test('its mark is within MARK of the body that has not moved, and nothing is called once won', () => {
    const p = wide('slab');
    const r = thrownAt(p);
    assert.ok(dist(thrown(r).mark, r.body) < MARK);
    place(r, 0, 101, 0);
    until(r, 'star', () => {}, 2);
    assert.deepEqual(ticks(r, 30), []);
  });
});

/*
 * The bot of Task 1, here driving a run.
 * `rests` is how long it stands still, having landed on a platform that stays where it is, before it goes on.
 */
function bot(r: Run, w: Tower, rests: () => number = () => 0) {
  r.body.plain = true;
  let aim = 0;
  let hold = 0;
  let rest = 0;
  let stood: unknown = null;
  return (): readonly RunEvent[] => {
    const b = r.body;
    if (typeof b.on === 'number') aim = b.on + 1;
    else if (b.on === 'floor') aim = 0;
    if (b.on !== stood && typeof b.on === 'number') rest = ['slab', 'lift', 'slide', 'spin'].includes(w.platforms[b.on]!.kind) ? rests() : 0;
    if (b.on !== null) stood = b.on;
    if (rest > 0) {
      rest -= STEP;
      hold -= STEP;
      return r.tick(STILL);
    }
    const { x, z, leap } = botWant(w, b, r.t, aim);
    if (leap) hold = 0.4;
    hold -= STEP;
    return r.tick({ x, z, jump: hold > 0 });
  };
}

const REACTIONS = [{ key: 'fire', quadrant: 'a' }, { key: 'tomato', quadrant: 'b' }, { key: 'thumb', quadrant: 'c' }, { key: 'yawn', quadrant: 'd' }];

describe('a whole climb', () => {
  test('the bot gets to the star, with ads and chairs about', () => {
    let won = 0;
    const seen = new Set<RunEvent['is']>();
    for (let seed = 1; seed <= 6; seed++) {
      const w = dealt(seed, 900);
      const r = run({ tower: w, items: itemsOn(w, REACTIONS), ads: adsOn(w), chairs: 1 });
      const go = bot(r, w);
      for (let i = 0; i < 240 / STEP && !r.won; i++) for (const e of go()) seen.add(e.is);
      if (r.won) won++;
    }
    assert.ok(won >= 5, `${won} of 6`);
    for (const is of ['jump', 'land', 'take', 'shove', 'called', 'thrown', 'clang', 'star'] as const) assert.ok(seen.has(is), `no ${is}`);
  });

  test('chairs hit about a third of the time one who stops a while and never dodges', (t) => {
    let thrownAll = 0;
    let hits = 0;
    const rest = chance(11);
    for (let seed = 1; seed <= 30; seed++) {
      const w = dealt(seed, 900);
      const r = run({ tower: w, ads: adsOn(w), chairs: 1 });
      const go = bot(r, w, () => rest() * 1.5);
      for (let i = 0; i < 180 / STEP && !r.won; i++) for (const e of go()) if (e.is === 'thrown') thrownAll++;
      hits += r.hits;
    }
    t.diagnostic(`${hits} of ${thrownAll} chairs hit (${Math.round((100 * hits) / thrownAll)} in 100)`);
    assert.ok(thrownAll > 60, `${thrownAll} thrown`);
    assert.ok(hits / thrownAll > 0.15 && hits / thrownAll < 0.6, `${hits} of ${thrownAll}`);
  });
});
