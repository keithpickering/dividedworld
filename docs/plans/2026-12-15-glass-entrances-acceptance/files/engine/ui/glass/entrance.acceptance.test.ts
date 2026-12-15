/**
 * Acceptance (the glass entrances plan, Task 1): `entrance` and `entranceKind`, the beats and fills a screen's
 * entrance plays. It holds the role table, a full entrance's starts (head, body, compression), the pace, the gap
 * between fills, the steps, the ordering, a brief entrance, every error and the invariants for any valid list.
 * Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  ENTRANCE_ROLES,
  entrance,
  entranceKind,
  type Entrant,
  type EntranceBeat,
  type EntranceFill,
  type EntranceRole,
} from './entrance.ts';

const beat = (entrant: number, at: number, ms: number, move: EntranceBeat['move']): EntranceBeat => ({ entrant, at, ms, move });
const fill = (entrant: number, at: number, kind: EntranceFill['kind'], level: number, step: number): EntranceFill => ({
  entrant,
  at,
  kind,
  level,
  step,
});
const head = (role: EntranceRole): Entrant => ({ role, within: -1, head: true });
const body = (role: EntranceRole, within = -1): Entrant => ({ role, within });
const many = (role: EntranceRole, n: number, within = -1): Entrant[] => Array.from({ length: n }, () => body(role, within));
const beatsOf = (e: ReturnType<typeof entrance>, entrant: number) => e.beats.filter((b) => b.entrant === entrant);
const fillsOf = (e: ReturnType<typeof entrance>, entrant: number) => e.fills.filter((f) => f.entrant === entrant);

/** The spec's worked list. */
const WORKED: Entrant[] = [head('slab'), head('title'), head('text'), body('pane'), body('heading', 3), body('text', 3), body('tag', 3)];

describe('ENTRANCE_ROLES', () => {
  test('lists the fourteen roles in the table order', () => {
    assert.deepEqual([...ENTRANCE_ROLES], [
      'slab', 'title', 'pane', 'group', 'row', 'heading', 'text', 'tab', 'bar', 'tag', 'figure', 'count', 'picture', 'control',
    ]);
  });
});

describe('entranceKind', () => {
  test('is brief where seen has the screen', () => {
    const seen = new Set(['home', 'inbox']);
    assert.equal(entranceKind(seen, 'inbox'), 'brief');
    assert.equal(entranceKind(new Set(['inbox']), 'inbox'), 'brief');
  });
  test('is full where seen lacks the screen, whatever else it holds', () => {
    assert.equal(entranceKind(new Set(), 'inbox'), 'full');
    assert.equal(entranceKind(new Set(['home', 'settings']), 'inbox'), 'full');
  });
  test('changes nothing in the set', () => {
    const seen = new Set(['home']);
    assert.equal(entranceKind(seen, 'home'), 'brief');
    assert.equal(entranceKind(seen, 'inbox'), 'full');
    assert.deepEqual([...seen], ['home']);
  });
});

describe('the empty list and the defaults', () => {
  test('an empty list gives no beats, no fills and an end at 0, full or brief', () => {
    assert.deepEqual(entrance([]), { beats: [], fills: [], endsAt: 0 });
    assert.deepEqual(entrance([], { kind: 'brief' }), { beats: [], fills: [], endsAt: 0 });
  });
  test('the defaults are kind full and pace 1', () => {
    const base = entrance(WORKED);
    assert.equal(base.endsAt, 1265);
    assert.deepEqual(entrance(WORKED, {}), base);
    assert.deepEqual(entrance(WORKED, { kind: 'full', pace: 1 }), base);
    assert.deepEqual(entrance(WORKED, { kind: 'full' }), base);
    assert.deepEqual(entrance(WORKED, { pace: 1 }), base);
  });
  test('changes none of its arguments and gives equal results for equal arguments', () => {
    const list = WORKED.map((e) => Object.freeze({ ...e }));
    Object.freeze(list);
    const opts = Object.freeze({ kind: 'full' as const, pace: 0.5 });
    const snapshot = JSON.stringify(list);
    const first = entrance(list, opts);
    const second = entrance(list, opts);
    assert.equal(first.endsAt, 633);
    assert.deepEqual(first, second);
    assert.equal(JSON.stringify(list), snapshot);
    assert.deepEqual(entrance(WORKED.map((e) => ({ ...e }))), entrance(WORKED));
  });
});

