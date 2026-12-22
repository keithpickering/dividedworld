/**
 * Acceptance (docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 10): the words of the alert for a ban a duel laid. A ban's alert is of kind
 * `ruling`, sub `ban`; its Act holds the `duel`, with both sides and both sums.
 */
import { describe, expect, test } from 'vitest';
import type { Act, Alert } from '../data/api.ts';
import { plainText, wordsFor, type WordsContext } from './words.ts';

const AT = '2026-11-02T10:00:00.000Z';
const banAct = (character: string, duel: Record<string, unknown> | undefined): Act => ({
  id: 'ban1', character: null, kind: 'ban', thread: 't1', targetActId: null, seq: null, createdAt: AT,
  payload: { character, days: 3, until: '2026-11-05T10:00:00.000Z', season: 1, ...(duel === undefined ? { infraction_act: 'i1' } : { play_act: 'play1', duel }) },
  currentPayload: {}, editedAt: null, shownEditedAt: null,
});
/** Ash cast it on Birch. */
const duel = (casterAmount: number, targetAmount: number) => ({ card: 'face-off', caster: 'cAsh', target: 'cBirch', caster_amount: casterAmount, target_amount: targetAmount });
const row = (character: string, name: string): Alert => ({ kind: 'ruling', sub: 'ban', act: 'ban1', character, at: AT, thread: 't1', name, title: null, count: null });
const NAMES = new Map([['cAsh', 'Ash'], ['cBirch', 'Birch']]);
function said(alert: Alert, act: Act, names: ReadonlyMap<string, string> = NAMES) {
  const ctx: WordsContext = {
    instance: { cards: [{ key: 'face-off', name: 'Face Off' }] } as unknown as WordsContext['instance'],
    ui: { copy: { siteName: 'T', siteTagline: 't', roleWord: 'The Boss', staffWord: 'The staff', gameWord: 'the game', staffBoardTag: 'Staff post here; you react and spin', stickyPrefix: 'Sticky:', adminStaffPins: 'Pinned staff threads', adminUnpin: 'Unpin', adminUnpinRefused: 'That thread has no live pin.', shopName: 'S', tradingPostName: 'T', marketName: 'Market', reducedMotionCard: 'x' } },
    acts: new Map([[act.id, act]]),
    reading: null,
    startedBy: new Map(),
    perPage: 20,
    newestSettlement: null,
    names,
  };
  const s = wordsFor(alert, ctx);
  return { line: plainText(s.line), detail: plainText(s.detail) };
}
const tail = 'The ban ends by itself; you can appeal it to the Boss.';

describe('the alert for a duel\'s ban', () => {
  test('tells the caster that it settled lower than the target, under the line any ban has', () => {
    const got = said(row('cAsh', 'Ash'), banAct('cAsh', duel(100, 250)));
    expect(got.detail).toBe(`It settled lower than Birch in Face Off. ${tail}`);
    expect(got.line).toMatch(/^Ash was banned until /u);
  });

  test('tells the target that it settled lower than the caster', () => {
    expect(said(row('cBirch', 'Birch'), banAct('cBirch', duel(250, 100))).detail).toBe(`It settled lower than Ash in Face Off. ${tail}`);
  });

  test('tells each side of a tie that it bans both', () => {
    expect(said(row('cAsh', 'Ash'), banAct('cAsh', duel(100, 100))).detail).toBe(`It tied with Birch in Face Off, which bans both. ${tail}`);
    expect(said(row('cBirch', 'Birch'), banAct('cBirch', duel(0, 0))).detail).toBe(`It tied with Ash in Face Off, which bans both. ${tail}`);
  });

  test('says "the other character" for a name the page does not hold', () => {
    expect(said(row('cAsh', 'Ash'), banAct('cAsh', duel(100, 250)), new Map()).detail).toBe(`It settled lower than the other character in Face Off. ${tail}`);
    expect(said(row('cBirch', 'Birch'), banAct('cBirch', duel(100, 100)), new Map()).detail).toBe(`It tied with the other character in Face Off, which bans both. ${tail}`);
  });
});

test('[holds] the alert for any other ban is as it was', () => {
  expect(said(row('cAsh', 'Ash'), banAct('cAsh', undefined))).toEqual({ line: 'Ash was banned until Nov 5', detail: `The warn bar filled. ${tail}` });
});
