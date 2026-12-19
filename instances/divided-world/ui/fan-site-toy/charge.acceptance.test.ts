/**
 * Acceptance: the banner toy's mushroom, charged by a hold and turned in the air (docs/plans/2026-12-19-mushroom-charge-plan.md, Task 1),
 * seen only through body.ts, world.ts and numbers.ts. A case marked `[holds]` guards what already works and passes before the build.
 *
 * Time is stepped as the world steps it: one STEP at a time (`step(b, l, STEP)`), so N steps are N * 1000 / 120 ms. A hold of 238 steps
 * (1983 ms) is short of CHARGE_MS and one of 241 (2008 ms) is past it; the exact 240th step is left out, since a sum of 240 float steps
 * may land a hair either side of 2000.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { cancel, charged, grab, letGo, press, rise, start, step, type Body } from './body.ts';
import { BODY_H, CHARGE_MS, CHARGE_SQUASH, GRAVITY, JUMP, LAUNCH, SQUASH_DEPTH, SQUASH_MS, STEP, SUPER_JUMP, WALK } from './numbers.ts';
import * as world from './world.ts';
import type { Mushroom, Room, World } from './world.ts';

/** Steps short of the charge, and steps past it. */
/** A body or world field-by-field: every key of `want` is what `got` has. */
function like(got: object, want: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(want)) assert.equal((got as Record<string, unknown>)[k], v, `.${k} of ${JSON.stringify(got)}`);
}

/** The level and its tiles, as body.ts takes them (level.ts is outside this task's boundary). */
type Level = Parameters<typeof start>[0];
type Tile = Level['tiles'][number][number];

const SHORT = 238;
const LONG = 241;

/** A 40-column level of flat ground, the mushroom starting at `x` (which side of the middle it faces from). */
function flat(x = 10): Level & { tiles: Tile[][] } {
  const tiles: Tile[][] = Array.from({ length: 4 }, (_, r) => Array<Tile>(40).fill(r === 0 ? 'ground' : 'empty'));
  return { cols: 40, offset: 0, tiles, start: { x } };
}
/** The same with a pit in the ground from column 15 on for ten columns. */
function pitted(): Level & { tiles: Tile[][] } {
  const l = flat();
  for (let c = 15; c < 25; c++) l.tiles[0]![c] = 'empty';
  return l;
}
const room = (level: Level, clear: world.Rect[] = []): Room => ({ level, height: 120, clear, random: () => 0 });

/** `n` steps of the body, one STEP at a time. */
function steps(b: Body, l: Level, n: number): Body {
  let body = b;
  for (let i = 0; i < n; i++) body = step(body, l, STEP).body;
  return body;
}
/** Steps until `done`, at most 1000 of them. */
function until(b: Body, l: Level, done: (b: Body) => boolean): Body {
  let body = b;
  for (let i = 0; i < 1000 && !done(body); i++) body = step(body, l, STEP).body;
  return body;
}
const landed = (b: Body) => b.mode === 'standing' || b.mode === 'walking';
/** A body held for `n` steps. */
const held = (b: Body, l: Level, n: number) => steps(grab(b), l, n);
/** A walker (pressed once from standing: speed 3, to the right from `flat()`'s start, to the left from `flat(30)`'s). */
const walker = (l: Level) => press(start(l), l);
/** The body in the air at speed `vx`: a walker's jump, a few steps up. */
const airborne = (l: Level) => steps(press(walker(l), l), l, 10);

/** The world's own ways in: a world of mushrooms, as `begin` makes the first. */
function worldOf(l: Level, bodies: Body[]): World {
  const mushrooms: Mushroom[] = bodies.map((body, id) => ({ id, body, origin: null }));
  return { ...world.begin(l), mushrooms, next: bodies.length };
}
const bodyOf = (w: World, id: number): Body => w.mushrooms.find((m) => m.id === id)!.body;
/** The world stepped `n` times by one STEP, with every event of every call. */
function run(w: World, r: Room, n: number): { world: World; charged: number[][]; bounced: number[] } {
  const out = { world: w, charged: [] as number[][], bounced: [] as number[] };
  for (let i = 0; i < n; i++) {
    const s = world.step(out.world, r, STEP);
    out.world = s.world;
    out.charged.push(s.events.charged);
    out.bounced.push(...s.events.bounced);
  }
  return out;
}
const stand = (x: number, y = 1, extra: Partial<Body> = {}): Body => ({ x, y, vx: 0, vy: 0, mode: 'standing', goneMs: 0, acc: 0, ...extra });

