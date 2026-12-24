/**
 * The duel in the fake beside its acceptance test (fake-duel.acceptance.test.tsx): the exact words and order of place_cast's refusals (0511), the window's edges, the ban play_ban writes (0507), what a ban of either
 * kind stops the character doing, what a play's ban is not (no step on the warn bar), its appeal (0508) and the log's rows (my_bans and my_duels).
 */
import { describe, expect, test, vi } from 'vitest';
import { createFake, type Fake, type SeedLine } from './fake.ts';
import type { Answer, Id } from './api.ts';
import { testInstance } from '../test-world.tsx';
import { refusalTime } from '../../rules/cards.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const card = (key: string, name: string, extra: Record<string, unknown> = {}) => ({
  key, name, alignment: 'salty', rarity: 'legendary', reaches: ['character'], lasts: { unit: 'day', count: 2 }, playPrice: () => 0,
  validateConfig: () => ({ ok: true, value: {} }), canApply: () => ({ ok: true, value: undefined }), ...extra,
}) as unknown as (typeof testInstance.cards)[number];
const instance = { ...testInstance, cards: [...testInstance.cards, card('face-off', 'Face Off', { duel: { banDays: 3, restDays: 7 } })] };

const must = <T,>(a: Answer<T>): T => {
  if (!a.ok) throw new Error(`expected an answer, got a refusal: ${a.error}`);
  return a.value;
};
const why = async (answer: Promise<Answer<unknown>>): Promise<string> => {
  const a = await answer;
  expect(a.ok, 'refused').toBe(false);
  return a.ok ? '' : a.error;
};
const said = (ms: number) => refusalTime(new Date(ms).toISOString());
/** not_banned's words (0104), its time rounded up to the minute. */
const bannedWords = (ms: number) => `this character is banned until ${said(Math.ceil(ms / 60_000) * 60_000)}; the ban ends by itself then, and it holds only this character, not your other characters`;

type Side = 'ash' | 'birch' | 'cedar';
function world(extra: (typeof testInstance.cards)[number][] = []) {
  const fake: Fake = createFake({ instance: { ...instance, cards: [...instance.cards, ...extra] } });
  const account = { ash: fake.seed.account('ana'), birch: fake.seed.account('bo'), cedar: fake.seed.account('cy', { admin: true }) };
  const id = { ash: fake.seed.character(account.ash, 'Ash', 'face'), birch: fake.seed.character(account.birch, 'Birch', 'heel'), cedar: fake.seed.character(account.cedar, 'Cedar', 'face') };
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
  const cast = async (from: Side, on: Side) => { as(from); return fake.playCard('face-off', id[from], id[on], {}, '', 'character', post[on]); };
  const until = (time: number) => fake.clock.advance(time - fake.clock.now());
  const settle = (time: number, sums: Partial<Record<Side, number>> = {}) => {
    until(time);
    const ledger: SeedLine[] = (Object.entries(sums) as [Side, number][]).map(([who, amount]) => ({ character: id[who], reason: 'face.cheered', amount }));
    fake.seed.settle({ at: time, ledger });
    fake.seed.nextSettlementAt(time + DAY);
  };
  const decide = (sums: Partial<Record<Side, number>>) => { settle(opens); settle(closes, sums); };
  /** The character's infraction of `points`, on its post of the thread. */
  let mod: Id | undefined;
  const warn = (on: Side, points: number) => {
    mod ??= fake.seed.staff('mod-a', 'Mod A', 'mod');
    return fake.seed.infraction(fake.seed.visit(mod, post[on]), { points, band: 'severe' });
  };
  /** A ban from a full bar, on the character, to `ends`. */
  const barBan = (on: Side, ends: number) => {
    const infraction = warn(on, 10);
    fake.clock.advance(1);
    return fake.seed.ban(id[on], ends, { infraction });
  };
  const logOf = async (who: Side) => { as(who); return fake.log(); };
  const effects = async () => fake.effectsAbove([id.ash, id.birch, id.cedar], null, null);
  return { fake, account, id, thread, post, start, opens, closes, as, cast, until, settle, decide, warn, barBan, logOf, effects };
}

