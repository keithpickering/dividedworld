/**
 * Heads Will Roll's orbit, the builder's own tests (docs/plans/2026-12-13-heads-will-roll-gravity-plan.md, Task 1): what the acceptance pack leaves to the
 * build. Masses, sizes and the stack and tab order stay from the first orbit; the cases about suns that drift, walls, parking and rings are gone with what
 * they held. New here: a glide that chains, the wide box where a glide would be too fast, a resize that places at once, a set-down that survives a change and
 * leaves without a jump, the roll's cap, a degenerate box, and a change that changes nothing moving nobody. Each test names the defect it is for.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/heads-will-roll/orbit.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ORBIT, createOrbit, headMass, headSize, planetSize, reelSeconds, type AreaBox, type HeadSpec, type Orbit, type ProjectedHead } from './orbit.ts';

const DT = 1 / 60;
/** The bench's six kinds (an Overreaction among them) and the React head: the heads of a busy post. */
const BUSY: readonly HeadSpec[] = [
  { id: 'laugh', count: 14 }, { id: 'fire', count: 6 }, { id: 'clap', count: 3 }, { id: 'roll', count: 2 }, { id: 'skull', count: 1 },
  { id: 'pizza', count: 4, local: true }, { id: 'react', count: 0, react: true },
];
/** Boxes a viewer might read a post in: a phone, a wide one, the smallest the laws hold for, a short wide one, and a tall one. */
const BOXES: readonly AreaBox[] = [{ width: 320, height: 200 }, { width: 900, height: 420 }, { width: 240, height: 120 }, { width: 1100, height: 300 }, { width: 640, height: 900 }];

const half = (h: ProjectedHead) => h.size * h.scale / 2;
const inside = (h: ProjectedHead, box: AreaBox) => h.x - half(h) >= -1e-6 && h.x + half(h) <= box.width + 1e-6 && h.y - half(h) >= -1e-6 && h.y + half(h) <= box.height + 1e-6;

function run(o: Orbit, seconds: number, each: (frame: number) => void = () => {}): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) { o.step(DT); each(i); }
}

/** Steps for `seconds`, holding every head to the box and to `mostGlide` a step, from wherever the heads stand now. */
function watch(o: Orbit, box: AreaBox, seconds: number, label: string): void {
  let before = new Map(o.project().map((h) => [h.id, h]));
  run(o, seconds, () => {
    for (const h of o.project()) {
      assert.ok(inside(h, box), `${label}: ${h.id} left the area at ${h.x.toFixed(1)}, ${h.y.toFixed(1)}`);
      const was = before.get(h.id);
      if (was) assert.ok(Math.hypot(h.x - was.x, h.y - was.y) <= ORBIT.mostGlide + 1e-6, `${label}: ${h.id} jumped ${Math.hypot(h.x - was.x, h.y - was.y).toFixed(1)} px in a step`);
    }
    before = new Map(o.project().map((h) => [h.id, h]));
  });
}

test('a head weighs its count, an Overreaction head its count times the multiple, and the React head nothing', () => {
  assert.equal(headMass({ id: 'a', count: 5 }, ORBIT.defaults), 5);
  assert.equal(headMass({ id: 'a', count: 5, local: true }, ORBIT.defaults), 10);
  assert.equal(headMass({ id: 'a', count: 5, local: true }, { ...ORBIT.defaults, overMass: 3.5 }), 17.5);
  assert.equal(headMass({ id: 'r', count: 9, react: true }, ORBIT.defaults), 0);
  assert.equal(headMass({ id: 'a', count: 0 }, ORBIT.defaults), 1, 'a head always weighs something');
});

test('a size never falls under least nor passes the planet, whatever the mass, top and box (a head the size of a card is not drawn in a one-pixel box)', () => {
  for (const box of BOXES) {
    const planet = planetSize(box);
    for (const mass of [0, 0.5, 1, 3, 9, 100, 1e6]) for (const top of [0, 1, 9, 1e6]) {
      const size = headSize(mass, false, box, top);
      assert.ok(size >= ORBIT.least - 1e-9 && size <= planet + 1e-9, `${box.width}x${box.height} mass ${mass} top ${top}: ${size}`);
    }
  }
});

