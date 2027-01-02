/** Deplatformer's climb in words, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 2). */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { chance, COLUMN, tower, type Kind, type Platform, type Tower } from './tower.ts';
import { HOP, LEAP, climbInWords, readingUp, readsUp, type Around, type Climb, type Gap, type Here, type Key, type Named } from './words.ts';

const NOTHING: Here = { said: '', item: null, ad: null, wet: { landing: false, any: false }, tape: null };
const FIRE: Named = { kind: 'fire', name: '🔥 Fire' };
const ICE: Named = { kind: 'ice', name: '🧊 Ice' };
const GOOP = { landing: true, any: true };

function world(on: Record<number, Partial<Here>> = {}, opts: { chairs?: 0 | 1 | 2 | 3; held?: Named[]; can?: boolean } = {}) {
  const here = new Map<number, Here>(Object.entries(on).map(([i, h]) => [Number(i), { ...NOTHING, ...h }]));
  const held: Named[] = [...(opts.held ?? [])];
  const asked: number[] = [];
  const at = (i: number) => {
    asked.push(i);
    return here.get(i) ?? NOTHING;
  };
  const change = (i: number, by: Partial<Here>) => here.set(i, { ...(here.get(i) ?? NOTHING), ...by });
  const around: Around = {
    at,
    can: () => opts.can ?? true,
    held: () => held,
    take: (kind) => { held.push(kind === 'ice' ? ICE : FIRE); },
    letGo: (kind) => { held.splice(held.findIndex((n) => n.kind === kind), 1); },
    wash: (p) => { change(p, { wet: { landing: false, any: false } }); },
    shut: (p) => { change(p, { ad: null }); },
    peel: (p) => { change(p, { tape: null }); },
    chairs: opts.chairs ?? 0,
  };
  return { around, held, asked };
}

/* Platforms along one line out from the column (all at angle 0), so that a gap is a difference of radii less the two half widths. */
const platform = (id: number, over: Partial<Platform> = {}): Platform =>
  ({ id, kind: 'slab', a: 0, y: 1.1 + id, r: id % 2 ? 7.7 : 5, w: 2, d: 2, h: 0.7, phase: 0, dir: 1, sag: 0, load: 0, ...over });
const line = (count: number, over: Record<number, Partial<Platform>> = {}, top?: number): Tower =>
  ({ seed: 1, platforms: Array.from({ length: count }, (_, id) => platform(id, over[id])), top: top ?? 1.1 + count });

function climb(w: Tower, a: Around = world().around): Climb {
  const c = climbInWords(w, a);
  c.start();
  return c;
}
const jumpFor = (g: Gap): Key | null => (g.off <= HOP.off && g.up <= HOP.up ? 'hop' : g.off <= LEAP.off && g.up <= LEAP.up ? 'leap' : null);
const press = (c: Climb, ...keys: Key[]) => keys.map((k) => c.press(k)).at(-1)!;
/** Waits until a chair is coming. */
function untilChair(c: Climb): void {
  for (let i = 0; i < 20 && c.state().chair !== 0; i++) c.press('wait');
  assert.equal(c.state().chair, 0);
}
/* On the line every next platform is 2.7 - 2 = 0.7 off (2 as it rounds) and 1 up (2 as it rounds): a hop. */
const NEXT = 'Next, a still one: 2 off, 2 up.';

describe('the gap', () => {
  test('is the room between near edges to 0.4 and between tops to 0.55, never less than 1 off and 0 up', () => {
    const w = line(3, { 1: { r: 8.64, y: 2.6 }, 2: { r: 8.7, y: 0.5 } });
    const c = climb(w);
    c.press('hop');
    assert.deepEqual(c.gap(), { off: 4, up: 3 });
    assert.deepEqual(c.comes(), { off: 4, up: 3 });
    c.press('leap');
    assert.deepEqual(c.gap(), { off: 1, up: 0 });
  });
  test('to the top is from the column, less the half depth', () => {
    const c = climb(line(1, {}, 2.2));
    c.press('hop');
    /* 5 out, less the column, less half the depth of 2, is 0.8. */
    assert.equal(COLUMN, 3.2);
    assert.deepEqual(c.gap(), { off: 2, up: 2 });
  });
  test('to one that turns is from its width as it is turned', () => {
    for (const [phase, off, lands] of [[0, 6, 6], [Math.PI / 2, 9, 7], [Math.PI, 6, 6]] as const) {
      const c = climb(line(2, { 1: { kind: 'spin', r: 10.5, w: 4, d: 2, phase: phase - 0.91 * 0.65 } }));
      c.press('hop');
      assert.equal(c.gap().off, off, `turned ${phase}`);
      assert.equal(c.comes().off, lands, `turned ${phase}, as a jump comes down`);
    }
  });
  test('from one that sinks is from where it has sunk to, half a unit a press', () => {
    const c = climb(line(2, { 0: { kind: 'sink' } }));
    press(c, 'hop', 'wait', 'wait');
    /* Landed and then two presses: 1 + 2 * 0.5 = 2 up, which is 4 to 0.55. */
    assert.deepEqual(c.gap(), { off: 2, up: 4 });
    assert.deepEqual(c.comes(), { off: 2, up: 4 });
  });
  test('after the top there is none', () => {
    const a = world();
    const c = climb(line(1, {}, 2.2), a.around);
    press(c, 'hop', 'leap');
    assert.equal(c.state().won, true);
    assert.deepEqual([c.gap(), c.comes()], [{ off: 0, up: 0 }, { off: 0, up: 0 }]);
    assert.equal(c.use(), null);
    assert.ok(!a.asked.includes(1), 'nothing is asked about the top');
    assert.equal(c.state().on, 1);
  });
});

