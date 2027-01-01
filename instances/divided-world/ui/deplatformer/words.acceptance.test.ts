/** Acceptance (docs/plans/2027-01-01-deplatformer-plan.md, Task 2): the climb in words. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { dealt } from './deal.ts';
import { tower, type Kind, type Platform, type Tower } from './tower.ts';
import { HOP, LEAP, climbInWords, readsUp, type Around, type Climb, type Here, type Key, type Named } from './words.ts';

const NOTHING: Here = { said: '', item: null, ad: null, wet: { landing: false, any: false }, tape: null };
const FIRE: Named = { kind: 'fire', name: '🔥 Fire' };
const ICE: Named = { kind: 'ice', name: '🧊 Ice' };
const AD = 'You are climber number 1,000,000';
const NAMES: Record<Kind, string> = { slab: 'a still one', belt: 'a conveyor belt', lift: 'a lift', bridge: 'a bridge of falling blocks', slide: 'a slider', sink: 'one that sinks', roll: 'a roller with pegs', spin: 'one that turns', tick: 'a block that turns over' };

/** A world that keeps what is on each platform, and what was done to it. */
function world(on: Record<number, Partial<Here>> = {}, opts: { chairs?: 0 | 1 | 2 | 3; held?: Named[]; refused?: string[] } = {}) {
  const here = new Map<number, Here>(Object.entries(on).map(([i, h]) => [Number(i), { ...NOTHING, ...h }]));
  const held: Named[] = [...(opts.held ?? [])];
  const did = { take: [] as string[], letGo: [] as string[], wash: [] as number[], shut: [] as number[], peel: [] as number[] };
  const at = (i: number) => here.get(i) ?? NOTHING;
  const change = (i: number, by: Partial<Here>) => here.set(i, { ...at(i), ...by });
  const around: Around = {
    at,
    can: (kind) => !(opts.refused ?? []).includes(kind),
    held: () => held,
    take: (kind) => { did.take.push(kind); held.push([FIRE, ICE].find((n) => n.kind === kind)!); },
    letGo: (kind) => { did.letGo.push(kind); const i = held.findIndex((n) => n.kind === kind); if (i >= 0) held.splice(i, 1); },
    wash: (p) => { did.wash.push(p); change(p, { wet: { landing: false, any: false } }); },
    shut: (p) => { did.shut.push(p); change(p, { ad: null }); },
    peel: (p) => { did.peel.push(p); change(p, { tape: null }); },
    chairs: opts.chairs ?? 0,
  };
  return { around, did };
}

const slabs = (w: Tower): Tower => ({ ...w, platforms: w.platforms.map((p) => ({ ...p, kind: 'slab' as const })) });
/** A tower with nothing moving that a reader gets up. */
function stillTower(count = 12): Tower {
  for (let seed = 1; seed <= 20; seed++) {
    const w = slabs(tower(seed, count));
    if (readsUp(w) !== null) return w;
  }
  return assert.fail('no tower of slabs among 20 seeds reads up');
}
const altered = (w: Tower, id: number, over: (p: Platform) => Partial<Platform>): Tower =>
  ({ ...w, platforms: w.platforms.map((p) => (p.id === id ? { ...p, ...over(p) } : p)) });
const ofKind = (id: number, kind: Kind) => altered(stillTower(), id, () => ({ kind }));
/** The second platform put far too high to jump to. */
const tooHigh = (id = 1) => altered(stillTower(), id, (p) => ({ y: p.y + 10 }));

/** The jump that `comes` says will do, if one will. */
function jumpFor(c: Climb): Key | null {
  const g = c.comes();
  if (g.off <= HOP.off && g.up <= HOP.up) return 'hop';
  return g.off <= LEAP.off && g.up <= LEAP.up ? 'leap' : null;
}
/** Wait until a jump will do, make it, and give what it said. A chair is ducked. */
function land(c: Climb): string {
  for (let i = 0; i < 40; i++) {
    const key = jumpFor(c);
    if (key) return c.press(key);
    c.press(c.state().chair === 0 ? 'duck' : 'wait');
  }
  return assert.fail('no jump would ever do');
}
function climbTo(c: Climb, on: number): string {
  let said = '';
  for (let i = 0; i < 60 && c.state().on < on; i++) said = land(c);
  assert.equal(c.state().on, on, `climbed to platform ${on}`);
  return said;
}
const climb = (w: Tower = stillTower(), a: Around = world().around) => {
  const c = climbInWords(w, a);
  c.start();
  return c;
};
const has = (said: string, part: string) => assert.ok(said.includes(part), `${JSON.stringify(said)} does not say ${JSON.stringify(part)}`);
const lacks = (said: string, part: string) => assert.ok(!said.includes(part), `${JSON.stringify(said)} says ${JSON.stringify(part)}`);

