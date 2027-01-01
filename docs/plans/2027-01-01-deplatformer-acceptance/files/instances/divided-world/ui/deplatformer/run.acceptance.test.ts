/** Acceptance (docs/plans/2027-01-01-deplatformer-plan.md, Task 3): the climb in 3D, with no drawing. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { AdSpot, Item } from './deal.ts';
import { run, type Run, type RunEvent, type RunOptions } from './run.ts';
import { STEP, into, outOf, pose, tower, type Kind, type Platform, type Tower, type Want } from './tower.ts';

const STILL: Want = { x: 0, z: 0, jump: false };
const platform = (id: number, kind: Kind, y: number): Platform =>
  ({ id, kind, a: 0, y, r: 6, w: 6, d: 3, h: 0.5, phase: 0, dir: 1, sag: 0, load: 0 });
const made = (y = 3, kind: Kind = 'slab'): Tower => ({ seed: 1, platforms: [platform(0, kind, y)], top: 30 });
const start = (o: Partial<RunOptions> = {}) => run({ tower: made(), ...o });
const item = (lx = 0, over: Partial<Item> = {}): Item => ({ platform: 0, kind: 'fire', lx, lz: 0, near: lx < 0, ...over });
const ad = (n = 0, lx = 0, lz = 0): AdSpot => ({ platform: 0, n, lx, lz });

const place = (r: Run, x: number, y: number, z: number, on: number | null = null) => Object.assign(r.body, { x, y, z, vx: 0, vy: 0, vz: 0, on });
const ticks = (r: Run, seconds: number, want: Want = STILL): RunEvent[] => Array.from({ length: Math.round(seconds / STEP) }, () => r.tick(want)).flat();
/** Where a point of the platform's own frame is now, and its top's height. */
const over = (r: Run, p: Platform, lx: number, lz: number) => {
  const q = pose(p, r.t);
  const [x, z] = outOf(q, lx, lz);
  return { x, y: q.y, z };
};
const first = (w: Tower = made()) => w.platforms[0]!;
/** Set the body down at a point of the platform, and give what that came to. */
function stand(r: Run, lx: number, lz = 0, p: Platform = first()): RunEvent[] {
  const at = over(r, p, lx, lz);
  place(r, at.x, at.y + 0.05, at.z);
  const events = ticks(r, 0.25);
  assert.equal(r.body.on, p.id, 'the body stands on the platform');
  return events;
}
/** Put the body into a reaction where it is, its middle level with it where the platform allows. */
function touch(r: Run, i: number, p: Platform = first()): RunEvent[] {
  const s = r.spot(i);
  place(r, s.x, Math.max(pose(p, r.t).y, s.y - 0.75), s.z);
  return [...r.tick(STILL), ...r.tick(STILL), ...r.tick(STILL)];
}
const of = <K extends RunEvent['is']>(events: readonly RunEvent[], is: K) => events.filter((e): e is Extract<RunEvent, { is: K }> => e.is === is);
/** Tick until an event of a kind, giving the seconds at which it came and everything said up to then. */
function until(r: Run, is: RunEvent['is'], seconds = 60, each: () => void = () => {}) {
  const events: RunEvent[] = [];
  for (let i = 0; i < seconds / STEP; i++) {
    each();
    const now = r.tick(STILL);
    events.push(...now);
    if (now.some((e) => e.is === is)) return { at: r.t, events };
  }
  return assert.fail(`no ${is} in ${seconds} seconds`);
}

