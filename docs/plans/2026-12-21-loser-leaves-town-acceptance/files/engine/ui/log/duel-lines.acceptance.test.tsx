/**
 * Acceptance (docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 10): the log's words for a duel (a row for each `duels` entry, and the row of
 * the ban it laid), and `homesOf`, the two places a duel play is shown under.
 *
 * Not decided by the Spec, so not asserted: a duel row's order among other rows; the words of a ban's row between what the character can still do
 * and "The ban is on X only".
 */
import { describe, expect, test } from 'vitest';
import type { Log, LogBan, LogDuel, MyCharacter } from '../data/api.ts';
import { testInstance } from '../test-world.tsx';
import { logRows, type LogData, type LogRow, type Words } from './lines.ts';
import { homesOf } from '../cards/plays.ts';

const empty: Log = { infractions: [], bans: [], groupMoves: [], reports: [], appeals: [], settlements: [], wallet: [], cards: [], packs: [], playsOnMine: [], writes: [], saves: [], setEnds: [], caught: [], ended: [], cosmetics: [], falls: [], before: null };
const IT = { subject: 'it', object: 'it', determiner: 'its', possessive: 'its', reflexive: 'itself', plural: false } as const;
const char = (id: string, name: string): MyCharacter =>
  ({ id, name, pronouns: IT, class: 'face', classSince: '2026-10-01T00:00:00.000Z', classShownAt: null, classDueAt: null, turnOpensAt: null, debutedAt: '2026-10-01T00:00:00.000Z', retiredAt: null, pendingTurn: null, presenceHidden: false });
const words: Words = {
  instance: { ...testInstance, cards: [...testInstance.cards, { ...testInstance.cards[0]!, key: 'face-off', name: 'Face Off' }] },
  ui: { reasonWords: (r) => r, quadrantLabels: { excitedNegative: 'Heat', excitedPositive: 'Hype', boredNegative: 'Groan', calmPositive: 'Calm' }, cards: [], copy: { siteName: '', siteTagline: '', roleWord: 'The Boss', staffWord: 'The staff', gameWord: 'the game', staffBoardTag: 'Staff post here; you react and spin', stickyPrefix: 'Sticky:', adminStaffPins: 'Pinned staff threads', adminUnpin: 'Unpin', adminUnpinRefused: 'That thread has no live pin.', shopName: 'Shop', tradingPostName: 'Trading Post', marketName: 'Market', reducedMotionCard: '' }, packs: {} },
  postsPerPage: 20,
  economy: {},
  now: Date.parse('2026-11-03T00:00:00.000Z'),
};
const data = (over: Partial<Log>): LogData => ({
  log: { ...empty, ...over }, mine: [char('p', 'Pipewrench')], estimate: null, standings: {}, season: null, turns: [], nextSettlement: null,
  acts: new Map(), names: new Map([['b', 'Birch']]), titles: new Map(), states: new Map(),
});

const STARTS = '2026-11-01T10:00:00.000Z';
const ENDS = '2026-11-02T10:00:00.000Z';
const UNTIL = '2026-11-05T10:00:00.000Z';
const duel = (over: Partial<LogDuel> = {}): LogDuel => ({
  settlement: 7, startsAt: STARTS, endsAt: ENDS, play: 'play1', card: 'face-off', character: 'p', against: 'b', againstName: 'Birch',
  own: 100, theirs: 250, ban: 'ban1', until: UNTIL, againstUntil: null, ...over,
});
const ban = (over: Record<string, unknown> = {}): LogBan => ({
  ban: 'ban1', character: 'p', at: '2099-11-02T10:00:00.000Z', days: 3, until: '2099-11-05T10:00:00.000Z', infraction: null, rule: null, thread: 't1',
  ruling: null, ownUntil: '2099-11-05T10:00:00.000Z', liftedAt: null, liftedCard: null,
  duel: { play: 'play1', card: 'face-off', against: 'b', againstName: 'Birch', own: 100, theirs: 250 }, ...over,
}) as unknown as LogBan;