describe('an empty tower', () => {
  test('starts on the ground, with the platforms below the star and the next one 2 off and 2 up', () => {
    const c = climbInWords(stillTower(18), world().around);
    assert.equal(c.start(), 'You’re on the ground, 18 platforms below the star. Next, a still one: 2 off, 2 up.');
    assert.deepEqual(c.state(), { on: -1, slide: false, chair: Infinity, falls: 0, hits: 0, beats: 0, won: false });
    assert.deepEqual(c.gap(), { off: 2, up: 2 });
  });
  test('a hop from the ground lands on the first platform, and says the next one', () => {
    const c = climb();
    const said = c.press('hop');
    const g = c.gap();
    assert.deepEqual(c.comes(), g);
    assert.equal(said, `Platform 1 of 12, a still one. Next, a still one: ${g.off} off, ${g.up} up.`);
    assert.equal(c.state().on, 0);
    assert.equal(c.state().beats, 1);
  });
  test('a leap where a hop would have done lands, and says it came in too fast', () => {
    const c = climb();
    const said = c.press('leap');
    has(said, 'Platform 1 of 12, a still one.');
    has(said, 'You come in too fast, skid to the far edge and lose a beat.');
    assert.equal(c.state().on, 0);
    assert.equal(c.state().beats, 1);
  });
  test('a skid moves the tower on one beat more than the press', () => {
    const w = ofKind(1, 'lift');
    const ahead = climb(w);
    const skid = climb(w);
    const level = climb(w);
    ahead.press('hop');
    ahead.press('wait');
    level.press('hop');
    skid.press('leap');
    const seen = [ahead, skid, level].map((c) => Array.from({ length: 8 }, () => {
      const now = [c.gap(), c.comes()];
      c.press('wait');
      return now;
    }));
    assert.notDeepEqual(seen[2], seen[0], 'a beat shows on a lift');
    assert.deepEqual(seen[1], seen[0]);
  });
  for (const key of ['hop', 'leap'] as const) {
    test(`a ${key} to a platform too high is a fall, and says what is next from the ground`, () => {
      const c = climb(tooHigh());
      c.press('hop');
      const up = c.comes().up;
      assert.equal(c.press(key), `It was ${up} up by the time you got there, too high for a ${key}. You fall to the ground. Next, a still one: 2 off, 2 up.`);
      assert.equal(c.state().on, -1);
      assert.equal(c.state().falls, 1);
      assert.equal(c.state().beats, 2);
    });
    test(`a ${key} to a platform too far off is a fall that says how far it was`, () => {
      const w = stillTower();
      const one = w.platforms[0]!;
      const c = climb(altered(w, 1, () => ({ a: one.a + Math.PI, y: one.y + 1 })));
      c.press('hop');
      const g = c.comes();
      assert.ok(g.off > LEAP.off && g.up <= HOP.up, `across the column is ${g.off} off, ${g.up} up`);
      assert.equal(c.press(key), `It was ${g.off} off by the time you got there, too far for a ${key}. You fall to the ground. Next, a still one: 2 off, 2 up.`);
      assert.equal(c.state().on, -1);
    });
  }
  test('wait and duck with nothing to answer say only the next platform, duck after saying so', () => {
    const c = climb();
    c.press('hop');
    const g = c.gap();
    const next = `Next, a still one: ${g.off} off, ${g.up} up.`;
    assert.equal(c.press('wait'), next);
    assert.equal(c.press('duck'), `You duck. ${next}`);
  });
  test('wait and duck pass a beat; again and letgo pass none and move nothing', () => {
    const c = climb(dealt(3, 880));
    c.press('hop');
    const before = c.state();
    const gap = c.gap();
    const comes = c.comes();
    c.press('again');
    c.press('letgo');
    assert.deepEqual(c.state(), before);
    assert.deepEqual([c.gap(), c.comes()], [gap, comes]);
    c.press('wait');
    assert.equal(c.state().beats, before.beats + 1);
    c.press('duck');
    assert.equal(c.state().beats, before.beats + 2);
    assert.equal(c.state().on, 0);
  });
  test('has nothing to use, and pressing use only passes a beat', () => {
    const c = climb();
    c.press('hop');
    assert.equal(c.use(), null);
    c.press('use');
    assert.equal(c.state().beats, 2);
    assert.equal(c.state().on, 0);
  });
  test('a use with nothing to do says what wait does', () => {
    const used = climb();
    const waited = climb();
    used.press('hop');
    waited.press('hop');
    assert.equal(used.press('use'), waited.press('wait'));
    assert.deepEqual(used.state(), waited.state());
  });
  test('says there is nothing to let go of', () => {
    const c = climb();
    has(c.press('letgo'), 'You aren’t holding anything.');
  });
  for (const kind of ['bridge', 'roll', 'tick'] as const) {
    test(`says a next platform of kind ${kind} is ${NAMES[kind]}, which is not going anywhere`, () => {
      const c = climb(ofKind(1, kind));
      c.press('hop');
      const g = c.gap();
      assert.deepEqual(c.comes(), g);
      assert.equal(c.press('again'), `Next, ${NAMES[kind]}: ${g.off} off, ${g.up} up.`);
    });
  }
  test('says each next platform by its kind, its gap and the way it is going', () => {
    let going = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const w = dealt(seed, 880);
      const c = climb(w);
      for (let i = 0; i < 200 && !c.state().won; i++) {
        const next = c.state().on + 1;
        const g = c.gap();
        const m = c.comes();
        assert.ok(Number.isInteger(g.off) && Number.isInteger(g.up) && g.off >= 1 && g.up >= 0, JSON.stringify(g));
        const way = [m.off < g.off ? 'coming closer' : m.off > g.off ? 'moving away' : '', m.up > g.up ? 'rising' : m.up < g.up ? 'dropping' : ''].filter(Boolean).join(' and ');
        if (way) going++;
        const name = next === w.platforms.length ? 'the top' : NAMES[w.platforms[next]!.kind];
        has(c.press('again'), `Next, ${name}: ${g.off} off, ${g.up} up${way ? `, ${way}` : ''}.`);
        c.press(jumpFor(c) ?? 'wait');
      }
    }
    assert.ok(going > 0, 'something on six towers is on the move');
  });
  test('says the same words for the same tower, world and presses', () => {
    const presses: Key[] = ['hop', 'again', 'wait', 'hop', 'leap', 'duck', 'use', 'letgo', 'hop', 'hop', 'leap', 'wait', 'wait', 'hop'];
    const told = () => {
      const c = climbInWords(dealt(4, 880), world({}, { chairs: 3 }).around);
      return [c.start(), ...presses.map((k) => c.press(k))];
    };
    assert.deepEqual(told(), told());
  });
});

