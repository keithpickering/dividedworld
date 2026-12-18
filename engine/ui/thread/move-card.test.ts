/**
 * The builder's tests for move-card.ts (the move band plan, Task 3), beside the laid acceptance test: the edges it leaves open.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveCard, moveStrip } from './move-card.ts';
import type { MoveCardInput } from './move-card.ts';

type Move = MoveCardInput['move'];
const date = (iso: string): string => `D<${iso.slice(0, 10)}>`;
const DEMAND = { kind: 'distinctCharactersOnBoard', params: { board: 'b1', count: 12 } };
const move = (over: Partial<Move> = {}): Move => ({
  act: 'm1', seq: 1, thread: 't1', character: 'c1', office: 'boss', kind: 'renameBoard', params: {}, demand: DEMAND,
  landedAt: '2026-12-10T10:00:00Z', expiresAt: '2026-12-20T10:00:00Z', progress: { done: 3, of: 12, met: false, checkedAt: '2026-12-12T09:00:00Z' }, end: null, keep: null, ...over,
});
const card = (m: Move, keeper: string | null = null) => moveCard({ move: m, role: 'The Boss', keeper, date });
const end = (why: string, progress: Move['progress'] = null, by = 'tick'): NonNullable<Move['end']> => ({ act: 'e1', why: why as NonNullable<Move['end']>['why'], by, at: '2026-12-14T08:00:00Z', progress });

test('a move_end with a missing or non-string why reads as the last row', () => {
  const last = { kind: 'ended', tag: 'Move ended', plate: 'Ended', said: 'A move has ended: it ended.' };
  assert.deepEqual(moveStrip({ kind: 'move_end', payload: {} }, null), last);
  assert.deepEqual(moveStrip({ kind: 'move_end', payload: { why: 7 } }, null), last);
  assert.deepEqual(moveStrip({ kind: 'move_end', payload: { why: null, by: 'admin' } }, null), last);
});

test('a progress with an error, or of nothing, is not a count', () => {
  assert.equal(card(move({ progress: { done: 3, of: 12, met: false, checkedAt: '2026-12-12T09:00:00Z', error: 'x' } })).chip.text, 'WAY OUT: NOT COUNTED YET');
  assert.equal(card(move({ progress: { done: 0, of: 0, met: false, checkedAt: '2026-12-12T09:00:00Z' } })).chip.text, 'WAY OUT: NOT COUNTED YET');
  assert.equal(card(move({ progress: { done: 3, of: 12, met: false, checkedAt: '2026-12-12T09:00:00Z', error: 'x' } })).sub, 'Landed D<2026-12-10>');
});

test('the meter is capped at 1 and lit once done reaches of', () => {
  const c = card(move({ progress: { done: 30, of: 12, met: true, checkedAt: '2026-12-12T09:00:00Z' } }));
  assert.equal(c.chip.meter, 1);
  assert.equal(c.chip.lit, true);
});

test('the sub orders landed, kept, ended, counted', () => {
  const c = card(move({ progress: null, keep: { act: 'k', character: 'c2', at: '2026-12-11T00:00:00Z' }, end: end('expired', { done: 5, of: 12, met: false, checkedAt: '2026-12-13T00:00:00Z' }) }), 'Mara');
  assert.equal(c.sub, 'Landed D<2026-12-10> · Kept by Mara D<2026-12-11> · Ended D<2026-12-14> · Counted D<2026-12-13>');
});

test('RUNS OUT puts the date in capitals', () => {
  const c = card(move({ demand: null, progress: null, date } as Partial<Move>));
  assert.equal(c.chip.text, 'RUNS OUT D<2026-12-20>');
  const lower = moveCard({ move: move({ demand: null, progress: null }), role: 'The Boss', keeper: null, date: () => 'dec 20' });
  assert.equal(lower.chip.text, 'RUNS OUT DEC 20');
});

test('nameSuccessor ends at the handover, with or without an expiry', () => {
  assert.equal(card(move({ kind: 'nameSuccessor', demand: null, progress: null })).chip.text, 'ENDS AT THE HANDOVER');
  assert.equal(card(move({ kind: 'nameSuccessor', demand: null, progress: null, expiresAt: null })).chip.text, 'ENDS AT THE HANDOVER');
});

test('moveCard does not change its input', () => {
  const m = move({ keep: { act: 'k', character: 'c2', at: '2026-12-11T00:00:00Z' }, end: end('met') });
  const before = structuredClone(m);
  card(m, 'Mara');
  assert.deepEqual(m, before);
});

test('a count of one says its unit in the singular, in lower case', () => {
  const c = card(move({ progress: { done: 0, of: 1, met: false, checkedAt: '2026-12-12T09:00:00Z' } }));
  assert.match(c.said, / 0 of 1 poster, counted D<2026-12-12>\.$/);
});

test('a demand kind the catalog does not know says its count with no unit', () => {
  const c = card(move({ demand: { kind: 'noSuchDemand', params: {} } }));
  assert.equal(c.said, 'The Boss renamed this board. It is in force. 3 of 12, counted D<2026-12-12>.');
});

test('a count whose numbers are not finite is not a count, and a negative count does not draw below empty', () => {
  assert.equal(card(move({ progress: { done: Number.NaN, of: 12, met: false, checkedAt: '2026-12-12T09:00:00Z' } })).chip.text, 'WAY OUT: NOT COUNTED YET');
  assert.equal(card(move({ progress: { done: -2, of: 12, met: false, checkedAt: '2026-12-12T09:00:00Z' } })).chip.meter, 0);
});

test('the title is the kind\'s, whoever moved and however the move ended, while the label still names who moved', () => {
  const titles = [card(move()), card(move({ end: end('met') })), card(move({ end: end('reversed', null, 'admin') })), card(move({ keep: { act: 'k1', character: 'c2', at: '2026-12-15T08:00:00Z' } }), 'Ana'), moveCard({ move: move(), role: 'A Mod', keeper: null, date })].map((c) => c.title);
  assert.deepEqual(titles, Array(5).fill('Board renamed'));
  assert.equal(moveCard({ move: move(), role: 'A Mod', keeper: null, date }).label, 'A Mod renamed this board');
  assert.equal(card(move({ kind: 'shout' })).title, 'Move made');
});
