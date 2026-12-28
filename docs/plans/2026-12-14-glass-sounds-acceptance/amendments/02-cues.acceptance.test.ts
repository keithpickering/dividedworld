/**
 * Acceptance (the glass sounds plan, Task 1): the cue table. The names of the first 26 cues, the voice of each, what a cue varies by
 * and its varied name, the lookup in an instance's map, the grace ticks of a held reaction and the landing sound's delay.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test engine/ui/glass/cues.acceptance.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  GLASS_CUES, LAND_LEAD_MS, STAMP_IMPACT, STAMP_MS, cueName, cuePlay, graceTicks, landDelay, voiceOf,
  type CuePlay, type CueVariant, type GlassCue,
} from './cues.ts';

const NAMES: readonly string[] = [
  'react.press', 'react.tick', 'react.undo', 'react.land', 'picker.open', 'picker.close',
  'menu.open', 'menu.back', 'tab.major', 'tab.minor', 'pane.screen', 'pane.strip',
  'dialog.open', 'dialog.close', 'dialog.confirm', 'btn.primary', 'btn.secondary', 'btn.quiet',
  'dead', 'toggle.on', 'toggle.off', 'step', 'toast', 'refusal', 'pane.open', 'pane.close',
];

const M: Record<string, string> = {
  'btn.primary': 'g.primary', 'react.press': 'g.press', 'react.press:calmPositive': 'g.press-cp',
  'tab.major:0': 'g.tab-0', 'tab.major:1': 'g.tab-1', 'tab.major:3': 'g.tab-3', 'step': 'g.step',
  'dialog.open:smooth': 'g.open-smooth', 'dialog.open:still': 'g.open-still', 'pane.screen:smooth:left': 'g.screen-sl',
  'toast': 'g.toast', 'dead': '',
};

test('GLASS_CUES starts with the first 26 names in order, no two alike, and the constants are as named', () => {
  assert.deepEqual(GLASS_CUES.slice(0, 26), NAMES);
  assert.equal(new Set(GLASS_CUES).size, GLASS_CUES.length);
  assert.deepEqual({ ...STAMP_MS }, { smooth: 720, snappy: 480 });
  assert.equal(STAMP_IMPACT, 0.32);
  assert.equal(LAND_LEAD_MS, 150);
});

const EVENT = ['react.tick', 'react.land', 'toast', 'refusal'];
const PANE = ['menu.back', 'pane.screen', 'pane.strip', 'dialog.close', 'pane.close'];
for (const cue of NAMES) {
  const want = EVENT.includes(cue) ? 'event' : PANE.includes(cue) ? 'pane' : 'hand';
  test(`voiceOf(${cue}) is ${want}`, () => {
    assert.equal(voiceOf(cue as GlassCue), want);
  });
}

const ROWS = {
  hand: { group: 'glass.hand', voices: 1, fadeMs: 40, lateMs: 120 },
  pane: { group: 'glass.pane', voices: 1, fadeMs: 60, lateMs: 250 },
  event: { group: 'glass.event', voices: 4, fadeMs: 0, lateMs: 250 },
} as const;

for (const cue of NAMES) {
  test(`a play for ${cue} carries its voice's row and is captioned only for an event cue`, () => {
    const voice = voiceOf(cue as GlassCue);
    const play = cuePlay({ [cue]: 'k.x' }, cue as GlassCue);
    assert.deepEqual(play, { key: 'k.x', ...ROWS[voice], captioned: voice === 'event' });
  });
}

test('exact plays', () => {
  assert.deepEqual(cuePlay(M, 'btn.primary'), { key: 'g.primary', group: 'glass.hand', voices: 1, fadeMs: 40, lateMs: 120, captioned: false });
  assert.deepEqual(cuePlay(M, 'toast'), { key: 'g.toast', group: 'glass.event', voices: 4, fadeMs: 0, lateMs: 250, captioned: true });
});

const lookups: readonly (readonly [string, GlassCue, CueVariant | undefined, string | null])[] = [
  ['btn.primary', 'btn.primary', undefined, 'g.primary'],
  ['btn.primary with every field set', 'btn.primary', { step: 3, quadrant: 'calmPositive', feel: 'snappy' }, 'g.primary'],
  ['btn.quiet', 'btn.quiet', undefined, null],
  ['dead', 'dead', undefined, null],
  ['react.press calmPositive', 'react.press', { quadrant: 'calmPositive' }, 'g.press-cp'],
  ['react.press excitedNegative', 'react.press', { quadrant: 'excitedNegative' }, 'g.press'],
  ['react.press', 'react.press', undefined, 'g.press'],
  ['react.land calmPositive', 'react.land', { quadrant: 'calmPositive' }, null],
  ['tab.major 0', 'tab.major', { step: 0 }, 'g.tab-0'],
  ['tab.major 2', 'tab.major', { step: 2 }, 'g.tab-1'],
  ['tab.major 3', 'tab.major', { step: 3 }, 'g.tab-3'],
  ['tab.major 3.9', 'tab.major', { step: 3.9 }, 'g.tab-3'],
  ['tab.major 40', 'tab.major', { step: 40 }, 'g.tab-3'],
  ['tab.major -1', 'tab.major', { step: -1 }, null],
  ['tab.major', 'tab.major', undefined, null],
  ['step 5', 'step', { step: 5 }, 'g.step'],
  ['step NaN', 'step', { step: NaN }, 'g.step'],
  ['dialog.open smooth', 'dialog.open', { feel: 'smooth' }, 'g.open-smooth'],
  ['dialog.open null', 'dialog.open', { feel: null }, 'g.open-still'],
  ['dialog.open', 'dialog.open', undefined, 'g.open-still'],
  ['dialog.open snappy', 'dialog.open', { feel: 'snappy' }, null],
  ['pane.screen smooth left', 'pane.screen', { feel: 'smooth', side: 'left' }, 'g.screen-sl'],
  ['pane.screen smooth right', 'pane.screen', { feel: 'smooth', side: 'right' }, null],
  ['pane.screen null left', 'pane.screen', { feel: null, side: 'left' }, null],
];
for (const [label, cue, variant, key] of lookups) {
  test(`cuePlay(M, ${label}) is ${key === null ? 'null' : key}`, () => {
    const got = cuePlay(M, cue, variant);
    if (key === null) {
      assert.equal(got, null);
      // a lookup that finds nothing must not disturb one that does
      assert.equal(cuePlay(M, 'btn.primary')?.key, 'g.primary');
    } else {
      assert.equal(got?.key, key);
    }
  });
}

test('cuePlay(undefined, btn.primary) is null, and a map that has it is not', () => {
  assert.equal(cuePlay(undefined, 'btn.primary'), null);
  assert.equal(cuePlay(M, 'btn.primary')?.key, 'g.primary');
});

const names: readonly (readonly [GlassCue, CueVariant | undefined, string])[] = [
  ['pane.strip', { feel: 'snappy' }, 'pane.strip:snappy:right'],
  ['pane.screen', undefined, 'pane.screen:still:right'],
  ['pane.screen', { feel: 'smooth', side: 'left' }, 'pane.screen:smooth:left'],
  ['pane.strip', { feel: null, side: 'left' }, 'pane.strip:still:left'],
  ['react.tick', { step: 2.5 }, 'react.tick:2'],
  ['toast', { step: 2 }, 'toast'],
  ['react.press', { quadrant: 'calmPositive' }, 'react.press:calmPositive'],
  ['react.land', { quadrant: 'excitedNegative' }, 'react.land:excitedNegative'],
  ['react.press', undefined, 'react.press'],
  ['react.press', { quadrant: 'a:b' }, 'react.press:a:b'],
  ['tab.major', { step: 3 }, 'tab.major:3'],
  ['tab.minor', { step: 0 }, 'tab.minor:0'],
  ['tab.minor', { step: -0 }, 'tab.minor:0'],
  ['step', { step: 7.99 }, 'step:7'],
  ['step', { step: 1e9 }, 'step:1000000000'],
  ['step', { step: -1 }, 'step'],
  ['step', { step: NaN }, 'step'],
  ['step', { step: Infinity }, 'step'],
  ['step', { step: -Infinity }, 'step'],
  ['step', undefined, 'step'],
  ['dialog.open', { feel: 'smooth' }, 'dialog.open:smooth'],
  ['dialog.close', { feel: 'snappy' }, 'dialog.close:snappy'],
  ['dialog.close', { feel: null }, 'dialog.close:still'],
  ['dialog.close', undefined, 'dialog.close:still'],
  ['btn.primary', { step: 3, quadrant: 'q', feel: 'smooth', side: 'left' }, 'btn.primary'],
  ['dialog.confirm', { feel: 'smooth' }, 'dialog.confirm'],
  ['react.tick', { quadrant: 'q', feel: 'smooth', side: 'left' }, 'react.tick'],
  ['tab.major', { quadrant: 'q', feel: 'smooth', side: 'left' }, 'tab.major'],
  ['pane.screen', { step: 4, quadrant: 'q' }, 'pane.screen:still:right'],
  ['dialog.open', { step: 4, quadrant: 'q', side: 'left' }, 'dialog.open:still'],
  ['react.press', { step: 4, feel: 'smooth', side: 'left' }, 'react.press'],
];
for (const [cue, variant, want] of names) {
  test(`cueName(${cue}, ${JSON.stringify(variant)}) is ${want}`, () => {
    assert.equal(cueName(cue, variant), want);
  });
}

test('a cue that varies by step finds the highest named step at or below it, else its bare value', () => {
  const map = { 'tab.minor': 'bare', 'tab.minor:2': 'two', 'tab.minor:5': 'five', 'tab.minor:x': 'x', 'tab.minor:1.5': 'frac' };
  const at = (step?: number) => cuePlay(map, 'tab.minor', step === undefined ? undefined : { step })?.key;
  assert.equal(at(0), 'bare');
  assert.equal(at(1), 'bare');
  assert.equal(at(2), 'two');
  assert.equal(at(4.5), 'two');
  assert.equal(at(5), 'five');
  assert.equal(at(1e9), 'five');
  assert.equal(at(-0), 'bare');
  assert.equal(at(-0.5), 'bare');
  assert.equal(at(Infinity), 'bare');
  assert.equal(at(), 'bare');
  assert.equal(cuePlay({ 'tab.minor:2': 'two' }, 'tab.minor', { step: 1 }), null);
  assert.equal(cuePlay({ 'tab.minor:2': 'two' }, 'tab.minor', { step: 2 })?.key, 'two');
  assert.equal(cuePlay({ 'tab.minor:2': 'two' }, 'tab.minor'), null);
  assert.equal(cuePlay({ 'tab.minor:2': 'two' }, 'tab.minor', { step: Infinity }), null);
});

test('an empty-string value is not named: the lookup falls through it', () => {
  const map = { 'tab.major': 'bare', 'tab.major:3': '', 'react.press': '', 'react.press:q': 'q' };
  assert.equal(cuePlay(map, 'tab.major', { step: 3 })?.key, 'bare');
  assert.equal(cuePlay(map, 'react.press'), null);
  assert.equal(cuePlay(map, 'react.press', { quadrant: 'q' })?.key, 'q');
  assert.equal(cuePlay({ 'dialog.open:smooth': '', 'dialog.open': 'bare' }, 'dialog.open', { feel: 'smooth' })?.key, 'bare');
});

test('a cue that does not step falls back to its bare name when the varied name is not named', () => {
  assert.equal(cuePlay({ 'pane.strip': 'bare' }, 'pane.strip', { feel: 'snappy', side: 'left' })?.key, 'bare');
  assert.equal(cuePlay({ 'pane.strip': 'bare', 'pane.strip:snappy:left': 'sl' }, 'pane.strip', { feel: 'snappy', side: 'left' })?.key, 'sl');
  assert.equal(cuePlay({ 'pane.strip:still:right': 'sr' }, 'pane.strip')?.key, 'sr');
});

test('a quadrant with a colon in it is part of the name', () => {
  assert.equal(cuePlay({ 'react.press:a:b': 'colon', 'react.press': 'bare' }, 'react.press', { quadrant: 'a:b' })?.key, 'colon');
});

test('a key inherited from a prototype is never named; with a map {} every cue is null', () => {
  const variants: (CueVariant | undefined)[] = [undefined, { step: 3, quadrant: 'toString', feel: 'smooth', side: 'left' }];
  for (const cue of GLASS_CUES) {
    for (const v of variants) assert.equal(cuePlay({}, cue, v), null, `${cue}`);
  }
  assert.ok(GLASS_CUES.length >= 26);
  const inherited = Object.create({ 'btn.primary': 'inherited', 'tab.major:0': 'inherited' }) as Record<string, string>;
  assert.equal(cuePlay(inherited, 'btn.primary'), null);
  assert.equal(cuePlay(inherited, 'tab.major', { step: 5 }), null);
  const own = Object.assign(Object.create({ 'btn.primary': 'inherited' }), { 'btn.primary': 'own' }) as Record<string, string>;
  assert.equal(cuePlay(own, 'btn.primary')?.key, 'own');
});

test('a map with no prototype works, as does a frozen one', () => {
  const bare = Object.assign(Object.create(null), { 'btn.primary': 'np', 'tab.major:1': 'np1' }) as Record<string, string>;
  assert.equal(cuePlay(bare, 'btn.primary')?.key, 'np');
  assert.equal(cuePlay(bare, 'tab.major', { step: 9 })?.key, 'np1');
  assert.equal(cuePlay(bare, 'btn.quiet'), null);
  assert.equal(cuePlay(Object.freeze({ ...M }), 'toast')?.key, 'g.toast');
});

test('cuePlay does not change the map or the variant it is given', () => {
  const map = { ...M };
  const variant = Object.freeze({ step: 3, quadrant: 'calmPositive', feel: 'smooth' as const, side: 'left' as const });
  const before = JSON.stringify(map);
  for (const cue of GLASS_CUES) cuePlay(map, cue, variant);
  assert.equal(JSON.stringify(map), before);
  assert.equal(cuePlay(map, 'btn.primary', variant)?.key, 'g.primary');
});

test('cuePlay never throws and never returns a key that is not a value of the map, across every cue, map and variant', () => {
  const maps: (Readonly<Record<string, string>> | undefined)[] = [
    undefined, {}, M,
    Object.fromEntries(NAMES.map((n) => [n, '']) as [string, string][]),
    Object.fromEntries(NAMES.map((n) => [n, `v.${n}`]) as [string, string][]),
    Object.fromEntries(NAMES.flatMap((n) => [[n, `b.${n}`], [`${n}:0`, `z.${n}`], [`${n}:2`, `t.${n}`], [`${n}:smooth`, `s.${n}`], [`${n}:still:right`, `r.${n}`], [`${n}:q`, `q.${n}`]]) as [string, string][]),
  ];
  const variants: (CueVariant | undefined)[] = [
    undefined, {}, { step: 0 }, { step: -0 }, { step: 1 }, { step: 2.5 }, { step: -1 }, { step: NaN }, { step: Infinity }, { step: -Infinity },
    { step: 1e9 }, { step: Number.MAX_SAFE_INTEGER }, { quadrant: 'q' }, { quadrant: 'a:b' }, { quadrant: '' }, { quadrant: 'toString' },
    { feel: 'smooth' }, { feel: 'snappy' }, { feel: null }, { side: 'left' }, { side: 'right' },
    { feel: 'smooth', side: 'left' }, { feel: null, side: 'right' }, { step: 3, quadrant: 'q', feel: 'snappy', side: 'left' },
  ];
  let found = 0;
  for (const map of maps) {
    const values = new Set(map === undefined ? [] : Object.values(map));
    for (const cue of GLASS_CUES) {
      for (const variant of variants) {
        let got: CuePlay | null = null;
        assert.doesNotThrow(() => { got = cuePlay(map, cue, variant); }, `${cue} ${JSON.stringify(variant)}`);
        if (got !== null) {
          found += 1;
          const play: CuePlay = got;
          assert.ok(values.has(play.key) && play.key !== '', `${cue} ${JSON.stringify(variant)} gave ${play.key}`);
          const voice = voiceOf(cue);
          assert.deepEqual(play, { key: play.key, ...ROWS[voice], captioned: voice === 'event' });
        }
      }
    }
  }
  assert.ok(found > 100, `only ${found} plays were found`);
  for (const cue of GLASS_CUES) assert.equal(cuePlay(undefined, cue), null);
});

test('graceTicks', () => {
  const rows: readonly (readonly [number, readonly { inMs: number; step: number }[]])[] = [
    [5000, [{ inMs: 2000, step: 1 }, { inMs: 3000, step: 2 }, { inMs: 4000, step: 3 }]],
    [3000.5, [{ inMs: 0.5, step: 1 }, { inMs: 1000.5, step: 2 }, { inMs: 2000.5, step: 3 }]],
    [3000, [{ inMs: 1000, step: 2 }, { inMs: 2000, step: 3 }]],
    [2500, [{ inMs: 500, step: 2 }, { inMs: 1500, step: 3 }]],
    [1000, []], [0, []], [-200, []], [NaN, []],
  ];
  for (const [due, want] of rows) assert.deepEqual(graceTicks(due), want, `due in ${due}`);
});

test('graceTicks is soonest first, with steps 1 to 3, and never offers a tick at or before now', () => {
  for (let due = -500; due <= 7000; due += 37.5) {
    const got = graceTicks(due);
    assert.ok(got.length <= 3);
    got.forEach((tick, i) => {
      assert.ok(tick.inMs > 0 && tick.inMs < due, `${due}`);
      assert.equal(tick.step, got[0]!.step + i);
      if (i > 0) assert.ok(tick.inMs > got[i - 1]!.inMs);
    });
    if (due > 3000) assert.equal(got.length, 3, `${due}`);
  }
  assert.deepEqual(graceTicks(5000).map((t) => t.step), [1, 2, 3]);
});

test('landDelay', () => {
  const rows: readonly (readonly ['smooth' | 'snappy' | null, number, number])[] = [
    ['smooth', 0, 80], ['snappy', 0, 4], ['smooth', 300, 380], ['snappy', 140, 144], [null, 0, 0], [null, 300, 0],
  ];
  for (const [feel, exit, want] of rows) assert.equal(landDelay(feel, exit), want, `${feel} ${exit}`);
});

test('landDelay is the stamp\'s hit less the lead, rounded, plus the picker\'s exit, and a null feel is 0 whatever the exit', () => {
  for (const exit of [0, 1, 90, 300, 1000]) {
    assert.equal(landDelay('smooth', exit), Math.round(Math.max(0, STAMP_MS.smooth * STAMP_IMPACT - LAND_LEAD_MS)) + exit);
    assert.equal(landDelay('snappy', exit), Math.round(Math.max(0, STAMP_MS.snappy * STAMP_IMPACT - LAND_LEAD_MS)) + exit);
    assert.equal(landDelay(null, exit), 0);
  }
  assert.ok(landDelay('smooth', 0) > landDelay('snappy', 0));
});