describe('the cast\'s refusals, in place_cast\'s words and order (0511)', () => {
  test('a staff caster casts no duel, and a duel lands only on a player\'s character', async () => {
    const w = world();
    const mod = w.fake.seed.staff('mod-b', 'Mod B', 'mod');
    w.as('ash');
    expect(await why(w.fake.playCard('face-off', mod, w.id.birch, {}, '', 'character', w.post.birch))).toBe('a staff character cannot play Face Off');
    const staffPost = w.fake.seed.staffPost(mod, w.thread, 'Order.');
    expect(await why(w.fake.playCard('face-off', w.id.ash, mod, {}, '', 'character', staffPost))).toBe('Face Off lands on a player\'s character');
    expect(await w.fake.myCards()).toContainEqual({ card: 'face-off', held: 3 });
    expect(await w.fake.effectsAbove([mod, w.id.ash], null, null)).toEqual([]);
  });

  test('a banned caster is refused first, in not_banned\'s words, even on itself', async () => {
    const w = world();
    const ends = w.fake.clock.now() + DAY + 1;
    w.barBan('ash', ends);
    expect(await why(w.cast('ash', 'ash'))).toBe(bannedWords(ends));
    expect(await why(w.cast('ash', 'birch'))).toBe(bannedWords(ends));
    expect(await w.fake.myCards()).toContainEqual({ card: 'face-off', held: 3 });
  });

  test('the hand comes before every refusal of the landing: a caster with no copy casting on itself is told about the hand (play_card, then place_cast)', async () => {
    const w = world();
    w.fake.seed.cards(w.account.ash, { 'face-off': 0 });
    expect(await why(w.cast('ash', 'ash'))).toBe('you hold no "face-off" card; the Vending Machine sells them');
  });

  test('the latest duel is the one read: after a rest and a second duel, a third cast is refused by the second\'s close', async () => {
    const w = world();
    must(await w.cast('ash', 'birch'));
    w.decide({ ash: 100, birch: 250 });
    const again = w.closes + 8 * DAY;
    w.until(again);
    w.fake.seed.nextSettlementAt(again + DAY);
    must(await w.cast('ash', 'birch'));
    expect(await why(w.cast('cedar', 'birch'))).toBe(`Birch is already in Face Off until ${said(again + 2 * DAY)}`);
  });

  test('itself comes before a ban on the target, which comes before the window, which comes before a side', async () => {
    const w = world();
    const ends = w.fake.clock.now() + DAY;
    w.barBan('birch', ends);
    w.fake.seed.nextSettlementAt(null as unknown as number);
    expect(await why(w.cast('ash', 'birch'))).toBe(`Birch is banned until ${said(ends)}, and a banned character cannot be in Face Off`);
    expect(await why(w.cast('ash', 'cedar'))).toBe('the next settlement\'s time is not known yet, so no window can be named; play it after that settlement');
  });

  test('a running duel is named by its close and a rest by its end, the caster\'s before the target\'s', async () => {
    const w = world();
    must(await w.cast('ash', 'birch'));
    expect(await why(w.cast('cedar', 'birch'))).toBe(`Birch is already in Face Off until ${said(w.closes)}`);
    w.decide({ ash: 300, birch: 100 });
    w.until(w.closes + 1000);
    expect(await why(w.cast('cedar', 'ash'))).toBe(`Ash was in Face Off and rests until ${said(w.closes + 7 * DAY)}`);
    /* Cedar duels a fourth character, so it is running while Ash rests: the resting caster is named before the dueling target. */
    const dee = w.fake.seed.account('dee');
    const elm = w.fake.seed.character(dee, 'Elm', 'face');
    const elmPost = w.fake.seed.post(w.thread, elm, 'Elm posts.');
    w.as('cedar');
    must(await w.fake.playCard('face-off', w.id.cedar, elm, {}, '', 'character', elmPost));
    expect(await why(w.cast('ash', 'cedar'))).toMatch(/^Ash was in Face Off and rests until /u);
  });

  test('a rest ends on its own, at exactly restDays after the close', async () => {
    const w = world();
    must(await w.cast('ash', 'birch'));
    w.decide({ ash: 300, birch: 100 });
    w.until(w.closes + 7 * DAY - 1);
    w.fake.seed.nextSettlementAt(w.fake.clock.now() + DAY);
    expect((await w.cast('cedar', 'ash')).ok).toBe(false);
    w.until(w.closes + 7 * DAY);
    expect((await w.cast('cedar', 'ash')).ok).toBe(true);
  });
});