describe('the worked example', () => {
  test('at the defaults', () => {
    assert.deepEqual(entrance(WORKED), {
      beats: [
        beat(0, 60, 480, 'wipe'),
        beat(1, 160, 600, 'rise'),
        beat(3, 260, 580, 'unroll'),
        beat(2, 360, 340, 'fade'),
        beat(4, 400, 420, 'rise'),
        beat(5, 500, 340, 'fade'),
        beat(6, 665, 280, 'slam'),
        beat(6, 865, 400, 'glint'),
      ],
      fills: [fill(2, 360, 'text', 0.24, 0), fill(4, 400, 'text', 0.33, 1), fill(5, 500, 'text', 0.56, 2), fill(6, 665, 'set', 0.92, 0)],
      endsAt: 1265,
    });
  });

  test('at pace 0.5 every at and ms is halved and rounded, levels stay, and the gap drops the fill at 200', () => {
    // 665 * 0.5 = 332.5 rounds to 333; 865 * 0.5 = 432.5 rounds to 433; the glint ends at 433 + 200 = 633.
    // Text fills at 180, 200, 250: 200 is 20 after 180 and is dropped, so 250 has step 1.
    assert.deepEqual(entrance(WORKED, { pace: 0.5 }), {
      beats: [
        beat(0, 30, 240, 'wipe'),
        beat(1, 80, 300, 'rise'),
        beat(3, 130, 290, 'unroll'),
        beat(2, 180, 170, 'fade'),
        beat(4, 200, 210, 'rise'),
        beat(5, 250, 170, 'fade'),
        beat(6, 333, 140, 'slam'),
        beat(6, 433, 200, 'glint'),
      ],
      fills: [fill(2, 180, 'text', 0.24, 0), fill(5, 250, 'text', 0.56, 1), fill(6, 333, 'set', 0.92, 0)],
      endsAt: 633,
    });
  });

  test('at pace 2 every at and ms is doubled and the levels stay', () => {
    assert.deepEqual(entrance(WORKED, { pace: 2 }), {
      beats: [
        beat(0, 120, 960, 'wipe'),
        beat(1, 320, 1200, 'rise'),
        beat(3, 520, 1160, 'unroll'),
        beat(2, 720, 680, 'fade'),
        beat(4, 800, 840, 'rise'),
        beat(5, 1000, 680, 'fade'),
        beat(6, 1330, 560, 'slam'),
        beat(6, 1730, 800, 'glint'),
      ],
      fills: [fill(2, 720, 'text', 0.24, 0), fill(4, 800, 'text', 0.33, 1), fill(5, 1000, 'text', 0.56, 2), fill(6, 1330, 'set', 0.92, 0)],
      endsAt: 2530,
    });
  });

  test('as a brief entrance', () => {
    assert.deepEqual(entrance(WORKED, { kind: 'brief' }), {
      beats: [beat(0, 0, 240, 'wipe'), beat(1, 0, 300, 'rise'), beat(2, 60, 240, 'fade'), beat(3, 60, 240, 'fade')],
      fills: [],
      endsAt: 300,
    });
  });
});

describe('a head entrant by its role (full)', () => {
  // [role, beats of entrant 0, fills of entrant 0]
  const rows: Array<[EntranceRole, EntranceBeat[], EntranceFill[]]> = [
    ['slab', [beat(0, 60, 480, 'wipe')], []],
    ['title', [beat(0, 160, 600, 'rise')], []],
    ['tab', [beat(0, 340, 340, 'wipe')], [fill(0, 340, 'text', 0.2, 0)]], // (340 - 250) / 450 = 0.2
    ['bar', [beat(0, 600, 300, 'cross')], []],
    ['text', [beat(0, 360, 340, 'fade')], [fill(0, 360, 'text', 0.24, 0)]], // 110 / 450 = 0.244
    ['heading', [beat(0, 360, 420, 'rise')], [fill(0, 360, 'text', 0.24, 0)]],
    ['figure', [beat(0, 360, 340, 'fade'), beat(0, 540, 620, 'flare')], [fill(0, 360, 'text', 0.24, 0)]],
    ['control', [beat(0, 360, 300, 'fade')], [fill(0, 360, 'text', 0.24, 0)]],
    ['pane', [beat(0, 500, 580, 'unroll')], []],
    ['row', [beat(0, 500, 340, 'fade')], [fill(0, 500, 'text', 0.56, 0)]], // a head row has no children, so it has a beat; 250 / 450 = 0.556
    ['tag', [beat(0, 500, 280, 'slam'), beat(0, 700, 400, 'glint')], [fill(0, 500, 'set', 0.56, 0)]], // no late for a head
    ['count', [beat(0, 500, 340, 'pop')], [fill(0, 500, 'count', 0.56, 0)]],
    ['picture', [beat(0, 500, 420, 'wipe')], []],
  ];
  for (const [role, beats, fills] of rows) {
    test(`a head ${role}`, () => {
      const e = entrance([head(role)]);
      assert.deepEqual(e.beats, beats);
      assert.deepEqual(e.fills, fills);
      if (beats.length > 0) {
        const last = beats[beats.length - 1]!;
        assert.equal(e.endsAt, Math.max(...beats.map((b) => b.at + b.ms)));
        assert.ok(last.at + last.ms <= e.endsAt);
      }
    });
  }

  test('a head group has no beat and no fill', () => {
    const e = entrance([head('group'), head('slab')]);
    assert.deepEqual(beatsOf(e, 0), []);
    assert.deepEqual(fillsOf(e, 0), []);
    assert.deepEqual(beatsOf(e, 1), [beat(1, 60, 480, 'wipe')]);
  });

  test('head tabs start at 340 + 70k, k the head tabs before, whatever else is between', () => {
    const e = entrance([head('tab'), head('text'), head('tab'), head('tab')]);
    assert.deepEqual(
      e.beats.map((b) => [b.entrant, b.at]),
      [[0, 340], [1, 360], [2, 410], [3, 480]],
    );
  });
});

