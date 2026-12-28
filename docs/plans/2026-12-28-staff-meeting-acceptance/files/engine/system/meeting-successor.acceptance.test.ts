// A blank successor keeps the part it came in (docs/plans/2026-12-28-staff-meeting-plan.md, Task 1; boundary engine/system/meeting.ts,
// validate.ts and phases.ts). The settings and the system are invented here, since the engine imports no instance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SUCCESSOR_RULE, partRule, partSchema, repairAnswer, successorSchema, type RepairContext } from './meeting.ts';
import { phaseAt } from './phases.ts';
import { repair } from './validate.ts';

const H = 3_600_000;
const DAY = 24 * H;
const NOW = Date.parse('2026-12-28T12:00:00Z');
const BOARD = '11111111-1111-4111-8111-111111111111';
const phases = {
  honeymoon: { days: 14, weeklyMoves: 2, bankCap: 4, moveExpiryMostDays: 7 },
  reign: { weeklyMoves: 5, bankCap: 10, moveExpiryMostDays: 28 },
  meltdown: { days: 21, weeklyMoves: 8, bankCap: 14, moveExpiryMostDays: 42 },
};
const settings = {
  reactionCap: 3, moveExpiryLeastHours: 24, moveExpiryMostDays: 42, structuralHoldHours: 24, postMaxLength: 2000, titleMaxLength: 120, boardNameMaxLength: 60, bundleMostParts: 4,
  economy: {},
  modBots: { allowanceMost: 4, patrolsPerDay: 2, ruleDaysMost: 7 },
  meetingFloorDays: 1,
  phases,
} as unknown as RepairContext['settings'];
const system = { roster: [], nameStyle: () => [], stockLines: {} } as unknown as RepairContext['system'];

const context = (over: Partial<RepairContext> = {}): RepairContext => ({
  settings,
  system,
  boss: 'old-boss',
  phase: phaseAt({ startsAt: NOW - 60 * DAY, endsAt: NOW + 3 * DAY }, NOW, { phases }),
  bank: 5,
  now: NOW,
  boards: new Set([BOARD]),
  threads: new Set<string>(),
  isPublic: () => true,
  successorAllowed: true,
  successors: new Set(['next-boss', 'named-boss']),
  mods: new Set(['bot']),
  rules: [],
  groups: { conferred: new Map(), capped: new Set(), held: new Set() },
  ...over,
});

const answer = () => ({
  moves: [{
    kind: 'renameBoard',
    params: { board: BOARD, name: 'Pirate Puns Palace', premise: 'Everything about puns.', description: 'Arr.' },
    demand: { kind: 'postsOnBoard', params: { board: BOARD, count: 5 } },
    go_live_at: new Date(NOW + 30 * H).toISOString(),
    expires_in_hours: 72,
    why: 'Because.',
  }],
  orders: [{ mod: 'bot', boards: [BOARD], order: 'Watch the puns.', allowance: 1 }],
  minutes: 'We met.',
});

/** Repairs the answer with this successor, holds it to being accepted with the same moves, orders and minutes as with none, and gives its successor and the trims about it. */
function repaired(successor: { boss?: string; why?: string }, over: Partial<RepairContext> = {}) {
  const without = repairAnswer(answer(), context(over));
  assert.ok(without.ok, JSON.stringify(without));
  // A season about to end drops the move too, with or without a successor.
  if (over.seasonEndsAt === undefined) assert.equal(without.moves.length, 1, JSON.stringify(without.trims));
  assert.equal(without.orders.length, 1, JSON.stringify(without.trims));
  const r = repairAnswer({ ...answer(), successor }, context(over));
  assert.ok(r.ok, JSON.stringify(r));
  assert.deepEqual(r.moves, without.moves);
  assert.deepEqual(r.orders, without.orders);
  assert.equal(r.minutes, without.minutes);
  return { successor: r.successor, trims: r.trims.filter((t) => t.path === 'successor' || t.path.startsWith('successor.')) };
}
const dropped = (r: ReturnType<typeof repaired>, path: string, predicate: string) => {
  assert.equal(r.successor, null);
  assert.deepEqual(r.trims.map((t) => [t.path, t.predicate]), [[path, predicate]]);
};

for (const [name, rule] of [['the bundle part\'s rule', partRule('bundle')], ['the successor-only rule', SUCCESSOR_RULE]] as const) {
  test(`${name} accepts a successor with an empty why and keeps every other field of the part`, () => {
    const given = { successor: { boss: 'next-boss', why: '' } };
    const r = repair(given, rule);
    assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual(r.value, given);
  });

  test(`${name} accepts a successor whose boss and why are both empty`, () => {
    const given = { successor: { boss: '', why: '' } };
    const r = repair(given, rule);
    assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual(r.value, given);
  });

  test(`[holds] ${name} accepts a successor with an empty boss and words for why`, () => {
    const given = { successor: { boss: '', why: 'Somebody should.' } };
    const r = repair(given, rule);
    assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual(r.value, given);
  });
}

for (const [name, rule] of [['the bundle part\'s rule', partRule('bundle')], ['the successor-only rule', SUCCESSOR_RULE]] as const) {
  for (const [label, successor] of [['why left out', { boss: 'next-boss' }], ['boss left out', { why: 'Somebody should.' }], ['both left out', {}]] as const) {
    test(`${name} accepts a successor with its ${label}`, () => {
      const r = repair({ successor }, rule);
      assert.ok(r.ok, JSON.stringify(r));
      const kept = (r.value as { successor: Record<string, unknown> }).successor;
      for (const [field, value] of Object.entries(successor)) assert.equal(kept[field], value);
    });
  }
}

