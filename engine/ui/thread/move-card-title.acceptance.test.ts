/**
 * Acceptance (the move band titles plan, Task 2): the card the band draws carries the kind's short title, the same whatever the role is
 * and whether the move is in force, ended or kept; its long label and its sentence for a screen reader are as before.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveCard } from './move-card.ts';
import type { MoveCard, MoveCardInput } from './move-card.ts';

type Move = MoveCardInput['move'];

const date = (iso: string): string => `D<${iso}>`;
const LANDED = '2026-12-10T10:00:00.000Z';
const ENDED = '2026-12-14T08:00:00.000Z';
const DEMAND = { kind: 'distinctCharactersOnBoard', params: { board: 'b1', count: 12 } };

const move = (over: Partial<Move> = {}): Move => ({
  act: 'move-1', seq: 1, thread: 'thread-1', character: 'boss-1', office: 'boss', kind: 'renameBoard', params: {}, demand: DEMAND,
  landedAt: LANDED, expiresAt: '2026-12-20T10:00:00.000Z', progress: null, end: null, keep: null, ...over,
});
const ended = (why: string): NonNullable<Move['end']> => ({ act: 'end-1', why: why as NonNullable<Move['end']>['why'], by: 'tick', at: ENDED, progress: null });
const card = (m: Move, role = 'The Boss'): MoveCard => moveCard({ move: m, role, keeper: null, date });

test('the title is the kind\'s short headline', () => {
  assert.equal(card(move()).title, 'Board renamed');
  assert.equal(card(move({ kind: 'moveThread', demand: null })).title, 'Thread moved');
  assert.equal(card(move({ kind: 'awardTrophy', demand: null })).title, 'Trophy awarded');
});

test('an unknown kind\'s title is "Move made"', () => {
  assert.equal(card(move({ kind: 'noSuchMoveKind', demand: null })).title, 'Move made');
});

test('the title is the same whatever the role is', () => {
  assert.equal(card(move(), 'The Boss').title, 'Board renamed');
  assert.equal(card(move(), 'A Moderator').title, 'Board renamed');
  assert.equal(card(move(), '').title, 'Board renamed');
});

test('the title is the same in force, ended (whatever the why) and kept', () => {
  assert.equal(card(move()).title, 'Board renamed');
  for (const why of ['met', 'expired', 'reversed', 'overturned', 'unmet', 'superseded', 'spent', 'something-new', '']) {
    assert.equal(card(move({ end: ended(why) })).title, 'Board renamed', why);
  }
  assert.equal(card(move({ keep: { act: 'keep-1', character: 'boss-2', at: '2026-12-13T08:00:00.000Z' } })).title, 'Board renamed');
});

test('[holds] the label and the sentence for a screen reader are as before', () => {
  const c = card(move());
  assert.equal(c.label, 'The Boss renamed this board');
  assert.ok(c.said.startsWith('The Boss renamed this board'), c.said);
  assert.equal(card(move({ kind: 'moveThread', demand: null })).label, 'Moved a thread');
});