describe('a body entrant by its role (full)', () => {
  // A head slab first makes B 260, so the entrant is the only body entrant and starts at 260 plus its late.
  // [role, beats of entrant 1, fills of entrant 1]
  const rows: Array<[EntranceRole, EntranceBeat[], EntranceFill[]]> = [
    ['slab', [beat(1, 260, 480, 'wipe')], []],
    ['title', [beat(1, 260, 600, 'rise')], []],
    ['pane', [beat(1, 260, 580, 'unroll')], []],
    ['group', [], []],
    ['row', [beat(1, 260, 340, 'fade')], [fill(1, 260, 'text', 0.02, 0)]], // (260 - 250) / 450 = 0.022
    ['heading', [beat(1, 260, 420, 'rise')], [fill(1, 260, 'text', 0.02, 0)]],
    ['text', [beat(1, 260, 340, 'fade')], [fill(1, 260, 'text', 0.02, 0)]],
    ['tab', [beat(1, 260, 340, 'wipe')], [fill(1, 260, 'text', 0.02, 0)]],
    ['bar', [beat(1, 520, 300, 'cross')], []], // late 260
    ['tag', [beat(1, 380, 280, 'slam'), beat(1, 580, 400, 'glint')], [fill(1, 380, 'set', 0.29, 0)]], // late 120; 130 / 450 = 0.289
    ['figure', [beat(1, 260, 340, 'fade'), beat(1, 440, 620, 'flare')], [fill(1, 260, 'text', 0.02, 0)]],
    ['count', [beat(1, 340, 340, 'pop')], [fill(1, 340, 'count', 0.2, 0)]], // late 80; 90 / 450 = 0.2
    ['picture', [beat(1, 260, 420, 'wipe')], []],
    ['control', [beat(1, 260, 300, 'fade')], [fill(1, 260, 'text', 0.02, 0)]],
  ];
  for (const [role, beats, fills] of rows) {
    test(`a body ${role} after a head slab`, () => {
      const e = entrance([head('slab'), body(role)]);
      assert.deepEqual(beatsOf(e, 0), [beat(0, 60, 480, 'wipe')]);
      assert.deepEqual(beatsOf(e, 1), beats);
      assert.deepEqual(e.fills, fills);
      assert.equal(e.endsAt, Math.max(540, ...beats.map((b) => b.at + b.ms)));
    });
  }

  test('with no head the body starts at 60, so a first row or text has a level of 0 and its fill is dropped', () => {
    const e = entrance([body('row')]);
    assert.deepEqual(e.beats, [beat(0, 60, 340, 'fade')]);
    assert.deepEqual(e.fills, []);
    assert.equal(e.endsAt, 400);
  });

  test('a row with a child has no beat and no fill; its child starts at the row start', () => {
    const e = entrance([head('slab'), body('row'), body('text', 1)]);
    assert.deepEqual(beatsOf(e, 1), []);
    assert.deepEqual(beatsOf(e, 2), [beat(2, 260, 340, 'fade')]);
    assert.deepEqual(e.fills, [fill(2, 260, 'text', 0.02, 0)]);
  });

  test('a group has no beat and no fill; its children start at its start and step by their own steps', () => {
    const e = entrance([head('slab'), body('group'), body('heading', 1), body('text', 1)]);
    assert.deepEqual(beatsOf(e, 1), []);
    assert.deepEqual(beatsOf(e, 2), [beat(2, 260, 420, 'rise')]);
    assert.deepEqual(beatsOf(e, 3), [beat(3, 360, 340, 'fade')]); // 260 + inside 0 + heading's step 100
    assert.deepEqual(e.fills, [fill(2, 260, 'text', 0.02, 0), fill(3, 360, 'text', 0.24, 1)]);
  });
});