describe('the numbers', () => {
  test('[holds] the charge lasts 2000 ms, the charged jump is a jump times root two (apex 5 tiles, twice a plain jump\'s), the squash is 0.15', () => {
    assert.equal(CHARGE_MS, 2000);
    assert.equal(SUPER_JUMP, JUMP * Math.SQRT2);
    assert.ok(Math.abs((SUPER_JUMP ** 2 / (2 * GRAVITY)) - (5)) < 0.5 * 10 ** -1);
    assert.ok(Math.abs((JUMP ** 2 / (2 * GRAVITY)) - (2.5)) < 0.5 * 10 ** -1);
    assert.equal(CHARGE_SQUASH, 0.15);
  });
});

describe('charged(b)', () => {
  test('[holds] is false for every body that is not held, and for a held one with no clock or a clock short of CHARGE_MS', () => {
    const l = flat();
    const s = start(l);
    assert.equal(charged(s), false);
    assert.equal(charged(walker(l)), false);
    assert.equal(charged(airborne(l)), false);
    assert.equal(charged({ ...s, mode: 'falling', heldMs: 5000 }), false);
    assert.equal(charged({ ...s, mode: 'standing', heldMs: 5000 }), false);
    assert.equal(charged(grab(s)), false);
    assert.equal(charged({ ...grab(s), heldMs: CHARGE_MS - 1 }), false);
  });
  test('is true for a held body whose heldMs has reached CHARGE_MS', () => {
    const g = grab(start(flat()));
    assert.equal(g.mode, 'held');
    assert.equal(charged({ ...g, heldMs: CHARGE_MS }), true);
    assert.equal(charged({ ...g, heldMs: CHARGE_MS + 500 }), true);
  });
});

describe('grab(b)', () => {
  test('[holds] a standing or walking body is held, its speed remembered and its own speed 0', () => {
    const l = flat();
    const a = grab(start(l));
    like(a, { mode: 'held', vx: 0, resumeVx: 0 });
    const b = grab(walker(l));
    like(b, { mode: 'held', vx: 0, resumeVx: WALK });
  });
  test('starts the clock at 0 ms', () => {
    const l = flat();
    assert.equal(grab(start(l)).heldMs, 0);
    assert.equal(grab(walker(l)).heldMs, 0);
  });
  test('[holds] any other body is the same object', () => {
    const l = flat();
    for (const b of [airborne(l), { ...start(l), mode: 'gone' as const }, rise({ col: 5, row: 2 }, WALK), grab(start(l))]) {
      assert.equal(grab(b), b);
    }
  });
});

describe('step(b, l, dt) on a held body', () => {
  test('[holds] it stays where it is: x, y, vx, vy and mode unchanged', () => {
    const l = flat();
    const g = grab(walker(l));
    const later = steps(g, l, 60);
    like(later, { x: g.x, y: g.y, vx: g.vx, vy: g.vy, mode: 'held' });
  });
  test('its heldMs grows by dt * 1000, to within one STEP', () => {
    const l = flat();
    const later = steps(grab(start(l)), l, 60);
    assert.ok((Math.abs((later.heldMs ?? 0) - 500)) <= (STEP * 1000));
    const frames = grab(start(l));
    let b = frames;
    for (let i = 0; i < 30; i++) b = step(b, l, 1 / 60).body;
    assert.ok((Math.abs((b.heldMs ?? 0) - 500)) <= (STEP * 1000));
  });
  test('it is not charged at 1990 ms of steps and is at 2000 ms', () => {
    const l = flat();
    assert.equal(charged(held(start(l), l, SHORT)), false);
    assert.equal(charged(held(start(l), l, LONG)), true);
    assert.equal(charged(held(walker(l), l, SHORT)), false);
    assert.equal(charged(held(walker(l), l, LONG)), true);
    let b = grab(start(l));
    for (let i = 0; i < 125; i++) b = step(b, l, 1 / 60).body;
    assert.equal(charged(b), true, '125 frames of 1/60 s');
  });
  test('it stays charged, held, as long as the steps go on', () => {
    const l = flat();
    const b = held(start(l), l, LONG + 300);
    assert.equal(b.mode, 'held');
    assert.equal(charged(b), true);
  });
});

