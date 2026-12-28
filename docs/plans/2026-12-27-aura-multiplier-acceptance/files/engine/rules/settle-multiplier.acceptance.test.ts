/**
 * Acceptance tests for Task 2 of the Aura multiplier plan: a settlement counts by its window's multiplier, and a vote
 * first paid earlier keeps the multiplier it was first paid at. Written from the Spec before the code.
 *
 * "fan" pays 10 for each hype vote and charges 10 for each groan vote. The other classes pay a set amount for each post.
 * A window is a day.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateForOwner, settle, shareEntries } from './settle.ts';
import type { ClassRules, Earning, InputAct, InputCharacter, InputReaction, Instance, SettlementInput } from './types.ts';
import { systemSettings, testCosmeticsContent, testGroups, testSystem } from './test-system.ts';

const fan: ClassRules = {
  key: 'fan',
  name: 'Fan',
  earn: (input, settings) => input.received.flatMap((r): Earning[] => {
    const line = { votes: r.votes, act: r.act, quadrant: r.quadrant, at: r.at, kind: r.kind, fromReactions: true as const };
    if (r.quadrant === 'excitedPositive') return [{ reason: 'fan.love', amount: settings.vote * r.votes, ...line }];
    if (r.quadrant === 'boredNegative') return [{ reason: 'fan.groan', amount: -settings.vote * r.votes, ...line }];
    return [];
  }),
};
/** A class that pays each post the amounts given, all under one reason. */
const perPost = (key: string, amounts: readonly number[], tally = false): ClassRules => ({
  key,
  name: key,
  earn: (input) => input.posts.flatMap((p) => amounts.map((amount): Earning => ({ reason: `${key}.post`, amount, act: p.act, ...(tally ? { tally: true as const } : {}) }))),
});

const card = { alignment: 'sweet' as const, rarity: 'common' as const, playPrice: () => 0, canApply: () => ({ ok: true as const, value: undefined }), validateConfig: (c: unknown) => ({ ok: true as const, value: c }) };

const instance = {
  key: 'test-world',
  name: 'Test World',
  system: testSystem,
  withdrawn: [],
  classes: [
    fan, perPost('mute', []), perPost('scribe', [7]), perPost('sink', [-7]), perPost('odd', [2.625, 2.625]),
    perPost('owed', [-5.25]), perPost('crumb', [1]), perPost('teller', [5.25], true),
  ],
  cards: [
    { key: 'skim', name: 'Skim', ...card, skim: { share: 0.5 } },
    { key: 'ride', name: 'Ride', ...card, gimmick: { kind: 'ride', share: 0.5 } },
    { key: 'trap', name: 'Trap', ...card, play: 'set', trap: { trigger: 'cast', outcome: { kind: 'ride', share: 0.5 } } },
    { key: 'boost', name: 'Boost', ...card, gimmick: { kind: 'earn', by: 0.5, quadrants: ['excitedPositive'] } },
    { key: 'flat', name: 'Flat', ...card, gimmick: { kind: 'earn', flat: 0.5, quadrants: ['excitedPositive'] } },
    { key: 'cushion', name: 'Cushion', ...card, gimmick: { kind: 'cushion', share: 0.5 } },
    { key: 'plain', name: 'Plain', ...card },
  ],
  reactions: [
    { key: 'fire', emoji: '🔥', quadrant: 'excitedPositive' },
    { key: 'heart', emoji: '❤️', quadrant: 'excitedPositive' },
    { key: 'zzz', emoji: '💤', quadrant: 'boredNegative' },
    { key: 'tea', emoji: '☕', quadrant: 'calmPositive' },
  ],
  settings: {
    walletCap: 600, vote: 10, halving: 0.5, revealPerk: 0, debateDays: 3, reactionCap: 3, postEffects: 8, crowdPayEach: 2, crowdFloor: 0, crowdPayMost: 10, charactersPerPlayer: 6, settlementCron: '17 8 * * *', viewCountCron: '41 * * * *', invitesPerPlayer: 3, inviteLifetime: { unit: 'day', count: 7 }, editGrace: { unit: 'minute', count: 2 }, presenceWindow: { unit: 'minute', count: 5 }, presenceNames: 15, presencePollSeconds: 30, setLasts: { unit: 'day', count: 7 }, reachRarity: { character: 'uncommon', thread: 'rare', board: 'legendary' }, reachLasts: { character: { unit: 'day', count: 7 }, thread: { unit: 'day', count: 1 }, board: { unit: 'day', count: 1 } }, jobGraceMinutes: {}, hints: { least: 10, share: 0.6, split: 0.3, window: { unit: 'minute', count: 360 } }, toastDefaults: ['quote'],
    settlementLength: { unit: 'day', count: 1 }, seasonLength: { unit: 'month', count: 3 }, turnCooldown: { unit: 'day', count: 30 }, registrationMode: 'invite', postMaxLength: 20000, pollOptionsMax: 10, pollQuestionMax: 200, pollOptionMax: 100, pollLastsMin: { unit: 'hour', count: 1 }, pollLastsMax: { unit: 'day', count: 14 }, titleMaxLength: 120, postsPerPage: 20, hotReplies: 10, searchLanguage: 'english', searchRankPool: 5000, cardSettings: {}, economy: {}, ...systemSettings,
  },
  ranks: [{ name: 'Rookie', from: 0 }],
  groups: testGroups,
  pipStyles: [{ key: 'default', name: 'Default', full: '●', empty: '○' }],
  boards: [{ slug: 'general', name: 'General', description: '' }],
  copy: { rosterThreadTitle: 'S{season} Promos' },
  packs: [],
  machine: [],
  ...testCosmeticsContent,
} as unknown as Instance;