describe('the duel\'s Act and its mark', () => {
  test('the Act holds the window and the card\'s lasts is not read; both sides hold one effect each with starts, and no third', async () => {
    const w = world();
    const play = must(await w.cast('ash', 'birch'));
    expect(play.payload).toMatchObject({ card: 'face-off', reach: 'character', character: w.id.birch, starts: new Date(w.opens).toISOString(), ends: new Date(w.closes).toISOString() });
    const rows = await w.effects();
    expect(rows.map((r) => [r.play, r.target, r.reach, r.endsAt])).toEqual([w.id.ash, w.id.birch].sort().map((t) => [play.id, t, 'character', new Date(w.closes).toISOString()]));
    for (const side of [w.id.ash, w.id.birch]) expect(await w.fake.effectsAbove([side], null, null)).toHaveLength(1);
    expect(await w.fake.effectsAbove([w.id.cedar], null, null)).toEqual([]);
  });

  test('the mark is gone once the window closes, and once an admin ends the play', async () => {
    const w = world();
    must(await w.cast('ash', 'birch'));
    w.until(w.closes - 1);
    expect(await w.effects()).toHaveLength(2);
    w.until(w.closes);
    expect(await w.effects()).toEqual([]);
    const two = world();
    const play = must(await two.cast('ash', 'birch'));
    two.as('cedar');
    must(await two.fake.reverseCard(play.id));
    expect(await two.effects()).toEqual([]);
  });
});

