// Acceptance (docs/plans/2026-12-28-staff-quotes-plan.md, Task 2): the words of a `quote` alert, by its `sub` and by whether the post's words hold a real quote.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Act, Alert } from '../data/api.ts';
import { plainText, replierOf, wordsFor, type WordsContext } from './words.ts';

const AT = '2026-12-28T09:41:00.000Z';
const TARGET = '11111111-aaaa-4aaa-8aaa-111111111111';
const OTHER = '22222222-bbbb-4bbb-8bbb-222222222222';
const quoting = (o: Partial<Act> = {}): Act => ({
  id: 'q', character: 'cTh', kind: 'post', thread: 't1', targetActId: TARGET, seq: 43, createdAt: AT, payload: { body: 'Reviewed.' }, currentPayload: {}, editedAt: null, shownEditedAt: null, ...o,
});
const NAMES = new Map([['cTh', 'Thwomp']]);
function said(sub: string | null, act: Act, names: ReadonlyMap<string, string> = NAMES): string {
  const row: Alert = { kind: 'quote', sub, act: 'q', character: 'c1', at: AT, thread: 't1', name: 'Spritey', title: null, count: null };
  const ctx: WordsContext = {
    instance: { cards: [] } as unknown as WordsContext['instance'],
    ui: { copy: { siteName: 'T', siteTagline: 't', roleWord: 'The Boss', staffWord: 'The staff', gameWord: 'the game', staffBoardTag: 'Staff post here; you react and spin', stickyPrefix: 'Sticky:', adminStaffPins: 'Pinned staff threads', adminUnpin: 'Unpin', adminUnpinRefused: 'That thread has no live pin.', shopName: 'S', tradingPostName: 'T', marketName: 'Market', reducedMotionCard: 'x' } },
    acts: new Map([[act.id, act]]),
    reading: null,
    startedBy: new Map(),
    perPage: 20,
    newestSettlement: null,
    names,
  };
  return plainText(wordsFor(row, ctx).line);
}
const NOBODY = new Map<string, string>();
const quote = (act: string) => `[quote=${act}]words[/quote]No.`;

test('a `reply` row says who replied, where the names hold the writer', () => {
  assert.equal(said('reply', quoting({ targetActId: null })), 'Thwomp replied to Spritey\'s post', 'sub reply, the writer named');
  assert.equal(said('reply', quoting({ payload: { body: quote(TARGET) } })), 'Thwomp replied to Spritey\'s post', 'sub reply, a post that quotes its target (a turn that answered this author too)');
});

test('a `reply` row says the post got a reply, where the names do not hold the writer', () => {
  assert.equal(said('reply', quoting({ targetActId: null }), NOBODY), 'Spritey\'s post got a reply', 'sub reply, the writer unnamed');
});

test('[holds] a `reply` row of a post that quotes only another post says who replied', () => {
  assert.equal(said('reply', quoting({ payload: { body: quote(OTHER) } })), 'Thwomp replied to Spritey\'s post', 'sub reply, another post quoted');
});

test('a row with no sub says the post was quoted where the words hold a real quote of a post that is not its target', () => {
  assert.equal(said(null, quoting({ payload: { body: quote(OTHER) } })), 'Spritey\'s post was quoted', 'sub null, a real quote, another target');
});

test('[holds] a row with no sub says the post was quoted where the words quote the target, or there is no target', () => {
  assert.equal(said(null, quoting({ payload: { body: quote(TARGET) } })), 'Spritey\'s post was quoted', 'the target quoted');
  assert.equal(said(null, quoting({ targetActId: null, payload: { body: quote(OTHER) } })), 'Spritey\'s post was quoted', 'no target');
});

test('[holds] a row with no sub and a target and no real quote says the reply words', () => {
  assert.equal(said(null, quoting()), 'Thwomp replied to Spritey\'s post', 'no quote, the writer named');
  assert.equal(said(null, quoting(), NOBODY), 'Spritey\'s post got a reply', 'no quote, the writer unnamed');
  assert.equal(said(null, quoting({ payload: { body: '[quote=Spritey]words[/quote]No.' } })), 'Thwomp replied to Spritey\'s post', 'a quote by name is no real quote');
});

const row = (sub: string | null): Alert => ({ kind: 'quote', sub, act: 'q', character: 'c1', at: AT, thread: 't1', name: 'Spritey', title: null, count: null });

test('replierOf names the writer of every `reply` row, whatever its post quotes', () => {
  assert.equal(replierOf(row('reply'), quoting({ targetActId: null })), 'cTh', 'sub reply, no target');
  assert.equal(replierOf(row('reply'), quoting({ payload: { body: quote(TARGET) } })), 'cTh', 'sub reply, the target quoted');
});

test('replierOf names nobody for a row with no sub whose words hold a real quote', () => {
  assert.equal(replierOf(row(null), quoting({ payload: { body: quote(OTHER) } })), undefined, 'sub null, a real quote of another post');
});

test('[holds] replierOf names the writer where there is a target and no real quote, and nobody where the target is quoted or there is none', () => {
  assert.equal(replierOf(row(null), quoting()), 'cTh', 'sub null, a target and no quote');
  assert.equal(replierOf(row('reply'), quoting({ payload: { body: quote(OTHER) } })), 'cTh', 'sub reply, another post quoted');
  assert.equal(replierOf(row(null), quoting({ payload: { body: quote(TARGET) } })), undefined, 'sub null, the target quoted');
  assert.equal(replierOf(row(null), quoting({ targetActId: null })), undefined, 'sub null, no target');
});