describe('letGo(b, l, tap)', () => {
  test('[holds] held, not charged, resumeVx 0, no tap: standing, vx 0', () => {
    const l = flat();
    const r = letGo(grab(start(l)), l, false);
    like(r, { mode: 'standing', vx: 0 });
  });
  test('[holds] held, not charged, resumeVx 3, no tap: walking at 3', () => {
    const l = flat();
    const r = letGo(grab(walker(l)), l, false);
    like(r, { mode: 'walking', vx: WALK });
  });
  test('[holds] held, not charged, resumeVx 0, tap: walking, a press, at plus or minus WALK', () => {
    const l = flat();
    const r = letGo(held(start(l), l, 20), l, true);
    assert.equal(r.mode, 'walking');
    assert.equal(Math.abs(r.vx), WALK);
  });
  test('[holds] held, not charged, resumeVx 3, tap: jumping at JUMP, vx 3', () => {
    const l = flat();
    const r = letGo(held(walker(l), l, 20), l, true);
    like(r, { mode: 'jumping', vy: JUMP, vx: WALK });
  });
  test('[holds] its result is never held, and never charged (not charged held, tap or none)', () => {
    const l = flat();
    for (const tap of [false, true]) {
      for (const b of [grab(start(l)), grab(walker(l))]) {
        const r = letGo(b, l, tap);
        assert.notEqual(r.mode, 'held');
        assert.equal(charged(r), false);
      }
    }
  });
  test('held, charged, resumeVx 3: jumping at SUPER_JUMP with vx 3, tap or not', () => {
    const l = flat();
    const c = held(walker(l), l, LONG);
    assert.equal(charged(c), true);
    for (const tap of [false, true]) {
      const r = letGo(c, l, tap);
      like(r, { mode: 'jumping', vy: SUPER_JUMP, vx: WALK });
      assert.equal(charged(r), false);
    }
  });
  test('held, charged, resumeVx 0: jumping at SUPER_JUMP with vx 0, tap or not', () => {
    const l = flat();
    const c = held(start(l), l, LONG);
    assert.equal(charged(c), true);
    for (const tap of [false, true]) {
      const r = letGo(c, l, tap);
      like(r, { mode: 'jumping', vy: SUPER_JUMP, vx: 0 });
      assert.equal(charged(r), false);
    }
  });
  test('[holds] a body that is not held is the same object, tap or not', () => {
    const l = flat();
    for (const b of [start(l), walker(l), airborne(l)]) {
      assert.equal(letGo(b, l, false), b);
      assert.equal(letGo(b, l, true), b);
    }
  });
});

describe('the charged jump', () => {
  /** The highest foot height over the ground's top (y - 1) in a jump from `b`, stepped until it lands. */
  function apex(b: Body, l: Level): number {
    let top = 0;
    let body = b;
    for (let i = 0; i < 1000; i++) {
      body = step(body, l, STEP).body;
      top = Math.max(top, body.y - 1);
      if (landed(body)) break;
    }
    return top;
  }
  test('[holds] a plain jump on flat ground reaches about 2.5 tiles', () => {
    const l = flat();
    assert.ok((Math.abs(apex(press(walker(l), l), l) - JUMP ** 2 / (2 * GRAVITY))) < (0.1));
  });
  test('a charged jump on flat ground reaches SUPER_JUMP squared over twice GRAVITY, about 5 tiles, twice a plain jump\'s', () => {
    const l = flat();
    const top = apex(letGo(held(start(l), l, LONG), l, false), l);
    assert.ok((Math.abs(top - SUPER_JUMP ** 2 / (2 * GRAVITY))) < (0.1));
    assert.ok((Math.abs(top - 5)) < (0.15));
    const walking = apex(letGo(held(walker(l), l, LONG), l, false), l);
    assert.ok((Math.abs(walking - SUPER_JUMP ** 2 / (2 * GRAVITY))) < (0.1));
    assert.ok((top / apex(press(walker(l), l), l)) > (1.9));
  });
  test('a stander\'s charged jump lands back standing at the x it left', () => {
    const l = flat();
    const from = start(l);
    const jumping = letGo(held(from, l, LONG), l, false);
    assert.equal(jumping.mode, 'jumping');
    const down = until(jumping, l, landed);
    assert.equal(down.mode, 'standing');
    assert.ok(Math.abs((down.x) - (from.x)) < 0.5 * 10 ** -6);
    assert.equal(down.y, 1);
  });
  test('a walker\'s charged jump lands walking with the same vx', () => {
    const l = flat();
    const from = walker(l);
    const jumping = letGo(held(from, l, LONG), l, false);
    like(jumping, { mode: 'jumping', vx: WALK });
    const down = until(jumping, l, landed);
    assert.equal(down.mode, 'walking');
    assert.equal(down.vx, WALK);
    assert.ok((down.x) > (from.x + 3));
  });
});