describe('the settlement', () => {
  test('a duel cast after the window opened waits for the next window', async () => {
    const w = world();
    w.settle(w.opens);
    w.fake.seed.nextSettlementAt(w.closes);
    must(await w.cast('ash', 'birch'));
    w.settle(w.closes, { birch: 100 });
    expect((await w.logOf('ash')).bans).toEqual([]);
    w.settle(w.closes + DAY, { birch: 100 });
    expect((await w.logOf('ash')).bans).toHaveLength(1);
  });

  test('an admin\'s end before the close leaves no row and no rest', async () => {
    const w = world();
    const play = must(await w.cast('ash', 'birch'));
    w.settle(w.opens);
    w.until(w.opens + 1000);
    w.as('cedar');
    must(await w.fake.reverseCard(play.id));
    w.settle(w.closes, { birch: 100 });
    const log = await w.logOf('ash');
    expect([log.bans, log.duels]).toEqual([[], undefined]);
    w.fake.seed.nextSettlementAt(w.fake.clock.now() + DAY);
    expect((await w.cast('ash', 'birch')).ok).toBe(true);
  });

  /* duel_plays' bounds (0513). */
  test('two settlements inside one stated window decide the duel once, at the first', async () => {
    const w = world();
    must(await w.cast('ash', 'birch'));
    w.settle(w.opens);
    w.settle(w.opens + DAY / 2, { birch: 100 });
    w.settle(w.closes, { birch: 100 });
    const log = await w.logOf('ash');
    expect([log.bans.length, log.duels?.length]).toEqual([1, 1]);
  });

  test('a duel whose window no settlement fell in is not decided late', async () => {
    const w = world();
    must(await w.cast('ash', 'birch'));
    w.settle(w.closes + DAY, { birch: 100 });
    w.settle(w.closes + 2 * DAY, { birch: 100 });
    const log = await w.logOf('ash');
    expect([log.bans, log.duels]).toEqual([[], undefined]);
  });

  test('an admin\'s end after the window\'s end does not stop the window deciding, even one settled late', async () => {
    const w = world();
    const play = must(await w.cast('ash', 'birch'));
    w.settle(w.opens);
    const mid = w.opens + DAY / 2;
    w.until(mid + 1000);
    w.as('cedar');
    must(await w.fake.reverseCard(play.id));
    w.fake.seed.settle({ at: mid, ledger: [{ character: w.id.birch, reason: 'face.cheered', amount: 100 }] });
    expect((await w.logOf('ash')).bans).toHaveLength(1);
  });

  test('two decided duels are listed newest settlement first', async () => {
    const w = world();
    must(await w.cast('ash', 'birch'));
    w.decide({ ash: 100, birch: 250 });
    const again = w.closes + 8 * DAY;
    w.until(again);
    w.fake.seed.nextSettlementAt(again + DAY);
    must(await w.cast('ash', 'birch'));
    w.settle(again + DAY);
    w.settle(again + 2 * DAY, { ash: 100, birch: 250 });
    expect((await w.logOf('ash')).duels!.map((d) => d.endsAt)).toEqual([again + 2 * DAY, w.closes].map((t) => new Date(t).toISOString()));
  });

  test('the ban Act is play_ban\'s: days, season, the play and the match, and no infraction; it pokes its player', async () => {
    const w = world();
    const play = must(await w.cast('ash', 'birch'));
    const pokes = vi.fn();
    w.as('ash');
    w.fake.subscribeAccount({ onSelf: pokes });
    w.fake.seed.season({ number: 4 });
    w.decide({ ash: 100, birch: 250 });
    await Promise.resolve();
    expect(pokes).toHaveBeenCalled();
    const { bans } = await w.logOf('ash');
    const [act] = await w.fake.actsById([bans[0]!.ban]);
    expect(act).toMatchObject({ kind: 'ban', character: null, targetActId: null });
    expect(act!.payload).toEqual({
      character: w.id.ash, days: 3, until: new Date(w.closes + 3 * DAY).toISOString(), season: 4, play_act: play.id,
      duel: { card: 'face-off', caster: w.id.ash, target: w.id.birch, caster_amount: 100, target_amount: 250 },
    });
    expect(bans[0]).toMatchObject({ infraction: null, rule: null, ruling: null, ownUntil: bans[0]!.until });
  });

  test('a player on both sides reads both rows, each from its own side', async () => {
    const w = world();
    const other = w.fake.seed.character(w.account.ash, 'Ash Two', 'heel');
    const otherPost = w.fake.seed.post(w.thread, other, 'Two posts.');
    w.as('ash');
    must(await w.fake.playCard('face-off', w.id.ash, other, {}, '', 'character', otherPost));
    w.settle(w.opens);
    w.until(w.closes);
    w.fake.seed.settle({ at: w.closes, ledger: [{ character: other, reason: 'face.cheered', amount: 50 }] });
    const log = await w.logOf('ash');
    expect(log.duels!.map((d) => [d.character, d.own, d.theirs, d.ban === null]).sort()).toEqual([[other, 50, 0, true], [w.id.ash, 0, 50, false]].sort());
  });

  test('the duels rows are cut to the page and carry their settlement\'s window', async () => {
    const w = world();
    must(await w.cast('ash', 'birch'));
    w.decide({ ash: 100, birch: 250 });
    const log = await w.logOf('ash');
    expect([log.duels![0]!.startsAt, log.duels![0]!.endsAt]).toEqual([new Date(w.opens).toISOString(), new Date(w.closes).toISOString()]);
    expect((await w.fake.log(new Date(w.closes - 1).toISOString())).duels ?? []).toEqual([]);
    expect((await w.fake.log(new Date(w.closes).toISOString())).duels).toHaveLength(1);
  });
});

