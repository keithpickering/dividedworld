/**
 * Acceptance tests for Task 2 of the Aura multiplier plan: the Tweener over windows that count by different multipliers. Written from the
 * Spec before the code.
 *
 * The world is the settlement's own, with the Tweener and a class that earns nothing, and no reveal perk, crowd floor or boost. A vote is 10, so
 * a calm vote's shrug costs 5 before the multiplier.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settle } from '../../../engine/rules/settle.ts';
import type { ClassRules, InputAct, InputReaction, Instance, SettlementInput } from '../../../engine/rules/types.ts';
import { systemSettings, testCosmeticsContent, testGroups, testSystem } from '../../../engine/rules/test-system.ts';
import { tweener } from './tweener.ts';

const mute: ClassRules = { key: 'mute', name: 'Mute', earn: () => [] };
const card = { alignment: 'sweet' as const, rarity: 'common' as const, playPrice: () => 0, canApply: () => ({ ok: true as const, value: undefined }), validateConfig: (c: unknown) => ({ ok: true as const, value: c }) };

const instance = {
  key: 'test-world',
  name: 'Test World',
  system: testSystem,
  withdrawn: [],
  classes: [tweener, mute],
  cards: [
    { key: 'cushion', name: 'Cushion', ...card, gimmick: { kind: 'cushion', share: 0.5 } },
    { key: 'plain', name: 'Plain', ...card },
  ],
  reactions: [
    { key: 'fire', emoji: '🔥', quadrant: 'excitedPositive' },
    { key: 'heart', emoji: '❤️', quadrant: 'excitedPositive' },
    { key: 'tomato', emoji: '🍅', quadrant: 'excitedNegative' },
    { key: 'tea', emoji: '☕', quadrant: 'calmPositive' },
  ],
  settings: {
    walletCap: 600, vote: 10, halving: 0.5, revealPerk: 0, debateDays: 3, reactionCap: 3, postEffects: 8, crowdPayEach: 2, crowdFloor: 0, crowdPayMost: 10, charactersPerPlayer: 6, settlementCron: '17 8 * * *', viewCountCron: '41 * * * *', invitesPerPlayer: 3, inviteLifetime: { unit: 'day', count: 7 }, editGrace: { unit: 'minute', count: 2 }, presenceWindow: { unit: 'minute', count: 5 }, presenceNames: 15, presencePollSeconds: 30, setLasts: { unit: 'day', count: 7 }, reachRarity: { character: 'uncommon', thread: 'rare', board: 'legendary' }, reachLasts: { character: { unit: 'day', count: 7 }, thread: { unit: 'day', count: 1 }, board: { unit: 'day', count: 1 } }, jobGraceMinutes: {}, hints: { least: 10, share: 0.6, split: 0.3, window: { unit: 'minute', count: 360 } }, toastDefaults: ['quote'],
    settlementLength: { unit: 'day', count: 1 }, seasonLength: { unit: 'month', count: 3 }, turnCooldown: { unit: 'day', count: 30 }, registrationMode: 'invite', postMaxLength: 20000, pollOptionsMax: 10, pollQuestionMax: 200, pollOptionMax: 100, pollLastsMin: { unit: 'hour', count: 1 }, pollLastsMax: { unit: 'day', count: 14 }, titleMaxLength: 120, postsPerPage: 20, hotReplies: 10, searchLanguage: 'english', searchRankPool: 5000, cardSettings: {}, ...systemSettings,
    economy: { 'tweener.catalyst': 20, 'tweener.catalystVoices': 3, 'tweener.catalystReturned': 2 },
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

const H = 3_600_000;
const day = (n: number) => ({ id: `w${n}`, from: (n - 1) * 24 * H, to: n * 24 * H });
const W1 = day(1);
const W2 = day(2);
const W3 = day(3);
const W5 = day(5);

const characters = [
  { id: 'tw', player: 'pt', classes: [{ class: 'tweener', from: -1 }] },
  ...['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, player: `p-${id}`, classes: [{ class: 'mute', from: -1 }] })),
];
const post = (id: string, character: string, at: number): InputAct => ({ id, character, kind: 'post', at, thread: 't' });
const by = (who: string, kind: string, at: number, act = 'sp'): InputReaction => ({ act, player: `p-${who}`, character: who, kind, at });

/** The spark `sp` at 1H, quoted by three other players, two of whom post twice, so it crosses at 7H. */
const debate = [
  post('sp', 'tw', H),
  ...([['a0', 'a', 3], ['a1', 'a', 4], ['b0', 'b', 5], ['b1', 'b', 6], ['c0', 'c', 7]] as const).map(([id, who, at]) => post(id, who, at * H)),
];
/** A fourth player's post that joins the debate in the second window. */
const fourth = post('d0', 'd', W2.from + 2 * H);
const quotes = [...debate.slice(1), fourth].map((a) => ({ act: a.id, quoted: 'sp' }));
/** Three players' calm votes on the spark in the first window. */
const shrugs = ['a', 'b', 'c'].map((who) => by(who, 'tea', 2 * H));