describe('cancel(b)', () => {
  test('a held body, not charged, goes back: standing at vx 0 where it was a stander, walking at its speed where it was a walker', () => {
    const l = flat();
    like(cancel(held(start(l), l, 30)), { mode: 'standing', vx: 0 });
    like(cancel(held(walker(l), l, 30)), { mode: 'walking', vx: WALK });
  });
  test('a held body, charged, goes back the same way and never jumps; charged is false for the result', () => {
    const l = flat();
    const stander = held(start(l), l, LONG);
    assert.equal(charged(stander), true);
    const a = cancel(stander);
    like(a, { mode: 'standing', vx: 0 });
    assert.equal(charged(a), false);
    const walking = held(walker(l), l, LONG);
    assert.equal(charged(walking), true);
    const b = cancel(walking);
    like(b, { mode: 'walking', vx: WALK });
    assert.equal(charged(b), false);
  });
  test('[holds] any other body is the same object', () => {
    const l = flat();
    for (const b of [start(l), walker(l), airborne(l), { ...start(l), mode: 'gone' as const }, rise({ col: 5, row: 2 }, WALK)]) {
      assert.equal(cancel(b), b);
    }
  });
});

describe('press(b, l) in the air: the turn', () => {
  test('[holds] a standing body walks and a walking one jumps at JUMP, as before', () => {
    const l = flat();
    like(press(start(l), l), { mode: 'walking', vx: WALK });
    like(press(walker(l), l), { mode: 'jumping', vy: JUMP, vx: WALK });
  });
  test('a jumping body at vx 3, not turned, takes vx -3 and `turned`, its mode, y and vy kept', () => {
    const l = flat();
    const b = airborne(l);
    like(b, { mode: 'jumping', vx: WALK });
    const r = press(b, l);
    like(r, { mode: 'jumping', y: b.y, vy: b.vy, x: b.x, vx: -WALK, turned: true });
  });
  test('a falling body takes the turn the same way, at either speed', () => {
    const l = flat();
    const right: Body = { ...stand(10, 5), mode: 'falling', vx: WALK, vy: -2 };
    like(press(right, l), { mode: 'falling', y: 5, vy: -2, vx: -WALK, turned: true });
    const left: Body = { ...right, vx: -WALK };
    like(press(left, l), { mode: 'falling', y: 5, vy: -2, vx: WALK, turned: true });
  });
  test('a jumping body at vx -3 turns to 3', () => {
    const l = flat(30);
    const b = airborne(l);
    like(b, { mode: 'jumping', vx: -WALK });
    like(press(b, l), { vx: WALK, turned: true });
  });
  test('[holds] a turned body, one in the air with vx 0, and a rising, perched, held or gone one are the same object', () => {
    const l = flat();
    const turned: Body = { ...airborne(l), vx: -WALK, turned: true };
    assert.equal(press(turned, l), turned);
    const still: Body = { ...airborne(l), vx: 0 };
    assert.equal(press(still, l), still);
    const fallingStill: Body = { ...stand(10, 5), mode: 'falling', vy: -1 };
    assert.equal(press(fallingStill, l), fallingStill);
    for (const b of [rise({ col: 5, row: 2 }, WALK), { ...stand(10, 3), mode: 'perched' as const }, grab(start(l)), { ...start(l), mode: 'gone' as const }]) {
      assert.equal(press(b, l), b);
    }
  });
  test('it turns once in a jump: a second press leaves it going the way it turned', () => {
    const l = flat();
    const once = press(airborne(l), l);
    const twice = press(once, l);
    assert.equal(twice, once);
    assert.equal(twice.vx, -WALK);
  });
  test('a body walked off a ledge is falling, and takes one turn', () => {
    const l = pitted();
    const off = until(walker(l), l, (b) => b.mode === 'falling');
    assert.equal(off.mode, 'falling');
    const r = press(off, l);
    like(r, { mode: 'falling', vx: -WALK, turned: true, y: off.y, vy: off.vy });
    assert.equal(press(r, l), r);
  });
  test('a turned body that lands has no `turned`, and the turn comes back on the next jump', () => {
    const l = flat();
    const turned = press(airborne(l), l);
    assert.equal(turned.turned, true);
    const down = until(turned, l, landed);
    like(down, { mode: 'walking', vx: -WALK });
    assert.equal(down.turned, undefined);
    const again = steps(press(down, l), l, 10);
    like(again, { mode: 'jumping', vx: -WALK });
    like(press(again, l), { vx: WALK, turned: true });
  });
  test('a turned body that lands and then walks off a ledge takes a turn again in the fall', () => {
    const l = pitted();
    const jumping = steps(press(walker(l), l), l, 10);
    const turned = press(jumping, l);
    assert.equal(turned.turned, true);
    /* It heads left, lands, walks left to the wall, and turns back; let it land first, then see it walk (unturned) to the pit's edge and over. */
    const down = until(turned, l, landed);
    assert.equal(down.turned, undefined);
    const off = until({ ...down, x: 12, vx: WALK }, l, (b) => b.mode === 'falling');
    assert.equal(off.mode, 'falling');
    like(press(off, l), { vx: -WALK, turned: true });
  });
});