describe('what is said', () => {
  test('a miss says how high where it is both too high and too far', () => {
    const c = climb(line(2, { 1: { r: 20, y: 12 } }));
    c.press('hop');
    assert.equal(c.press('leap'), 'It was 20 up by the time you got there, too high for a leap. You fall to the ground. Next, a still one: 2 off, 2 up.');
  });
  test('a landing with everything on it, and again after', () => {
    const w = world({ 0: { said: 'hello', ad: 'Buy', wet: GOOP, tape: 'a Goomba', item: { ...FIRE, near: false } } });
    const c = climb(line(2), w.around);
    assert.equal(c.press('leap'), 'Platform 1 of 2, a still one. You come in too fast, skid to the far edge and lose a beat. You land on an ad and it shuts: “Buy” You land in goop. Tape peels off: it said “a Goomba”. You run into it: 🔥 Fire is circling you. It sends in 5 seconds. You’re sliding! Next, a still one: 2 off, 2 up. It reads: “hello”');
    assert.equal(c.press('again'), 'You’re sliding! Next, a still one: 2 off, 2 up. It reads: “hello”');
  });
  test('what is on a platform: the ad, the reaction on the other side, the words', () => {
    const w = world({ 0: { said: 'hello', ad: 'Buy', item: { ...FIRE, near: false } } });
    const c = climb(line(2), w.around);
    assert.equal(c.press('hop'), `Platform 1 of 2, a still one. ${NEXT} An ad is in your way: “Buy” 🔥 Fire is on the other side. It reads: “hello”`);
  });
  test('wash, shove and take', () => {
    const w = world({ 0: { said: 'hello', ad: 'Buy', wet: GOOP, item: { ...FIRE, near: false } } });
    const c = climb(line(2), w.around);
    c.press('hop');
    assert.equal(c.press('use'), `You wash the goop away. ${NEXT} It reads: “hello”`);
    assert.equal(c.press('use'), `You shove the ad over the edge. ${NEXT}`);
    assert.equal(c.press('use'), `🔥 Fire is circling you. It sends in 5 seconds. ${NEXT}`);
    assert.equal(c.press('use'), NEXT);
    assert.equal(c.state().beats, 5);
  });
  test('a slide is washed off the shoes though the goop itself has gone', () => {
    const w = world({ 0: { wet: GOOP } });
    const c = climb(line(2), w.around);
    c.press('hop');
    w.around.wash(0);
    assert.deepEqual(c.use(), { does: 'wash', label: 'Wash the goop' });
    c.press('use');
    assert.equal(c.state().slide, false);
  });
  test('a wash with nothing written there reads nothing', () => {
    const c = climb(line(2), world({ 0: { wet: GOOP } }).around);
    c.press('hop');
    assert.equal(c.press('use'), `You wash the goop away. ${NEXT}`);
  });
  test('letting go, the latest first, and then nothing', () => {
    const w = world({}, { held: [ICE, FIRE] });
    const c = climb(line(2), w.around);
    assert.equal(c.press('letgo'), 'You let go of 🔥 Fire.');
    assert.equal(c.press('letgo'), 'You let go of 🧊 Ice.');
    assert.equal(c.press('letgo'), 'You aren’t holding anything.');
  });
  test('everything held gets away in a fall, in the order it was taken', () => {
    const w = world({}, { held: [ICE, FIRE] });
    const c = climb(line(2, { 1: { y: 12 } }), w.around);
    c.press('hop');
    assert.equal(c.press('hop'), 'It was 20 up by the time you got there, too high for a hop. You fall to the ground. 🧊 Ice got away. 🔥 Fire got away. Next, a still one: 2 off, 2 up.');
    assert.deepEqual(w.held, []);
  });
  test('again on the ground says only what is next, and nothing is asked about the ground', () => {
    const w = world();
    const c = climb(line(2), w.around);
    assert.equal(c.press('again'), NEXT);
    assert.equal(c.use(), null);
    press(c, 'use', 'wait', 'duck');
    assert.deepEqual(w.asked, []);
    assert.equal(c.state().on, -1);
  });
  test('the top has no skid, and no more after it', () => {
    const c = climb(line(1, {}, 2.2));
    c.press('hop');
    assert.equal(c.press('leap'), 'You made the top. The star is yours!');
  });
  test('the state handed out is a copy', () => {
    const c = climb(line(2));
    const before = c.state();
    c.press('hop');
    assert.equal(before.on, -1);
    assert.notEqual(c.state(), c.state());
  });
  test('a sink that is washed on its last press still goes under', () => {
    const c = climb(line(2, { 0: { kind: 'sink' } }), world({ 0: { said: 'hello', wet: { landing: false, any: true } }, [-1]: { said: 'the ground' } }).around);
    press(c, 'hop', 'wait', 'wait', 'wait');
    assert.equal(c.press('use'), `You wash the goop away. It sinks out from under you. You fall to the ground. Next, one that sinks: 2 off, 2 up.`);
    assert.equal(c.state().slide, false);
  });
  test('a fall ends a slide', () => {
    const c = climb(line(2), world({ 0: { wet: GOOP } }).around);
    press(c, 'hop');
    assert.equal(c.press('wait'), `You slide off the edge. You fall to the ground. ${NEXT}`);
    assert.equal(c.state().slide, false);
  });
  test('an ad and goop: a jump bounces, and they slide off', () => {
    const c = climb(line(2), world({ 0: { wet: GOOP, ad: 'Buy' } }).around);
    c.press('hop');
    assert.equal(c.press('hop'), `You bounce off the ad. You slide off the edge. You fall to the ground. ${NEXT}`);
  });
});