describe('a belt and a sink', () => {
  test('a belt counts down, and carries off whoever is on it on the third press there', () => {
    const c = climb(ofKind(2, 'belt'));
    const landed = climbTo(c, 2);
    has(landed, 'Platform 3 of 12, a conveyor belt.');
    has(landed, 'The belt drops you in 3 beats.');
    const g = c.gap();
    assert.equal(c.press('wait'), `The belt drops you in 2 beats. Next, a still one: ${g.off} off, ${g.up} up.`);
    c.press('again');
    has(c.press('duck'), 'The belt drops you next beat.');
    has(c.press('wait'), 'The belt carries you off the end. You fall to the ground.');
    assert.equal(c.state().on, -1);
    assert.equal(c.state().falls, 1);
  });
  test('a sink says it is sinking from the landing on, and goes under on the fourth press there', () => {
    const c = climb(ofKind(2, 'sink'));
    has(climbTo(c, 2), 'You’re sinking.');
    has(c.press('wait'), 'You’re sinking.');
    has(c.press('wait'), 'You’re sinking.');
    has(c.press('wait'), 'It goes under next beat.');
    assert.equal(c.state().on, 2);
    has(c.press('wait'), 'It sinks out from under you. You fall to the ground.');
    assert.equal(c.state().on, -1);
    assert.equal(c.state().falls, 1);
  });
});