describe('tick', () => {
  test('is one step of both the tower\'s time and the climb\'s', () => {
    const r = start();
    for (let i = 0; i < 300; i++) r.tick(STILL);
    assert.ok(Math.abs(r.t - 300 * STEP) < 1e-9, `t is ${r.t}`);
    assert.ok(Math.abs(r.clock - 300 * STEP) < 1e-9, `clock is ${r.clock}`);
  });
  test('gives the same events for the same options and wants', () => {
    const told = () => {
      const r = run({ tower: tower(5, 24), chairs: 3 });
      const events = [];
      for (let i = 0; i < 2400; i++) {
        const a = Math.floor(i / 90) * 2.1;
        events.push(r.tick({ x: Math.cos(a), z: Math.sin(a), jump: i % 90 < 45 }));
      }
      return { events, at: [r.body.x, r.body.y, r.body.z] };
    };
    assert.deepEqual(told(), told());
  });
});

describe('a reaction', () => {
  test('is on its platform', () => {
    const r = start({ items: [item(1.5)] });
    const at = over(r, first(), 1.5, 0);
    const s = r.spot(0);
    assert.ok(Math.hypot(s.x - at.x, s.z - at.z) < 0.01, JSON.stringify(s));
    assert.equal(r.items[0]!.state, 'there');
  });
  test('says its height in the tower\'s own, from the floor\'s 0', () => {
    const heights = [3, 10].map((y) => run({ tower: made(y), items: [item()] }).spot(0).y);
    assert.ok(Math.abs(heights[1]! - heights[0]! - 7) < 0.05, `at ${heights.join(' and ')}`);
    assert.ok(heights[0]! > 2.7 && heights[0]! < 4.8, `on a platform at 3 it is at ${heights[0]}`);
  });
  test('is taken once when the body runs into it, and stays held', () => {
    const r = start({ items: [item()] });
    assert.deepEqual(of(touch(r, 0), 'take'), [{ is: 'take', item: 0 }]);
    assert.equal(r.items[0]!.state, 'held');
    assert.deepEqual(of(ticks(r, 8), 'take'), []);
    assert.equal(r.items[0]!.state, 'held');
  });
  test('is taken within 0.78 of it across, and not from farther', () => {
    const r = start({ items: [item()] });
    const beside = (across: number) => {
      const s = r.spot(0);
      const at = over(r, first(), across, 0);
      place(r, at.x, Math.max(at.y, s.y - 0.75), at.z);
      return of(r.tick(STILL), 'take').length;
    };
    assert.equal(beside(0.9), 0);
    assert.equal(beside(0.68), 1);
  });
  test('is not taken where the body\'s middle is more than 1.05 from it in height', () => {
    const r = start({ items: [item()] });
    const s = r.spot(0);
    place(r, s.x, Math.max(first().y, s.y - 0.75) + 1.9, s.z);
    assert.deepEqual(of(r.tick(STILL), 'take'), []);
    assert.equal(r.items[0]!.state, 'there');
  });
  test('is not taken where it cannot be', () => {
    let may = false;
    const asked: string[] = [];
    const r = start({ items: [item()], can: (kind) => { asked.push(kind); return may; } });
    assert.deepEqual(of(touch(r, 0), 'take'), []);
    assert.equal(r.items[0]!.state, 'there');
    assert.ok(asked.includes('fire'));
    may = true;
    stand(r, 2.6);
    assert.equal(of(touch(r, 0), 'take').length, 1);
  });
  test('is not taken while one of its kind is held', () => {
    const r = start({ items: [item(-2), item(2)] });
    assert.equal(of(touch(r, 0), 'take').length, 1);
    assert.deepEqual(of(touch(r, 1), 'take'), []);
    assert.equal(r.items[1]!.state, 'there');
  });
  test('once sent, is not taken again', () => {
    const r = start({ items: [item()] });
    touch(r, 0);
    r.sent(0);
    assert.equal(r.items[0]!.state, 'sent');
    stand(r, 2.6);
    assert.deepEqual(of(touch(r, 0), 'take'), []);
    assert.equal(r.items[0]!.state, 'sent');
  });
  for (const kind of ['slab', 'lift'] as const) {
    test(`let go of on a platform of kind ${kind}, flies clear and is home again within five seconds`, () => {
      const w = made(3, kind);
      const p = first(w);
      const r = run({ tower: w, items: [item()] });
      assert.equal(of(touch(r, 0, p), 'take').length, 1);
      assert.deepEqual(of(r.letGo(0), 'loose'), [{ is: 'loose', item: 0, why: 'let go' }]);
      assert.equal(r.items[0]!.state, 'loose');
      assert.deepEqual(of(ticks(r, 5), 'back'), [{ is: 'back', item: 0 }]);
      assert.equal(r.items[0]!.state, 'there');
      const home = over(r, p, 0, 0);
      const s = r.spot(0);
      assert.ok(Math.hypot(s.x - home.x, s.z - home.z) < 0.1, JSON.stringify([s, home]));
    });
  }
  test('refused, comes loose', () => {
    const r = start({ items: [item()] });
    touch(r, 0);
    assert.deepEqual(of(r.refused(0), 'loose'), [{ is: 'loose', item: 0, why: 'refused' }]);
    assert.equal(r.items[0]!.state, 'loose');
  });
  test('once loose, is not taken again until the body has been 2 away from it', () => {
    const r = start({ items: [item()] });
    touch(r, 0);
    r.letGo(0);
    assert.deepEqual(of(ticks(r, 8), 'take'), []);
    assert.equal(r.items[0]!.state, 'there');
    stand(r, 2.6);
    assert.equal(of(touch(r, 0), 'take').length, 1);
  });
});

