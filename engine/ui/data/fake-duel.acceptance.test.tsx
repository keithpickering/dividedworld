/**
 * Acceptance (docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 9): a duel in the fake backend. A duel card cast on a character from one of
 * its posts matches the two for the window after the next settlement, and that window's settlement bans the one with less Aura, or both on a tie,
 * off the warn bar. A `.test.tsx` file for the same reason as fake.test.tsx: the fake runs under jsdom. The fake is driven through its own
 * actions; settlements, ledger lines, the hand, the warn points and a ban from a full bar are seeded.
 *
 * Not decided by the Spec, so not asserted: how a time is written inside a refusal; a staff character on either side (Task 9 names no such
 * refusal); the order the two sides' rows come in.
 */
import { describe, expect, test } from 'vitest';
import { createFake, type Fake, type SeedLine } from './fake.ts';
import type { Answer, Id } from './api.ts';
import { testInstance } from '../test-world.tsx';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/* The card's rules refuse nothing of their own: every refusal below is the duel's. */
const faceOff = {
  key: 'face-off', name: 'Face Off', alignment: 'salty', rarity: 'legendary', reaches: ['character'], duel: { banDays: 3, restDays: 7 }, lasts: { unit: 'day', count: 2 },
  playPrice: () => 0, validateConfig: () => ({ ok: true, value: {} }), canApply: () => ({ ok: true, value: undefined }),
} as unknown as (typeof testInstance.cards)[number];
const instance = { ...testInstance, cards: [...testInstance.cards, faceOff] };

const must = <T,>(a: Answer<T>): T => {
  if (!a.ok) throw new Error(`expected an answer, got a refusal: ${a.error}`);
  return a.value;
};

type Side = 'ash' | 'birch' | 'cedar';

/**
 * Three players with one character each (Ash, Birch, Cedar), a thread with a post of each, and a duel card in every hand. The first settlement
 * is now and the next a day on, so a window can be named: it opens at `opens` and closes at `closes`.
 */
function world() {
  const fake: Fake = createFake({ instance });
  const account = { ash: fake.seed.account('ana'), birch: fake.seed.account('bo'), cedar: fake.seed.account('cy', { admin: true }) };
  const id = {
    ash: fake.seed.character(account.ash, 'Ash', 'face'),
    birch: fake.seed.character(account.birch, 'Birch', 'heel'),
    cedar: fake.seed.character(account.cedar, 'Cedar', 'face'),
  };
  const { thread, act } = fake.seed.thread('general', id.ash, 'A duel', 'Ash posts.');
  const post = { ash: act, birch: fake.seed.post(thread, id.birch, 'Birch posts.'), cedar: fake.seed.post(thread, id.cedar, 'Cedar posts.') };
  for (const a of Object.values(account)) fake.seed.cards(a, { 'face-off': 3 });
  const start = fake.clock.now();
  fake.seed.settle({ at: start, ledger: [] });
  fake.seed.nextSettlementAt(start + DAY);
  fake.clock.advance(1000);
  const opens = start + DAY;
  const closes = start + 2 * DAY;

  const as = (who: Side) => fake.signInAs(account[who]);
  const cast = async (from: Side, on: Side) => {
    as(from);
    return fake.playCard('face-off', id[from], id[on], {}, '', 'character', post[on]);
  };
  const until = (time: number) => fake.clock.advance(time - fake.clock.now());
  /** Time runs to `time` and that window is settled there, each side given as the ledger lines say. */
  const settle = (time: number, sums: Partial<Record<Side, number | readonly number[]>> = {}) => {
    until(time);
    const ledger: SeedLine[] = (Object.entries(sums) as [Side, number | readonly number[]][])
      .flatMap(([who, amounts]) => [amounts].flat().map((amount, n) => ({ character: id[who], reason: n === 0 ? 'face.cheered' : 'card.boost', amount })));
    fake.seed.settle({ at: time, ledger });
    fake.seed.nextSettlementAt(time + DAY);
  };
  /** The two settlements after a cast: the one that opens its window, and the one that closes it and decides. */
  const decide = (sums: Partial<Record<Side, number | readonly number[]>>) => {
    settle(opens);
    settle(closes, sums);
  };
  /** Whether the character is refused a post for a ban. */
  const banned = async (who: Side): Promise<boolean> => {
    as(who);
    const answer = await fake.post(thread, id[who], 'Still here?', null);
    if (answer.ok) return false;
    expect(answer.error).toMatch(/banned until/u);
    return true;
  };
  const logOf = async (who: Side) => { as(who); return fake.log(); };
  /** The plays in force on any of the three. */
  const marks = async () => (await fake.effectsAbove([id.ash, id.birch, id.cedar], null, null)).map((p) => ({ play: p.play, target: p.target, starts: p.act.payload.starts }));
  return { fake, account, id, thread, post, opens, closes, as, cast, until, settle, decide, banned, logOf, marks };
}