describe('a bridge, a roller and a turning block', () => {
  test('a bridge says its blocks are falling from the landing on, and goes on the third press there', () => {
    const c = climb(ofKind(2, 'bridge'));
    const landed = climbTo(c, 2);
    has(landed, 'Platform 3 of 12, a bridge of falling blocks.');
    has(landed, 'The blocks are falling.');
    const g = c.gap();
    assert.equal(c.press('wait'), `The blocks are falling. Next, a still one: ${g.off} off, ${g.up} up.`);
    c.press('again');
    has(c.press('duck'), 'The last block goes next beat.');
    assert.equal(c.state().on, 2);
    has(c.press('wait'), 'The bridge falls out from under you. You fall to the ground.');
    assert.equal(c.state().on, -1);
    assert.equal(c.state().falls, 1);
  });
  for (const [kind, does, drops] of [['roll', 'It rolls you off', 'It rolls you off.'], ['tick', 'It turns over', 'It turns over and tips you off.']] as const) {
    test(`${NAMES[kind]} counts down from 4 beats, and throws off whoever is on it on the fourth press there`, () => {
      const c = climb(ofKind(2, kind));
      const landed = climbTo(c, 2);
      has(landed, `Platform 3 of 12, ${NAMES[kind]}.`);
      has(landed, `${does} in 4 beats.`);
      const g = c.gap();
      const next = `Next, a still one: ${g.off} off, ${g.up} up.`;
      assert.equal(c.press('wait'), `${does} in 3 beats. ${next}`);
      c.press('again');
      c.press('letgo');
      assert.equal(c.press('use'), `${does} in 2 beats. ${next}`);
      has(c.press('duck'), `${does} next beat.`);
      assert.equal(c.state().on, 2);
      has(c.press('wait'), `${drops} You fall to the ground.`);
      assert.equal(c.state().on, -1);
      assert.equal(c.state().falls, 1);
    });
  }
  for (const [kind, stays] of [['belt', 2], ['bridge', 2], ['roll', 3], ['tick', 3]] as const) {
    test(`a jump on the last press there gets off ${NAMES[kind]}`, () => {
      const c = climb(ofKind(2, kind));
      climbTo(c, 2);
      for (let i = 0; i < stays; i++) c.press('wait');
      const key = jumpFor(c);
      assert.ok(key);
      c.press(key);
      assert.deepEqual([c.state().on, c.state().falls], [3, 0]);
    });
  }
});

/** The five that drop whoever stays: the presses there that warn before the one that drops, what landing says, and what the last warning says. */
const DROPPING = [
  ['belt', 2, 'The belt drops you in 3 beats.', 'The belt drops you next beat.'],
  ['sink', 3, 'You’re sinking.', 'It goes under next beat.'],
  ['bridge', 2, 'The blocks are falling.', 'The last block goes next beat.'],
  ['roll', 3, 'It rolls you off in 4 beats.', 'It rolls you off next beat.'],
  ['tick', 3, 'It turns over in 4 beats.', 'It turns over next beat.'],
] as const;

describe('on the five that drop whoever stays', () => {
  /** A tower whose third platform is of a kind, and near enough to the second for a hop, so that a leap to it comes in too fast. */
  function hopAway(kind: Kind): Tower {
    for (let seed = 1; seed <= 60; seed++) {
      const w = altered(slabs(tower(seed, 12)), 2, () => ({ kind }));
      const c = climb(w);
      for (let i = 0; i < 2; i++) c.press(jumpFor(c) ?? 'wait');
      if (c.state().on === 1 && jumpFor(c) === 'hop') return w;
    }
    return assert.fail('no tower among 60 seeds has its third platform a hop away');
  }
  for (const [kind, stays, first, last] of DROPPING) {
    test(`${NAMES[kind]} says its last warning in place of the one before it`, () => {
      const c = climb(ofKind(2, kind));
      climbTo(c, 2);
      for (let i = 1; i < stays; i++) c.press('wait');
      const said = c.press('wait');
      has(said, last);
      lacks(said, first);
      lacks(said, ' in 2 beats.');
    });
    test(`again on ${NAMES[kind]} says the warning once more`, () => {
      const c = climb(ofKind(2, kind));
      climbTo(c, 2);
      has(c.press('again'), first);
      for (let i = 0; i < stays; i++) c.press('wait');
      has(c.press('again'), last);
      assert.equal(c.state().on, 2);
    });
    test(`the beat a leap loses on landing is not a press on ${NAMES[kind]}`, () => {
      const c = climb(hopAway(kind));
      climbTo(c, 1);
      const landed = c.press('leap');
      has(landed, 'You come in too fast, skid to the far edge and lose a beat.');
      has(landed, first);
      for (let i = 1; i < stays; i++) lacks(c.press('wait'), last);
      has(c.press('wait'), last);
      assert.equal(c.state().on, 2);
    });
  }
  test('one that sinks is 0.5 lower for each press spent on it, and the gap is from where it has sunk to', () => {
    const c = climb(ofKind(2, 'sink'));
    climbTo(c, 2);
    const [gap, comes] = [c.gap(), c.comes()];
    c.press('again');
    c.press('letgo');
    assert.deepEqual([c.gap(), c.comes()], [gap, comes]);
    c.press('wait');
    c.press('wait');
    /* 1 lower is between one and two `up`, by how it rounds. */
    for (const [now, was] of [[c.gap(), gap], [c.comes(), comes]] as const) {
      assert.equal(now.off, was.off);
      assert.ok(now.up === was.up + 1 || now.up === was.up + 2, `${was.up} up, and then ${now.up}`);
    }
  });
});