describe('a body entrant start', () => {
  test('B is 260 where any entrant is head, even a head later in the list, and 60 where none is', () => {
    assert.deepEqual(beatsOf(entrance([body('pane'), head('slab')]), 0), [beat(0, 260, 580, 'unroll')]);
    assert.deepEqual(beatsOf(entrance([body('pane')]), 0), [beat(0, 60, 580, 'unroll')]);
  });

  test('a top-level entrant adds the step of every earlier top-level body entrant, and no head or nested step', () => {
    // The head text (step 45) and the nested heading (step 100) are not counted: only the pane's 120 is.
    const e = entrance([head('text'), body('pane'), body('heading', 1), body('text')]);
    assert.deepEqual(beatsOf(e, 1), [beat(1, 260, 580, 'unroll')]);
    assert.deepEqual(beatsOf(e, 3), [beat(3, 380, 340, 'fade')]);
  });

  test('a nested entrant starts at its parent start plus the parent inside plus the steps of earlier siblings', () => {
    // No head, so B is 60. The pane starts at 60; its children start at 60 + 140, then + 100 (heading), then + 45 (text).
    const e = entrance([body('pane'), body('heading', 0), body('text', 0), body('tab', 0)]);
    assert.deepEqual(beatsOf(e, 1), [beat(1, 200, 420, 'rise')]);
    assert.deepEqual(beatsOf(e, 2), [beat(2, 300, 340, 'fade')]);
    assert.deepEqual(beatsOf(e, 3), [beat(3, 345, 340, 'wipe')]);
  });

  test('a parent late is included in its children start', () => {
    // The tag starts at 260 + 120 = 380; its child text at 380 + inside 100 = 480.
    const e = entrance([head('slab'), body('tag'), body('text', 1)]);
    assert.deepEqual(beatsOf(e, 1)[0], beat(1, 380, 280, 'slam'));
    assert.deepEqual(beatsOf(e, 2), [beat(2, 480, 340, 'fade')]);
  });

  test('a nested entrant adds its own late too', () => {
    // The pane starts at 260; the count at 260 + 140 + 80 = 480.
    const e = entrance([head('slab'), body('pane'), body('count', 1)]);
    assert.deepEqual(beatsOf(e, 2), [beat(2, 480, 340, 'pop')]);
  });

  test('rows with children start their children at the row start and step 70 apart', () => {
    const e = entrance([head('slab'), body('row'), body('text', 1), body('row'), body('text', 3)]);
    assert.deepEqual(beatsOf(e, 2), [beat(2, 260, 340, 'fade')]);
    assert.deepEqual(beatsOf(e, 4), [beat(4, 330, 340, 'fade')]);
    assert.deepEqual(e.fills, [fill(2, 260, 'text', 0.02, 0), fill(4, 330, 'text', 0.18, 1)]); // 80 / 450 = 0.178
  });

  test('a level is held to 1 and a fill at level 0 is dropped, also at exactly 250', () => {
    // No head. Starts: heading 60, text 160, 205, 250, 295. Only 295 has a level above 0: (295 - 250) / 450 = 0.1.
    const e = entrance([body('heading'), body('text'), body('text'), body('text'), body('text')]);
    assert.deepEqual(e.fills, [fill(4, 295, 'text', 0.1, 0)]);
    // A chain that reaches 700 and 745: levels 0.78, 1, 1.
    const chain = entrance([head('slab'), body('pane'), body('group'), body('picture'), body('heading'), body('text'), body('tab')]);
    assert.deepEqual(chain.fills, [fill(4, 600, 'text', 0.78, 0), fill(5, 700, 'text', 1, 1), fill(6, 745, 'text', 1, 2)]);
  });
});

describe('compression', () => {
  test('is not applied where the latest body start is exactly 1500', () => {
    // 33 top-level texts start at 60, 105, ..., 60 + 45 * 32 = 1500.
    const ats = entrance(many('text', 33)).beats.map((b) => b.at);
    assert.equal(ats.length, 33);
    assert.deepEqual(ats.slice(0, 3), [60, 105, 150]);
    assert.equal(ats[32], 1500);
  });

  test('is applied where it is after 1500: B + (s - B) * (1500 - B) / (M - B)', () => {
    // 34 texts: M = 60 + 45 * 33 = 1545; the factor is 1440 / 1485. Start 1: 60 + 45 * 1440 / 1485 = 103.6, rounded 104;
    // start 2: 60 + 90 * 1440 / 1485 = 147.3, rounded 147; the last is 1500.
    const ats = entrance(many('text', 34)).beats.map((b) => b.at);
    assert.deepEqual(ats.slice(0, 3), [60, 104, 147]);
    assert.equal(ats[33], 1500);
  });

  test('is applied to nested starts too, and the first body start (B itself) stays', () => {
    // A pane and 21 rows inside it: the row starts are 200 + 70i, M = 1600 at i = 20 ... 21 rows is i = 0..20.
    // Factor 1440 / 1540: row 0 is 60 + 140 * 1440 / 1540 = 190.9; row 10 is 60 + 840 * 1440 / 1540 = 845.5; row 20 is 1500.
    const e = entrance([body('pane'), ...many('row', 21, 0)]);
    const rowAts = e.beats.filter((b) => b.entrant !== 0).map((b) => b.at);
    assert.deepEqual(beatsOf(e, 0), [beat(0, 60, 580, 'unroll')]);
    assert.equal(rowAts[0], 191);
    assert.equal(rowAts[10], 845);
    assert.equal(rowAts[20], 1500);
  });

  test('the latest start includes a late: a bar after thirty-two texts', () => {
    // 32 texts take the base to 60 + 45 * 32 = 1500; the bar's late 260 makes it 1760 = M. Factor 1440 / 1700.
    // Text 1: 60 + 45 * 1440 / 1700 = 98.1; text 31: 60 + 1395 * 1440 / 1700 = 1241.6; the bar is at 1500.
    const e = entrance([...many('text', 32), body('bar')]);
    assert.equal(beatsOf(e, 1)[0]!.at, 98);
    assert.equal(beatsOf(e, 31)[0]!.at, 1242);
    assert.deepEqual(beatsOf(e, 32), [beat(32, 1500, 300, 'cross')]);
    assert.equal(e.endsAt, 1800);
  });

  test('the latest start includes an entrant that has no beat', () => {
    // 13 groups (starts 60 ... 1380), then a text at 60 + 13 * 110 = 1490 and a last group at 1490 + 45 = 1535 = M.
    // Factor 1440 / 1475: the text moves to 60 + 1430 * 1440 / 1475 = 1456.1, rounded 1456. Without the group it would stay at 1490.
    const e = entrance([...many('group', 13), body('text'), body('group')]);
    assert.deepEqual(e.beats, [beat(13, 1456, 340, 'fade')]);
    assert.deepEqual(e.fills, [fill(13, 1456, 'text', 1, 0)]);
    assert.equal(e.endsAt, 1796);
  });

  test('head starts never change under compression', () => {
    const e = entrance([head('slab'), head('title'), ...many('text', 40)]);
    assert.deepEqual(beatsOf(e, 0), [beat(0, 60, 480, 'wipe')]);
    assert.deepEqual(beatsOf(e, 1), [beat(1, 160, 600, 'rise')]);
    // B is 260, M = 260 + 45 * 39 = 2015; the last text lands on 1500 and the first stays at B.
    assert.equal(beatsOf(e, 2)[0]!.at, 260);
    assert.equal(beatsOf(e, 41)[0]!.at, 1500);
  });

  test('a pace is applied after compression to the compressed time', () => {
    const e = entrance(many('text', 34), { pace: 0.5 });
    assert.deepEqual(e.beats.slice(0, 3).map((b) => b.at), [30, 52, 74]); // 60 / 2, 103.6 / 2 = 51.8, 147.3 / 2 = 73.7
    assert.equal(e.beats[33]!.at, 750);
  });

  test('a pane holding a thousand rows ends at 1840 at the default pace', () => {
    // The last row's start is compressed to 1500 and its beat lasts 340.
    const e = entrance([body('pane'), ...many('row', 1000, 0)]);
    assert.equal(e.endsAt, 1840);
    assert.equal(e.beats.length, 1001);
  });
});