type Result = ReturnType<typeof settle>;
type Stage = { readonly window: SettlementInput['window']; readonly multiplier: number };
/**
 * Settles the windows in order as the real job does: each is handed every reaction up to its end, what earlier windows paid on each vote, their
 * tallied sums by Act and reason, and the earlier windows whose multiplier was not 1.
 */
function chain(stages: readonly Stage[], acts: readonly InputAct[], reactions: readonly InputReaction[]) {
  const results: Result[] = [];
  const paid = new Map<string, Result['paid'][number]>();
  const tallied = new Map<string, Result['tallied'][number]>();
  const multipliers: { from: number; to: number; multiplier: number }[] = [];
  for (const { window, multiplier } of stages) {
    const r = settle({
      window, characters, quotes: quotes.filter((q) => acts.some((a) => a.id === q.act && a.at < window.to)),
      acts: acts.filter((a) => a.at < window.to), reactions: reactions.filter((x) => x.at < window.to),
      paid: [...paid.values()], tallied: [...tallied.values()], multiplier, multipliers: [...multipliers],
    } as SettlementInput, instance);
    results.push(r);
    for (const p of r.paid) paid.set(`${p.player} ${p.act}`, p);
    for (const t of r.tallied) {
      const key = `${t.act} ${t.reason}`;
      tallied.set(key, { ...t, amount: (tallied.get(key)?.amount ?? 0) + t.amount });
    }
    if (multiplier !== 1) multipliers.push({ from: window.from, to: window.to, multiplier });
  }
  return results;
}
const of = (r: Result, reason: string) => r.entries.filter((e) => e.character === 'tw' && e.reason === `tweener.${reason}`).reduce((t, e) => t + e.amount, 0);

/* ---- splits the room ---- */

test('split the room sums to twice the smaller side with each vote at its own multiplier, and a window that moves no vote pays nothing', () => {
  const rs = chain(
    [{ window: W1, multiplier: 2 }, { window: W2, multiplier: 0.5 }, { window: W3, multiplier: 3 }, { window: day(4), multiplier: 4 }],
    [post('tp', 'tw', H)],
    [
      by('a', 'fire', 2 * H, 'tp'), by('b', 'tomato', 3 * H, 'tp'),
      by('c', 'fire', W2.from + H, 'tp'), by('d', 'tomato', W2.from + H, 'tp'),
      by('a', 'tea', W3.from + H, 'tp'),
      /* A second reaction in the same quadrant moves nothing. */
      by('c', 'heart', day(4).from + H, 'tp'),
    ],
  );
  const split = rs.map((r) => of(r, 'splitTheRoom'));
  /* Window 1: hype 2 and heat 2, so 2 x 10 x 2 = 40. Window 2: 2.5 each side, so 50 in all. Window 3: half of a's vote, first paid at 2,
     leaves hype: hype 1.5 against heat 2.5, so 30 in all. */
  assert.deepEqual(split, [40, 10, -20, 0]);
});

test('split the room takes the side with the smaller sum of its votes at their multipliers, though it has more votes', () => {
  const rs = chain(
    [{ window: W1, multiplier: 0.5 }, { window: W2, multiplier: 3 }],
    [post('tp', 'tw', H)],
    [...['a', 'b', 'c'].map((who) => by(who, 'fire', 2 * H, 'tp')), by('d', 'tomato', W2.from + H, 'tp')],
  );
  /* Hype is three votes at 0.5, which is 1.5; heat is one vote at 3. Twice the vote of 10 times 1.5 is 30. */
  assert.deepEqual(rs.map((r) => of(r, 'splitTheRoom')), [0, 30]);
});

/* ---- outvoted ---- */

test('outvoted gives back each cancelled shrug at the multiplier it was charged at', () => {
  const [w] = chain([{ window: W1, multiplier: 3 }], debate, shrugs);
  assert.equal(of(w!, 'shrugged'), -45);
  assert.equal(of(w!, 'outvoted'), 45);
});

test('a fourth player\'s post in a later window adds nothing to a refund already whole, and takes nothing back', () => {
  const rs = chain([{ window: W1, multiplier: 3 }, { window: W2, multiplier: 0.5 }], [...debate, fourth], shrugs);
  assert.equal(of(rs[0]!, 'outvoted'), 45);
  assert.equal(of(rs[1]!, 'outvoted'), 0);
  assert.equal(of(rs[1]!, 'shrugged'), 0);
});