describe('the top', () => {
  test('landing on it wins, and every press after says nothing and changes nothing', () => {
    const w = stillTower();
    const c = climb(w);
    climbTo(c, w.platforms.length - 1);
    has(c.press('again'), 'Next, the top:');
    const said = land(c);
    has(said, 'You made the top. The star is yours!');
    assert.equal(c.state().won, true);
    const end = c.state();
    for (const key of ['hop', 'leap', 'wait', 'duck', 'use', 'letgo', 'again'] as const) assert.equal(c.press(key), '', key);
    assert.deepEqual(c.state(), end);
  });
  test('readsUp is the number of presses a reader takes who jumps whenever comes says it will do', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const w = dealt(seed, 880);
      const c = climb(w);
      let presses = 0;
      while (!c.state().won && presses < 6 * w.platforms.length + 6) {
        c.press(jumpFor(c) ?? 'wait');
        presses++;
      }
      assert.equal(c.state().won, true, `seed ${seed}`);
      assert.equal(readsUp(w), presses, `seed ${seed}`);
    }
  });
  test('readsUp is null where no reader gets up', () => {
    assert.equal(readsUp(tooHigh()), null);
  });
});

describe('with words and reactions on a platform', () => {
  test('reads what is said on landing and again', () => {
    const c = climb(stillTower(), world({ 0: { said: 'OK here is the castle' } }).around);
    const said = c.press('hop');
    const g = c.gap();
    assert.equal(said, `Platform 1 of 12, a still one. Next, a still one: ${g.off} off, ${g.up} up. It reads: “OK here is the castle”`);
    has(c.press('again'), 'It reads: “OK here is the castle”');
  });
  for (const [near, key] of [[true, 'hop'], [false, 'leap']] as const) {
    test(`a ${key} comes down on the ${near ? 'near' : 'far'} side and takes the reaction there`, () => {
      const { around, did } = world({ 0: { item: { ...FIRE, near } } });
      const c = climb(stillTower(), around);
      has(c.press(key), 'You run into it: 🔥 Fire is circling you. It sends in 5 seconds.');
      assert.deepEqual(did.take, ['fire']);
    });
  }
  for (const [near, key] of [[false, 'hop'], [true, 'leap']] as const) {
    test(`a ${key} that comes down on the other side says the reaction, and use takes it`, () => {
      const { around, did } = world({ 0: { item: { ...FIRE, near } } });
      const c = climb(stillTower(), around);
      has(c.press(key), '🔥 Fire is on the other side.');
      assert.deepEqual(did.take, []);
      assert.deepEqual(c.use(), { does: 'take', label: 'Take 🔥 Fire' });
      has(c.press('use'), '🔥 Fire is circling you. It sends in 5 seconds.');
      assert.deepEqual(did.take, ['fire']);
      assert.equal(c.use(), null);
      lacks(c.press('again'), 'on the other side');
      c.press('use');
      assert.deepEqual(did.take, ['fire']);
    });
  }
  for (const [why, refused, held] of [['that cannot be taken', ['fire'], []], ['held already', [], [FIRE]]] as const) {
    test(`a reaction ${why} is not said, not offered and not taken`, () => {
      for (const near of [true, false]) {
        const { around, did } = world({ 0: { item: { ...FIRE, near } } }, { refused: [...refused], held: [...held] });
        const c = climb(stillTower(), around);
        lacks(c.press('hop'), '🔥 Fire');
        lacks(c.press('again'), '🔥 Fire');
        assert.equal(c.use(), null);
        assert.deepEqual(did.take, []);
      }
    });
  }
  test('letgo lets the latest held go', () => {
    const { around, did } = world({}, { held: [ICE, FIRE] });
    const c = climb(stillTower(), around);
    has(c.press('letgo'), 'You let go of 🔥 Fire.');
    assert.deepEqual(did.letGo, ['fire']);
    assert.equal(c.state().beats, 0);
  });
  test('a fall lets go of everything held, and says it got away', () => {
    const { around, did } = world({}, { held: [ICE, FIRE] });
    const c = climb(tooHigh(), around);
    c.press('hop');
    const said = c.press('hop');
    assert.deepEqual([...did.letGo].sort(), ['fire', 'ice']);
    const fell = said.indexOf('You fall to the ground.');
    assert.ok(fell >= 0 && said.indexOf('🔥 Fire got away.') > fell && said.indexOf('🧊 Ice got away.') > fell, said);
  });
  test('reaching the top lets go of none', () => {
    const { around, did } = world({}, { held: [FIRE] });
    const w = stillTower();
    const c = climb(w, around);
    climbTo(c, w.platforms.length - 1);
    const said = land(c);
    assert.equal(c.state().won, true);
    lacks(said, 'got away');
    assert.deepEqual(did.letGo, []);
  });
});