const tuned = (over: Record<string, unknown>) => ({ ...instance, settings: { ...instance.settings, ...over } }) as Instance;

const H = 3_600_000;
const W1 = { id: 'w1', from: 100 * H, to: 124 * H };
const W2 = { id: 'w2', from: 124 * H, to: 148 * H };
const W3 = { id: 'w3', from: 148 * H, to: 172 * H };
const EARLIER = 20 * H;
type Window = SettlementInput['window'];

/** The mask under test is `m`, played by `a`; `x`, `y`, `z` and `s` each play one character that earns nothing. */
const cast = (cls: string, over: Partial<InputCharacter> = {}): InputCharacter[] => [
  { id: 'm', player: 'a', classes: [{ class: cls, from: 0 }], ...over },
  ...['x', 'y', 'z', 's'].map((p): InputCharacter => ({ id: `${p}2`, player: p, classes: [{ class: 'mute', from: 0 }] })),
];
const post = (id: string, character: string, at: number, over: Partial<InputAct> = {}): InputAct => ({ id, character, kind: 'post', at, thread: 't', ...over });
const by = (player: string, act: string, at: number, kind = 'fire'): InputReaction => ({ act, player, character: `${player}2`, kind, at });
const P = post('p', 'm', EARLIER);
const Q = post('q', 'm', EARLIER + H);
const Z = post('z', 'z2', EARLIER + 2 * H);

/** An input, with the two fields this task adds whether or not the type has them yet. */
type Extra = { readonly multiplier?: number; readonly multipliers?: readonly { readonly from: number; readonly to: number; readonly multiplier: number }[] };
function input(cls: string, reactions: InputReaction[], acts: InputAct[] = [P, Q, Z], over: Partial<SettlementInput> & Extra = {}, character: Partial<InputCharacter> = {}): SettlementInput {
  return { window: W1, characters: cast(cls, character), acts, reactions, ...over } as SettlementInput;
}
type Result = ReturnType<typeof settle>;
const amounts = (r: Result) => Object.fromEntries(r.entries.map((e) => [e.reason, e.amount]));
const sum = (xs: readonly { readonly amount: number }[]) => xs.reduce((t, x) => t + x.amount, 0);
const posted = post('n', 'm', W1.from + H);

/* ---- with no multiplier ---- */