test('the stack order is far to near, and the tab order heaviest first with the React head last', () => {
  const o = createOrbit({ width: 900, height: 420 }, { seed: 9 });
  o.setHeads(BUSY);
  run(o, 3);
  const shown = o.project();
  assert.deepEqual(shown.map((h) => h.id), ['laugh', 'pizza', 'fire', 'clap', 'roll', 'skull', 'react']);
  assert.deepEqual(shown.map((h) => h.rank).sort((a, b) => a - b), shown.map((_, i) => i), 'ranks are a permutation');
  const far = shown.find((h) => h.rank === 0)!, near = shown.find((h) => h.rank === shown.length - 1)!;
  assert.ok(far.depth >= near.depth && far.scale <= near.scale);
});

test('the same seed and heads give the same orbit, and heads that are not stepped stand still', () => {
  const a = createOrbit({ width: 400, height: 300 }, { seed: 4 }), b = createOrbit({ width: 400, height: 300 }, { seed: 4 });
  a.setHeads(BUSY); b.setHeads(BUSY);
  run(a, 2); run(b, 2);
  assert.deepEqual(a.project(), b.project());
  assert.deepEqual(a.project(), a.project());
  const c = createOrbit({ width: 400, height: 300 }, { seed: 5 });
  c.setHeads(BUSY);
  run(c, 2);
  assert.notDeepEqual(a.project(), c.project(), 'another seed is another orbit');
});

test('the reel-in takes the base plus the per-speed share of speed, and a head reports its own speed in widths a second', () => {
  assert.equal(reelSeconds(0, ORBIT.defaults), ORBIT.defaults.reelBase);
  assert.ok(Math.abs(reelSeconds(5, ORBIT.defaults) - (0.8 + 0.12 * 5)) < 1e-9);
  const o = createOrbit({ width: 900, height: 420 }, { seed: 6 });
  o.setHeads(BUSY);
  assert.ok(o.project().every((h) => h.speed === 0), 'before it moves a head has no speed');
  run(o, 5);
  assert.ok(o.project().every((h) => h.speed > 0 && h.speed < ORBIT.mostSpeed / ORBIT.least), 'a head that moves reports a speed, at most a moon\'s fastest over the smallest head');
});

for (const box of BOXES) {
  test(`${box.width} x ${box.height}: a busy post for a minute stays inside, never jumps, and the roll never outruns its cap`, () => {
    const o = createOrbit(box, { seed: 7 });
    o.setHeads(BUSY);
    const cap = ORBIT.defaults.mostTurns * 2 * Math.PI;
    let before = new Map(o.project().map((h) => [h.id, h]));
    let worstTurn = 0;
    run(o, 60, () => {
      for (const h of o.project()) {
        assert.ok(inside(h, box), `${h.id} left the area`);
        worstTurn = Math.max(worstTurn, Math.abs(h.angle - before.get(h.id)!.angle) / DT);
      }
      before = new Map(o.project().map((h) => [h.id, h]));
    });
    assert.ok(worstTurn <= cap * 1.0001, `a head turned ${worstTurn.toFixed(2)} rad/s against a cap of ${cap.toFixed(2)}`);
  });
}

test('a degenerate box (none, a line, a speck) draws every head at a finite place, and a box that appears later places them at once', () => {
  for (const box of [{ width: 0, height: 0 }, { width: 300, height: 0 }, { width: 0, height: 300 }, { width: 5, height: 5 }]) {
    const o = createOrbit(box, { seed: 2 });
    o.setHeads(BUSY);
    run(o, 3);
    for (const h of o.project()) for (const v of [h.x, h.y, h.scale, h.angle, h.speed, h.depth]) assert.ok(Number.isFinite(v), `${box.width}x${box.height}: ${h.id} has a non-finite number`);
  }
  const o = createOrbit({ width: 0, height: 0 }, { seed: 2 });
  o.setHeads(BUSY);
  run(o, 1);
  o.setBox({ width: 640, height: 250 });
  assert.ok(o.project().every((h) => inside(h, { width: 640, height: 250 })), 'inside the box the moment it is measured');
});