describe('a chair', () => {
  /** On the second platform of four with a chair coming. */
  function chaired(over: Record<number, Partial<Platform>> = {}, on: Record<number, Partial<Here>> = {}): Climb {
    const c = climb(line(4, over), world(on, { chairs: 1 }).around);
    press(c, 'hop', 'hop');
    untilChair(c);
    return c;
  }
  test('and a jump that misses is a hit, and one fall that says both', () => {
    const c = chaired({ 2: { y: 13 } });
    assert.equal(c.press('hop'), `It was 20 up by the time you got there, too high for a hop. The chair hits you. You fall to the ground. ${NEXT}`);
    assert.deepEqual([c.state().falls, c.state().hits, c.state().chair], [1, 1, 6]);
  });
  test('and a jump that bounces off an ad is a hit', () => {
    const c = climb(line(4), world({ 1: { ad: 'Buy' } }, { chairs: 1 }).around);
    press(c, 'hop', 'hop');
    untilChair(c);
    assert.equal(c.press('hop'), `You bounce off the ad. The chair hits you. You fall to the ground. ${NEXT}`);
    assert.deepEqual([c.state().falls, c.state().hits, c.state().chair], [1, 1, 6]);
  });
  test('left behind at the top is said before the top, and is not still coming', () => {
    const c = climb(line(3, {}, 4.2), world({}, { chairs: 1 }).around);
    press(c, 'hop', 'hop', 'hop');
    untilChair(c);
    assert.equal(c.state().on, 2);
    assert.equal(c.press(jumpFor(c.comes())!), 'The chair hits where you were standing. You made the top. The star is yours!');
    assert.ok(c.state().chair >= 5 && c.state().chair <= 9);
  });
  test('again says it is coming, and moves nothing', () => {
    const c = chaired();
    assert.equal(c.press('again'), `A chair is coming at you! ${NEXT}`);
    assert.equal(c.state().chair, 0);
  });
  for (const [chairs, gaps] of [[1, [5, 6, 7, 8, 9]], [2, [4, 5, 6, 7]], [3, [3, 4, 5]]] as const) {
    test(`with ${chairs}, every wait from ${gaps[0]} to ${gaps.at(-1)} comes up, and by the tower alone`, () => {
      const waits = (seed: number) => {
        const c = climb({ ...line(4), seed }, world({}, { chairs }).around);
        press(c, 'hop', 'hop');
        untilChair(c);
        return Array.from({ length: 60 }, () => {
          c.press('duck');
          const left = c.state().chair;
          untilChair(c);
          return left;
        });
      };
      assert.deepEqual([...new Set(waits(1))].sort(), [...gaps]);
      assert.deepEqual(waits(1), waits(1));
      assert.notDeepEqual(waits(1), waits(2));
    });
  }
});