test('a multiplier of 1 and no earlier multipliers change nothing in settle, shareEntries or estimateForOwner [holds]', () => {
  const plain = input('fan', [by('x', 'p', W1.from + H), by('y', 'q', W1.from + 2 * H, 'zzz')]);
  const same = { ...plain, multiplier: 1, multipliers: [] } as SettlementInput;
  const r = settle(plain, instance);
  assert.deepEqual(amounts(r), { 'fan.love': 10, 'fan.groan': -10 });
  assert.deepEqual(settle(same, instance), r);
  assert.deepEqual(shareEntries(same, instance, r.entries), shareEntries(plain, instance, r.entries));
  assert.deepEqual(estimateForOwner(same, instance, 'a'), estimateForOwner(plain, instance, 'a'));
});

/* ---- a window whose votes are all first paid in it ---- */

test('each entry is its unrounded amount times the multiplier, rounded once', () => {
  /* Two earnings of 2.625 are 5.25 unrounded; at 2 that is 10.5, which pays 11 and never 2 x round(5.25) = 10. */
  assert.deepEqual(amounts(settle(input('odd', [], [posted], { multiplier: 2 }), instance)), { 'odd.post': 11 });
});

test('a gain and a loss both round half away from zero, after the multiplier', () => {
  const at = (cls: string, multiplier: number) => amounts(settle(input(cls, [], [posted], { multiplier }), instance));
  assert.deepEqual(at('owed', 2), { 'owed.post': -11 });
  assert.deepEqual(at('scribe', 0.5), { 'scribe.post': 4 });
  assert.deepEqual(at('sink', 0.5), { 'sink.post': -4 });
});

test('the multiplier holds for an amount per vote and for a set amount', () => {
  /* 10 x 1.85 = 18.5, which is 19, and -19 for the loss. */
  const votes = input('fan', [by('x', 'p', W1.from + H), by('y', 'q', W1.from + H, 'zzz')], [P, Q], { multiplier: 1.85 });
  assert.deepEqual(amounts(settle(votes, instance)), { 'fan.love': 19, 'fan.groan': -19 });
  assert.deepEqual(amounts(settle(input('scribe', [], [posted], { multiplier: 2 }), instance)), { 'scribe.post': 14 });
});

test('an amount that rounds to 0 at the multiplier makes no entry', () => {
  const r = settle(input('crumb', [], [posted], { multiplier: 0.4 }), instance);
  assert.deepEqual(r.entries, []);
  assert.deepEqual(r.details, []);
  assert.deepEqual(r.standings, []);
});

test('standings, byClass, tallied and details are of the multiplied amounts, and details add up to their entries', () => {
  const posts = [1, 2, 3].map((n) => post(`n${n}`, 'm', W1.from + n * H));
  /* Three posts of 5.25 are 15.75; at 1.5 that is 23.625, which is 24. Each post's own tallied sum is 7.875, which is 8. */
  const r = settle(input('teller', [], posts, { multiplier: 1.5 }), instance);
  assert.deepEqual(amounts(r), { 'teller.post': 24 });
  assert.deepEqual(r.standings, [{ character: 'm', amount: 24 }]);
  assert.deepEqual(r.byClass, { teller: 24 });
  assert.deepEqual(r.tallied, posts.map((p) => ({ act: p.id, reason: 'teller.post', amount: 8 })));
  assert.equal(r.details.length, 3);
  assert.equal(sum(r.details), 24);
});

test('shares are of the multiplied entries and add up to them', () => {
  const i = input('fan', [by('x', 'p', W1.from + H), by('y', 'q', W1.from + H)], [P, Q], { multiplier: 1.85 });
  const r = settle(i, instance);
  assert.deepEqual(amounts(r), { 'fan.love': 37 });
  const shares = shareEntries(i, instance, r.entries);
  assert.equal(shares.length, 2);
  assert.equal(sum(shares), 37);
});

test('the crowd floor counts by the multiplier, and the books hold what was really paid', () => {
  const r = settle(input('fan', [by('x', 'p', W1.from + H, 'tea')], [P], { multiplier: 2.5 }), tuned({ crowdFloor: 2 }));
  assert.deepEqual(amounts(r), { 'crowd.floor': 5 });
  assert.deepEqual(r.paid[0]?.floored, { calmPositive: 5 });
});