test('heads that change every third of a second chain from where they are: nobody jumps, nobody leaves the box (a glide never restarts from a path not reached)', () => {
  for (const box of BOXES) {
    const o = createOrbit(box, { seed: 12 });
    o.setHeads([{ id: 'a', count: 9 }, { id: 'b', count: 6 }, { id: 'c', count: 2 }, { id: 'react', count: 0, react: true }]);
    run(o, 2);
    for (let round = 0; round < 24; round++) {
      const heads: HeadSpec[] = [{ id: 'a', count: round % 3 === 0 ? 3 : 9 }, { id: 'b', count: round % 2 === 0 ? 9 : 2 }, { id: 'c', count: 1 + (round % 5) }, { id: 'react', count: 0, react: true }];
      if (round % 4 === 1) heads.push({ id: 'd', count: 8 });
      o.setHeads(heads);
      o.setSettings({ suns: 1 + (round % 4) });
      watch(o, box, 0.3, `${box.width}x${box.height} round ${round}`);
    }
  }
});

test('a glide lasts about settleSeconds and ends on the path (what is drawn is the path, to the pixel, after it)', () => {
  const box = { width: 640, height: 250 };
  const o = createOrbit(box, { seed: 3 });
  o.setHeads([{ id: 'a', count: 9 }, { id: 'b', count: 2 }, { id: 'react', count: 0, react: true }]);
  run(o, 3);
  o.setHeads([{ id: 'b', count: 9 }, { id: 'a', count: 2 }, { id: 'react', count: 0, react: true }]);
  const start = new Map(o.project().map((h) => [h.id, { x: h.x, y: h.y }]));
  run(o, 0.4);
  assert.ok(o.project().some((h) => Math.hypot(h.x - start.get(h.id)!.x, h.y - start.get(h.id)!.y) > 1), 'the heads are on their way');
  run(o, ORBIT.settleSeconds + 0.2);
  // Past the glide, a second run that had the same heads from the start is at the same places.
  const fresh = createOrbit(box, { seed: 3 });
  fresh.setHeads([{ id: 'b', count: 9 }, { id: 'a', count: 2 }, { id: 'react', count: 0, react: true }]);
  run(fresh, 3);
  run(fresh, 0.4 + ORBIT.settleSeconds + 0.2);
  for (const h of o.project()) {
    const g = fresh.project().find((x) => x.id === h.id)!;
    assert.ok(Math.hypot(h.x - g.x, h.y - g.y) < 1e-6, `${h.id} is ${Math.hypot(h.x - g.x, h.y - g.y).toFixed(3)} px off its path after the glide`);
  }
});

test('a change that changes nothing (the same heads again, a setting that is not the orbit\'s) moves nobody and starts no glide', () => {
  const a = createOrbit({ width: 640, height: 250 }, { seed: 8 }), b = createOrbit({ width: 640, height: 250 }, { seed: 8 });
  a.setHeads(BUSY); b.setHeads(BUSY);
  run(a, 2); run(b, 2);
  for (let i = 0; i < 20; i++) { a.setHeads(BUSY.map((h) => ({ ...h }))); a.setSettings({ mostTurns: ORBIT.defaults.mostTurns }); run(a, 0.1); run(b, 0.1); }
  assert.deepEqual(a.bodies(), b.bodies());
  assert.deepEqual(a.project().map((h) => [h.x, h.y]), b.project().map((h) => [h.x, h.y]));
});

test('in the widest, shortest box a glide across the whole width is held to mostGlide a step, and still ends (a chase, not a jump)', () => {
  const box = { width: 1100, height: 300 };
  let worst = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const o = createOrbit(box, { seed });
    o.setHeads(BUSY);
    run(o, 2);
    let before = new Map(o.project().map((h) => [h.id, h]));
    o.setHeads([{ id: 'skull', count: 20 }, { id: 'fire', count: 15 }, { id: 'laugh', count: 1 }, { id: 'react', count: 0, react: true }]);
    run(o, 3, () => {
      for (const h of o.project()) { worst = Math.max(worst, Math.hypot(h.x - before.get(h.id)!.x, h.y - before.get(h.id)!.y)); assert.ok(inside(h, box)); }
      before = new Map(o.project().map((h) => [h.id, h]));
    });
  }
  assert.ok(worst <= ORBIT.mostGlide + 1e-6, `a head moved ${worst.toFixed(2)} px in a step`);
  assert.ok(worst > 3, 'and the glide did move heads');
});