describe('the order of the sentences', () => {
  const inOrder = (said: string, parts: string[]) => {
    const at = parts.map((part) => { has(said, part); return said.indexOf(part); });
    assert.deepEqual(at, [...at].sort((a, b) => a - b), said);
  };
  test('a landing says what happened, then what is about to, then the next platform, then what is on this one', () => {
    const { around } = world({ 0: { said: 'hello', ad: AD, wet: { landing: true, any: true }, tape: 'a Goomba', item: { ...FIRE, near: false } } });
    const c = climb(ofKind(0, 'sink'), around);
    inOrder(c.press('leap'), [
      'Platform 1 of 12, one that sinks.',
      'You come in too fast, skid to the far edge and lose a beat.',
      `You land on an ad and it shuts: “${AD}”`,
      'You land in goop.',
      'Tape peels off: it said “a Goomba”.',
      'You run into it: 🔥 Fire is circling you. It sends in 5 seconds.',
      'You’re sinking.',
      'Next, ',
      'It reads: “hello”',
    ]);
  });
  test('what is on a platform comes after the next one', () => {
    const { around } = world({ 0: { said: 'hello', ad: AD, item: { ...FIRE, near: false } } });
    const c = climb(stillTower(), around);
    const landed = c.press('hop');
    for (const said of [landed, c.press('again')]) {
      for (const part of ['It reads: “hello”', `An ad is in your way: “${AD}”`, '🔥 Fire is on the other side.']) inOrder(said, ['Next, ', part]);
    }
  });
  test('a chair left behind is said before the platform landed on', () => {
    const c = climb(stillTower(), world({}, { chairs: 1 }).around);
    climbTo(c, 2);
    for (let i = 0; i < 12 && c.state().chair !== 0; i++) c.press('wait');
    assert.equal(c.state().chair, 0);
    const said = land(c);
    assert.ok(said.startsWith('The chair hits where you were standing. Platform 4 of 12, a still one.'), said);
  });
});

describe('with an ad', () => {
  const ad = () => world({ 0: { ad: AD } });
  test('a hop onto its platform leaves it up, and a jump from there bounces off it', () => {
    for (const key of ['hop', 'leap'] as const) {
      const { around, did } = ad();
      const c = climb(stillTower(), around);
      has(c.press('hop'), `An ad is in your way: “${AD}”`);
      assert.deepEqual(did.shut, []);
      has(c.press(key), 'You bounce off the ad.');
      assert.equal(c.state().on, 0);
      assert.equal(c.state().beats, 2);
    }
  });
  test('use shoves it over the edge, and then the jump is clear', () => {
    const { around, did } = ad();
    const c = climb(stillTower(), around);
    c.press('hop');
    assert.deepEqual(c.use(), { does: 'shove', label: 'Shove the ad' });
    has(c.press('use'), 'You shove the ad over the edge.');
    assert.deepEqual(did.shut, [0]);
    land(c);
    assert.equal(c.state().on, 1);
  });
  test('a leap onto its platform lands on it and shuts it', () => {
    const { around, did } = ad();
    const c = climb(stillTower(), around);
    has(c.press('leap'), `You land on an ad and it shuts: “${AD}”`);
    assert.deepEqual(did.shut, [0]);
    assert.equal(c.state().on, 0);
  });
});

describe('with goop', () => {
  const wet = { landing: true, any: true };
  const landed = (over: Partial<Here> = {}) => {
    const w = world({ 0: { wet, said: 'slick words', ...over } });
    const c = climb(stillTower(), w.around);
    return { c, did: w.did, said: c.press('hop') };
  };
  test('landing where it is wet slides', () => {
    const { c, said } = landed();
    has(said, 'You land in goop.');
    has(said, 'You’re sliding!');
    assert.equal(c.state().slide, true);
  });
  test('a slider who neither jumps off nor washes it slides off the edge and falls', () => {
    for (const key of ['wait', 'duck'] as const) {
      const { c } = landed();
      has(c.press(key), 'You slide off the edge.');
      assert.equal(c.state().on, -1, key);
      assert.equal(c.state().falls, 1, key);
    }
  });
  test('jumping off keeps them up', () => {
    const { c } = landed();
    lacks(land(c), 'You slide off the edge.');
    assert.equal(c.state().on, 1);
    assert.equal(c.state().slide, false);
  });
  test('use washes it away, and then reads what the platform says', () => {
    const { c, did } = landed();
    assert.deepEqual(c.use(), { does: 'wash', label: 'Wash the goop' });
    const said = c.press('use');
    const washed = said.indexOf('You wash the goop away.');
    assert.ok(washed >= 0 && said.indexOf('It reads: “slick words”') > washed, said);
    assert.deepEqual(did.wash, [0]);
    assert.equal(c.state().slide, false);
    assert.equal(c.state().on, 0);
  });
  test('goop elsewhere on the platform is only offered', () => {
    const w = world({ 0: { wet: { landing: false, any: true } } });
    const c = climb(stillTower(), w.around);
    lacks(c.press('hop'), 'goop.');
    assert.equal(c.state().slide, false);
    assert.equal(c.use()?.does, 'wash');
    c.press('wait');
    assert.equal(c.state().on, 0);
  });
});