test('crowd pay, and a paid vote\'s weight and shares, do not change with the multiplier [holds]', () => {
  const i = input('fan', [by('x', 'p', W1.from + H), by('x', 'q', W1.from + H), by('x', 'q', W1.from + 2 * H, 'zzz')], [P, Q]);
  const one = settle(i, instance);
  const three = settle({ ...i, multiplier: 3 } as SettlementInput, instance);
  assert.deepEqual(three.crowd, one.crowd);
  assert.deepEqual(three.paid.map((p) => [p.act, p.weight, p.shares]), one.paid.map((p) => [p.act, p.weight, p.shares]));
});

test('a card\'s boost counts by the multiplier, by a share of the earning and by a flat amount', () => {
  const run = (key: string) => {
    const play = post('k', 's2', W1.from, { kind: 'card', card: key, reach: 'character' as InputAct['reach'], on: 'm', ends: W2.to });
    return amounts(settle(input('fan', [by('x', 'p', W1.from + H)], [P, play], { multiplier: 2 }), instance));
  };
  assert.deepEqual(run('boost'), { 'fan.love': 20, 'card.boost': 10 });
  assert.deepEqual(run('flat'), { 'fan.love': 20, 'card.boost': 10 });
});

test('the reveal perk counts by the multiplier', () => {
  const i = input('fan', [by('x', 'p', W1.from + H)], [P], { multiplier: 2 }, { reveals: [0] } as Partial<InputCharacter>);
  assert.deepEqual(amounts(settle(i, tuned({ revealPerk: 0.2 }))), { 'fan.love': 20, 'reveal.perk': 4 });
});

test('a cushion counts by the multiplier', () => {
  const play = post('k', 's2', W1.from, { kind: 'card', card: 'cushion', target: 'p', ends: W2.to });
  const r = settle(input('fan', [by('x', 'p', W1.from + H, 'zzz')], [P, play], { multiplier: 2 }), instance);
  assert.deepEqual(amounts(r), { 'fan.groan': -20, 'card.cushion': 10 });
});

/** The plays of `s` that pay a share of other players' votes: a skim on `z`, and a ride sprung on `y`'s cast on `z`. */
const skim = post('sk', 's2', W1.from, { kind: 'card', card: 'skim', target: 'z', quadrant: 'excitedPositive', ends: W3.to });
const caught = post('c', 'y2', W1.from, { kind: 'card', card: 'plain', target: 'z' });
const sprung = post('sp', 's2', W1.from, { kind: 'spring', card: 'trap', target: 'z', by: 'c', quadrant: 'excitedPositive' });
const gimmick = post('r', 's2', W1.from - H, { kind: 'card', card: 'ride', target: 'z', ends: W3.to });
const ofS = (r: Result) => Object.fromEntries(r.entries.filter((e) => e.character === 's2').map((e) => [e.reason, e.amount]));

test('a skim and a ride count by the multiplier', () => {
  const run = (acts: InputAct[], on: string) => ofS(settle(input('mute', [by('x', on, W1.from + H)], acts, { multiplier: 2 }), instance));
  assert.deepEqual(run([Z, skim], 'z'), { 'card.skim': 10 });
  assert.deepEqual(run([Z, caught, sprung], 'c'), { 'card.ride': 10 });
  assert.deepEqual(run([Z, gimmick, caught], 'c'), { 'card.ride': 10 });
});

test('what a class is told of votes, outdraws and leans does not change with the multiplier [holds]', () => {
  const seen: unknown[] = [];
  const spy: ClassRules = {
    key: 'spy',
    name: 'Spy',
    earn: (i) => {
      seen.push({ received: i.received, cardsPlayed: i.cardsPlayed, standings: i.standings, held: i.held, given: i.given });
      return [];
    },
  };
  const world = { ...instance, classes: [...instance.classes, spy] } as Instance;
  const play = post('k', 'm', W1.from, { kind: 'card', card: 'plain', target: 'z' });
  const i = input('spy', [by('x', 'z', W1.from + H), by('y', 'k', W1.from + 2 * H), by('s', 'k', W1.from + 2 * H), by('x', 'p', W1.from + H)], [P, Z, play]);
  settle(i, world);
  settle({ ...i, multiplier: 3 } as SettlementInput, world);
  assert.equal(seen.length, 2);
  assert.deepEqual(seen[1], seen[0]);
});