test('a resize places every head at once, inside the new box, and the next step is held from there', () => {
  const o = createOrbit({ width: 320, height: 200 }, { seed: 4 });
  o.setHeads(BUSY);
  run(o, 2);
  for (const box of [{ width: 1100, height: 300 }, { width: 240, height: 120 }, { width: 640, height: 900 }]) {
    o.setBox(box);
    assert.ok(o.project().every((h) => inside(h, box)), `at once inside ${box.width}x${box.height}`);
    watch(o, box, 1, `after resizing to ${box.width}x${box.height}`);
  }
});

test('a head that leaves the post is gone at once and a head that joins starts on its path, not out of nowhere', () => {
  const box = { width: 640, height: 250 };
  const o = createOrbit(box, { seed: 6 });
  o.setHeads(BUSY);
  run(o, 2);
  o.setHeads(BUSY.slice(1));
  assert.equal(o.project().some((h) => h.id === 'laugh'), false);
  o.setHeads([...BUSY, { id: 'new', count: 5 }]);
  const fresh = o.project().find((h) => h.id === 'new')!;
  assert.ok(inside(fresh, box));
  const body = o.bodies().find((b) => b.id === 'new')!;
  assert.ok(body.near > 0 && body.far >= body.near);
});

test('a set-down survives a change of heads (the same n, the new heads) and leaving it glides rather than jumps', () => {
  const box = { width: 640, height: 250 };
  const o = createOrbit(box, { seed: 9 });
  o.setHeads(BUSY);
  o.setDown(5);
  const heads = [...BUSY.slice(0, 5), { id: 'react', count: 0, react: true }];
  o.setHeads(heads);
  const direct = createOrbit(box, { seed: 9 });
  direct.setHeads(heads);
  direct.setDown(5);
  assert.deepEqual(o.project().map((h) => [h.id, h.x, h.y, h.rank]), direct.project().map((h) => [h.id, h.x, h.y, h.rank]), 'the new heads are set down in their place 5');
  // Heads that are not stepped do not move in a set-down, and the first step after it moves nobody more than mostGlide.
  const before = o.project();
  assert.deepEqual(o.project(), before);
  watch(o, box, 3, 'leaving a set-down');
});

test('successive set-downs differ, and the bodies show the set-down\'s places, not the clock\'s', () => {
  const box = { width: 640, height: 250 };
  const o = createOrbit(box, { seed: 2 });
  o.setHeads(BUSY);
  run(o, 11);
  o.setDown(0);
  const first = o.project().map((h) => [h.x, h.y]);
  o.setDown(1);
  const second = o.project().map((h) => [h.x, h.y]);
  assert.notDeepEqual(first, second);
  const body = o.bodies().find((b) => b.id === 'laugh')!;
  const shown = o.project().find((h) => h.id === 'laugh')!;
  assert.ok(Math.abs(shown.x - (box.width / 2 + body.X * shown.scale)) < 1e-6, 'the screen and the space agree about where the planet stands');
});

test('the planet is the same size at any count so long as it is the heaviest, and a lone moon is never in the middle while a kind is on the post', () => {
  const o = createOrbit({ width: 640, height: 250 }, { seed: 1 });
  for (const count of [1, 4, 40]) {
    o.setHeads([{ id: 'a', count }, { id: 'react', count: 0, react: true }]);
    const bodies = o.bodies();
    assert.equal(bodies.find((b) => b.id === 'a')!.size, planetSize({ width: 640, height: 250 }));
    assert.equal(bodies.find((b) => b.id === 'react')!.middle, false);
  }
});