describe('tape and use', () => {
  test('tape comes off on landing', () => {
    const { around, did } = world({ 0: { tape: 'a Goomba' } });
    const c = climb(stillTower(), around);
    has(c.press('hop'), 'Tape peels off: it said “a Goomba”.');
    assert.deepEqual(did.peel, [0]);
  });
  test('use is washing where they slide, then shoving, then taking, one at a time', () => {
    const { around } = world({ 0: { wet: { landing: true, any: true }, ad: AD, item: { ...FIRE, near: false } } });
    const c = climb(stillTower(), around);
    c.press('hop');
    const offered = [];
    for (let i = 0; i < 3; i++) {
      offered.push(c.use()?.does);
      c.press('use');
    }
    assert.deepEqual(offered, ['wash', 'shove', 'take']);
    assert.equal(c.use(), null);
  });
  test('use is shoving before washing goop elsewhere, and washing that before taking', () => {
    const { around } = world({ 0: { wet: { landing: false, any: true }, ad: AD, item: { ...FIRE, near: false } } });
    const c = climb(stillTower(), around);
    c.press('hop');
    const offered = [];
    for (let i = 0; i < 3; i++) {
      offered.push(c.use()?.does);
      c.press('use');
    }
    assert.deepEqual(offered, ['shove', 'wash', 'take']);
  });
});