describe('the gap between fills of one kind', () => {
  test('a fill 34 after the last kept one is kept, and one 33 after is dropped', () => {
    // Texts at 260 and 305, 45 apart, at pace 0.75: 195 and 228.75 -> 229, 34 apart, kept; at pace 0.73: 190 and 222.65 -> 223, 33 apart, dropped.
    const list = [head('slab'), body('text'), body('text')];
    assert.deepEqual(entrance(list, { pace: 0.75 }).fills, [fill(1, 195, 'text', 0.02, 0), fill(2, 229, 'text', 0.12, 1)]);
    assert.deepEqual(entrance(list, { pace: 0.73 }).fills, [fill(1, 190, 'text', 0.02, 0)]);
  });

  test('a dropped fill does not move the last kept fill, and the kept one after it takes the next step', () => {
    // Texts at 260, 305, 350 at pace 0.5: 130, 153, 175. 153 is 23 after 130 and drops; 175 is 45 after 130 and stays.
    const e = entrance([head('slab'), body('text'), body('text'), body('text')], { pace: 0.5 });
    assert.deepEqual(e.fills, [fill(1, 130, 'text', 0.02, 0), fill(3, 175, 'text', 0.22, 1)]);
  });

  test('the gap is kept per kind: a text fill and a set fill at 20 apart both stay', () => {
    // Head slab, then a tag (start 260 + late 120 = 380) and a text (260 + tag step 80 = 340). Pace 0.5: text at 170, set at 190.
    const e = entrance([head('slab'), body('tag'), body('text')], { pace: 0.5 });
    assert.deepEqual(e.fills, [fill(2, 170, 'text', 0.2, 0), fill(1, 190, 'set', 0.29, 0)]);
  });

  test('two fills at one time are taken in the order of their entrants, so the lower entrant keeps its fill', () => {
    // The heading starts at 260 and the text at 360; the head text (entrant 3) also starts at 360 and its fill is dropped.
    const e = entrance([head('slab'), body('heading'), body('text'), head('text')]);
    assert.deepEqual(e.fills, [fill(1, 260, 'text', 0.02, 0), fill(2, 360, 'text', 0.24, 1)]);
    assert.deepEqual(
      e.beats.filter((b) => b.at === 360).map((b) => b.entrant),
      [2, 3],
    );
  });
});