describe('a ban of either kind', () => {
  const kinds = [
    ['a ban from the bar', async (w: ReturnType<typeof world>) => { const ends = w.fake.clock.now() + DAY + 1; w.barBan('ash', ends); return ends; }],
    ['a play\'s ban', async (w: ReturnType<typeof world>) => {
      must(await w.cast('ash', 'birch'));
      w.decide({ ash: 100, birch: 250 });
      return Date.parse((await w.logOf('ash')).bans[0]!.until);
    }],
  ] as const;
  test.each(kinds)('%s refuses a reply, a new thread, a spin and an edit, in not_banned\'s words, and writes nothing', async (_n, lay) => {
    const w = world();
    const ends = await lay(w);
    w.as('ash');
    const words = bannedWords(ends);
    expect(await why(w.fake.post(w.thread, w.id.ash, 'Hi', null))).toBe(words);
    expect(await why(w.fake.startThread('general', w.id.ash, 'T', 'Hi'))).toBe(words);
    expect(await why(w.fake.spin(w.post.birch, w.id.ash, 'T', 'Hi'))).toBe(words);
    expect(await why(w.fake.edit(w.post.ash, w.id.ash, 'Changed.'))).toBe(words);
    expect((await w.fake.actsById([w.post.ash]))[0]!.payload).toEqual({ body: 'Ash posts.' });
    w.until(ends);
    expect((await w.fake.post(w.thread, w.id.ash, 'Back', null)).ok).toBe(true);
  });

  test('a play\'s ban takes no step on the warn bar: the points stay, the infraction is not emptied, and a bar ban still empties it', async () => {
    const w = world();
    w.warn('ash', 4);
    must(await w.cast('ash', 'birch'));
    w.decide({ ash: 100, birch: 250 });
    const log = await w.logOf('ash');
    expect(log.infractions.map((i) => i.emptiedAt)).toEqual([null]);
    expect((await w.fake.characters([w.id.ash]))[0]!.warnPoints).toBe(4);
    w.barBan('ash', w.fake.clock.now() + 9 * DAY);
    const after = await w.logOf('ash');
    expect(after.infractions.map((i) => i.emptiedAt).every((e) => e !== null)).toBe(true);
    expect((await w.fake.characters([w.id.ash]))[0]!.warnPoints).toBeUndefined();
  });

  test('a ban from the bar reads with its infraction and no duel', async () => {
    const w = world();
    const ban = w.barBan('ash', w.fake.clock.now() + DAY);
    const [row] = (await w.logOf('ash')).bans;
    expect(row).toMatchObject({ ban, infraction: expect.any(String) });
    expect(row).not.toHaveProperty('duel');
  });
});

describe('every other refusal of a banned character says not_banned\'s words', () => {
  test('a donation, an apology, a report, a take back, a card that carries a reply, and a discipline card', async () => {
    const reply = card('back-talk', 'Back Talk', { reaches: ['post'], replies: true, lasts: undefined });
    const fall = card('pratfall', 'Pratfall', { discipline: 'fall', playPrice: () => 0 });
    const tumble = card('tumble', 'Tumble', { reaches: ['post'], discipline: 'fall', playPrice: () => 0, lasts: undefined });
    const w = world([reply, fall, tumble]);
    const ends = w.fake.clock.now() + DAY + 1;
    w.barBan('ash', ends);
    w.fake.seed.cards(w.account.ash, { 'back-talk': 1, pratfall: 1, tumble: 1 });
    w.as('ash');
    const words = bannedWords(ends);
    expect(await why(w.fake.donate(w.id.ash, w.id.ash, 100))).toBe(words);
    expect(await why(w.fake.apologize(w.post.ash, w.id.ash, 'T', 'Sorry.'))).toBe(words);
    expect(await why(w.fake.fileReport(w.id.ash, w.post.birch, 'Rude.'))).toBe(words);
    expect(await why(w.fake.takeBack(w.id.ash, w.post.ash))).toBe(words);
    expect(await why(w.fake.playCard('back-talk', w.id.ash, w.post.birch, {}, '', 'post', undefined, undefined, { body: 'Words' }))).toBe(words);
    expect(await why(w.fake.playCard('tumble', w.id.ash, w.post.birch, {}, ''))).toBe(words);
    expect(await why(w.fake.playCard('pratfall', w.id.ash, w.id.birch, {}, '', 'character', w.post.birch))).toBe(words);
  });
});

describe('the appeal of a play\'s ban (0508)', () => {
  test('myBan names no rule, the Boss hears it, the log and places name the post the play was played from, and the ruling moves the end', async () => {
    const w = world();
    w.fake.seed.staff('boss-a', 'Boss A', 'boss');
    w.fake.seed.staff('mod-c', 'Mod C', 'mod');
    const play = must(await w.cast('ash', 'birch'));
    w.decide({ ash: 100, birch: 250 });
    const [ban] = (await w.logOf('ash')).bans;
    expect(await w.fake.myBan(w.id.ash)).toEqual({ ban: ban!.ban, character: w.id.ash, until: ban!.until, days: 3, rule: null, appealed: false });
    w.fake.seed.judging({ appeal: 'reduced' });
    const appeal = must(await w.fake.fileAppeal(w.id.ash, ban!.ban, 'Unfair.'));
    const log = await w.logOf('ash');
    const seq = w.fake.seed.seqOf(w.post.birch);
    expect(log.appeals).toMatchObject([{ punishmentKind: 'ban', postSeq: seq, hearer: 'Boss A', verdict: 'reduced' }]);
    expect(log.bans[0]!.until).toBe(new Date(w.closes + 1.5 * DAY).toISOString());
    /* A thread spun from the ruling names the same post as its origin's place. */
    w.until(w.closes + 1.5 * DAY);
    const spun = must(await w.fake.spin(appeal.answer!, w.id.ash, 'Spun from a ruling', 'Words.'));
    expect((await w.fake.threadPage(spun.thread.id, { page: 1 }, 20, []))!.thread.origin).toMatchObject({ kind: 'answer', punishment: 'ban', on: { kind: 'post', seq } });
    const moves = await w.fake.movesLog('boss-a');
    expect(moves.rows.find((r) => r.kind === 'appeal')!.params).toMatchObject({ post: seq, punishment: 'ban' });
    expect(play.targetActId).toBe(w.post.birch);
    /* The other side holds no ban of its own to appeal. */
    w.as('birch');
    expect(await why(w.fake.fileAppeal(w.id.birch, ban!.ban, 'Me too.'))).toBe('that is not a punishment of this character');
  });
});