const said = (row: LogRow) => row.details.map((d) => (typeof d === 'string' ? d : d.text)).join('');
const rowsOf = (over: Partial<Log>, tab: string | null = null) => logRows(data(over), words, 600, tab);
const duelRows = (over: Partial<Log>, tab: string | null = null) => rowsOf(over, tab).filter((r) => (r.kind as string) === 'duel');
/** `utcWhen` of the fixtures' times, written as the log writes a time. */
const UNTIL_SAID = 'Nov 5 · 10:00';

describe('the row of a duel', () => {
  test('has its own key, stands at the window\'s end and names the card and both sides', () => {
    for (const tab of [null, 'p']) {
      const rows = duelRows({ duels: [duel()] }, tab);
      expect(rows.map((r) => [r.key, r.at, r.what])).toEqual([['duel:7:p:play1', ENDS, 'Face Off: Pipewrench against Birch']]);
    }
  });

  test('moves no Aura and no wallet, and is its own character\'s alone', () => {
    for (const tab of [null, 'p']) {
      expect(duelRows({ duels: [duel()] }, tab).map((r) => [r.aura, r.wallet, r.characters])).toEqual([[0, null, ['p']]]);
    }
  });

  test('a loss says both sums, the ban\'s end and that the warn bar was not touched', () => {
    expect(duelRows({ duels: [duel()] }).map(said)).toEqual([
      `Pipewrench settled at 1.00 Aura in this window and Birch at 2.50, so Pipewrench was banned until ${UNTIL_SAID} UTC. The ban is on Pipewrench only. It did not change the warn bar, and it does not make a later ban longer.`,
    ]);
  });

  test('a win says the other side was banned, until its own end', () => {
    expect(duelRows({ duels: [duel({ own: 250, theirs: 100, ban: null, until: null, againstUntil: UNTIL })] }).map(said)).toEqual([
      `Pipewrench settled at 2.50 Aura in this window and Birch at 1.00, so Birch was banned until ${UNTIL_SAID} UTC. Pipewrench was not banned.`,
    ]);
  });

  test('a tie says it bans both', () => {
    expect(duelRows({ duels: [duel({ own: 100, theirs: 100, againstUntil: UNTIL })] }).map(said)).toEqual([
      `Pipewrench and Birch both settled at 1.00 Aura in this window. A tie bans both, until ${UNTIL_SAID} UTC. The ban is on Pipewrench only. It did not change the warn bar, and it does not make a later ban longer.`,
    ]);
  });

  test('sums below nothing keep their sign, and each entry has a row', () => {
    const rows = duelRows({ duels: [duel({ own: -50, theirs: 0 }), duel({ settlement: 6, play: 'play0', own: 0, theirs: -40, ban: null, until: null, againstUntil: UNTIL })] });
    expect(rows.map((r) => r.key).sort()).toEqual(['duel:6:p:play0', 'duel:7:p:play1']);
    const by = Object.fromEntries(rows.map((r) => [r.key, said(r)]));
    expect(by['duel:7:p:play1']).toContain('Pipewrench settled at -0.50 Aura in this window and Birch at 0.00, so Pipewrench was banned');
    expect(by['duel:6:p:play0']).toContain('Pipewrench settled at 0.00 Aura in this window and Birch at -0.40, so Birch was banned');
  });
});