test('a fourth player\'s shrug at a lower multiplier raises the refund by what that shrug is worth, rounded down', () => {
  const rs = chain([{ window: W1, multiplier: 3 }, { window: W2, multiplier: 0.5 }], [...debate, fourth], [...shrugs, by('d', 'tea', W2.from + 3 * H)]);
  /* The shrug costs 2.5, which is 3. The refund standing is 47.5, floored to 47, less the 45 paid. */
  assert.equal(of(rs[1]!, 'shrugged'), -3);
  assert.equal(of(rs[1]!, 'outvoted'), 2);
});

test('with four shrugs and three debating, the three dearest shrugs are the ones cancelled', () => {
  const rs = chain([{ window: W1, multiplier: 3 }, { window: W2, multiplier: 0.5 }], debate, [...shrugs, by('d', 'tea', W2.from + H)]);
  assert.equal(of(rs[0]!, 'outvoted') + of(rs[1]!, 'outvoted'), 45);
});

test('the dearest shrugs are cancelled though the cheap one was charged first', () => {
  const rs = chain([{ window: W1, multiplier: 0.5 }, { window: W2, multiplier: 3 }], debate,
    [by('d', 'tea', 2 * H), ...['a', 'b', 'c'].map((who) => by(who, 'tea', W2.from + H))]);
  /* The first window gives back 2.5 floored to 2; the second brings the refund to 45. */
  assert.equal(of(rs[0]!, 'outvoted'), 2);
  assert.equal(of(rs[1]!, 'outvoted'), 43);
});

test('one vote\'s worth is counted at the votes\' weights: two halved shrugs take one player\'s allowance', () => {
  const earlier = post('tp', 'tw', H / 2);
  const [w] = chain([{ window: W1, multiplier: 3 }], [earlier, ...debate],
    [...['a', 'b', 'c', 'd'].flatMap((who) => [by(who, 'tea', 2 * H, 'tp'), by(who, 'tea', 2 * H)])]);
  /* Four votes of half weight on the spark are two votes' worth, inside the three allowed: 2 x 5 x 3 = 30. */
  assert.equal(of(w!, 'outvoted'), 30);
});

test('a cushion cuts the refund before it is rounded down, after each shrug\'s multiplier', () => {
  const cushion: InputAct = { id: 'g', character: 'e', kind: 'card', at: H, thread: 't', target: 'sp', card: 'cushion', ends: W3.to };
  const [w] = chain([{ window: W1, multiplier: 3 }], [...debate, cushion], shrugs);
  /* Half of 45 is 22.5, floored to 22. */
  assert.equal(of(w!, 'outvoted'), 22);
});

test('once the debate is no longer followed the refund only falls, at the multipliers the shrugs were charged at', () => {
  const more = chain([{ window: W1, multiplier: 0.5 }, { window: W5, multiplier: 3 }], debate, [...shrugs, by('d', 'tea', W5.from + H)]);
  /* 7.5 floored to 7 in the first window. A new shrug long after raises no refund. */
  assert.deepEqual(more.map((r) => of(r, 'outvoted')), [7, 0]);
  const fewer = chain([{ window: W1, multiplier: 0.5 }, { window: W5, multiplier: 3 }], debate,
    [...shrugs, ...['a', 'b', 'c'].map((who) => by(who, 'fire', W5.from + H))]);
  /* Half of each shrug is left, still counted at 0.5: the refund standing is 3.75, floored to 3, so 4 of the 7 goes back. */
  assert.deepEqual(fewer.map((r) => of(r, 'outvoted')), [7, -4]);
});

/* ---- lit the fuse, and stirred the pot ---- */

test('lit the fuse pays at the multiplier of the window it pays in', () => {
  const [high] = chain([{ window: W1, multiplier: 3 }], debate, []);
  assert.equal(of(high!, 'litTheFuse'), 60);
  const [low] = chain([{ window: W1, multiplier: 0.5 }], debate, []);
  assert.equal(of(low!, 'litTheFuse'), 10);
});

test('stirred the pot pays at the window\'s multiplier', () => {
  const stir: InputAct = { id: 'k', character: 'tw', kind: 'card', at: 2 * H, thread: 't', target: 'p1', card: 'plain' };
  const [w] = chain([{ window: W1, multiplier: 3 }], [post('p1', 'a', H), stir], [by('b', 'fire', 3 * H, 'p1'), by('c', 'tomato', 4 * H, 'p1')]);
  assert.equal(of(w!, 'stirredThePot'), 60);
});