describe('chairs', () => {
  const chaired = (chairs: 1 | 2 | 3, w: Tower = stillTower()) => climb(w, world({}, { chairs }).around);
  /** Wait until the chair is coming, and give what the last wait said. */
  const untilChair = (c: Climb) => {
    let said = '';
    for (let i = 0; i < 20 && c.state().chair !== 0; i++) said = c.press('wait');
    assert.equal(c.state().chair, 0, 'a chair comes');
    return said;
  };
  test('count from 6, one for each press that ends on the second platform or higher', () => {
    const c = chaired(1);
    assert.equal(c.state().chair, 6);
    c.press('wait');
    c.press('hop');
    c.press('wait');
    assert.equal(c.state().chair, 6);
    land(c);
    assert.equal(c.state().on, 1);
    assert.equal(c.state().chair, 5);
    c.press('again');
    c.press('letgo');
    assert.equal(c.state().chair, 5);
    c.press('wait');
    assert.equal(c.state().chair, 4);
  });
  test('say when one is coming', () => {
    const c = chaired(1);
    climbTo(c, 2);
    let left = c.state().chair;
    assert.ok(left > 0 && left <= 6, `${left} beats`);
    let said = '';
    while (left > 0) {
      said = c.press('wait');
      assert.equal(c.state().chair, --left);
      if (left > 0) lacks(said, 'A chair is coming at you!');
    }
    has(said, 'A chair is coming at you!');
  });
  test('a duck lets it over', () => {
    const c = chaired(1);
    climbTo(c, 2);
    untilChair(c);
    has(c.press('duck'), 'You duck. The chair goes over your head.');
    assert.deepEqual([c.state().on, c.state().falls, c.state().hits], [2, 0, 0]);
  });
  test('a jump that lands leaves it behind', () => {
    const c = chaired(1);
    climbTo(c, 2);
    untilChair(c);
    const key = jumpFor(c);
    assert.ok(key);
    has(c.press(key), 'The chair hits where you were standing.');
    assert.deepEqual([c.state().on, c.state().falls, c.state().hits], [3, 0, 0]);
  });
  test('anything else is a hit and a fall', () => {
    for (const key of ['wait', 'use'] as const) {
      const c = chaired(1);
      climbTo(c, 2);
      untilChair(c);
      has(c.press(key), 'The chair hits you.');
      assert.deepEqual([c.state().on, c.state().falls, c.state().hits], [-1, 1, 1], key);
      assert.equal(c.state().chair, 6, key);
    }
  });
  for (const [chairs, least, most] of [[1, 5, 9], [2, 4, 7], [3, 3, 5]] as const) {
    test(`with ${chairs}, a duck or a jump that lands leaves the next ${least} to ${most} presses on`, () => {
      const c = chaired(chairs);
      climbTo(c, 2);
      untilChair(c);
      for (let turn = 0; turn < 12; turn++) {
        c.press('duck');
        const left = c.state().chair;
        assert.ok(left >= least && left <= most, `turn ${turn}: ${left} presses`);
        for (let i = 0; i < left; i++) c.press('wait');
        assert.equal(c.state().chair, 0, `turn ${turn}`);
      }
      const key = jumpFor(c);
      assert.ok(key);
      c.press(key);
      const left = c.state().chair;
      assert.ok(left >= least && left <= most, `after a jump: ${left} presses`);
    });
  }
  test('count from 6 again after a fall', () => {
    const c = chaired(1, tooHigh(3));
    climbTo(c, 2);
    c.press('hop');
    assert.equal(c.state().on, -1);
    assert.equal(c.state().chair, 6);
  });
  /** On a platform that must be left by the press after `stays` presses there, however the chairs stood on arriving. */
  const neverForced = (w: Tower, wet: boolean, stays: number) => {
    for (const chairs of [1, 2, 3] as const) {
      for (let early = 0; early <= 12; early++) {
        const c = climb(w, world(wet ? { 3: { wet: { landing: true, any: true } } } : {}, { chairs }).around);
        climbTo(c, 2);
        for (let i = 0; i < early; i++) c.press(c.state().chair === 0 ? 'duck' : 'wait');
        land(c);
        assert.equal(c.state().on, 3);
        for (let i = 0; i < stays; i++) c.press(c.state().chair === 0 ? 'duck' : 'wait');
        assert.equal(c.state().on, 3);
        assert.ok(c.state().chair > 0, `${chairs} chairs, ${early} beats early: a chair is coming on the press that has to leave`);
      }
    }
  };
  test('never come on the press a slide has to be answered', () => neverForced(stillTower(), true, 0));
  test('never come on the press a belt has to be answered', () => neverForced(ofKind(3, 'belt'), false, 2));
  test('never come on the press a sinking platform has to be answered', () => neverForced(ofKind(3, 'sink'), false, 3));
  test('never come on the press a bridge has to be answered', () => neverForced(ofKind(3, 'bridge'), false, 2));
  test('never come on the press a roller has to be answered', () => neverForced(ofKind(3, 'roll'), false, 3));
  test('never come on the press a turning block has to be answered', () => neverForced(ofKind(3, 'tick'), false, 3));
  /** One chair, and the fourth platform reached with the chair due on the press that has to leave it, `stays` presses after landing there. */
  const held = (w: Tower, wet: boolean, stays: number) => {
    const c = climb(w, world(wet ? { 3: { wet: { landing: true, any: true } } } : {}, { chairs: 1 }).around);
    climbTo(c, 2);
    assert.equal(c.state().chair, 4);
    for (let i = 0; i < 3 - stays; i++) c.press('wait');
    land(c);
    for (let i = 0; i < stays; i++) c.press('wait');
    assert.equal(c.state().on, 3);
    return c;
  };
  for (const [what, kind, wet, stays] of [['a slide', 'slab', true, 0], ['a belt', 'belt', false, 2], ['a bridge', 'bridge', false, 2], ['a roller', 'roll', false, 3], ['a turning block', 'tick', false, 3]] as const) {
    test(`one held back by ${what} stays at 1, and comes on the first press after`, () => {
      const c = held(ofKind(3, kind), wet, stays);
      assert.equal(c.state().chair, 1);
      const key = jumpFor(c);
      assert.ok(key);
      const said = c.press(key);
      assert.deepEqual([c.state().on, c.state().chair, c.state().hits], [4, 0, 0]);
      has(said, 'A chair is coming at you!');
    });
  }
  test('one held back by a sinking platform stays at 1', () => {
    assert.equal(held(ofKind(3, 'sink'), false, 3).state().chair, 1);
  });
  for (const [kind, , first] of DROPPING) {
    test(`one coming is said before the countdown of ${NAMES[kind]}`, () => {
      const c = climb(ofKind(3, kind), world({}, { chairs: 1 }).around);
      climbTo(c, 2);
      for (let i = 0; i < 3; i++) c.press('wait');
      const said = land(c);
      assert.deepEqual([c.state().on, c.state().chair], [3, 0]);
      has(said, 'A chair is coming at you!');
      has(said, first);
      assert.ok(said.indexOf('A chair is coming at you!') < said.indexOf(first), said);
    });
  }
  for (const kind of ['slab', 'spin', 'slide', 'lift'] as const) {
    test(`on a dry platform of kind ${kind}, duck is always safe`, () => {
      const c = chaired(3, ofKind(2, kind));
      climbTo(c, 2);
      const { falls, hits } = c.state();
      for (let i = 0; i < 40; i++) c.press('duck');
      assert.deepEqual([c.state().on, c.state().falls, c.state().hits], [2, falls, hits]);
    });
  }
});
