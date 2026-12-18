// A staff turn's request names where its move lands (docs/plans/2026-12-18-move-places-plan.md, Task 4): the request block offers "here" and "staff", the words that offer it say what they mean, and
// `repairRuling` holds the place for the Boss's office and the Mod's alike, with the turn's thread as "here".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOD_PLACE_WORDS, type ModMoveContext } from './judgment.ts';
import { chatterSchema, repairRuling, rulingWords } from './chatter.ts';
import type { BossMoveContext } from './judgment.ts';

const B1 = '11111111-1111-4111-8111-111111111111';
const B2 = '22222222-2222-4222-8222-222222222222';
const T1 = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA';
const T1_LOWER = T1.toLowerCase();
const R1 = 'rrrrrrrr-0000-4000-8000-000000000001';
const R2 = 'rrrrrrrr-0000-4000-8000-000000000002';

const WORDS =
  'Your move lands as a post. Say where in "place": "here" lands it in this thread, when it answers something said here, and "staff" in a thread of its own on the staff board, when it reaches beyond this thread.';
const times = (text: string, part: string): number => text.split(part).length - 1;

const modCtx: ModMoveContext = { allowance: 2, beat: [B1, B2], ruleDaysMost: 7, expiryLeastHours: 1, threadBoards: new Map([[T1_LOWER, B1]]) };
const bossCtx: BossMoveContext = { bank: 2, threadBoards: new Map([[T1_LOWER, B1]]), expiryLeastHours: 1, moveExpiryMostDays: 7, structuralHoldHours: 24 };
/** The turn's ruling facts, with its thread unless told not to. */
const ruling = (office: 'mod' | 'boss', thread: string | null = T1) => ({ answering: [R1, R2], office, ...(office === 'mod' ? { mod: modCtx } : { boss: bossCtx }), ...(thread === null ? {} : { thread }) });
const moveThread = { kind: 'moveThread', params: { thread: T1_LOWER, board: B2 }, expires_in_hours: 0, why: 'Asked to, and it fits.' };
const ask = (r: string, extra: Record<string, unknown> = {}) => ({ reply: R1, ruling: r, ...extra });
const placeTrims = (r: { trims: readonly { path: string }[] }) => r.trims.filter((t) => /place/.test(t.path));

test('the request block\'s move offers place: a string of "here" or "staff", optional', () => {
  for (const office of ['mod', 'boss'] as const) {
    const schema = chatterSchema({ askedTitle: false, offered: [], ruling: { office } }) as any;
    const move = schema.properties.request.properties.move;
    assert.deepEqual(move.properties.place, { type: 'string', enum: ['here', 'staff'] }, office);
    assert.ok(!move.required.includes('place'), `${office}: ${JSON.stringify(move.required)}`);
  }
});

test('the words that offer a request block include the words about a move\'s place, once, in either office', () => {
  assert.equal(MOD_PLACE_WORDS, WORDS);
  for (const office of ['mod', 'boss'] as const) {
    const words = rulingWords({ office, allowance: 2, bank: 2, beat: [{ id: B1, name: 'Games' }], daysMost: 3, structuralHoldHours: 24 });
    assert.equal(times(words, WORDS), 1, office);
  }
});

for (const office of ['mod', 'boss'] as const) {
  test(`a ${office}'s fulfill that says "here" lands its move in the turn's thread, lowercased`, () => {
    const r = repairRuling(ask('fulfill', { move: { ...moveThread, place: 'here' } }), ruling(office));
    assert.equal(r.dropped, null);
    assert.equal(r.request?.ruling, 'fulfill');
    assert.equal(r.request?.move?.place, T1_LOWER);
    assert.deepEqual(placeTrims(r), []);
  });

  test(`a ${office}'s fulfill that says "staff", nothing or blank lands on the staff board, and records nothing`, () => {
    for (const place of ['staff', undefined, '', '  ']) {
      const r = repairRuling(ask('fulfill', { move: place === undefined ? moveThread : { ...moveThread, place } }), ruling(office));
      assert.equal(r.request?.ruling, 'fulfill', String(place));
      assert.equal(r.request?.move?.place, null, String(place));
      assert.deepEqual(placeTrims(r), [], String(place));
    }
  });

  test(`a ${office}'s fulfill that says "here" with no thread to be here is no place, recorded as hasHere, and the fulfill stands`, () => {
    const r = repairRuling(ask('fulfill', { move: { ...moveThread, place: 'here' } }), ruling(office, null));
    assert.equal(r.request?.ruling, 'fulfill');
    assert.equal(r.request?.move?.place, null);
    assert.deepEqual(placeTrims(r), [{ path: 'request.move.place', predicate: 'hasHere', before: 1, after: 0 }]);
  });

  test(`a ${office}'s fulfill that says anything else is no place, recorded as isPlace, and the fulfill stands`, () => {
    for (const place of ['elsewhere', T1_LOWER]) {
      const r = repairRuling(ask('fulfill', { move: { ...moveThread, place } }), ruling(office));
      assert.equal(r.request?.ruling, 'fulfill', place);
      assert.equal(r.request?.move?.place, null, place);
      assert.deepEqual(placeTrims(r), [{ path: 'request.move.place', predicate: 'isPlace', before: 1, after: 0 }], place);
      assert.equal(r.request?.move?.kind, 'moveThread', place);
    }
  });

  test(`[holds] a ${office}'s reject or confer carries no move, so no place, whatever it said`, () => {
    for (const choice of ['reject', 'confer']) {
      const r = repairRuling(ask(choice, { move: { ...moveThread, place: 'here' } }), ruling(office));
      assert.equal(r.request?.ruling, choice);
      assert.ok(!('move' in (r.request ?? {})), choice);
      assert.deepEqual(r.trims, [{ path: 'request.move', predicate: 'noMove', before: 1, after: 0 }], choice);
    }
  });
}

test('[holds] a fulfill with no move is passed up as a confer, with no place, as it was', () => {
  const r = repairRuling(ask('fulfill'), ruling('boss'));
  assert.equal(r.request?.ruling, 'confer');
  assert.deepEqual(placeTrims(r), []);
});
