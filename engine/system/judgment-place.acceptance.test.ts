// A Mod's move names where it lands (docs/plans/2026-12-18-move-places-plan.md, Task 4): `repairModMove` keeps "here" as the thread the call read, "staff" and a blank as the staff board, and records
// anything else, never losing the move over it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOD_PLACE_WORDS, repairModMove, type ModMoveContext } from './judgment.ts';

const GAMES = '11111111-1111-4111-8111-111111111111';
const MORE = '22222222-2222-4222-8222-222222222222';
const HERE = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA';
const OTHER_THREAD = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const WHO = '33333333-3333-4333-8333-333333333333';

const ctx: ModMoveContext = { allowance: 2, beat: [GAMES, MORE], ruleDaysMost: 7, expiryLeastHours: 24, here: HERE };
const bare: ModMoveContext = { allowance: 2, beat: [GAMES, MORE], ruleDaysMost: 7, expiryLeastHours: 24 };
const rule = { kind: 'setRule', params: { board: GAMES, predicate: 'bannedWord', param: 'frobnicate', band: 'minor' }, expires_in_hours: 48, why: 'Too much frobnicating.' };
const moving = { kind: 'moveThread', params: { thread: HERE.toLowerCase(), board: MORE }, why: 'It belongs in More.' };
const conferral = { kind: 'conferGroup', params: { character: WHO, group: 'trial', board: GAMES }, expires_in_hours: 48, why: 'Needs a cooling off.' };
const lowerHere = HERE.toLowerCase();
const moveCtx: ModMoveContext = { ...ctx, threadBoards: new Map([[lowerHere, GAMES]]) };
const groupCtx: ModMoveContext = { ...ctx, groups: { conferred: new Map([['trial', 'punishment']]), capped: new Set(), held: new Set() } };
const placeTrims = (r: { trims: readonly { path: string }[] }) => r.trims.filter((t) => t.path === 'move.place');

const WORDS =
  'Your move lands as a post. Say where in "place": "here" lands it in this thread, when it answers something said here, and "staff" in a thread of its own on the staff board, when it reaches beyond this thread.';

test('MOD_PLACE_WORDS is the owner\'s words, exactly', () => {
  assert.equal(MOD_PLACE_WORDS, WORDS);
});

test('a move with no place, a blank one or "staff" lands on the staff board: place null, nothing recorded, whether or not the call read a thread', () => {
  for (const c of [ctx, bare]) {
    for (const place of [undefined, '', '   ', 'staff']) {
      const out = repairModMove(place === undefined ? rule : { ...rule, place }, c);
      assert.equal(out.dropped, null, String(place));
      assert.equal(out.move?.place, null, `${JSON.stringify(place)} ${'here' in c}`);
      assert.deepEqual(placeTrims(out), [], String(place));
    }
  }
});

test('"here" lands the move in the thread the call read, lowercased, and records nothing', () => {
  const out = repairModMove({ ...rule, place: 'here' }, ctx);
  assert.equal(out.dropped, null);
  assert.equal(out.move?.place, lowerHere);
  assert.deepEqual(placeTrims(out), []);
  assert.equal(out.move?.kind, 'setRule');
});

test('"here" in a call that read no thread is no place, recorded as move.place, hasHere, and the move is kept whole', () => {
  const out = repairModMove({ ...rule, place: 'here' }, bare);
  assert.equal(out.dropped, null);
  assert.equal(out.move?.place, null);
  assert.deepEqual(placeTrims(out), [{ path: 'move.place', predicate: 'hasHere', before: 1, after: 0 }]);
  assert.deepEqual(out.move?.params, rule.params);
  assert.equal(out.move?.why, rule.why);
});

test('any other place is no place, recorded as move.place, isPlace, and the move is kept whole', () => {
  for (const place of [OTHER_THREAD, 'elsewhere', 'there']) {
    for (const c of [ctx, bare]) {
      const out = repairModMove({ ...rule, place }, c);
      assert.equal(out.dropped, null, place);
      assert.equal(out.move?.place, null, place);
      assert.deepEqual(placeTrims(out), [{ path: 'move.place', predicate: 'isPlace', before: 1, after: 0 }], place);
      assert.deepEqual(out.move?.params, rule.params, place);
    }
  }
});

test('a lasting move (moveThread) and a group move carry their place as a rule does', () => {
  const lasting = repairModMove({ ...moving, place: 'here' }, moveCtx);
  assert.equal(lasting.dropped, null);
  assert.equal(lasting.move?.kind, 'moveThread');
  assert.equal(lasting.move?.place, lowerHere);
  const staff = repairModMove({ ...moving, place: 'staff' }, moveCtx);
  assert.equal(staff.move?.place, null);
  assert.deepEqual(placeTrims(staff), []);
  const group = repairModMove({ ...conferral, place: 'here' }, groupCtx);
  assert.equal(group.dropped, null);
  assert.equal(group.move?.kind, 'conferGroup');
  assert.equal(group.move?.place, lowerHere);
  const none = repairModMove({ ...conferral, place: 'staff' }, groupCtx);
  assert.equal(none.move?.place, null);
  assert.deepEqual(placeTrims(none), []);
});

test('[holds] a place never drops the move, and a move that is dropped has no place and no place trim', () => {
  const dropped = repairModMove({ ...rule, place: 'here' }, { ...ctx, allowance: 0 });
  assert.equal(dropped.move, null);
  assert.deepEqual(dropped.dropped, { path: 'move', predicate: 'allowance' });
  assert.deepEqual(placeTrims(dropped), []);
  const badKind = repairModMove({ ...rule, kind: 'renameBoard', place: 'elsewhere' }, ctx);
  assert.equal(badKind.move, null);
  assert.deepEqual(placeTrims(badKind), []);
});

test('[holds] a move with a place keeps every other field as repair made it without one', () => {
  const plain = repairModMove(rule, ctx);
  const placed = repairModMove({ ...rule, place: 'here' }, ctx);
  assert.deepEqual({ ...placed.move, place: undefined }, { ...plain.move, place: undefined });
  assert.deepEqual(placed.trims, plain.trims);
});

test('[holds] no move is no move, and nothing is recorded, with or without a thread read', () => {
  for (const c of [ctx, bare]) for (const raw of [undefined, null]) assert.deepEqual(repairModMove(raw, c), { move: null, trims: [], dropped: null });
});