/* ---- a vote first paid earlier ---- */

/**
 * Settles the windows in order as the real job does: each is handed every reaction up to its end, what earlier windows paid on each vote and
 * tallied, and the earlier windows whose multiplier was not 1.
 */
type Stage = { readonly window: Window; readonly multiplier?: number };
function chain(stages: readonly Stage[], cls: string, reactions: readonly InputReaction[], acts: InputAct[], world: Instance = instance, over: Partial<SettlementInput> = {}) {
  const results: Result[] = [];
  const paid = new Map<string, Result['paid'][number]>();
  const tallied = new Map<string, Result['tallied'][number]>();
  const multipliers: { from: number; to: number; multiplier: number }[] = [];
  for (const { window, multiplier } of stages) {
    const r = settle(input(cls, reactions.filter((x) => x.at < window.to), acts.filter((a) => a.at < window.to), {
      window, paid: [...paid.values()], tallied: [...tallied.values()], multipliers: [...multipliers], ...(multiplier === undefined ? {} : { multiplier }), ...over,
    }), world);
    results.push(r);
    for (const p of r.paid) paid.set(`${p.player} ${p.act}`, p);
    for (const t of r.tallied) {
      const key = `${t.act} ${t.reason}`;
      tallied.set(key, { ...t, amount: (tallied.get(key)?.amount ?? 0) + t.amount });
    }
    if (multiplier !== undefined && multiplier !== 1) multipliers.push({ from: window.from, to: window.to, multiplier });
  }
  return results;
}
const lines = (r: Result) => r.details.map((d) => [d.act, d.reason, d.amount]).sort();

test('a vote that moves is taken back and paid again at the multiplier it was first paid at, beside a new vote at the window\'s', () => {
  const [first, second] = chain([{ window: W1, multiplier: 2 }, { window: W2, multiplier: 0.5 }], 'fan',
    [by('x', 'p', W1.from + H), by('x', 'p', W2.from + H, 'zzz'), by('y', 'q', W2.from + H)], [P, Q]);
  assert.deepEqual(amounts(first!), { 'fan.love': 20 });
  /* x: half a vote leaves hype and joins groan, at 2. y: a new vote at 0.5. */
  assert.deepEqual(lines(second!), [['p', 'fan.groan', -10], ['p', 'fan.love', -10], ['q', 'fan.love', 5]]);
});

test('a vote first paid in a window that counted at 1 moves at 1 in a later window that counts at more [holds]', () => {
  const [, second] = chain([{ window: W1 }, { window: W2, multiplier: 3 }], 'fan', [by('x', 'p', W1.from + H), by('x', 'p', W2.from + H, 'zzz')], [P]);
  assert.deepEqual(amounts(second!), { 'fan.love': -5, 'fan.groan': -5 });
});

test('a third reaction in a later window still moves the vote at the first multiplier', () => {
  const rs = chain([{ window: W1, multiplier: 2 }, { window: W2, multiplier: 0.5 }, { window: W3, multiplier: 4 }], 'fan',
    [by('x', 'p', W1.from + H), by('x', 'p', W2.from + H, 'zzz'), by('x', 'p', W3.from + H, 'tea')], [P]);
  /* Hype and groan each go from a half to a third of the vote: a sixth of 10, at 2, is 3.33, taken back from the gain and given back on the loss. */
  assert.deepEqual(amounts(rs[2]!), { 'fan.love': -3, 'fan.groan': 3 });
});