describe('the steps', () => {
  test('a text fill step is k mod 4, k the kept text fills before it', () => {
    // Head slab, then six texts at 260, 305, ... 485: six kept fills with steps 0 1 2 3 0 1.
    const e = entrance([head('slab'), ...many('text', 6)]);
    assert.deepEqual(
      e.fills.map((f) => [f.entrant, f.at, f.level, f.step]),
      [[1, 260, 0.02, 0], [2, 305, 0.12, 1], [3, 350, 0.22, 2], [4, 395, 0.32, 3], [5, 440, 0.42, 0], [6, 485, 0.52, 1]],
    );
  });

  test('set and text steps count apart', () => {
    // Head slab, text (260), tag (260 + 45 + 120 = 425), text (260 + 45 + 80 = 385): the set fill is the first of its kind.
    const e = entrance([head('slab'), body('text'), body('tag'), body('text')]);
    assert.deepEqual(e.fills, [fill(1, 260, 'text', 0.02, 0), fill(3, 385, 'text', 0.3, 1), fill(2, 425, 'set', 0.39, 0)]);
  });

  test('a set fill step wraps at 4 as well', () => {
    // Five tags after a head slab start at 380, 460, 540, 620, 700 (step 80 each): steps 0 1 2 3 0.
    const e = entrance([head('slab'), ...many('tag', 5)]);
    assert.deepEqual(e.fills.map((f) => f.step), [0, 1, 2, 3, 0]);
    assert.deepEqual(e.fills.map((f) => f.at), [380, 460, 540, 620, 700]);
  });

  test('a count fill step is the count entrants with the same within before it, dropped fills counted', () => {
    // No head. Top-level counts start at 140, 185, 230, 275: the first three have no level and are dropped; the fourth is step 3.
    const e = entrance(many('count', 4));
    assert.deepEqual(e.fills, [fill(3, 275, 'count', 0.06, 3)]); // 25 / 450 = 0.056
  });

  test('a count fill step counts only counts with the same within', () => {
    // Head slab, a pane (260), a picture (260 + 120 = 380), a top-level count (260 + 120 + 110 + 80 = 570), then two counts in the pane.
    // In the pane: 260 + 140 + 80 = 480 for the first, 260 + 140 + 45 + 80 = 525 for the second. The top-level count comes
    // before them in the list but has another within, so the first pane count is still step 0.
    const e = entrance([head('slab'), body('pane'), body('picture'), body('count'), body('count', 1), body('count', 1)]);
    assert.deepEqual(e.fills, [fill(4, 480, 'count', 0.51, 0), fill(5, 525, 'count', 0.61, 1), fill(3, 570, 'count', 0.71, 0)]);
  });

  test('the gap drops a count fill but the step still counts it', () => {
    // Pace 0.5: counts at 480, 525, 570 land at 240, 263, 285. 263 is 23 after 240 and drops; 285 is 45 after 240 and stays, at step 2.
    const e = entrance([head('slab'), body('pane'), ...many('count', 3, 1)], { pace: 0.5 });
    assert.deepEqual(e.fills, [fill(2, 240, 'count', 0.51, 0), fill(4, 285, 'count', 0.71, 2)]);
  });
});

describe('the order of the beats', () => {
  test('beats of one time are in the order of their entrants, and a second beat sorts by its own time', () => {
    // Body starts after a head slab: pane 260, group 380, picture 490, heading 600, text 700. Head tags start at 500, glint at 700.
    // At 700: tag 1's glint, text 6, tag 7's glint.
    const list = [head('slab'), head('tag'), body('pane'), body('group'), body('picture'), body('heading'), body('text'), head('tag')];
    const e = entrance(list);
    assert.deepEqual(
      e.beats.filter((b) => b.at === 700).map((b) => [b.entrant, b.move]),
      [[1, 'glint'], [6, 'fade'], [7, 'glint']],
    );
    assert.deepEqual(
      e.beats.filter((b) => b.at === 500).map((b) => [b.entrant, b.move]),
      [[1, 'slam'], [7, 'slam']],
    );
    for (let i = 1; i < e.beats.length; i++) assert.ok(e.beats[i - 1]!.at <= e.beats[i]!.at);
  });

  test('an entrant own beat comes before its second where a tiny pace puts both at one time', () => {
    // At pace 0.001 the slam (500) and the glint (700) both round to 1.
    const e = entrance([head('tag')], { pace: 0.001 });
    assert.deepEqual(e.beats, [beat(0, 1, 1, 'slam'), beat(0, 1, 1, 'glint')]);
  });

  test('an ms is 1 where the paced ms is less than 1, and an at may be 0', () => {
    const e = entrance([head('slab')], { pace: 0.001 });
    assert.deepEqual(e.beats, [beat(0, 0, 1, 'wipe')]);
    assert.equal(e.endsAt, 1);
  });

  test('endsAt is the latest at + ms of any beat, a second beat included', () => {
    assert.equal(entrance([head('figure')]).endsAt, 1160); // flare at 540 for 620
    assert.equal(entrance([head('slab'), head('tag')]).endsAt, 1100); // glint at 700 for 400
  });
});