describe('a fall', () => {
  /** Let the body down from a height over the floor, on the far side of the column from the platform. */
  const dropped = (r: Run, height: number) => {
    const at = over(r, first(), 0, 0);
    const floor = 0;
    place(r, -at.x, floor + height, -at.z);
    const events = ticks(r, 3);
    assert.equal(r.body.on, 'floor');
    return events;
  };
  test('of more than 5 is a fall and is counted, and shakes loose what is held', () => {
    const r = start({ items: [item()] });
    touch(r, 0);
    const events = dropped(r, 8);
    const fell = of(events, 'fall');
    assert.equal(fell.length, 1);
    assert.ok(Math.abs(fell[0]!.fell - 8) < 0.1, `fell ${fell[0]!.fell}`);
    assert.deepEqual(of(events, 'land'), []);
    assert.deepEqual(of(events, 'loose'), [{ is: 'loose', item: 0, why: 'fall' }]);
    assert.equal(r.falls, 1);
  });
  test('of less than 5 is a landing, and what is held stays held', () => {
    const r = start({ items: [item()] });
    touch(r, 0);
    const events = dropped(r, 4.5);
    const landed = of(events, 'land');
    assert.equal(landed.length, 1);
    assert.ok(Math.abs(landed[0]!.fell - 4.5) < 0.1, `fell ${landed[0]!.fell}`);
    assert.deepEqual(of(events, 'fall'), []);
    assert.equal(r.falls, 0);
    assert.equal(r.items[0]!.state, 'held');
  });
  test('a step down of under 0.5 says nothing', () => {
    const r = start();
    const events = dropped(r, 0.3);
    assert.deepEqual([...of(events, 'fall'), ...of(events, 'land')], []);
  });
});

describe('goop', () => {
  const wet = (platformId: number, lx: number, lz: number) => platformId === 0 && Math.abs(lx - 1) < 0.3 && Math.abs(lz - 0.5) < 0.3;
  test('under the body\'s feet makes it slick', () => {
    const r = start({ wet });
    stand(r, 1, 0.5);
    assert.equal(r.body.slick, true);
  });
  test('elsewhere on the platform does not', () => {
    const r = start({ wet });
    stand(r, -1, 0.5);
    assert.equal(r.body.slick, false);
  });
  test('stays slick for 0.9 seconds on the ground after the body has left it', () => {
    const r = start({ wet });
    stand(r, 1, 0.5);
    const at = over(r, first(), -1, 0.5);
    place(r, at.x, at.y, at.z, 0);
    ticks(r, 0.8);
    assert.equal(r.body.slick, true);
    ticks(r, 0.2);
    assert.equal(r.body.slick, false);
  });
  test('says slip as the body starts to slide, once', () => {
    const r = start({ wet: (_platform, lx) => lx > 0 });
    assert.deepEqual(of(stand(r, -2.5), 'slip'), []);
    const a = over(r, first(), 0, 0);
    const b = over(r, first(), 1, 0);
    const want = { x: b.x - a.x, z: b.z - a.z, jump: false };
    const events: RunEvent[] = [];
    for (let i = 0; i < 240 && !r.body.slick; i++) events.push(...r.tick(want));
    assert.equal(r.body.slick, true);
    events.push(...ticks(r, 0.2, want));
    assert.equal(of(events, 'slip').length, 1);
  });
});