test('over windows of changing multipliers, what a moving vote was paid sums to its final share at its first multiplier', () => {
  /* Each first multiplier makes a whole, a half and a third of a vote whole hundredths, so no window's rounding can drift. */
  for (const first of [0.6, 1.2, 2.4, 3]) {
    for (const [second, third] of [[0.5, 4], [4, 0.5], [1, 2], [2, 1]] as const) {
      const rs = chain([{ window: W1, multiplier: first }, { window: W2, multiplier: second }, { window: W3, multiplier: third }], 'fan',
        [by('x', 'p', W1.from + H), by('x', 'p', W2.from + H, 'zzz'), by('x', 'p', W3.from + H, 'tea')], [P]);
      const total = (reason: string) => rs.reduce((t, r) => t + sum(r.entries.filter((e) => e.reason === reason)), 0);
      const share = Math.round((first * 10) / 3);
      assert.deepEqual([total('fan.love'), total('fan.groan')], [share, -share], `first ${first}, then ${second} and ${third}`);
    }
  }
});

test('a vote with nothing paid on it is new, and is paid at the window\'s multiplier, whenever it first reacted', () => {
  const r = settle(input('fan', [by('x', 'p', W1.from + H), by('x', 'p', W2.from + H, 'zzz')], [P], {
    window: W2, multiplier: 0.5, multipliers: [{ from: W1.from, to: W1.to, multiplier: 2 }], paid: [],
  }), instance);
  /* Half a vote each way at 0.5 is 2.5, which is 3. */
  assert.deepEqual(amounts(r), { 'fan.love': 3, 'fan.groan': -3 });
});

test('a skim moves at the multiplier of the vote it was paid on', () => {
  const [first, second] = chain([{ window: W1, multiplier: 2 }, { window: W2, multiplier: 0.5 }], 'mute',
    [by('x', 'z', W1.from + H), by('x', 'z', W2.from + H, 'zzz')], [Z, skim]);
  assert.deepEqual(ofS(first!), { 'card.skim': 10 });
  assert.deepEqual(ofS(second!), { 'card.skim': -5 });
});

test('a ride moves at the multiplier of the vote it was paid on', () => {
  const [first, second] = chain([{ window: W1, multiplier: 2 }, { window: W2, multiplier: 0.5 }], 'mute',
    [by('x', 'c', W1.from + H), by('x', 'c', W2.from + H, 'zzz')], [Z, caught, sprung]);
  assert.deepEqual(ofS(first!), { 'card.ride': 10 });
  assert.deepEqual(ofS(second!), { 'card.ride': -5 });
});

test('a flat earn moves at the multiplier of the vote it was paid on', () => {
  const play = post('k', 's2', W1.from, { kind: 'card', card: 'flat', target: 'p', ends: W3.to });
  const [first, second] = chain([{ window: W1, multiplier: 2 }, { window: W2, multiplier: 0.5 }], 'fan',
    [by('x', 'p', W1.from + H), by('x', 'p', W2.from + H, 'zzz')], [P, play]);
  assert.deepEqual(amounts(first!), { 'fan.love': 20, 'card.boost': 10 });
  assert.deepEqual(amounts(second!), { 'fan.love': -10, 'fan.groan': -10, 'card.boost': -5 });
});

test('a floored vote that half moves away takes back half of what it was really paid', () => {
  const [first, second] = chain([{ window: W1, multiplier: 3 }, { window: W2, multiplier: 0.5 }], 'fan',
    [by('x', 'p', W1.from + H, 'tea'), by('x', 'p', W2.from + H, 'zzz')], [P], tuned({ crowdFloor: 2 }));
  assert.deepEqual(amounts(first!), { 'crowd.floor': 6 });
  assert.deepEqual(amounts(second!), { 'crowd.floor': -3, 'fan.groan': -15 });
  assert.deepEqual(second!.paid[0]?.floored, { calmPositive: 3 });
});

test('a first reaction no window settled is paid by the window that first settles the vote, and keeps that window\'s multiplier', () => {
  const [first, second] = chain([{ window: W1, multiplier: 2 }, { window: W2, multiplier: 0.5 }], 'fan',
    [by('x', 'p', W1.from - H), by('x', 'p', W1.from + H, 'heart'), by('x', 'p', W2.from + H, 'zzz')], [P], instance,
    { unsettled: [{ from: null, to: W1.from }] });
  assert.deepEqual(amounts(first!), { 'fan.love': 20 });
  /* The hype falls from a whole vote to two thirds: a third of 10 at 2 is 6.67. */
  assert.deepEqual(amounts(second!), { 'fan.love': -7, 'fan.groan': -7 });
});

