/** Acceptance (docs/plans/2027-01-01-deplatformer-plan.md, Task 3): the climb in 3D, with no drawing. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { AdSpot, Item } from './deal.ts';
import { MARK, run, type Chair, type Run, type RunEvent, type RunOptions, type Spot } from './run.ts';
import { STEP, into, knock, outOf, pose, topAt, tower, type Kind, type Platform, type Tower, type Want } from './tower.ts';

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
/** The way along a platform's own frame, x or z, as a want. */
function along(r: Run, lx: number, lz = 0, p: Platform = first()): Want {
  const from = over(r, p, 0, 0);
  const to = over(r, p, lx, lz);
  return { x: to.x - from.x, z: to.z - from.z, jump: false };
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
  /** Run off the end of a platform the body stands on, and wait until it is on the floor. */
  const off = (r: Run) => {
    const events = ticks(r, 1.2, along(r, 1));
    events.push(...ticks(r, 2));
    assert.equal(r.body.on, 'floor');
    return events;
  };
  /** A body on a platform at a height, holding a reaction. */
  const holding = (y: number) => {
    const w = made(y);
    const r = run({ tower: w, items: [item()] });
    assert.equal(of(touch(r, 0, first(w)), 'take').length, 1);
    return r;
  };
  test('of more than 5 is a fall and is counted, and shakes loose what is held', () => {
    const r = holding(8);
    const events = off(r);
    const fell = of(events, 'fall');
    assert.equal(fell.length, 1);
    assert.ok(Math.abs(fell[0]!.fell - 8) < 0.1, `fell ${fell[0]!.fell}`);
    assert.deepEqual(of(events, 'land'), []);
    assert.deepEqual(of(events, 'loose'), [{ is: 'loose', item: 0, why: 'fall' }]);
    assert.equal(r.falls, 1);
  });
  test('of less than 5 is a landing, and what is held stays held', () => {
    const r = holding(4.5);
    const events = off(r);
    const landed = of(events, 'land');
    assert.equal(landed.length, 1);
    assert.ok(Math.abs(landed[0]!.fell - 4.5) < 0.1, `fell ${landed[0]!.fell}`);
    assert.deepEqual(of(events, 'fall'), []);
    assert.equal(r.falls, 0);
    assert.equal(r.items[0]!.state, 'held');
  });
  test('is measured from where the body last stood: a jump off a platform at 4 is a landing, however far it came down', () => {
    const w = made(4);
    const r = run({ tower: w });
    stand(r, 1, 0, first(w));
    const events = ticks(r, 1.5, { ...along(r, 1), jump: true });
    events.push(...ticks(r, 2));
    assert.equal(r.body.on, 'floor');
    const landed = of(events, 'land');
    assert.equal(landed.length, 1);
    assert.ok(landed[0]!.fell > 6 && landed[0]!.fell < 6.5, `fell ${landed[0]!.fell}`);
    assert.deepEqual(of(events, 'fall'), []);
    assert.equal(r.falls, 0);
  });
  test('a jump straight up and down is a landing', () => {
    const r = start();
    stand(r, 0);
    const events = ticks(r, 2, { x: 0, z: 0, jump: true });
    assert.equal(r.body.on, 0);
    const landed = of(events, 'land');
    assert.equal(landed.length, 1);
    assert.ok(landed[0]!.fell >= 2.05 && landed[0]!.fell <= 2.45, `fell ${landed[0]!.fell}`);
  });
  test('a step down of under 0.5 says nothing', () => {
    const w = made(0.4);
    const r = run({ tower: w });
    stand(r, 0, 0, first(w));
    const events = off(r);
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
  test('says no slip to a body that stands still in it, until it moves', () => {
    const r = start({ wet: () => true });
    assert.deepEqual(of([...stand(r, 0), ...ticks(r, 2)], 'slip'), []);
    assert.equal(of(ticks(r, 1, along(r, 1)), 'slip').length, 1);
  });
});

describe('what is heard', () => {
  test('jump is said once as the body leaves the ground by its own jump', () => {
    const r = start();
    assert.deepEqual(of(stand(r, 0), 'jump'), []);
    assert.deepEqual(of(ticks(r, 0.3, { x: 0, z: 0, jump: true }), 'jump'), [{ is: 'jump', how: 'jump' }]);
  });
  test('jump says which jump it was', () => {
    const r = start();
    stand(r, 0);
    const events = ticks(r, 0.2, { x: 0, z: 0, jump: true });
    for (let i = 0; i < 480 && r.body.on === null; i++) events.push(...r.tick(STILL));
    events.push(...ticks(r, 0.05, { x: 0, z: 0, jump: true }));
    assert.deepEqual(of(events, 'jump').map((e) => e.how), ['jump', 'double']);
  });
  test('skid is said once as a run is turned about', () => {
    const r = start();
    place(r, -4, 0, 9, null);
    assert.deepEqual(of(ticks(r, 0.5, { x: 1, z: 0, jump: false }), 'skid'), []);
    assert.equal(of(ticks(r, 0.6, { x: -1, z: 0, jump: false }), 'skid').length, 1);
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
  /** A slab long enough to run on and to get out of a chair's way on. */
  const wide = (kind: Kind = 'slab', y = 3): Platform => ({ ...platform(0, kind, y), w: 16 });
  const inIt = (platforms: Platform[]): Tower => ({ seed: 1, platforms, top: 100 });
  /** A platform as a tower deals it: a roller and a turning block hold state the build chooses. */
  const fromATower = (kind: Kind): Platform => {
    for (let seed = 1; seed <= 40; seed++) {
      const found = tower(seed, 36).platforms.find((p) => p.kind === kind);
      if (found) return found;
    }
    return assert.fail(`no ${kind} in 40 towers`);
  };
  /** Hold the body on a point of a platform, as one that stands there. */
  const pin = (r: Run, p: Platform, lx = 0, lz = 0) => {
    const q = pose(p, r.t);
    const [x, z] = outOf(q, lx, lz);
    place(r, x, topAt(p, lx, lz, r.t) ?? q.y, z, p.id);
  };
  const thrown = (r: Run): Extract<Chair, { is: 'thrown' }> => {
    const chair = r.chair;
    if (chair?.is !== 'thrown') return assert.fail(`the chair is ${JSON.stringify(chair)}`);
    return chair;
  };
  /** A run with a body standing on a wide platform, up to the step at which a chair is thrown. */
  function atThrow(kind: Kind = 'slab', lx = 0, lz = 0) {
    const p = wide(kind);
    const r = run({ tower: inIt([p]), chairs: 1 });
    stand(r, lx, lz, p);
    until(r, 'thrown', 120);
    return { r, p, mark: thrown(r).mark };
  }
  /** Keep the body at a place off the mark (along, out from the column and in height) until the chair has landed. */
  function land(r: Run, p: Platform, off: number, up = 0, out = 0) {
    const [lx, lz] = into(pose(p, r.t), thrown(r).mark.x, thrown(r).mark.z);
    const events: RunEvent[] = [];
    for (let i = 0; i < 240 && r.chair !== null; i++) {
      const q = pose(p, r.t);
      const [x, z] = outOf(q, lx + off, lz + out);
      place(r, x, q.y + up, z, up === 0 && out === 0 ? p.id : null);
      events.push(...r.tick(STILL));
    }
    assert.equal(r.chair, null, 'it lands by itself');
    assert.equal(of(events, 'clang').length, 1);
    return events;
  }

  test('none come where there are no chairs', () => {
    const r = start({ chairs: 0 });
    stand(r, 0);
    const events = ticks(r, 40);
    assert.deepEqual([...of(events, 'called'), ...of(events, 'thrown'), ...of(events, 'clang')], []);
    assert.equal(r.chair, null);
  });
  test('none are called while the body is under 2.5 up', () => {
    const w = made(2.4);
    const r = run({ tower: w, chairs: 3 });
    assert.deepEqual(of(ticks(r, 20), 'called'), []);
    stand(r, 0, 0, first(w));
    assert.deepEqual(of(ticks(r, 20), 'called'), []);
    assert.equal(r.chair, null);
  });
  test('one is called to a body that stands 2.5 up', () => {
    const w = made(2.5);
    const r = run({ tower: w, chairs: 3 });
    stand(r, 0, 0, first(w));
    until(r, 'called', 120);
  });
  for (const kind of ['roll', 'tick'] as const) {
    test(`none are called while the body is on a platform of kind ${kind}`, () => {
      const p: Platform = { ...fromATower(kind), id: 0 };
      const r = run({ tower: inIt([p]), chairs: 3 });
      for (let i = 0; i < 30 / STEP; i++) {
        pin(r, p);
        assert.deepEqual(of(r.tick(STILL), 'called'), [], `at ${r.t}`);
      }
      assert.equal(r.chair, null);
    });
  }
  test('one whose time came while the body stood on nothing high is called as soon as it does', () => {
    const r = start({ chairs: 1 });
    assert.deepEqual(of(ticks(r, 30), 'called'), []);
    assert.equal(of(stand(r, 0), 'called').length, 1);
  });
  test('the first is raised 5 seconds in to a body standing then, and thrown 0.2 seconds later', () => {
    const r = start({ chairs: 1 });
    stand(r, 0);
    const called = until(r, 'called', 120);
    assert.ok(Math.abs(called.at - 5) < 0.02, `called at ${called.at}`);
    assert.deepEqual(r.chair, { is: 'raised' });
    const next = until(r, 'thrown', 2);
    assert.ok(Math.abs(next.at - called.at - 0.2) < 0.02, `${next.at - called.at} seconds after`);
    const chair = thrown(r);
    assert.equal(chair.on, 0);
    assert.ok(chair.through >= 0 && chair.through < 0.05, `it has come ${chair.through}`);
  });
  test('lands 0.8 seconds after the throw, having come from 0 to 1 of the way', () => {
    const { r, p } = atThrow();
    const from = r.t;
    let came = thrown(r).through;
    const events: RunEvent[] = [];
    for (let i = 0; i < 240 && r.chair !== null; i++) {
      pin(r, p, 4);
      events.push(...r.tick(STILL));
      if (r.chair === null) break;
      const now = thrown(r).through;
      assert.ok(now > came && now <= 1, `from ${came} to ${now}`);
      came = now;
    }
    assert.ok(came > 0.95, `it had come ${came} on the step before it landed`);
    assert.ok(Math.abs(r.t - from - 0.8) < 0.02, `it landed ${r.t - from} seconds after`);
    assert.equal(of(events, 'clang').length, 1);
    assert.deepEqual(of(events, 'hit'), []);
  });
  test('its mark for a body that stands still on a slab is where it stands', () => {
    const { r, p, mark } = atThrow('slab', 2);
    assert.ok(Math.hypot(mark.x - r.body.x, mark.z - r.body.z) < 0.05, JSON.stringify([mark, r.body.x, r.body.z]));
    assert.ok(Math.abs(mark.y - p.y) < 0.01, `it is at ${mark.y}`);
  });
  /** Stand, and run from the call until the throw. Gives the mark, the body and its speed, in the platform's frame. */
  function running(lx: number, wx: number, wz: number) {
    const p = wide();
    const r = run({ tower: inIt([p]), chairs: 1 });
    stand(r, lx, 0, p);
    until(r, 'called', 120);
    const want = along(r, wx, wz, p);
    for (let i = 0; i < 60 && r.chair?.is !== 'thrown'; i++) r.tick(want);
    const q = pose(p, r.t);
    const mark = thrown(r).mark;
    return { mark: into(q, mark.x, mark.z), body: into(q, r.body.x, r.body.z), speed: into(q, q.x + r.body.vx, q.z + r.body.vz) };
  }
  test('its mark for a body that runs is where it would be in 0.5 seconds', () => {
    const { mark, body, speed } = running(-3, 1, 0);
    assert.ok(speed[0] > 1, `it is running at ${speed[0]}`);
    assert.ok(Math.abs(mark[0] - body[0] - 0.5 * speed[0]) < 0.15 && Math.abs(mark[1] - body[1]) < 0.1, `the mark is at ${mark}, the body at ${body}, going ${speed}`);
  });
  test('its mark is kept 0.3 inside the platform\'s edges', () => {
    const { mark } = running(0, 0, 1);
    assert.ok(Math.abs(mark[1] - 1.2) < 0.03, `the mark is at lz ${mark[1]}, on a platform 3 deep`);
  });
  for (const kind of ['lift', 'slide'] as const) {
    test(`its mark on a platform of kind ${kind} goes where the platform goes, and hits one who rides there`, () => {
      const { r, p, mark } = atThrow(kind, 2);
      const where = (m: Spot) => into(pose(p, r.t), m.x, m.z);
      const at = where(mark);
      const stands = into(pose(p, r.t), r.body.x, r.body.z);
      assert.ok(Math.hypot(at[0] - stands[0], at[1] - stands[1]) < 0.05, `the mark is at ${at}, the body at ${stands}`);
      const events: RunEvent[] = [];
      for (let i = 0; i < 240 && r.chair !== null; i++) {
        const m = thrown(r).mark;
        assert.ok(Math.hypot(where(m)[0] - at[0], where(m)[1] - at[1]) < 0.02, `step ${i}: from ${at} to ${where(m)}`);
        assert.ok(Math.abs(m.y - pose(p, r.t).y) < 0.03, `step ${i}: the mark is at ${m.y}, the top at ${pose(p, r.t).y}`);
        events.push(...r.tick(STILL));
      }
      assert.equal(of(events, 'hit').length, 1);
    });
  }
  test('its mark for a body that stands on a belt is where it stands, without what the belt carries it', () => {
    const p = wide('belt');
    const r = run({ tower: inIt([p]), chairs: 1 });
    ticks(r, 6);
    stand(r, 0, 0, p);
    until(r, 'thrown', 1);
    const q = pose(p, r.t);
    const mark = into(q, thrown(r).mark.x, thrown(r).mark.z);
    const body = into(q, r.body.x, r.body.z);
    assert.ok(Math.hypot(mark[0] - body[0], mark[1] - body[1]) < 0.1, `the mark is at ${mark}, the body at ${body}`);
  });
  test('one that reaches a body that has not moved hits it, knocks it and shakes loose what it holds', () => {
    const r = start({ chairs: 1, items: [item()] });
    assert.equal(of(touch(r, 0), 'take').length, 1);
    until(r, 'thrown', 120);
    const { events } = until(r, 'hit', 2);
    assert.equal(r.hits, 1);
    assert.equal(r.chair, null);
    assert.ok(r.body.stun > 0);
    assert.deepEqual(of(events, 'jump'), []);
    assert.equal(of(events, 'clang').length, 1);
    const after = [...events, ...ticks(r, 0.1)];
    assert.deepEqual(of(after, 'loose'), [{ is: 'loose', item: 0, why: 'hit' }]);
    assert.notEqual(r.body.on, 0);
  });
  for (const [off, up, hit, how] of [
    [MARK - 0.1, 0, true, 'just inside the mark'], [MARK + 0.1, 0, false, 'just outside the mark'],
    [0, 1, true, 'in the air 1 above it'], [0, 1.35, false, 'in the air 1.35 above it'],
  ] as const) {
    test(`a body ${how} as it lands is ${hit ? '' : 'not '}hit`, () => {
      const { r, p } = atThrow();
      const events = land(r, p, off, up);
      assert.equal(of(events, 'hit').length, hit ? 1 : 0);
      assert.equal(r.hits, hit ? 1 : 0);
    });
  }
  for (const [down, hit] of [[1, true], [1.35, false]] as const) {
    test(`a body ${down} below the mark as it lands is ${hit ? '' : 'not '}hit`, () => {
      /* The mark is 0.3 inside the platform's edge, and the body is held just clear of that edge, so nothing pushes it. */
      const { r, p } = atThrow('slab', 0, 1.2);
      assert.equal(of(land(r, p, 0, -down, 0.8), 'hit').length, hit ? 1 : 0);
    });
  }
  test('a body that jumps out of its way is not hit', () => {
    const { r } = atThrow();
    const events = ticks(r, 0.4);
    events.push(...ticks(r, 0.5, { x: 0, z: 0, jump: true }));
    assert.equal(of(events, 'clang').length, 1);
    assert.deepEqual(of(events, 'hit'), []);
  });
  test('a body still knocked from before is not hit', () => {
    const { r, p, mark } = atThrow();
    const events = ticks(r, 0.75);
    knock(r.body, 1, 0);
    for (let i = 0; i < 30 && r.chair !== null; i++) {
      assert.ok(r.body.stun > 0, 'it is still knocked');
      place(r, mark.x, p.y, mark.z, null);
      events.push(...r.tick(STILL));
    }
    assert.equal(of(events, 'clang').length, 1);
    assert.deepEqual(of(events, 'hit'), []);
    assert.equal(r.hits, 0);
  });
  test('one whose throw finds the body in the air waits, and is thrown as soon as it stands', () => {
    const r = start({ chairs: 1 });
    stand(r, 0);
    until(r, 'called', 120);
    const at = over(r, first(), 0, 0);
    for (let i = 0; i < 60; i++) {
      place(r, at.x, at.y + 2, at.z, null);
      assert.deepEqual(of(r.tick(STILL), 'thrown'), []);
    }
    assert.deepEqual(r.chair, { is: 'raised' });
    assert.equal(of(stand(r, 0), 'thrown').length, 1);
  });
  for (const kind of ['roll', 'tick'] as const) {
    test(`is not thrown at a body on a platform of kind ${kind}, and is once it stands on one that stays level`, () => {
      const level = platform(0, 'slab', 3);
      const other: Platform = { ...fromATower(kind), id: 1, a: Math.PI, y: 3 };
      const r = run({ tower: inIt([level, other]), chairs: 1 });
      stand(r, 0, 0, level);
      until(r, 'called', 120);
      for (let i = 0; i < 60; i++) {
        pin(r, other);
        assert.deepEqual(of(r.tick(STILL), 'thrown'), []);
      }
      assert.deepEqual(r.chair, { is: 'raised' });
      assert.equal(of(stand(r, 0, 0, level), 'thrown').length, 1);
    });
  }
  test('one not thrown 1.2 seconds after the call is put away, saying nothing, and the next is called as after a landing', () => {
    const r = start({ chairs: 3 });
    stand(r, 0);
    const called = until(r, 'called', 120).at;
    const at = over(r, first(), 0, 0);
    const events: RunEvent[] = [];
    const aloft = (to: number) => {
      while (r.t < to) {
        place(r, at.x, at.y + 2, at.z, null);
        events.push(...r.tick(STILL));
      }
    };
    aloft(called + 1.15);
    assert.deepEqual(r.chair, { is: 'raised' });
    aloft(called + 1.25);
    assert.equal(r.chair, null);
    assert.deepEqual([...of(events, 'thrown'), ...of(events, 'clang'), ...of(events, 'hit'), ...of(events, 'called')], []);
    stand(r, 0);
    const next = until(r, 'called', 10).at - (called + 1.2);
    assert.ok(next >= 3 - 0.05 && next <= 6 + 0.05, `${next} seconds after it was put away`);
  });
  for (const [chairs, least, most] of [[1, 5, 10], [2, 4, 8], [3, 3, 6]] as const) {
    test(`with ${chairs}, each after the first is called ${least} to ${most} seconds after the last lands`, () => {
      const p = wide();
      const r = run({ tower: inIt([p]), chairs });
      stand(r, -2, 0, p);
      const landings: number[] = [];
      const waits: number[] = [];
      for (let i = 0; i < 120 / STEP && waits.length < 5; i++) {
        pin(r, p, r.chair?.is === 'thrown' ? 2 : -2);
        const events = r.tick(STILL);
        if (of(events, 'called').length && landings.length) waits.push(r.t - landings.at(-1)!);
        if (of(events, 'clang').length) landings.push(r.t);
      }
      assert.equal(waits.length, 5);
      for (const [turn, waited] of waits.entries()) assert.ok(waited >= least - 0.05 && waited <= most + 0.05, `turn ${turn}: ${waited} seconds`);
      assert.equal(r.hits, 0);
    });
  }
  for (const when of ['called', 'thrown'] as const) {
    test(`pause calls off a chair that is ${when === 'called' ? 'raised' : 'in the air'}, and the next is called at least 3 seconds on, and does come`, () => {
      const r = start({ chairs: 3, items: [item(2)] });
      stand(r, 0);
      until(r, when, 120);
      const was = () => structuredClone({ body: r.body, t: r.t, clock: r.clock, falls: r.falls, hits: r.hits, won: r.won, items: r.items.map((i) => i.state) });
      const before = was();
      r.pause();
      assert.equal(r.chair, null);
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
  test('run into from the side slides along, and past its platform\'s edge it is off', () => {
    const r = start({ ads: [ad()] });
    stand(r, -2.4);
    const events = ticks(r, 5, along(r, 1));
    const mine = events.filter((e) => e.is === 'shove' || e.is === 'off');
    assert.equal(mine[0]?.is, 'shove');
    assert.deepEqual(of(events, 'off'), [{ is: 'off', ad: 0 }]);
    assert.equal(r.ads[0]!.state, 'off');
    assert.deepEqual(of(r.close(0), 'shut'), []);
  });
  test('takes its place in ads with it as it slides, the body going no faster', () => {
    const r = start({ ads: [ad()] });
    stand(r, -2.4);
    const want = along(r, 1);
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
      const want = along(r, 1);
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
  /* The column's top is at 30, and the star hangs at 31.5. */
  test('is touched in the air by a body whose middle is within 1.3 of it', () => {
    const r = start();
    place(r, 1.2, 30.75, 0);
    assert.equal(of(r.tick(STILL), 'star').length, 1);
    assert.notEqual(r.body.on, 'top');
    assert.equal(r.won, true);
  });
  test('is not touched in the air from farther than 1.3', () => {
    const r = start();
    for (let i = 0; i < 60; i++) {
      place(r, 1.4, 30.75, 0);
      assert.deepEqual(of(r.tick(STILL), 'star'), []);
    }
    assert.equal(r.won, false);
  });
  test('is touched by a body that stands on the top within 1.5 of the middle, though its middle is farther than 1.3 from it', () => {
    const r = start();
    place(r, 1.45, 30, 0, null);
    assert.equal(of(ticks(r, 0.5), 'star').length, 1);
    assert.equal(r.won, true);
  });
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