describe('reading up', () => {
  /* One platform, a lift, and a star it is near enough to only at the crest. The first press hops on, and the one after `beats` more finds the lift there. */
  const crest = (beats: number): Tower => line(1, { 0: { kind: 'lift', r: 5.8, y: 3, phase: Math.PI / 2 - beats * 0.91 * 1.15 } }, 3 + 0.85 + 1.9);
  test('answers on the last press of six to a platform, and no later', () => {
    assert.equal(readsUp(crest(5)), 6);
    assert.equal(readsUp(crest(6)), null);
  });
  test('runs in slices that answer what the whole does, and leaves the tower as it was', () => {
    const w = tower(2, 36);
    const run = readingUp(w);
    let slices = 0;
    let at = run.next();
    for (; !at.done; at = run.next()) slices++;
    assert.equal(at.value, readsUp(w));
    assert.equal(slices, Math.floor((at.value! - 1) / 32));
    assert.ok(slices > 0);
    assert.deepEqual(w, tower(2, 36));
  });
});

/* The bench's four readers (docs/research/2026-12-31-deplatformer/words-bot.mjs), which show that a tower is won by reading and not by mashing. */
describe('four readers', () => {
  type Reader = (said: string, gap: Gap, was: Gap | null, rnd: () => number, comes: Gap) => Key;
  const pick = (g: Gap): Key => jumpFor(g) ?? 'wait';
  const onWards = (now: number, was: number, least: number) => Math.max(least, Math.round(1.5 * now - was / 2));
  const READERS: Record<string, Reader> = {
    perfect: (_said, _gap, _was, _rnd, comes) => pick(comes),
    careful: (said, gap, was) => {
      if (/closer|away|rising|dropping/.test(said) && !was && !/sinking|belt drops|sliding/.test(said)) return 'wait';
      return pick(was ? { off: onWards(gap.off, was.off, 1), up: onWards(gap.up, was.up, 0) } : gap);
    },
    hasty: (_said, gap) => pick(gap),
    masher: (_said, _gap, _was, rnd) => (['hop', 'leap', 'wait', 'duck', 'use'] as const)[Math.floor(rnd() * 5)]!,
  };
  function run(name: string, everything: boolean) {
    const beats: number[] = [];
    let falls = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const on: Record<number, Partial<Here>> = {};
      for (let i = 0; i < 17; i++) on[i] = {
        said: 'words',
        item: i % 3 ? { ...FIRE, near: i % 2 === 0 } : null,
        ad: everything && i % 3 === 2 ? 'ad' : null,
        wet: { landing: everything && i % 4 === 1, any: everything && i % 4 === 1 },
      };
      const c = climbInWords(tower(seed, 17), world(on, { chairs: everything ? 1 : 0, can: false }).around);
      const rnd = chance(seed);
      let said = c.start();
      let was: Gap | null = null;
      let stood = -1;
      while (!c.state().won && c.state().beats < 600) {
        const gap = c.gap();
        if (c.state().on !== stood) [was, stood] = [null, c.state().on];
        let key = READERS[name]!(said, gap, was, rnd, c.comes());
        if (name !== 'masher') {
          if (/chair is coming/.test(said)) key = 'duck';
          const use = c.use();
          if (use && (c.state().slide || use.does === 'shove') && key !== 'duck') key = 'use';
        }
        was = gap;
        said = c.press(key);
      }
      if (c.state().won) beats.push(c.state().beats);
      falls += c.state().falls;
    }
    beats.sort((a, b) => a - b);
    return { reached: beats.length, median: beats[beats.length >> 1] ?? 0, falls: falls / 100 };
  }
  /* The least that reach the top, a little under what was measured. */
  const FLOORS = { perfect: 98, careful: 95, hasty: 90 };
  for (const everything of [false, true]) {
    test(`over 100 towers of 17, ${everything ? 'with everything' : 'with nothing'} on them`, (t) => {
      for (const name of Object.keys(READERS)) {
        const got = run(name, everything);
        t.diagnostic(`${name}, ${everything ? 'everything' : 'nothing'}: ${got.reached} of 100 reached the top, median ${got.median || '-'} presses, ${got.falls} falls each`);
        if (name === 'masher') assert.ok(got.reached <= 2, `${got.reached} mashers`);
        else assert.ok(got.reached >= FLOORS[name as keyof typeof FLOORS], `${name}: ${got.reached}`);
      }
    });
  }
});