describe('world.cancel(w, id)', () => {
  test('a held mushroom resumes as body.ts\'s cancel makes it, charged or not; the others are left', () => {
    const l = flat();
    const w0 = worldOf(l, [start(l), stand(5)]);
    const w1 = world.grab(w0, 0);
    const a = world.cancel(w1, 0);
    like(bodyOf(a, 0), { mode: 'standing', vx: 0 });
    assert.equal(bodyOf(a, 1), bodyOf(w0, 1));
    const strong = run(world.grab(worldOf(l, [walker(l)]), 0), room(l), LONG).world;
    assert.equal(charged(bodyOf(strong, 0)), true);
    like(bodyOf(world.cancel(strong, 0), 0), { mode: 'walking', vx: WALK });
  });
  test('[holds] it is the same world where it changes nothing or there is no such mushroom', () => {
    const l = flat();
    const w = worldOf(l, [start(l), stand(5)]);
    assert.equal(world.cancel(w, 0), w);
    assert.equal(world.cancel(w, 9), w);
  });
});

describe('world.step(...).events.charged', () => {
  test('the id is listed on the step its hold becomes charged, once, and not before', () => {
    const l = flat();
    const r = room(l);
    const out = run(world.grab(worldOf(l, [start(l)]), 0), r, 400);
    const at = out.charged.findIndex((ids) => ids.length > 0);
    assert.ok((at) >= (0), 'a charged event');
    assert.deepEqual(out.charged[at], [0]);
    assert.equal((out.charged.filter((ids) => ids.length > 0)).length, 1);
    assert.ok((at + 1) > (SHORT - 2));
    assert.ok((at + 1) < (LONG + 2));
    assert.equal(charged(bodyOf(out.world, 0)), true);
  });
  test('[holds] an empty list on every step where nothing is held', () => {
    const l = flat();
    const out = run(worldOf(l, [walker(l), stand(3)]), room(l), 100);
    assert.deepEqual(out.charged.flat(), []);
  });
  test('letting go and holding again lists it again once the new hold is charged', () => {
    const l = flat();
    const r = room(l);
    const first = run(world.grab(worldOf(l, [start(l)]), 0), r, 300);
    assert.deepEqual(first.charged.flat(), [0]);
    const resumed = world.cancel(first.world, 0);
    assert.equal(bodyOf(resumed, 0).mode, 'standing');
    const second = run(world.grab(resumed, 0), r, SHORT);
    assert.deepEqual(second.charged.flat(), [], 'the new hold is not yet charged');
    const third = run(second.world, r, 20);
    assert.deepEqual(third.charged.flat(), [0]);
  });
  test('two holds charging in the same steps each list their own id once', () => {
    const l = flat();
    const w = world.grab(world.grab(worldOf(l, [start(l), stand(5)]), 0), 1);
    const out = run(w, room(l), 400);
    const ids = out.charged.flat();
    assert.deepEqual([...ids].sort(), [0, 1]);
  });
});