/* The effects a second card is asked about (`canApply`) hold a live duel from each of its sides, with its window's start, as `reach_effects` gives them (0511). */
describe('another card cast on a side of a live duel', () => {
  test('is told of the duel, with its starts, whichever side it lands on', async () => {
    const seen: (readonly { readonly card: string; readonly act: string; readonly starts?: string }[])[] = [];
    const peek = card('peek', 'Peek', { lasts: undefined, canApply: (_target: unknown, effects: (typeof seen)[number]) => { seen.push(effects); return { ok: true, value: undefined }; } });
    const w = world([peek]);
    w.fake.seed.cards(w.account.cedar, { 'face-off': 3, peek: 2 });
    const duel = must(await w.cast('ash', 'birch'));
    for (const side of ['ash', 'birch'] as const) {
      seen.length = 0;
      w.as('cedar');
      must(await w.fake.playCard('peek', w.id.cedar, w.id[side], {}, '', 'character', w.post[side]));
      expect(seen.at(-1)!.filter((e) => e.card === 'face-off').map((e) => [e.act, e.starts]), side).toEqual([[duel.id, new Date(w.opens).toISOString()]]);
    }
  });
});

/* The plays above a post at a moment name the author as their target, from either side of a duel, as `play_moment` and `spin_moment` answer (0516). */
describe('the moment of a post by a side of a live duel', () => {
  const aboveOf = (m: Awaited<ReturnType<Fake['playMoment']>>) => m!.above.map((p) => [p.play, p.reach, p.target, p.endsAt]);
  const played = async (w: ReturnType<typeof world>, on: Side) => {
    w.as('cedar');
    return must(await w.fake.playCard('peek', w.id.cedar, w.id[on], {}, '', 'character', w.post[on])).id;
  };
  test('holds the duel on the caster\'s post and on the target\'s, and on nobody else\'s', async () => {
    const w = world([card('peek', 'Peek', { lasts: undefined })]);
    w.fake.seed.cards(w.account.cedar, { peek: 3 });
    const duel = must(await w.cast('ash', 'birch'));
    w.fake.clock.advance(1000);
    for (const side of ['ash', 'birch'] as const) {
      expect(aboveOf(await w.fake.playMoment(await played(w, side))), side).toEqual([[duel.id, 'character', w.id[side], new Date(w.closes).toISOString()]]);
    }
    expect(aboveOf(await w.fake.playMoment(await played(w, 'cedar')))).toEqual([]);
  });
  test('a spin from the caster\'s post keeps it too', async () => {
    const w = world([card('peek', 'Peek', { lasts: undefined })]);
    w.fake.seed.cards(w.account.cedar, { peek: 1 });
    const duel = must(await w.cast('ash', 'birch'));
    w.fake.clock.advance(1000);
    w.as('cedar');
    const pressed = await played(w, 'ash');
    w.fake.clock.advance(1000);
    const spun = must(await w.fake.spin(pressed, w.id.cedar, 'About that', 'body', undefined, w.post.ash));
    expect(aboveOf(await w.fake.spinMoment(spun.act.id))).toEqual([[duel.id, 'character', w.id.ash, new Date(w.closes).toISOString()]]);
  });
});
