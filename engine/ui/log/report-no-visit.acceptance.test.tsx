/**
 * Acceptance tests for docs/plans/2026-12-21-backfire-no-visit-plan.md, Task 3: the log's line for a report says no visit opened where the verdict opened none, and the in-memory
 * backend's log says whether it did.
 */
import { describe, expect, test } from 'vitest';
import type { Log, LogReport } from '../data/api.ts';
import { buildWorld, testInstance } from '../test-world.tsx';
import { logRows, type LogData, type Words } from './lines.ts';

/* `visitOpened` is the field the task adds, so the row's type is widened here and the file type-checks before it exists. */
type Report = LogReport & { readonly visitOpened: boolean | null };

const T = 'thread-1';
const empty: Log = { infractions: [], bans: [], groupMoves: [], reports: [], appeals: [], settlements: [], wallet: [], cards: [], packs: [], playsOnMine: [], writes: [], saves: [], setEnds: [], caught: [], ended: [], cosmetics: [], falls: [], before: null };
const words: Words = {
  instance: testInstance,
  ui: { reasonWords: (r) => r, quadrantLabels: { excitedNegative: 'Heat', excitedPositive: 'Hype', boredNegative: 'Groan', calmPositive: 'Calm' }, cards: [], copy: { siteName: '', siteTagline: '', roleWord: 'The Boss', staffWord: 'The staff', gameWord: 'the game', staffBoardTag: 'Staff post here; you react and spin', stickyPrefix: 'Sticky:', adminStaffPins: 'Pinned staff threads', adminUnpin: 'Unpin', adminUnpinRefused: 'That thread has no live pin.', shopName: 'Shop', tradingPostName: 'Trading Post', marketName: 'Market', reducedMotionCard: '' }, packs: {} },
  postsPerPage: 20,
  economy: {},
  now: Date.parse('2026-11-30T00:00:00.000Z'),
};
const PIPE = { id: 'p', name: 'Pipewrench', pronouns: { subject: 'they', object: 'them', possessive: 'their', possessivePronoun: 'theirs', reflexive: 'themself', plural: true }, class: 'heel', classSince: '2026-10-01T00:00:00.000Z', classShownAt: null, classDueAt: null, turnOpensAt: null, debutedAt: '2026-10-01T00:00:00.000Z', retiredAt: null, pendingTurn: null, presenceHidden: false } as unknown as LogData['mine'][number];
const base = { report: 'r1', character: 'p', at: '2026-10-29T17:00:00.000Z', post: 'p41', postSeq: 41, thread: T, verdict: null, verdictAt: '2026-10-29T17:00:03.000Z', mod: 'The Clerk', refund: null, answer: 'v1', visitOpened: null } as const;
const paid: Log['wallet'][number] = { settlement: null, kind: 'report', change: -25, overflow: 0, floored: 0, balanceAfter: 100, ref: 'r1', at: '2026-10-29T17:00:00.000Z' };
const back: Log['wallet'][number] = { ...paid, kind: 'refund', change: 25 };

/** The one report's line, as plain text. */
function line(report: Partial<Report>, wallet: Log['wallet'] = [paid]): string {
  const reports: Report[] = [{ ...base, ...report }];
  const data: LogData = { log: { ...empty, reports, wallet }, mine: [PIPE], estimate: null, standings: {}, season: null, turns: [], nextSettlement: null, acts: new Map(), names: new Map(), titles: new Map(), states: new Map() };
  const [row] = logRows(data, words, 600, null);
  return row!.details.map((s) => (typeof s === 'string' ? s : s.text)).join('');
}

const HEAD = 'Pipewrench reported post #41, for 0.25 Aura. The report is public. ';
const BARE = 'Pipewrench reported post #41. The report is public. ';