const refusal = async (answer: Promise<Answer<unknown>>): Promise<string> => {
  const a = await answer;
  expect(a.ok, 'the cast is refused').toBe(false);
  return a.ok ? '' : a.error;
};

describe('a duel cast in the fake', () => {
  test('lands with the window it is fought in, and both sides hold it among their effects', async () => {
    const w = world();
    const play = must(await w.cast('ash', 'birch'));
    expect(Date.parse(String(play.payload.starts))).toBe(w.opens);
    expect(Date.parse(String(play.payload.ends))).toBe(w.closes);
    const marks = await w.marks();
    expect(marks.map((m) => m.target).sort()).toEqual([w.id.ash, w.id.birch].sort());
    expect(marks.map((m) => [m.play, Date.parse(String(m.starts))])).toEqual([[play.id, w.opens], [play.id, w.opens]]);
  });

  test('is refused on the character that plays it, with nothing taken', async () => {
    const w = world();
    expect(await refusal(w.cast('ash', 'ash'))).toBe('a character cannot play Face Off on itself');
    expect(await w.fake.myCards()).toContainEqual({ card: 'face-off', held: 3 });
    expect(await w.marks()).toEqual([]);
  });

  test('is refused while either side is in a duel, naming that side, the card still in the hand', async () => {
    const w = world();
    must(await w.cast('ash', 'birch'));
    expect(await refusal(w.cast('cedar', 'birch'))).toMatch(/^Birch is already in Face Off until \S/u);
    expect(await w.fake.myCards()).toContainEqual({ card: 'face-off', held: 3 });
    expect(await refusal(w.cast('cedar', 'ash'))).toMatch(/^Ash is already in Face Off until \S/u);
    expect(await refusal(w.cast('ash', 'cedar'))).toMatch(/^Ash is already in Face Off until \S/u);
    expect((await w.marks()).map((m) => m.target)).not.toContain(w.id.cedar);
  });

  test('is refused while either side rests, and lands once the rest is over', async () => {
    const w = world();
    must(await w.cast('ash', 'birch'));
    w.decide({ ash: 300, birch: 100 });
    w.until(w.closes + 1000);
    expect(await refusal(w.cast('cedar', 'ash'))).toMatch(/^Ash was in Face Off and rests until \S/u);
    expect(await refusal(w.cast('ash', 'cedar'))).toMatch(/^Ash was in Face Off and rests until \S/u);
    w.settle(w.closes + 7 * DAY - 2 * HOUR);
    expect(await refusal(w.cast('cedar', 'birch'))).toMatch(/^Birch was in Face Off and rests until \S/u);
    w.until(w.closes + 7 * DAY + HOUR);
    must(await w.cast('cedar', 'birch'));
  });

  test('is refused on a banned character', async () => {
    const w = world();
    const mod = w.fake.seed.staff('mod-a', 'Mod A', 'mod');
    const infraction = w.fake.seed.infraction(w.fake.seed.visit(mod, w.post.birch), { points: 10, band: 'severe' });
    w.fake.seed.ban(w.id.birch, w.fake.clock.now() + DAY, { infraction });
    expect(await refusal(w.cast('ash', 'birch'))).toMatch(/^Birch is banned until .+, and a banned character cannot be in Face Off$/u);
    expect(await w.fake.myCards()).toContainEqual({ card: 'face-off', held: 3 });
    expect(await w.marks()).toEqual([]);
  });
});