describe('a brief entrance', () => {
  test('only top-level entrants have a beat, by role, and there are no fills', () => {
    const list: Entrant[] = [body('slab'), body('title'), body('pane'), body('group'), body('row'), body('tag'), body('count'), body('heading', 2), body('text', 4)];
    const e = entrance(list, { kind: 'brief' });
    assert.deepEqual(e.beats, [
      beat(0, 0, 240, 'wipe'),
      beat(1, 0, 300, 'rise'),
      beat(2, 60, 240, 'fade'),
      beat(3, 60, 240, 'fade'),
      beat(4, 60, 240, 'fade'),
      beat(5, 60, 240, 'fade'),
      beat(6, 60, 240, 'fade'),
    ]);
    assert.deepEqual(e.fills, []);
    assert.equal(e.endsAt, 300);
  });

  test('a head entrant is within -1 and has a beat; the order is by time, then entrant', () => {
    const e = entrance([head('text'), head('slab'), head('title'), body('figure')], { kind: 'brief' });
    assert.deepEqual(e.beats, [beat(1, 0, 240, 'wipe'), beat(2, 0, 300, 'rise'), beat(0, 60, 240, 'fade'), beat(3, 60, 240, 'fade')]);
    assert.equal(e.endsAt, 300);
  });

  test('the pace applies by rule 7', () => {
    const half = entrance([body('slab'), body('text')], { kind: 'brief', pace: 0.5 });
    assert.deepEqual(half.beats, [beat(0, 0, 120, 'wipe'), beat(1, 30, 120, 'fade')]);
    assert.equal(half.endsAt, 150);
    const tiny = entrance([body('title'), body('text')], { kind: 'brief', pace: 0.001 });
    assert.deepEqual(tiny.beats, [beat(0, 0, 1, 'rise'), beat(1, 0, 1, 'fade')]);
    const twice = entrance([body('slab'), body('title'), body('text')], { kind: 'brief', pace: 2 });
    assert.deepEqual(twice.beats, [beat(0, 0, 480, 'wipe'), beat(1, 0, 600, 'rise'), beat(2, 120, 480, 'fade')]);
    assert.equal(twice.endsAt, 600);
  });

  test('beats are ordered by time even where a later entrant comes first', () => {
    const e = entrance([body('text'), body('slab')], { kind: 'brief' });
    assert.deepEqual(e.beats, [beat(1, 0, 240, 'wipe'), beat(0, 60, 240, 'fade')]);
  });
});