describe('world.busy(w)', () => {
  test('[holds] false with every mushroom standing; true while one moves', () => {
    const l = flat();
    assert.equal(world.busy(worldOf(l, [start(l), stand(5)])), false);
    assert.equal(world.busy(worldOf(l, [start(l), walker(l)])), true);
    assert.equal(world.busy(worldOf(l, [airborne(l)])), true);
  });
  test('is true while a held mushroom is not charged, so frames run to charge it', () => {
    const l = flat();
    assert.equal(world.busy(world.grab(worldOf(l, [start(l)]), 0)), true);
    assert.equal(world.busy(world.grab(worldOf(l, [start(l), stand(5)]), 1)), true);
    const part = run(world.grab(worldOf(l, [start(l)]), 0), room(l), SHORT).world;
    assert.equal(world.busy(part), true);
  });
  test('is false once every held mushroom is charged and the rest stand', () => {
    const l = flat();
    const w = run(world.grab(worldOf(l, [start(l), stand(5)]), 0), room(l), LONG).world;
    assert.equal(charged(bodyOf(w, 0)), true);
    assert.equal(world.busy(w), false);
  });
});

describe('world.pressable(m, r)', () => {
  const r = room(flat());
  const far = (b: Body): world.Rect => ({ ...world.drawBox(b, r), x: 5000 });
  const mush = (body: Body): Mushroom => ({ id: 0, body, origin: null });
  const inAir = (vx: number, mode: 'jumping' | 'falling' = 'jumping', extra: Partial<Body> = {}): Body => ({ ...stand(10, 3), mode, vx, vy: 2, ...extra });

  test('[holds] a held mushroom is pressable, and a standing or walking one clear of r.clear; one under r.clear is not', () => {
    const l = r.level;
    const g = grab(start(l));
    assert.equal(world.pressable(mush(g), r), true);
    assert.equal(world.pressable(mush(g), { ...r, clear: [world.drawBox(g, r)] }), true);
    for (const b of [start(l), walker(l)]) {
      assert.equal(world.pressable(mush(b), { ...r, clear: [far(b)] }), true);
      assert.equal(world.pressable(mush(b), { ...r, clear: [world.drawBox(b, r)] }), false);
    }
  });
  test('a jumping or falling one with vx not 0, not turned, clear of r.clear is pressable', () => {
    for (const b of [inAir(WALK), inAir(-WALK), inAir(WALK, 'falling'), inAir(-WALK, 'falling')]) {
      assert.equal(world.pressable(mush(b), r), true);
      assert.equal(world.pressable(mush(b), { ...r, clear: [far(b)] }), true);
    }
  });
  test('[holds] one in the air whose drawing overlaps r.clear is not pressable', () => {
    const b = inAir(WALK);
    assert.equal(world.pressable(mush(b), { ...r, clear: [world.drawBox(b, r)] }), false);
  });
  test('[holds] a turned one, one in the air with vx 0, and every rising, perched or gone one are not pressable', () => {
    assert.equal(world.pressable(mush(inAir(WALK, 'jumping', { turned: true })), r), false);
    assert.equal(world.pressable(mush(inAir(-WALK, 'falling', { turned: true })), r), false);
    assert.equal(world.pressable(mush(inAir(0)), r), false);
    assert.equal(world.pressable(mush(inAir(0, 'falling')), r), false);
    for (const b of [rise({ col: 5, row: 2 }, WALK), { ...stand(10, 3), mode: 'perched' as const }, { ...stand(10, 1), mode: 'gone' as const }]) {
      assert.equal(world.pressable(mush(b), r), false);
    }
  });
});