describe('a duel at its settlement', () => {
  const ROWS: readonly (readonly [string, Partial<Record<Side, number | readonly number[]>>, boolean, boolean])[] = [
    ['100 to 250', { ash: 100, birch: 250 }, true, false],
    ['250 to 100', { ash: 250, birch: 100 }, false, true],
    ['nothing to 100', { birch: 100 }, true, false],
    ['nothing to nothing', {}, true, true],
    ['100 to 100', { ash: 100, birch: 100 }, true, true],
    ['-50 to nothing', { ash: -50 }, true, false],
    ['100 to 100 from posts and 30 from a card', { ash: 100, birch: [100, 30] }, true, false],
  ];
  test.each(ROWS)('%s bans the lower side, or both on a tie', async (_label, sums, ash, birch) => {
    const w = world();
    must(await w.cast('ash', 'birch'));
    w.decide(sums);
    expect({ ash: await w.banned('ash'), birch: await w.banned('birch') }).toEqual({ ash, birch });
    expect(await w.banned('cedar')).toBe(false);
  });

  test('is decided by the settlement that closes its window, once, and not by the one that opens it', async () => {
    const w = world();
    must(await w.cast('ash', 'birch'));
    w.settle(w.opens, { ash: 100, birch: 250 });
    expect(await w.banned('ash')).toBe(false);
    expect((await w.logOf('ash')).duels ?? []).toEqual([]);
    w.settle(w.closes, { ash: 100, birch: 250 });
    expect(await w.banned('ash')).toBe(true);
    w.settle(w.closes + DAY, { ash: 100, birch: 250 });
    const log = await w.logOf('ash');
    expect(log.bans).toHaveLength(1);
    expect(log.duels).toHaveLength(1);
  });

  test('an admin\'s end before the window closes frees both sides at once, and it bans neither', async () => {
    const w = world();
    const first = must(await w.cast('ash', 'birch'));
    w.as('cedar');
    must(await w.fake.reverseCard(first.id));
    expect(await w.marks()).toEqual([]);
    must(await w.cast('cedar', 'birch'));
    w.decide({ cedar: 300, birch: 100 });
    expect(await w.banned('birch')).toBe(true);
    expect(await w.banned('ash'), 'nothing against nothing would tie, had the ended duel been decided').toBe(false);
    expect((await w.logOf('ash')).duels ?? []).toEqual([]);
    expect((await w.logOf('birch')).duels).toHaveLength(1);
  });

  test('the ban lasts 3 days from when it lands, and ends by itself', async () => {
    const w = world();
    must(await w.cast('ash', 'birch'));
    w.decide({ ash: 100, birch: 250 });
    const { bans } = await w.logOf('ash');
    expect(bans).toHaveLength(1);
    const ban = bans[0]!;
    expect(ban.days).toBe(3);
    expect(Math.abs(Date.parse(ban.at) - w.closes)).toBeLessThan(60_000);
    expect(Date.parse(ban.until) - Date.parse(ban.at)).toBe(3 * DAY);
    w.until(Date.parse(ban.until) - 60_000);
    expect(await w.banned('ash')).toBe(true);
    w.until(Date.parse(ban.until) + 60_000);
    expect(await w.banned('ash')).toBe(false);
  });

  test('the banned character\'s warn points are what they were', async () => {
    const w = world();
    const mod = w.fake.seed.staff('mod-a', 'Mod A', 'mod');
    w.fake.seed.infraction(w.fake.seed.visit(mod, w.post.birch), { points: 4, band: 'moderate' });
    must(await w.cast('ash', 'birch'));
    w.decide({ ash: 300, birch: 100 });
    expect(await w.banned('birch')).toBe(true);
    expect((await w.fake.characters([w.id.birch]))[0]!.warnPoints).toBe(4);
    expect((await w.logOf('birch')).infractions.map((i) => i.emptiedAt)).toEqual([null]);
  });

  test('the banned side\'s log holds the ban with no infraction and its duel, and each side\'s log holds a duels row from its own side', async () => {
    const w = world();
    const play = must(await w.cast('ash', 'birch'));
    w.decide({ ash: 100, birch: 250 });

    const lost = await w.logOf('ash');
    expect(lost.bans).toHaveLength(1);
    const ban = lost.bans[0]!;
    expect(ban.infraction).toBeNull();
    expect(ban.character).toBe(w.id.ash);
    expect(ban.duel).toMatchObject({ play: play.id, card: 'face-off', against: w.id.birch, againstName: 'Birch', own: 100, theirs: 250 });
    expect(lost.duels).toHaveLength(1);
    const mine = lost.duels![0]!;
    expect(mine).toMatchObject({ play: play.id, card: 'face-off', character: w.id.ash, against: w.id.birch, againstName: 'Birch', own: 100, theirs: 250, ban: ban.ban, until: ban.until, againstUntil: null });
    expect(typeof mine.settlement).toBe('number');
    expect([Date.parse(mine.startsAt), Date.parse(mine.endsAt)]).toEqual([w.opens, w.closes]);

    const won = await w.logOf('birch');
    expect(won.bans).toEqual([]);
    expect(won.duels).toHaveLength(1);
    expect(won.duels![0]).toMatchObject({ settlement: mine.settlement, play: play.id, card: 'face-off', character: w.id.birch, against: w.id.ash, againstName: 'Ash', own: 250, theirs: 100, ban: null, until: null, againstUntil: ban.until });

    expect((await w.logOf('cedar')).duels ?? []).toEqual([]);
  });

  test('on a tie each side\'s log holds its own ban and a duels row naming both ends', async () => {
    const w = world();
    must(await w.cast('ash', 'birch'));
    w.decide({ ash: 100, birch: 100 });
    for (const [who, other] of [['ash', 'birch'], ['birch', 'ash']] as const) {
      const log = await w.logOf(who);
      expect(log.bans.map((b) => [b.character, b.infraction, b.duel?.against, b.duel?.own, b.duel?.theirs])).toEqual([[w.id[who], null, w.id[other], 100, 100]]);
      expect(log.duels).toHaveLength(1);
      expect(log.duels![0]).toMatchObject({ character: w.id[who], against: w.id[other], ban: log.bans[0]!.ban, until: log.bans[0]!.until });
      expect(typeof log.duels![0]!.againstUntil).toBe('string');
    }
  });
});
