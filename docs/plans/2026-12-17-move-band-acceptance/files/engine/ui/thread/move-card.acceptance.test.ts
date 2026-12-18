/**
 * Acceptance (the move band plan, Task 3): what a move's band and strip say. `moveCard` reads a move as `moves_now` answers it into the card
 * the band draws (state, story, label, chip, plate, ghost, sub, the sentence for a screen reader and the key a play is told apart by), and
 * `moveStrip` reads a `move_end` or `move_keep` Act into the strip's words. Both are pure.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveCard, moveStrip } from './move-card.ts';
import type { MoveCardInput, MoveCard, MoveStory } from './move-card.ts';

type Move = MoveCardInput['move'];
type Progress = NonNullable<Move['progress']>;

const date = (iso: string): string => `D<${iso}>`;
const LANDED = '2026-12-10T10:00:00.000Z';
const EXPIRES = '2026-12-20T10:00:00.000Z';
const COUNTED = '2026-12-12T09:00:00.000Z';
const ENDED = '2026-12-14T08:00:00.000Z';
const KEPT = '2026-12-13T08:00:00.000Z';
const DEMAND = { kind: 'distinctCharactersOnBoard', params: { board: 'b1', count: 12 } };

const move = (over: Partial<Move> = {}): Move => ({
  act: 'move-1', seq: 1, thread: 'thread-1', character: 'boss-1', office: 'boss', kind: 'renameBoard', params: {}, demand: DEMAND,
  landedAt: LANDED, expiresAt: EXPIRES, progress: { done: 7, of: 12, met: false, checkedAt: COUNTED }, end: null, keep: null, ...over,
});
const ended = (why: string, over: { by?: string; progress?: { done: number; of: number; met: boolean; checkedAt: string } | null } = {}): NonNullable<Move['end']> =>
  ({ act: 'end-1', why: why as NonNullable<Move['end']>['why'], by: over.by ?? 'tick', at: ENDED, progress: over.progress ?? null });
const card = (m: Move, extra: { role?: string; keeper?: string | null } = {}): MoveCard =>
  moveCard({ move: m, role: extra.role ?? 'The Boss', keeper: extra.keeper === undefined ? null : extra.keeper, date });
const endCount = (done: number, of: number, extra: { met?: boolean; checkedAt?: string } = {}): { done: number; of: number; met: boolean; checkedAt: string } => ({ done, of, met: done >= of, checkedAt: COUNTED, ...extra });
const count = (done: number, of: number, extra: Partial<Progress> = {}): Progress => ({ done, of, met: done >= of, checkedAt: COUNTED, ...extra });

test('a move in force: its state is force, its story is land, its plate is none and its ghost says In force', () => {
  const c = card(move());
  assert.equal(c.state, 'force');
  assert.equal(c.story, 'land');
  assert.equal(c.plate, null);
  assert.equal(c.ghost, 'In force');
});

test('the label is the move\'s kind said with the role, whatever the role is', () => {
  assert.equal(card(move(), { role: 'The Boss' }).label, 'The Boss renamed this board');
  assert.equal(card(move(), { role: 'A Moderator' }).label, 'A Moderator renamed this board');
  assert.equal(card(move({ kind: 'createBoard', demand: null }), { role: 'The Boss' }).label, 'Created a board');
  assert.equal(card(move({ kind: 'nameSuccessor', demand: null })).label, 'The Boss named its successor');
  assert.equal(card(move({ kind: 'noSuchMoveKind', demand: null }), { role: 'The Boss' }).label, 'The Boss made a move');
  assert.equal(card(move({ end: ended('met') })).label, 'The Boss renamed this board');
});

test('the play key is the move\'s Act in force, and the move\'s Act and its end\'s once ended', () => {
  assert.equal(card(move()).playKey, 'move-1');
  assert.equal(card(move({ end: ended('met') })).playKey, 'move-1:end-1');
  assert.equal(card(move({ end: { ...ended('met'), act: 'other-end' } })).playKey, 'move-1:other-end');
});

test('an end\'s words, by why: the story, the plate\'s word, cap and hollow, and the ghost, which is the plate\'s word', () => {
  const rows: readonly (readonly [string, string | undefined, MoveStory, string, string, boolean])[] = [
    ['met', undefined, 'met', 'Demand met', 'met', false],
    ['expired', undefined, 'drain', 'Ran out', 'gone', false],
    ['reversed', 'admin', 'struck', 'Reversed', 'down', false],
    ['reversed', 'tick', 'struck', 'Reversed', 'down', false],
    ['overturned', 'appeal', 'struck', 'Overturned', 'down', false],
    ['unmet', 'tick', 'short', 'Stripped', 'down', false],
    ['superseded', 'boss', 'handover', 'Set aside', 'hand', true],
    ['spent', 'handover', 'handover', 'Used up', 'hand', true],
    ['something-new', 'tick', 'struck', 'Ended', 'down', false],
    ['', 'tick', 'struck', 'Ended', 'down', false],
  ];
  for (const [why, by, story, word, cap, hollow] of rows) {
    const c = card(move({ end: ended(why, by === undefined ? {} : { by }) }));
    assert.equal(c.state, 'ended', why);
    assert.equal(c.story, story, `${why}: story`);
    assert.deepEqual(c.plate, { word, cap, hollow }, `${why}: plate`);
    assert.equal(c.ghost, word, `${why}: ghost`);
  }
});

test('the sentence of an ended move says how it ended, by why and, for a reversal, by whom', () => {
  const how: readonly (readonly [string, string, string])[] = [
    ['met', 'tick', 'its demand was met'],
    ['expired', 'tick', 'it ran out'],
    ['reversed', 'admin', 'an admin reversed it'],
    ['reversed', 'tick', 'it was reversed'],
    ['reversed', 'boss', 'it was reversed'],
    ['overturned', 'appeal', 'it was overturned on appeal'],
    ['unmet', 'tick', 'its demand was not met by its check'],
    ['superseded', 'boss', 'it ended at the handover'],
    ['spent', 'handover', 'it was used up at the handover'],
    ['something-new', 'tick', 'it ended'],
  ];
  for (const [why, by, words] of how) {
    assert.equal(card(move({ end: ended(why, { by }) })).said, `The Boss renamed this board. It has ended: ${words}.`, `${why} by ${by}`);
  }
  assert.equal(card(move({ end: ended('expired') }), { role: 'A Moderator' }).said, 'A Moderator renamed this board. It has ended: it ran out.');
});

test('a move in force says it is in force; where a count is shown it says the count and when it was counted', () => {
  assert.equal(card(move({ progress: count(7, 12) })).said, 'The Boss renamed this board. It is in force. 7 of 12 posters, counted D<2026-12-12T09:00:00.000Z>.');
  assert.equal(card(move({ progress: count(1, 1, { met: true }), demand: { kind: 'distinctCharactersOnBoard', params: { board: 'b1', count: 1 } } })).said,
    'The Boss renamed this board. It is in force. 1 of 1 poster, counted D<2026-12-12T09:00:00.000Z>.');
  assert.equal(card(move({ demand: { kind: 'postsOnBoard', params: { board: 'b1', count: 5 } }, progress: count(2, 5) })).said,
    'The Boss renamed this board. It is in force. 2 of 5 posts, counted D<2026-12-12T09:00:00.000Z>.');
  for (const not of [null, { done: 0, of: 0, met: false, checkedAt: null }, count(3, 12, { checkedAt: null as unknown as string }), count(3, 12, { error: '22023' }), count(0, 0)]) {
    assert.equal(card(move({ progress: not as Progress | null })).said, 'The Boss renamed this board. It is in force.', JSON.stringify(not));
  }
  assert.equal(card(move({ demand: null, progress: null })).said, 'The Boss renamed this board. It is in force.');
});

test('a kept move in force says who kept it, or that it was kept where the page does not know', () => {
  const keep = { act: 'keep-1', character: 'boss-2', at: KEPT };
  assert.equal(card(move({ keep }), { keeper: 'Mara' }).said, 'The Boss renamed this board. It is in force. 7 of 12 posters, counted D<2026-12-12T09:00:00.000Z>. Mara kept it.');
  assert.equal(card(move({ keep }), { keeper: null }).said, 'The Boss renamed this board. It is in force. 7 of 12 posters, counted D<2026-12-12T09:00:00.000Z>. It was kept.');
  assert.equal(card(move({ keep, demand: null, progress: null }), { keeper: 'Mara' }).said, 'The Boss renamed this board. It is in force. Mara kept it.');
  assert.equal(card(move({ keep, end: ended('superseded') }), { keeper: 'Mara' }).said, 'The Boss renamed this board. It has ended: it ended at the handover.');
});

test('the chip of a move in force with a demand: its way out and a meter where it is a count, else not counted yet', () => {
  assert.deepEqual(card(move({ progress: count(6, 12) })).chip, { text: 'WAY OUT: 6 OF 12 POSTERS', meter: 0.5, lit: false });
  assert.deepEqual(card(move({ progress: count(0, 12) })).chip, { text: 'WAY OUT: 0 OF 12 POSTERS', meter: 0, lit: false });
  assert.deepEqual(card(move({ progress: count(12, 12) })).chip, { text: 'WAY OUT: 12 OF 12 POSTERS', meter: 1, lit: true });
  assert.deepEqual(card(move({ progress: count(14, 12) })).chip, { text: 'WAY OUT: 14 OF 12 POSTERS', meter: 1, lit: true });
  assert.deepEqual(card(move({ progress: count(3, 12) })).chip.meter, 0.25);
  const notYet = { text: 'WAY OUT: NOT COUNTED YET', meter: null, lit: false };
  for (const not of [null, { done: 0, of: 0, met: false, checkedAt: null }, count(3, 12, { checkedAt: null as unknown as string }), count(3, 12, { error: '22023' }), count(0, 0)]) {
    assert.deepEqual(card(move({ progress: not as Progress | null })).chip, notYet, JSON.stringify(not));
  }
});

test('the chip of an ended move with a demand: the count it ended on, else MET where it was met, else not recorded', () => {
  assert.deepEqual(card(move({ progress: null, end: ended('expired', { progress: endCount(6, 12) }) })).chip, { text: 'WAY OUT: 6 OF 12 POSTERS', meter: 0.5, lit: false });
  assert.deepEqual(card(move({ progress: null, end: ended('expired', { progress: endCount(12, 12) }) })).chip, { text: 'WAY OUT: 12 OF 12 POSTERS', meter: 1, lit: true });
  assert.deepEqual(card(move({ progress: null, end: ended('met', { progress: endCount(13, 12) }) })).chip, { text: 'WAY OUT: 13 OF 12 POSTERS', meter: 1, lit: true });
  // lit where the demand was met, whatever the count it ended on says
  assert.deepEqual(card(move({ progress: null, end: ended('met', { progress: endCount(9, 12, { met: false }) }) })).chip, { text: 'WAY OUT: 9 OF 12 POSTERS', meter: 0.75, lit: true });
  assert.deepEqual(card(move({ progress: null, end: ended('met') })).chip, { text: 'WAY OUT: MET', meter: 1, lit: true });
  const lost = { text: 'WAY OUT: NOT RECORDED', meter: null, lit: false };
  for (const why of ['expired', 'reversed', 'overturned', 'unmet', 'superseded', 'spent', 'something-new']) assert.deepEqual(card(move({ progress: null, end: ended(why) })).chip, lost, why);
  // a count of nothing is no count
  assert.deepEqual(card(move({ progress: null, end: ended('expired', { progress: endCount(0, 0) }) })).chip, lost);
  assert.deepEqual(card(move({ progress: null, end: ended('met', { progress: endCount(0, 0) }) })).chip, { text: 'WAY OUT: MET', meter: 1, lit: true });
  // an ended move reads the count it ended on, never the one its row may still carry
  assert.deepEqual(card(move({ progress: count(7, 12), end: ended('expired') })).chip, lost);
});

test('the chip of a move with no demand: stays until reversed, ends at the handover, runs out on a date, else in force', () => {
  const none = (over: Partial<Move>) => card(move({ demand: null, progress: null, ...over })).chip;
  assert.deepEqual(none({ kind: 'createBoard', expiresAt: null }), { text: 'STAYS UNTIL REVERSED', meter: null, lit: false });
  assert.deepEqual(none({ kind: 'mergeBoard', expiresAt: null }), { text: 'STAYS UNTIL REVERSED', meter: null, lit: false });
  assert.deepEqual(none({ kind: 'moveThread', expiresAt: EXPIRES }), { text: 'STAYS UNTIL REVERSED', meter: null, lit: false });
  assert.deepEqual(none({ kind: 'nameSuccessor', expiresAt: null }), { text: 'ENDS AT THE HANDOVER', meter: null, lit: false });
  assert.deepEqual(none({ kind: 'nameSuccessor', expiresAt: EXPIRES }), { text: 'ENDS AT THE HANDOVER', meter: null, lit: false });
  assert.deepEqual(none({ kind: 'renameBoard', expiresAt: EXPIRES }), { text: `RUNS OUT ${date(EXPIRES).toUpperCase()}`, meter: null, lit: false });
  assert.deepEqual(none({ kind: 'renameBoard', expiresAt: null }), { text: 'IN FORCE', meter: null, lit: false });
  assert.deepEqual(none({ kind: 'noSuchMoveKind', expiresAt: null }), { text: 'IN FORCE', meter: null, lit: false });
  // the same once it has ended: the chip is of what the move was
  assert.deepEqual(none({ kind: 'createBoard', expiresAt: null, end: ended('reversed', { by: 'admin' }) }), { text: 'STAYS UNTIL REVERSED', meter: null, lit: false });
  assert.deepEqual(none({ kind: 'renameBoard', expiresAt: EXPIRES, end: ended('expired') }), { text: `RUNS OUT ${date(EXPIRES).toUpperCase()}`, meter: null, lit: false });
});

test('the sub: when it landed, who kept it and when, when it ended, and when the count shown was counted, in that order, joined by a middle dot', () => {
  const keep = { act: 'keep-1', character: 'boss-2', at: KEPT };
  assert.equal(card(move({ progress: null })).sub, `Landed ${date(LANDED)}`);
  assert.equal(card(move()).sub, `Landed ${date(LANDED)} · Counted ${date(COUNTED)}`);
  assert.equal(card(move({ keep }), { keeper: 'Mara' }).sub, `Landed ${date(LANDED)} · Kept by Mara ${date(KEPT)} · Counted ${date(COUNTED)}`);
  assert.equal(card(move({ keep }), { keeper: null }).sub, `Landed ${date(LANDED)} · Kept ${date(KEPT)} · Counted ${date(COUNTED)}`);
  const lastCounted = '2026-12-14T07:30:00.000Z';
  assert.equal(card(move({ progress: null, keep, end: ended('expired', { progress: endCount(6, 12, { checkedAt: lastCounted }) }) }), { keeper: 'Mara' }).sub,
    `Landed ${date(LANDED)} · Kept by Mara ${date(KEPT)} · Ended ${date(ENDED)} · Counted ${date(lastCounted)}`);
  // no count shown, no Counted: a met end that recorded none, a count that is not one, a move with no demand
  assert.equal(card(move({ progress: null, end: ended('met') })).sub, `Landed ${date(LANDED)} · Ended ${date(ENDED)}`);
  assert.equal(card(move({ progress: null, end: ended('expired') })).sub, `Landed ${date(LANDED)} · Ended ${date(ENDED)}`);
  assert.equal(card(move({ progress: { done: 0, of: 0, met: false, checkedAt: null } })).sub, `Landed ${date(LANDED)}`);
  assert.equal(card(move({ demand: null, progress: null, expiresAt: null })).sub, `Landed ${date(LANDED)}`);
});

test('a move in force with a demand and a count: its card is the same whoever the role and the keeper are, but for the words they are said in', () => {
  const a = card(move(), { role: 'The Boss', keeper: null });
  const b = card(move(), { role: 'A Moderator', keeper: 'Mara' });
  assert.deepEqual({ ...a, label: '', said: '' }, { ...b, label: '', said: '' });
});

test('the card is pure: equal inputs give equal cards, and nothing given is changed', () => {
  const frozen = (m: Move): Move => structuredClone(m);
  const m = move({ keep: { act: 'keep-1', character: 'boss-2', at: KEPT }, end: ended('met', { progress: endCount(12, 12) }), progress: null });
  const before = structuredClone(m);
  const input: MoveCardInput = { move: m, role: 'The Boss', keeper: 'Mara', date };
  const first = moveCard(input);
  const second = moveCard(input);
  assert.deepEqual(first, second);
  assert.deepEqual(m, before);
  assert.deepEqual(input, { move: before, role: 'The Boss', keeper: 'Mara', date });
  assert.deepEqual(moveCard({ ...input, move: frozen(m) }), first);
  Object.freeze(m.end); Object.freeze(m.keep); Object.freeze(m);
  assert.deepEqual(moveCard(input), first);
});

// ---------------------------------------------------------------------------------------------------------------------------- the strip

const endAct = (why: unknown, by?: unknown) => ({ kind: 'move_end' as const, payload: { why, ...(by === undefined ? {} : { by }) } });

test('the strip of a move_end: its tag, its plate and its sentence, by why and by', () => {
  const rows: readonly (readonly [string, string | undefined, string, string])[] = [
    ['met', 'tick', 'Demand met', 'its demand was met'],
    ['expired', 'tick', 'Ran out', 'it ran out'],
    ['reversed', 'admin', 'Reversed', 'an admin reversed it'],
    ['reversed', 'boss', 'Reversed', 'it was reversed'],
    ['reversed', undefined, 'Reversed', 'it was reversed'],
    ['overturned', 'appeal', 'Overturned', 'it was overturned on appeal'],
    ['unmet', 'tick', 'Stripped', 'its demand was not met by its check'],
    ['superseded', 'boss', 'Set aside', 'it ended at the handover'],
    ['spent', 'handover', 'Used up', 'it was used up at the handover'],
    ['something-new', 'tick', 'Ended', 'it ended'],
  ];
  for (const [why, by, plate, how] of rows) {
    assert.deepEqual(moveStrip(endAct(why, by), null), { kind: 'ended', tag: 'Move ended', plate, said: `A move has ended: ${how}.` }, `${why} by ${by}`);
  }
});

test('the strip of a move_end does not read the keeper', () => {
  assert.deepEqual(moveStrip(endAct('expired', 'tick'), 'Mara'), moveStrip(endAct('expired', 'tick'), null));
});

test('the strip of a move_keep: kept by the keeper, or kept where the page does not know them', () => {
  const keep = { kind: 'move_keep' as const, payload: {} };
  assert.deepEqual(moveStrip(keep, 'Mara'), { kind: 'kept', tag: 'Move kept', plate: 'Kept by Mara', said: 'Mara kept this move.' });
  assert.deepEqual(moveStrip(keep, 'Mara Jade-Skywalker'), { kind: 'kept', tag: 'Move kept', plate: 'Kept by Mara Jade-Skywalker', said: 'Mara Jade-Skywalker kept this move.' });
  assert.deepEqual(moveStrip(keep, null), { kind: 'kept', tag: 'Move kept', plate: 'Kept', said: 'This move was kept.' });
});

test('the strip is pure: equal inputs give equal cards, and nothing given is changed', () => {
  const act = { kind: 'move_end' as const, payload: { why: 'reversed', by: 'admin' } };
  const before = structuredClone(act);
  const first = moveStrip(act, 'Mara');
  assert.deepEqual(moveStrip(act, 'Mara'), first);
  assert.deepEqual(act, before);
  Object.freeze(act.payload); Object.freeze(act);
  assert.deepEqual(moveStrip(act, 'Mara'), first);
});