describe('world.squashOf(w, id)', () => {
  const l = flat();
  const r = room(l);
  const chargedWorld = () => run(world.grab(worldOf(l, [start(l)]), 0), r, LONG).world;
  /** A world with a second mushroom perched on mushroom 0, `ms` into its perch's time left. */
  const withRider = (w: World, ms: number): World => {
    const lower = bodyOf(w, 0);
    const rider: Mushroom = { id: 1, origin: null, perch: { on: 0, ms }, body: { ...lower, mode: 'perched', vx: 0, y: lower.y + BODY_H } };
    return { ...w, mushrooms: [...w.mushrooms, rider], next: 2 };
  };
  test('a charged held mushroom with nothing perched on it is squashed by CHARGE_SQUASH', () => {
    const w = chargedWorld();
    assert.equal(charged(bodyOf(w, 0)), true);
    assert.equal(world.squashOf(w, 0), CHARGE_SQUASH);
  });
  test('[holds] a held one not yet charged, and a standing one, are not squashed', () => {
    const l2 = flat();
    const w = run(world.grab(worldOf(l2, [start(l2), stand(5)]), 0), room(l2), SHORT).world;
    assert.equal(world.squashOf(w, 0), 0);
    assert.equal(world.squashOf(w, 1), 0);
    assert.equal(world.squashOf(world.grab(worldOf(l2, [start(l2)]), 0), 0), 0);
  });
  test('where one perches on a charged one, it is the larger of the perch\'s squash and CHARGE_SQUASH', () => {
    const w = chargedWorld();
    /* Mid-perch the perch's own squash is SQUASH_DEPTH (0.25), above 0.15; at the start of the perch it is near 0, so the charge's shows. */
    assert.ok(Math.abs((world.squashOf(withRider(w, SQUASH_MS / 2), 0)) - (SQUASH_DEPTH)) < 0.5 * 10 ** -6);
    assert.equal(world.squashOf(withRider(w, SQUASH_MS * 0.99), 0), CHARGE_SQUASH);
    assert.equal(world.squashOf(withRider(w, SQUASH_MS * 0.01), 0), CHARGE_SQUASH);
  });
  test('[holds] where one perches on an uncharged one, it is the perch\'s squash alone', () => {
    const w = worldOf(l, [start(l)]);
    assert.ok(Math.abs((world.squashOf(withRider(w, SQUASH_MS / 2), 0)) - (SQUASH_DEPTH)) < 0.5 * 10 ** -6);
    assert.ok((world.squashOf(withRider(w, SQUASH_MS * 0.99), 0)) < (CHARGE_SQUASH));
  });
});

describe('the world beside body.ts', () => {
  test('press, grab and letGo on the world act on the one mushroom as body.ts\'s do: a charged letGo jumps at SUPER_JUMP', () => {
    const l = flat();
    const w0 = worldOf(l, [walker(l), stand(5)]);
    const other = bodyOf(w0, 1);
    const w1 = run(world.grab(w0, 0), room(l), LONG).world;
    assert.equal(bodyOf(w1, 1), other);
    const w2 = world.letGo(w1, 0, l, false);
    like(bodyOf(w2, 0), { mode: 'jumping', vy: SUPER_JUMP, vx: WALK });
    assert.equal(bodyOf(w2, 1), other);
  });
  test('press in the air turns the one mushroom: vx flips and it is turned, the other is left', () => {
    const l = flat();
    const w0 = worldOf(l, [airborne(l), stand(5)]);
    const w1 = world.press(w0, 0, l);
    like(bodyOf(w1, 0), { vx: -WALK, turned: true });
    assert.equal(bodyOf(w1, 1), bodyOf(w0, 1));
    assert.equal(world.press(w1, 0, l), w1, 'the second press in the jump');
  });
  test('a turned mushroom stays turned in the air while the world steps, and loses it on landing', () => {
    const l = flat();
    const w1 = world.press(worldOf(l, [airborne(l)]), 0, l);
    const mid = run(w1, room(l), 20).world;
    like(bodyOf(mid, 0), { mode: 'jumping', turned: true, vx: -WALK });
    const end = run(mid, room(l), 200).world;
    assert.equal(bodyOf(end, 0).mode, 'walking');
    assert.equal(bodyOf(end, 0).turned, undefined);
  });
});