/* ---- which reaction is the vote's first ---- */

test('a first reaction left while the character was in the Pound is not counted, so the vote keeps the multiplier of the window that first paid it', () => {
  const reactions = [by('x', 'p', W1.from + H), by('x', 'p', W2.from + H, 'heart'), by('x', 'p', W3.from + H, 'zzz')];
  const away = [{ from: W1.from - H, to: W2.from }];
  const results: Result[] = [];
  const paid = new Map<string, Result['paid'][number]>();
  const multipliers: { from: number; to: number; multiplier: number }[] = [];
  for (const [window, multiplier] of [[W1, 2], [W2, 3], [W3, 0.5]] as const) {
    const r = settle(input('fan', reactions.filter((x) => x.at < window.to), [P], { window, multiplier, multipliers: [...multipliers], paid: [...paid.values()] }, { away } as Partial<InputCharacter>), instance);
    results.push(r);
    for (const p of r.paid) paid.set(`${p.player} ${p.act}`, p);
    multipliers.push({ from: window.from, to: window.to, multiplier });
  }
  assert.deepEqual(results.map(amounts), [{}, { 'fan.love': 30 }, { 'fan.love': -15, 'fan.groan': -15 }]);
});

test('one vote is new to the post\'s author, whose character was in the Pound, and old to the player of a card on the post, who was not', () => {
  const onP = post('sk', 's2', W1.from, { kind: 'card', card: 'skim', target: 'p', quadrant: 'excitedPositive', ends: W3.to });
  const reactions = [by('x', 'p', W1.from + H), by('x', 'p', W2.from + H, 'heart'), by('x', 'p', W3.from + H, 'zzz')];
  const away = [{ from: W1.from - H, to: W2.from }];
  const paid = new Map<string, Result['paid'][number]>();
  const multipliers: { from: number; to: number; multiplier: number }[] = [];
  const results: Result[] = [];
  for (const [window, multiplier] of [[W1, 2], [W2, 3], [W3, 0.5]] as const) {
    const r = settle(input('fan', reactions.filter((x) => x.at < window.to), [P, onP], { window, multiplier, multipliers: [...multipliers], paid: [...paid.values()] }, { away } as Partial<InputCharacter>), instance);
    results.push(r);
    for (const p of r.paid) paid.set(`${p.player} ${p.act}`, p);
    multipliers.push({ from: window.from, to: window.to, multiplier });
  }
  /* The card's player was paid in the first window, at 2: half of 10 at 2. The author is first paid in the second, at 3. In the third, a third of
     the card's share moves away at 2 (10 / 6 x 2 = 3.33), and half of the author's vote moves at 3. */
  assert.deepEqual(results.map(ofS), [{ 'card.skim': 10 }, {}, { 'card.skim': -3 }]);
  const author = (r: Result) => Object.fromEntries(r.entries.filter((e) => e.character === 'm').map((e) => [e.reason, e.amount]));
  assert.deepEqual(results.map(author), [{}, { 'fan.love': 30 }, { 'fan.love': -15, 'fan.groan': -15 }]);
});

test('a first reaction exactly at a span\'s start is in the span', () => {
  const [, second] = chain([{ window: W1, multiplier: 2 }, { window: W2, multiplier: 0.5 }], 'fan',
    [by('x', 'p', W1.from), by('x', 'p', W2.from + H, 'zzz')], [P]);
  assert.deepEqual(amounts(second!), { 'fan.love': -10, 'fan.groan': -10 });
});

test('a first reaction exactly at a span\'s end is not in the span', () => {
  /* The reaction at the first window's end belongs to the second, which counts at 3, so the vote moves at 3 and not at the first window's 2. */
  const [, second, third] = chain([{ window: W1, multiplier: 2 }, { window: W2, multiplier: 3 }, { window: W3, multiplier: 0.5 }], 'fan',
    [by('x', 'p', W1.to), by('x', 'p', W3.from + H, 'zzz')], [P]);
  assert.deepEqual(amounts(second!), { 'fan.love': 30 });
  assert.deepEqual(amounts(third!), { 'fan.love': -15, 'fan.groan': -15 });
});