describe('errors', () => {
  const bad = (list: readonly Entrant[], opts?: { kind?: 'full' | 'brief'; pace?: number }) => () => entrance(list, opts);

  test('a pace that is not a finite number above 0 throws a RangeError', () => {
    for (const pace of [0, -0.5, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.throws(bad(WORKED, { pace }), RangeError, `pace ${pace}`);
    }
    assert.throws(bad(WORKED, { pace: '1' as unknown as number }), RangeError);
  });

  test('a kind that is neither word throws a RangeError', () => {
    assert.throws(bad(WORKED, { kind: 'long' as 'full' }), RangeError);
    assert.throws(bad(WORKED, { kind: 'Full' as 'full' }), RangeError);
    assert.throws(bad(WORKED, { kind: '' as 'full' }), RangeError);
  });

  test('a role not in ENTRANCE_ROLES throws a RangeError, in any position, full or brief', () => {
    const list = [head('slab'), body('pane'), body('text', 1), { role: 'banner' as EntranceRole, within: -1 }];
    assert.throws(bad(list), RangeError);
    assert.throws(bad(list, { kind: 'brief' }), RangeError);
  });

  test('a within that is not an integer from -1 to one less than the own index throws a RangeError', () => {
    const at = (within: number): Entrant[] => [body('pane'), body('text'), body('text'), { role: 'text', within }];
    for (const within of [-2, 1.5, Number.NaN, 3, 4, 100, -0.5]) {
      assert.throws(bad(at(within)), RangeError, `within ${within}`);
      assert.throws(bad(at(within), { kind: 'brief' }), RangeError, `brief within ${within}`);
    }
    assert.throws(bad([{ role: 'text', within: 0 }]), RangeError); // an entrant cannot be inside itself
  });

  test('a head entrant whose within is not -1 throws a RangeError', () => {
    assert.throws(bad([body('pane'), { role: 'text', within: 0, head: true }]), RangeError);
    assert.throws(bad([body('pane'), { role: 'text', within: 0, head: true }], { kind: 'brief' }), RangeError);
  });

  test('a body entrant whose within names a head entrant throws a RangeError', () => {
    assert.throws(bad([head('slab'), body('text', 0)]), RangeError);
    assert.throws(bad([head('slab'), body('text', 0)], { kind: 'brief' }), RangeError);
  });

  test('an inner entrant of a valid list is accepted: within may name any earlier body entrant', () => {
    const e = entrance([head('slab'), body('pane'), body('row', 1), body('text', 2)]);
    assert.deepEqual(beatsOf(e, 3), [beat(3, 400, 340, 'fade')]); // pane 260 + 140; row inside 0; text at 400
  });
});

// A small seeded generator (mulberry32) for the invariants.
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ROLES: readonly EntranceRole[] = [
  'slab', 'title', 'pane', 'group', 'row', 'heading', 'text', 'tab', 'bar', 'tag', 'figure', 'count', 'picture', 'control',
];

function generate(rand: () => number): Entrant[] {
  const big = rand() < 0.25;
  const n = 1 + Math.floor(rand() * (big ? 120 : 30));
  const list: Entrant[] = [];
  const bodies: number[] = [];
  for (let i = 0; i < n; i++) {
    const role = ROLES[Math.floor(rand() * ROLES.length)]!;
    if (rand() < 0.25) {
      list.push({ role, within: -1, head: true });
    } else {
      const nest = bodies.length > 0 && rand() < (big ? 0.2 : 0.5);
      const within = nest ? bodies[Math.floor(rand() * bodies.length)]! : -1;
      list.push(rand() < 0.5 ? { role, within } : { role, within, head: false });
      bodies.push(i);
    }
  }
  return list;
}

describe('invariants for any valid list', () => {
  const paces = [1, 0.5, 0.25, 2, 0.1, 0.73, 1.5];
  const FILL_OF: Partial<Record<EntranceRole, 'text' | 'set' | 'count'>> = {
    row: 'text', heading: 'text', text: 'text', tab: 'text', tag: 'set', figure: 'text', count: 'count', control: 'text',
  };

  test('the beats and fills of sixty generated lists hold every invariant', () => {
    const rand = seeded(20261215);
    let beatsSeen = 0;
    let compressed = 0;
    for (let round = 0; round < 60; round++) {
      const list = generate(rand);
      const pace = paces[round % paces.length]!;
      const e = entrance(list, { pace });
      const label = `round ${round}, ${list.length} entrants, pace ${pace}`;
      beatsSeen += e.beats.length;
      if (list.length > 50) compressed++;

      // At and ms are integers; the beats are in ascending time; every entrant is a real one.
      for (let i = 0; i < e.beats.length; i++) {
        const b = e.beats[i]!;
        assert.ok(Number.isInteger(b.at) && b.at >= 0, `${label}: at ${b.at}`);
        assert.ok(Number.isInteger(b.ms) && b.ms >= 1, `${label}: ms ${b.ms}`);
        assert.ok(Number.isInteger(b.entrant) && b.entrant >= 0 && b.entrant < list.length, label);
        if (i > 0) assert.ok(e.beats[i - 1]!.at <= b.at, `${label}: beats in order`);
      }
      assert.equal(e.endsAt, e.beats.reduce((m, b) => Math.max(m, b.at + b.ms), 0), `${label}: endsAt`);

      // A body entrant's own beat is at or after the beat of its nearest ancestor that has one, and by 1500 at the latest.
      const first = new Map<number, number>();
      for (const b of e.beats) if (!first.has(b.entrant)) first.set(b.entrant, b.at);
      const limit = Math.round(1500 * pace);
      list.forEach((en, i) => {
        if (en.head === true || !first.has(i)) return;
        const own = first.get(i)!;
        assert.ok(own <= limit, `${label}: entrant ${i} starts at ${own}, after ${limit}`);
        let up = en.within;
        while (up !== -1 && !first.has(up)) up = list[up]!.within;
        if (up !== -1) assert.ok(own >= first.get(up)!, `${label}: entrant ${i} before its parent`);
      });

      // Fills: ascending, level in (0, 1], the right kind for the role, none for the roles without one, the gap, the steps.
      const lastOfKind = new Map<string, number>();
      const keptOfKind = new Map<string, number>();
      e.fills.forEach((f, i) => {
        if (i > 0) assert.ok(e.fills[i - 1]!.at <= f.at, `${label}: fills in order`);
        assert.ok(Number.isInteger(f.at) && f.at >= 0, label);
        assert.ok(f.level > 0 && f.level <= 1, `${label}: level ${f.level}`);
        const role = list[f.entrant]!.role;
        assert.equal(FILL_OF[role], f.kind, `${label}: fill kind of ${role}`);
        assert.ok(!['slab', 'title', 'pane', 'group', 'bar', 'picture'].includes(role), `${label}: ${role} has a fill`);
        if (role === 'row') assert.ok(!list.some((x) => x.head !== true && x.within === f.entrant), `${label}: a row with a child has a fill`);
        const prev = lastOfKind.get(f.kind);
        if (prev !== undefined) assert.ok(f.at - prev >= 34, `${label}: ${f.kind} fills ${prev} and ${f.at}`);
        lastOfKind.set(f.kind, f.at);
        if (f.kind === 'count') {
          const before = list.slice(0, f.entrant).filter((x) => x.role === 'count' && x.within === list[f.entrant]!.within).length;
          assert.equal(f.step, before, `${label}: count step`);
        } else {
          const k = keptOfKind.get(f.kind) ?? 0;
          assert.equal(f.step, k % 4, `${label}: ${f.kind} step`);
          keptOfKind.set(f.kind, k + 1);
        }
      });
    }
    assert.ok(beatsSeen > 200, 'the generator makes beats');
    assert.ok(compressed > 0, 'the generator makes long lists');
  });

  test('a brief entrance of generated lists has integer times, ordered beats, only top-level entrants and no fills', () => {
    const rand = seeded(1215);
    for (let round = 0; round < 30; round++) {
      const list = generate(rand);
      const pace = paces[round % paces.length]!;
      const e = entrance(list, { kind: 'brief', pace });
      assert.deepEqual(e.fills, []);
      assert.equal(e.beats.length, list.filter((x) => x.within === -1).length);
      assert.ok(e.beats.length > 0 || list.every((x) => x.within !== -1));
      e.beats.forEach((b, i) => {
        assert.equal(list[b.entrant]!.within, -1);
        assert.ok(Number.isInteger(b.at) && b.at >= 0 && Number.isInteger(b.ms) && b.ms >= 1);
        if (i > 0) assert.ok(e.beats[i - 1]!.at <= b.at);
      });
      assert.equal(e.endsAt, e.beats.reduce((m, b) => Math.max(m, b.at + b.ms), 0));
    }
  });
});