describe('a mushroom that bounces off another\'s top', () => {
  /** Mushroom 1 jumps right, is turned (vx -3), and comes down on mushroom 0 standing at the same place. */
  function bounceOff(turn: boolean): { w: World; bounced: number[]; midTurned: boolean } {
    const l = flat();
    const r = room(l);
    const upper: Body = { ...stand(10, 1 + BODY_H + 0.3), mode: 'jumping', vx: WALK, vy: 0 };
    let w = worldOf(l, [stand(10), upper]);
    if (turn) w = world.press(w, 1, l);
    const midTurned = bodyOf(w, 1).turned === true;
    const out = run(w, r, 120);
    return { w: out.world, bounced: out.bounced, midTurned };
  }
  test('has no `turned`, even if it was turned before it landed on the other', () => {
    const { w, bounced, midTurned } = bounceOff(true);
    assert.equal(midTurned, true, 'it was turned in the air');
    assert.deepEqual(bounced, [1]);
    assert.equal(bodyOf(w, 1).turned, undefined);
  });
  test('[holds] the same bounce with no turn is a jump, as before', () => {
    const { w, bounced } = bounceOff(false);
    assert.deepEqual(bounced, [1]);
    assert.equal(bodyOf(w, 1).turned, undefined);
  });
  test('the bouncer, bounced, is in the air with a speed again and takes its one turn there', () => {
    const l = flat();
    const { w, bounced } = bounceOff(true);
    assert.deepEqual(bounced, [1]);
    const up = bodyOf(w, 1);
    assert.equal(up.mode, 'jumping');
    assert.notEqual(up.vx, 0);
    assert.notEqual(world.press(w, 1, l), w);
    like(bodyOf(world.press(w, 1, l), 1), { turned: true, vx: -up.vx });
  });
});

describe('a held mushroom launched by a bump of the block under it', () => {
  /*
   * Mushroom 0 stands on top of a block at column 10, row 3 (its foot at 4). Mushroom 1, in the air under that block and rising, bumps it on
   * the first step. The hold on mushroom 0 is long or short as the case says, and the bump comes after.
   */
  function bumped(holdSteps: number, from: Body): { before: Body; after: Body; mid: World } {
    const l = flat();
    l.tiles[3]![10] = 'block';
    const r = room(l);
    const top: Body = { ...from, x: 10, y: 4 };
    const bumper: Body = { ...stand(10.2, 1.35), mode: 'jumping', vy: JUMP, vx: 0 };
    let w = worldOf(l, [top, stand(25)]);
    w = world.grab(w, 0);
    w = run(w, r, holdSteps).world;
    const before = bodyOf(w, 0);
    w = { ...w, mushrooms: [...w.mushrooms, { id: 2, origin: null, body: bumper }], next: 3 };
    const s = world.step(w, r, STEP);
    assert.equal((s.events.bumped).length, 1);
    return { before, after: bodyOf(s.world, 0), mid: s.world };
  }
  test('charged, it is jumping at LAUNCH with its old speed, not held and not charged', () => {
    const { before, after } = bumped(LONG, stand(10));
    assert.equal(before.mode, 'held');
    assert.equal(charged(before), true, 'it had charged');
    like(after, { mode: 'jumping', vy: LAUNCH, vx: 0 });
    assert.equal(charged(after), false);
  });
  test('charged, from a walk, it keeps the walking speed across', () => {
    const { before, after } = bumped(LONG, { ...stand(10), mode: 'walking', vx: WALK });
    assert.equal(charged(before), true, 'it had charged');
    like(after, { mode: 'jumping', vy: LAUNCH, vx: WALK });
    assert.equal(charged(after), false);
  });
  test('[holds] short of the charge, it is launched the same way', () => {
    const { before, after } = bumped(30, { ...stand(10), mode: 'walking', vx: WALK });
    assert.equal(before.mode, 'held');
    assert.equal(charged(before), false);
    like(after, { mode: 'jumping', vy: LAUNCH, vx: WALK });
    assert.equal(charged(after), false);
  });
  test('a launched, once-charged mushroom is not held by the steps after: it lands and never lists a charge', () => {
    const { before, mid } = bumped(LONG, stand(10));
    assert.equal(charged(before), true, 'it had charged');
    const r = room(flat());
    const out = run(mid, { ...r, level: (() => { const l = flat(); l.tiles[3]![10] = 'block'; return l; })() }, 400);
    assert.deepEqual(out.charged.flat(), []);
    assert.equal(charged(bodyOf(out.world, 0)), false);
  });
});