describe('a report judged a backfire', () => {
  test('that opened no visit says so, and that the Aura was spent', () => {
    expect(line({ verdict: 'backfire', visitOpened: false })).toBe(`${HEAD}The Clerk judged it a backfire, but no visit opened. The 0.25 Aura was spent.`);
  });

  test('that opened no visit, with no price among the wallet rows, leaves the spent sentence out', () => {
    expect(line({ verdict: 'backfire', visitOpened: false }, [])).toBe(`${BARE}The Clerk judged it a backfire, but no visit opened.`);
  });

  test('that opened no visit, with no Mod\'s name, says The Mod', () => {
    expect(line({ verdict: 'backfire', visitOpened: false, mod: null })).toBe(`${HEAD}The Mod judged it a backfire, but no visit opened. The 0.25 Aura was spent.`);
  });

  test('that opened a visit, or does not say, says a visit went to the latest post [holds]', () => {
    for (const visitOpened of [true, null]) {
      expect(line({ verdict: 'backfire', visitOpened })).toBe(`${HEAD}The Clerk judged it a backfire: a visit went to Pipewrench's latest post. The 0.25 Aura was spent.`);
    }
  });
});

describe('a report judged a visit', () => {
  test('that opened none, with nothing refunded, says so, and that the Aura was spent', () => {
    expect(line({ verdict: 'visit', visitOpened: false })).toBe(`${HEAD}The Clerk judged it a visit, but no visit opened. The 0.25 Aura was spent.`);
  });

  test('that opened none, with no price among the wallet rows and no Mod\'s name, says The Mod and leaves the spent sentence out', () => {
    expect(line({ verdict: 'visit', visitOpened: false, mod: null }, [])).toBe(`${BARE}The Mod judged it a visit, but no visit opened.`);
  });

  test('that opened one, or does not say, says it sent a visit [holds]', () => {
    for (const visitOpened of [true, null]) {
      expect(line({ verdict: 'visit', visitOpened })).toBe(`${HEAD}The Clerk judged it and sent a visit.`);
    }
  });

  test('that opened none and was refunded gives the reason and says the Aura came back [holds]', () => {
    expect(line({ verdict: 'visit', visitOpened: false, refund: 'veiled' }, [back, paid])).toBe(`${HEAD}The Clerk judged it a visit, but no visit opened: the post's author was hidden when it was judged. Your Aura came back (0.25). It still counts as one of Pipewrench's reports for that day.`);
    expect(line({ verdict: 'visit', visitOpened: false, refund: 'visited' }, [back, paid])).toBe(`${HEAD}The Clerk judged it a visit, but no visit opened: the post had already been visited after a report on that charge, and a post is not charged twice for one breach. Your Aura came back (0.25). It still counts as one of Pipewrench's reports for that day.`);
  });
});

describe('a dismissed report', () => {
  test('which opened no visit says only that it was dismissed [holds]', () => {
    expect(line({ verdict: 'dismissed', visitOpened: false })).toBe(`${HEAD}The Clerk dismissed it. The 0.25 Aura was spent.`);
  });
});

describe('the fake\'s log', () => {
  function world() {
    const fake = buildWorld();
    const me = fake.seed.account('me');
    const other = fake.seed.account('other');
    const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
    const spritey = fake.seed.character(other, 'Spritey', 'face');
    const clerk = fake.seed.staff('clerk', 'The Clerk', 'mod');
    const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
    const post = fake.seed.post(thread, spritey, 'post 2');
    const report = fake.seed.report(pipe, post, 'rude');
    fake.signInAs(me);
    return { fake, clerk, post, report };
  }
  const opened = async (fake: ReturnType<typeof buildWorld>) => ((await fake.log()).reports as readonly Report[]).map((r) => r.visitOpened);

  test('says a visit opened where the verdict names one', async () => {
    const w = world();
    const visit = w.fake.seed.visit(w.clerk, w.post, { charges: [{ cause: 'report' }] });
    w.fake.seed.verdict(w.report, w.clerk, 'visit', { visit });
    expect(await opened(w.fake)).toStrictEqual([true]);
  });

  test('says no visit opened where the verdict names none', async () => {
    for (const verdict of ['backfire', 'visit', 'dismissed'] as const) {
      const w = world();
      w.fake.seed.verdict(w.report, w.clerk, verdict);
      expect(await opened(w.fake)).toStrictEqual([false]);
    }
  });

  test('says nothing yet, as null, where there is no verdict', async () => {
    const w = world();
    expect(await opened(w.fake)).toStrictEqual([null]);
  });
});