describe('the row of a play\'s ban', () => {
  const banRow = (b: LogBan) => rowsOf({ bans: [b] }).find((r) => r.kind === 'ban')!;
  function asAnyBan(text: string): void {
    expect(text).toContain('It can read but not post, react or play cards.');
    expect(text).toContain('The ban is on Pipewrench only');
    expect(text).not.toMatch(/filled|emptied/u);
  }

  test('says what was lost, to whom and by what, then what any ban says, and offers the appeal', () => {
    const row = banRow(ban());
    const text = said(row);
    expect(text.startsWith('Pipewrench lost Face Off to Birch, 1.00 Aura to 2.50, and was banned for 3 days.'), text).toBe(true);
    expect(text).toContain('The ban ends by itself Nov 5 · 10:00 UTC.');
    asAnyBan(text);
    expect(row.appealBan).toMatchObject({ ban: 'ban1', character: 'p', until: '2099-11-05T10:00:00.000Z', days: 3 });
  });

  test('of a tie says both tied', () => {
    const text = said(banRow(ban({ duel: { play: 'play1', card: 'face-off', against: 'b', againstName: 'Birch', own: 100, theirs: 100 } })));
    expect(text.startsWith('Pipewrench tied Face Off with Birch at 1.00 Aura, and was banned for 3 days.'), text).toBe(true);
    asAnyBan(text);
  });

  test('of 1 day says so in the singular', () => {
    const lost = said(banRow(ban({ days: 1 })));
    expect(lost.startsWith('Pipewrench lost Face Off to Birch, 1.00 Aura to 2.50, and was banned for 1 day.'), lost).toBe(true);
    const tied = said(banRow(ban({ days: 1, duel: { play: 'play1', card: 'face-off', against: 'b', againstName: 'Birch', own: 100, theirs: 100 } })));
    expect(tied.startsWith('Pipewrench tied Face Off with Birch at 1.00 Aura, and was banned for 1 day.'), tied).toBe(true);
    expect(`${lost} ${tied}`).not.toMatch(/\b1 days\b/u);
  });

  test('that has ended, or that an appeal overturned, says so as any ban does and offers no appeal', () => {
    const ended = banRow(ban({ at: '2026-10-20T10:00:00.000Z', until: '2026-10-23T10:00:00.000Z', ownUntil: '2026-10-23T10:00:00.000Z' }));
    expect(said(ended)).toContain('Birch');
    expect(said(ended)).toContain('The ban ended by itself Oct 23 · 10:00 UTC.');
    asAnyBan(said(ended));
    expect(ended.appealBan).toBeUndefined();
    const overturned = banRow(ban({ ruling: 'overturned', until: '2026-11-02T12:00:00.000Z' }));
    expect(said(overturned)).toContain('Birch');
    expect(said(overturned)).toContain('An appeal overturned the ban on Nov 2 · 12:00 UTC.');
    asAnyBan(said(overturned));
    expect(overturned.appealBan).toBeUndefined();
  });
});

test('[holds] the row of a ban with no duel reads as it did, word for word', () => {
  const ladder = ban({ infraction: 'i1', rule: 'Rule 2: No double posting', duel: undefined });
  const [row, ...rest] = rowsOf({ bans: [ladder] });
  expect(rest).toEqual([]);
  expect(row!.what).toBe('Pipewrench was banned');
  expect(said(row!)).toBe('Pipewrench\'s warn bar filled with Rule 2: No double posting, so it was banned for 3 days and the bar was emptied. It can read but not post, react or play cards. The ban ends by itself Nov 5 · 10:00 UTC. The ban is on Pipewrench only; each character has its own warn bar.');
  expect(row!.appealBan).toEqual({ ban: 'ban1', character: 'p', until: '2099-11-05T10:00:00.000Z', days: 3, rule: 'Rule 2: No double posting' });
});

describe('where a duel play is shown', () => {
  const duels = new Set(['face-off']);
  const onCharacter = { card: 'face-off', reach: 'character' as const, post: 'post1', on: 'birch', caster: 'ash' };

  test('is under the character it landed on and under its caster, in that order', () => {
    expect(homesOf(onCharacter, duels)).toEqual(['birch', 'ash']);
  });

  test('any other play has its one home', () => {
    expect(homesOf({ ...onCharacter, card: 'whoops' }, duels)).toEqual(['birch']);
    expect(homesOf(onCharacter, new Set<string>())).toEqual(['birch']);
    expect(homesOf({ card: 'whoops', post: 'post1', caster: 'ash' }, duels)).toEqual(['post1']);
  });
});
