// The rehearsal's page shows a bundle turn the meeting skipped (docs/plans/2026-12-20-bundle-turn-plan.md, Task 3): the part is named and called skipped, and is not an error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportHtml, type LogDay, type RehearsalLog } from './report.ts';

const emptyDay = (day: number): LogDay => ({
  day, date: `2026-12-0${day}`, meetings: [], moves: [], orders: [], visits: [], infractions: [], patrols: [], apologies: [], chatter: [], calls: [], trims: [], costByJob: [], skips: [], filler: { through: 3, refused: 1 },
});
const sent = (name: string) => ({ system: `SYS-${name}`, messages: [{ role: 'user', content: `ASK-${name}` }] });
const part = (name: string, outcome: string, error: string | null, withCall = true) => ({ part: name, outcome, error, sent: withCall ? sent(name) : null, answer: withCall ? { answered: name } : null, replayed: withCall ? false : null });
const meeting = (parts: unknown[]) => ({
  id: 1, startedAt: '2026-12-01T00:00:00.000Z', finishedAt: '2026-12-01T00:01:00.000Z', outcome: 'ok', error: null, bankBefore: 2, bankAfter: 1,
  parts, memoryBefore: { hobby: 'before-hobby' }, memoryAfter: { hobby: 'after-hobby' },
});
const logOf = (parts: unknown[]): RehearsalLog => ({
  scenario: 'tiny', seed: 7, mode: 'stub', tiers: { strong: 'claude-opus-5-5', steady: 'claude-sonnet-5-5', light: 'claude-haiku-5-5' }, daysRun: 1, day1: '2026-12-01T00:00:00.000Z', systemOnAt: '2026-12-01T00:00:00.000Z',
  cost: { liveMicrodollars: 1500000, replayedMicrodollars: 250000, unmatchedMicrodollars: 0, capDollars: 5 }, notes: [],
  days: [{ ...emptyDay(1), meetings: [meeting(parts) as never] }],
});
/** What a part's heading says, from "Part <name>:" to the markup that closes it. */
const heading = (html: string, name: string): string => {
  const at = html.indexOf(`Part ${name}:`);
  assert.ok(at >= 0, `the page has a heading for part ${name}`);
  return html.slice(at, html.indexOf('<', at));
};

test('a skipped part renders as "Part bundle: skipped", with no error text', () => {
  const html = reportHtml(logOf([part('moves', 'ok', null), part('bundle', 'skipped', null, false), part('staff', 'ok', null), part('self', 'ok', null)]));
  assert.equal(heading(html, 'bundle').trim(), 'Part bundle: skipped');
  assert.ok(!heading(html, 'bundle').includes('Error:'));
  assert.ok(!html.includes('Error:'), 'nothing on the page is an error');
});

test('a skipped part is not given the error text a failed part is, even beside one', () => {
  const html = reportHtml(logOf([part('moves', 'ok', null), part('bundle', 'skipped', null, false), part('staff', 'failed', 'STAFF-BOOM')]));
  assert.equal(heading(html, 'bundle').trim(), 'Part bundle: skipped');
  assert.match(heading(html, 'staff'), /Part staff: failed.*Error: STAFF-BOOM/);
  assert.equal((html.match(/Error:/g) ?? []).length, 1);
});

test('[holds] every other outcome renders as it does today', () => {
  const html = reportHtml(logOf([part('moves', 'ok', null), part('bundle', 'rejected', 'BUNDLE-REJECTED'), part('staff', 'failed', 'STAFF-BOOM'), part('self', 'unknown', null, false)]));
  assert.equal(heading(html, 'moves').trim(), 'Part moves: ok');
  assert.match(heading(html, 'bundle'), /Part bundle: rejected.*Error: BUNDLE-REJECTED/);
  assert.match(heading(html, 'staff'), /Part staff: failed.*Error: STAFF-BOOM/);
  assert.match(heading(html, 'self'), /Part self: unknown.*Error: none recorded/);
});

const SKIPPED_NOTE = '<p class="none">Skipped: the bank could not pay for a bundle, so the turn was not asked.</p>';

test('a skipped part shows the skipped note in place of "No call was kept for this part."', () => {
  const html = reportHtml(logOf([part('moves', 'ok', null), part('bundle', 'skipped', null, false), part('staff', 'ok', null)]));
  assert.equal(html.split(SKIPPED_NOTE).length - 1, 1);
  assert.ok(!html.includes('No call was kept for this part.'), 'the skipped part is not shown as a lost call');
});

test('a skipped part is not counted in the meeting\'s "no call was kept" note', () => {
  const none = reportHtml(logOf([part('moves', 'ok', null), part('bundle', 'skipped', null, false), part('staff', 'ok', null), part('self', 'ok', null)]));
  assert.ok(!/no call was kept for \d+ part/.test(none), 'three parts with calls and one skipped: no note');
  const lost = reportHtml(logOf([part('moves', 'failed', 'MOVES-BOOM', false), part('bundle', 'skipped', null, false), part('staff', 'ok', null), part('self', 'ok', null)]));
  assert.match(lost, /no call was kept for 1 part\)/, 'a part that lost its call is still counted, and the skipped one is not');
});