describe('what is heard', () => {
  test('jump is said once as the body leaves the ground by its own jump', () => {
    const r = start();
    assert.deepEqual(of(stand(r, 0), 'jump'), []);
    assert.equal(of(ticks(r, 0.3, { x: 0, z: 0, jump: true }), 'jump').length, 1);
  });
  test('step is said at the footfalls of a run, and not while standing', () => {
    const r = start();
    place(r, -6, 0, 9, null);
    ticks(r, 0.5);
    assert.deepEqual(of(ticks(r, 1), 'step'), []);
    assert.ok(of(ticks(r, 1.5, { x: 1, z: 0, jump: false }), 'step').length >= 2);
  });
});

describe('chairs', () => {
  test('none come where there are no chairs', () => {
    const r = start({ chairs: 0 });
    stand(r, 0);
    const events = ticks(r, 40);
    assert.deepEqual([...of(events, 'called'), ...of(events, 'thrown')], []);
    assert.equal(r.chair, null);
    assert.equal(r.called, false);
  });
  test('none are thrown while the body is under 2.5 up', () => {
    const w = made(2);
    const r = run({ tower: w, chairs: 3 });
    assert.deepEqual(of(ticks(r, 20), 'thrown'), []);
    stand(r, 0, 0, first(w));
    assert.deepEqual(of(ticks(r, 20), 'thrown'), []);
  });
  test('one is called, and thrown 0.9 seconds later, 5 seconds in at the soonest', () => {
    const r = start({ chairs: 1 });
    stand(r, 0);
    const called = until(r, 'called', 120);
    assert.equal(r.called, true);
    assert.equal(r.chair, null);
    const thrown = until(r, 'thrown', 2);
    assert.ok(Math.abs(thrown.at - called.at - 0.9) < 0.02, `${thrown.at - called.at} seconds after`);
    assert.ok(thrown.at >= 5 - STEP, `thrown at ${thrown.at}`);
    assert.notEqual(r.chair, null);
    assert.equal(r.called, false);
  });
  test('one that reaches a body that has not moved hits it, knocks it and shakes loose what it holds', () => {
    const r = start({ chairs: 1, items: [item()] });
    assert.equal(of(touch(r, 0), 'take').length, 1);
    until(r, 'thrown', 120);
    const { events } = until(r, 'hit', 5);
    assert.equal(r.hits, 1);
    assert.ok(r.body.stun > 0);
    assert.deepEqual(of(events, 'jump'), []);
    const after = [...events, ...ticks(r, 0.1)];
    assert.deepEqual(of(after, 'loose'), [{ is: 'loose', item: 0, why: 'hit' }]);
    assert.notEqual(r.body.on, 0);
  });
  test('one that misses lands by itself within five seconds, with a clang', () => {
    const r = start({ chairs: 1 });
    stand(r, 0);
    until(r, 'thrown', 120);
    const at = over(r, first(), 0, 0);
    place(r, -at.x, 0, -at.z);
    const events = ticks(r, 5);
    assert.equal(r.chair, null);
    assert.ok(of(events, 'clang').length > 0);
  });
  for (const [chairs, least, most] of [[1, 4, 8], [2, 3, 6], [3, 2, 4]] as const) {
    test(`with ${chairs}, each after the first is thrown ${least} to ${most} seconds after the last lands`, () => {
      const r = start({ chairs });
      stand(r, 0);
      const pin = () => {
        const at = over(r, first(), 0, 0);
        place(r, at.x, at.y, at.z, 0);
      };
      until(r, 'thrown', 120, pin);
      for (let turn = 0; turn < 6; turn++) {
        for (let i = 0; r.chair !== null; i++) {
          assert.ok(i < 5 / STEP + 1, 'it lands by itself');
          pin();
          r.tick(STILL);
        }
        const landed = r.t;
        const next = until(r, 'thrown', most + 2, pin).at - landed;
        assert.ok(next >= least - 0.05 && next <= most + 0.05, `turn ${turn}: ${next} seconds`);
      }
    });
  }
  for (const when of ['called', 'thrown'] as const) {
    test(`pause calls off a chair that is ${when === 'called' ? 'called' : 'in the air'}, and the next is called at least 3 seconds on, and does come`, () => {
      const r = start({ chairs: 3, items: [item(2)] });
      stand(r, 0);
      until(r, when, 120);
      const was = () => structuredClone({ body: r.body, t: r.t, clock: r.clock, falls: r.falls, hits: r.hits, won: r.won, items: r.items.map((i) => i.state) });
      const before = was();
      r.pause();
      assert.equal(r.chair, null);
      assert.equal(r.called, false);
      assert.deepEqual(was(), before);
      const paused = r.t;
      const next = until(r, 'called', 120);
      assert.ok(next.at - paused >= 3 - STEP, `called ${next.at - paused} seconds on`);
      assert.deepEqual(of(next.events, 'thrown'), []);
      until(r, 'thrown', 2);
    });
  }
});