test('[holds] the schema a provider is asked for still requires both boss and why of a successor', () => {
  for (const schema of [partSchema('bundle'), successorSchema()]) {
    const successor = (schema as { properties: { successor: { required?: string[] } } }).properties.successor;
    assert.deepEqual([...(successor.required ?? [])].sort(), ['boss', 'why']);
  }
});

test('the bundle part keeps its bundle beside a successor with an empty why', () => {
  const given = { bundle: { name: 'One story', parts: [] }, successor: { boss: 'next-boss', why: '' } };
  const r = repair(given, partRule('bundle'));
  assert.ok(r.ok, JSON.stringify(r));
  assert.deepEqual(r.value, given);
});

test('[holds] before the last week a successor is dropped as named too early', () => {
  dropped(repaired({ boss: 'next-boss', why: 'Time.' }, { successorAllowed: false }), 'successor', 'inMeltdownLastWeek');
});

test('before the last week a successor with a blank boss or why is dropped as named too early and the answer stands', () => {
  for (const given of [{ boss: '', why: '' }, { boss: 'next-boss', why: '' }, { boss: '  ', why: '  ' }]) {
    dropped(repaired(given, { successorAllowed: false }), 'successor', 'inMeltdownLastWeek');
  }
});

test('before the last week a successor with its boss or why left out is dropped as named too early', () => {
  for (const given of [{}, { boss: 'next-boss' }, { why: 'Time.' }]) dropped(repaired(given, { successorAllowed: false }), 'successor', 'inMeltdownLastWeek');
});

test('a successor with its boss left out is dropped as naming nobody, with or without a why', () => {
  for (const given of [{}, { why: 'Time.' }, { why: '' }]) dropped(repaired(given), 'successor.boss', 'named');
});

test('a successor that would be refused anyway is dropped for that reason even with its why left out', () => {
  dropped(repaired({ boss: 'stranger' }), 'successor.boss', 'rosterBoss');
  dropped(repaired({ boss: 'named-boss' }, { nomination: { boss: 'named-boss', name: 'Named', since: NOW - DAY } }), 'successor.boss', 'newNominee');
  dropped(repaired({ boss: 'old-boss' }, { successors: new Set(['old-boss', 'next-boss']) }), 'successor.boss', 'notTheOutgoingBoss');
  dropped(repaired({ boss: 'next-boss' }, { seasonEndsAt: NOW + H }), 'successor', 'landsBeforeSeasonEnd');
});

test('a valid candidate whose why is left out is named with "No reason given." and the fill is recorded', () => {
  const r = repaired({ boss: 'next-boss' });
  assert.deepEqual(r.successor, { boss: 'next-boss', why: 'No reason given.' });
  assert.deepEqual(r.trims, [{ path: 'successor.why', predicate: 'reasonGiven', before: 0, after: 16 }]);
});

test('a successor with an empty boss is dropped as naming nobody, whatever its why', () => {
  for (const why of ['Time.', '', '   ']) dropped(repaired({ boss: '', why }), 'successor.boss', 'named');
});

test('a boss of only spaces is blank, and is dropped as naming nobody', () => {
  dropped(repaired({ boss: '   ', why: 'Time.' }), 'successor.boss', 'named');
});

test('[holds] a successor who is not a candidate, already named, the outgoing Boss or too late to land is dropped as today', () => {
  dropped(repaired({ boss: 'stranger', why: 'Time.' }), 'successor.boss', 'rosterBoss');
  dropped(repaired({ boss: 'named-boss', why: 'Time.' }, { nomination: { boss: 'named-boss', name: 'Named', since: NOW - DAY } }), 'successor.boss', 'newNominee');
  dropped(repaired({ boss: 'old-boss', why: 'Time.' }, { successors: new Set(['old-boss', 'next-boss']) }), 'successor.boss', 'notTheOutgoingBoss');
  dropped(repaired({ boss: 'next-boss', why: 'Time.' }, { seasonEndsAt: NOW + H }), 'successor', 'landsBeforeSeasonEnd');
});

test('a successor that would be refused anyway is dropped for that reason even with an empty why', () => {
  dropped(repaired({ boss: 'stranger', why: '' }), 'successor.boss', 'rosterBoss');
  dropped(repaired({ boss: 'named-boss', why: '' }, { nomination: { boss: 'named-boss', name: 'Named', since: NOW - DAY } }), 'successor.boss', 'newNominee');
  dropped(repaired({ boss: 'old-boss', why: '' }, { successors: new Set(['old-boss', 'next-boss']) }), 'successor.boss', 'notTheOutgoingBoss');
  dropped(repaired({ boss: 'next-boss', why: '' }, { seasonEndsAt: NOW + H }), 'successor', 'landsBeforeSeasonEnd');
});

for (const [label, why] of [['empty', ''], ['only spaces', '    ']] as const) {
  test(`a valid candidate whose why is ${label} is named with "No reason given." and the fill is recorded`, () => {
    const r = repaired({ boss: 'next-boss', why });
    assert.deepEqual(r.successor, { boss: 'next-boss', why: 'No reason given.' });
    assert.deepEqual(r.trims, [{ path: 'successor.why', predicate: 'reasonGiven', before: 0, after: 16 }]);
  });
}

test('[holds] a valid candidate with words for why is kept as given and nothing is recorded', () => {
  const r = repaired({ boss: 'next-boss', why: 'Time for a change.' });
  assert.deepEqual(r.successor, { boss: 'next-boss', why: 'Time for a change.' });
  assert.deepEqual(r.trims, []);
});