/* ---- a held vote, and shares of a line that moves ---- */

test('a held vote is paid once, at the multiplier of the window that pays it, though its reaction was paid at another', () => {
  /* The call is paid in the window in which the first other player reaches the post. */
  const caller: ClassRules = {
    key: 'caller',
    name: 'Caller',
    earn: (i, settings) => i.held.filter((h) => h.othersBefore < 1 && h.othersNow >= 1).map((h): Earning => ({ reason: 'caller.called', amount: settings.vote * h.share, act: h.act, quadrant: h.quadrant, at: h.reactedAt })),
  };
  const world = { ...instance, classes: [...instance.classes, caller] } as Instance;
  const reactions: InputReaction[] = [{ act: 'z', player: 'a', character: 'm', kind: 'fire', at: W1.from + H }, by('x', 'z', W2.from + H), by('y', 'z', W3.from + H)];
  const rs = chain([{ window: W1, multiplier: 2 }, { window: W2, multiplier: 3 }, { window: W3, multiplier: 0.5 }], 'caller', reactions, [Z], world);
  assert.deepEqual(rs.map(amounts), [{}, { 'caller.called': 30 }, {}]);
});

/** A vote that lands in one quadrant in a window at 2 and half moves to another in a window at 0.5, under a play or a reveal. */
const moved = (first: string, then: string, plays: InputAct[], world: Instance = instance, character: Partial<InputCharacter> = {}) =>
  chain([{ window: W1, multiplier: 2 }, { window: W2, multiplier: 0.5 }], 'fan', [by('x', 'p', W1.from + H, first), by('x', 'p', W2.from + H, then)], [P, ...plays], world,
    { characters: cast('fan', character) })[1]!;

test('a boost by a share of a line that moves follows the line\'s first multiplier', () => {
  const play = post('k', 's2', W1.from, { kind: 'card', card: 'boost', target: 'p', ends: W3.to });
  assert.deepEqual(amounts(moved('zzz', 'fire', [play])), { 'fan.groan': 10, 'fan.love': 10, 'card.boost': 5 });
});

test('a reveal perk on a line that moves follows the line\'s first multiplier', () => {
  const r = moved('zzz', 'fire', [], tuned({ revealPerk: 0.2 }), { reveals: [0] } as Partial<InputCharacter>);
  /* The hype paid and the groan given back are both gains, each at the first multiplier, so the perk is a fifth of 20. */
  assert.deepEqual(amounts(r), { 'fan.groan': 10, 'fan.love': 10, 'reveal.perk': 4 });
});

test('a cushion on a line that moves follows the line\'s first multiplier', () => {
  const play = post('k', 's2', W1.from, { kind: 'card', card: 'cushion', target: 'p', ends: W3.to });
  assert.deepEqual(amounts(moved('fire', 'zzz', [play])), { 'fan.love': -10, 'fan.groan': -10, 'card.cushion': 5 });
});

/* ---- the estimate ---- */

test('the estimate of an open window is each line times its multiplier, rounded as settle rounds, and its lines add up to its entries', () => {
  const characters: InputCharacter[] = [...cast('fan'), { id: 'm9', player: 'a', classes: [{ class: 'scribe', from: 0 }] }];
  const i = input('fan', [by('x', 'p', W1.from + H), by('y', 'q', W1.from + H, 'zzz')], [P, Q, post('n', 'm9', W1.from + H)], { characters, multiplier: 1.5 });
  const e = estimateForOwner(i, instance, 'a');
  assert.deepEqual(Object.fromEntries(e.entries.map((x) => [x.reason, x.amount])), { 'fan.love': 15, 'fan.groan': -15, 'scribe.post': 11 });
  assert.deepEqual(e.lines.map((l) => [l.reason, l.amount]).sort(), [['fan.groan', -15], ['fan.love', 15], ['scribe.post', 11]]);
});