describe('an ad', () => {
  const along = (r: Run): Want => {
    const a = over(r, first(), 0, 0);
    const b = over(r, first(), 1, 0);
    return { x: b.x - a.x, z: b.z - a.z, jump: false };
  };
  test('run into from the side slides along, and past its platform\'s edge it is off', () => {
    const r = start({ ads: [ad()] });
    stand(r, -2.4);
    const events = ticks(r, 5, along(r));
    const mine = events.filter((e) => e.is === 'shove' || e.is === 'off');
    assert.equal(mine[0]?.is, 'shove');
    assert.deepEqual(of(events, 'off'), [{ is: 'off', ad: 0 }]);
    assert.equal(r.ads[0]!.state, 'off');
    assert.deepEqual(of(r.close(0), 'shut'), []);
  });
  test('takes its place in ads with it as it slides, the body going no faster', () => {
    const r = start({ ads: [ad()] });
    stand(r, -2.4);
    const want = along(r);
    for (let i = 0; i < 240 && r.ads[0]!.lx === 0; i++) r.tick(want);
    const lx = () => { const q = pose(first(), r.t); return into(q, r.body.x, r.body.z)[0]; };
    const from = { ad: r.ads[0]!.lx, body: lx() };
    assert.ok(from.ad > 0, `the ad is at ${from.ad}`);
    ticks(r, 0.15, want);
    const to = { ad: r.ads[0]!.lx, body: lx() };
    assert.ok(to.ad > from.ad + 0.05, `the ad went from ${from.ad} to ${to.ad}`);
    assert.ok(to.body - from.body <= to.ad - from.ad + 0.05, `the body went ${to.body - from.body}, the ad ${to.ad - from.ad}`);
    assert.ok(Math.abs(r.ads[0]!.lz) < 0.05, `the ad is at lz ${r.ads[0]!.lz}`);
  });
  test('come down on where n leaves 1 over 3, opens no other', () => {
    const r = start({ ads: [ad(1)] });
    const at = over(r, first(), 0, 0);
    place(r, at.x, at.y + 2, at.z);
    const { events } = until(r, 'shut', 2);
    assert.deepEqual(of(events, 'shut'), [{ is: 'shut', ad: 0, opened: null }]);
    assert.equal(r.ads.length, 1);
  });
  test('come down on, shuts and bounces the body', () => {
    const r = start({ ads: [ad()] });
    const at = over(r, first(), 0, 0);
    place(r, at.x, at.y + 2, at.z);
    const { events } = until(r, 'shut', 2);
    assert.deepEqual(of(events, 'shut'), [{ is: 'shut', ad: 0, opened: null }]);
    assert.equal(r.ads[0]!.state, 'shut');
    r.tick(STILL);
    assert.ok(r.body.vy > 0, `going ${r.body.vy}`);
  });
  test('is shut by close, and not shut again', () => {
    const r = start({ ads: [ad()] });
    assert.deepEqual(of(r.close(0), 'shut'), [{ is: 'shut', ad: 0, opened: null }]);
    assert.equal(r.ads[0]!.state, 'shut');
    assert.deepEqual(of(r.close(0), 'shut'), []);
    assert.equal(r.ads.length, 1);
  });
  test('whose n leaves 1 over 3 opens another on its platform when closed, at most three in a climb', () => {
    const r = start({ ads: [ad(1, -2), ad(4, -1), ad(7, 1), ad(10, 2)] });
    const opened = [0, 1, 2, 3].map((i) => of(r.close(i), 'shut')[0]!.opened);
    assert.deepEqual(opened, [4, 5, 6, null]);
    assert.equal(r.ads.length, 7);
    for (const i of [4, 5, 6]) assert.deepEqual([r.ads[i]!.platform, r.ads[i]!.state], [0, 'up']);
    assert.deepEqual(of(r.close(0), 'shut'), []);
    assert.equal(r.ads.length, 7);
  });
  test('that is not up blocks nothing', () => {
    const path = (ads: AdSpot[]) => {
      const r = start({ ads });
      if (ads.length) r.close(0);
      stand(r, -2.4);
      const want = along(r);
      return Array.from({ length: 90 }, () => {
        const events = r.tick(want);
        assert.deepEqual([...of(events, 'shove'), ...of(events, 'shut')], []);
        return [r.body.x, r.body.y, r.body.z];
      });
    };
    assert.deepEqual(path([ad()]), path([]));
  });
});

describe('tape', () => {
  test('is peeled once, the first time the body stands on it', () => {
    const r = start({ tapes: [{ platform: 0, lx: 1.5, lz: 0, w: 1, d: 0.8 }] });
    assert.deepEqual(of(stand(r, -2), 'peel'), []);
    assert.deepEqual(of(stand(r, 1.5), 'peel'), [{ is: 'peel', tape: 0 }]);
    assert.deepEqual(of(ticks(r, 1), 'peel'), []);
    assert.deepEqual(of([...stand(r, -2), ...stand(r, 1.5)], 'peel'), []);
  });
});

describe('the star', () => {
  test('is touched on the column\'s top within 1.5 of its middle, once', () => {
    const r = start();
    place(r, 0.5, 31, 0);
    const events = ticks(r, 2);
    assert.equal(of(events, 'star').length, 1);
    assert.equal(r.won, true);
  });
  test('is not touched farther from the middle', () => {
    const r = start();
    place(r, 2, 31, 0);
    const events = ticks(r, 2);
    assert.equal(r.body.on, 'top');
    assert.deepEqual(of(events, 'star'), []);
    assert.equal(r.won, false);
  });
  test('once won, a tick gives no events and moves nothing', () => {
    const r = start();
    place(r, 0, 31, 0);
    until(r, 'star', 3);
    const was = () => [r.body.x, r.body.y, r.body.z, r.t, r.clock];
    const before = was();
    for (let i = 0; i < 240; i++) assert.deepEqual(r.tick({ x: 1, z: 0, jump: true }), []);
    assert.deepEqual(was(), before);
  });
});
