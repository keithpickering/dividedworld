/**
 * The multiplier in the settlement: one multiplication, after every other pass and before the rounding, and a vote that moves
 * read at the multiplier it was first paid at.
 *
 * "fan" pays a vote for each hype vote and charges one for each groan vote; "mute" earns nothing. A window is a day.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateForOwner, settle, shareEntries } from './settle.ts';
import type { ClassRules, Earning, InputAct, InputCharacter, InputReaction, Instance, Quadrant, SettlementInput } from './types.ts';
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
const each: ClassRules = {
  key: 'each',
  name: 'Each',
  earn: (input, settings) => input.received.map((r): Earning => ({ reason: `each.${r.quadrant}`, amount: settings.vote * r.votes, votes: r.votes, act: r.act, quadrant: r.quadrant, at: r.at, kind: r.kind })),
};
const mute: ClassRules = { key: 'mute', name: 'Mute', earn: () => [] };
const card = { alignment: 'sweet' as const, rarity: 'common' as const, playPrice: () => 0, canApply: () => ({ ok: true as const, value: undefined }), validateConfig: (c: unknown) => ({ ok: true as const, value: c }) };

const instance = {
  key: 'test-world',
  name: 'Test World',
  system: testSystem,
  withdrawn: [],
  classes: [fan, each, mute],
  cards: [
    { key: 'skim', name: 'Skim', ...card, skim: { share: 1 } },
    { key: 'halfskim', name: 'Half Skim', ...card, skim: { share: 0.5 } },
    { key: 'ride', name: 'Ride', ...card, gimmick: { kind: 'ride', share: 1 } },
    { key: 'boost', name: 'Boost', ...card, gimmick: { kind: 'earn', by: 1, quadrants: ['excitedPositive'] } },
    { key: 'flat', name: 'Flat', ...card, gimmick: { kind: 'earn', flat: 1, quadrants: ['excitedPositive'] } },
    { key: 'cushion', name: 'Cushion', ...card, gimmick: { kind: 'cushion', share: 1 } },
    { key: 'plain', name: 'Plain', ...card },
  ],
  reactions: [
    { key: 'fire', emoji: '🔥', quadrant: 'excitedPositive' },
    { key: 'heart', emoji: '❤️', quadrant: 'excitedPositive' },
    { key: 'tomato', emoji: '🍅', quadrant: 'excitedNegative' },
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
const day = (n: number) => ({ id: `w${n}`, from: n * 24 * H, to: (n + 1) * 24 * H });
const [W1, W2, W3, W4] = [day(5), day(6), day(7), day(8)];
type Window = SettlementInput['window'];

const mask = (id: string, player: string, cls = 'mute', over: Partial<InputCharacter> = {}): InputCharacter => ({ id, player, classes: [{ class: cls, from: 0 }], ...over });
const cast = (cls: string, over: Partial<InputCharacter> = {}): InputCharacter[] => [mask('m', 'a', cls, over), ...['x', 'y', 'z', 's', 'w'].map((p) => mask(`${p}2`, p))];
const post = (id: string, character: string, at: number, over: Partial<InputAct> = {}): InputAct => ({ id, character, kind: 'post', at, thread: 't', ...over });
const by = (player: string, act: string, at: number, kind = 'fire'): InputReaction => ({ act, player, character: `${player}2`, kind, at });
const P = post('p', 'm', 20 * H);

type Result = ReturnType<typeof settle>;
const amounts = (r: Result, character?: string) => Object.fromEntries(r.entries.filter((e) => !character || e.character === character).map((e) => [e.reason, e.amount]));

type Span = { from: number; to: number; multiplier: number };
/** Settles the windows in order as the real job does, handing each what the earlier ones paid and the multipliers that were not 1. */
function chain(stages: readonly (readonly [Window, number])[], input: Omit<SettlementInput, 'window'>, world: Instance = instance) {
  const paid = new Map<string, Result['paid'][number]>();
  const multipliers: Span[] = [];
  return stages.map(([window, multiplier]) => {
    const r = settle({ ...input, window, multiplier, multipliers: [...multipliers], paid: [...paid.values()], acts: input.acts.filter((a) => a.at < window.to), reactions: input.reactions.filter((x) => x.at < window.to) }, world);
    for (const p of r.paid) paid.set(`${p.player} ${p.act}`, p);
    if (multiplier !== 1) multipliers.push({ from: window.from, to: window.to, multiplier });
    return r;
  });
}

/* ---- nothing is rounded before the one multiplication ----
   Three voters each put a third of a vote of 1 on a quadrant, so each amount is a third: rounded to a millionth first, the three are
   0.999999, which at 4.5 is 4.4999955 and pays 4, where the whole of 1 pays 4.5, which is 5. */
const one = tuned({ vote: 1 });
const thirds = (act: string) => ['x', 'y', 'z'].flatMap((who) => ['fire', 'zzz', 'tea'].map((kind, i) => by(who, act, W1.from + (i + 2) * H, kind)));
const Z = post('q', 'z2', 21 * H);
const at45 = (cls: string, acts: InputAct[], reactions: InputReaction[], world = one, character: Partial<InputCharacter> = {}) =>
  settle({ window: W1, characters: cast(cls, character), acts, reactions, multiplier: 4.5 } as SettlementInput, world);
const on = (card: string, over: Partial<InputAct> = {}) => post('k', 's2', W1.from, { kind: 'card', card, target: 'p', ends: W3.to, ...over });
/* Three voters who are not the post's author, on a post of another's. */
const onQ = (act: string) => ['x', 'y', 'w'].flatMap((who) => ['fire', 'zzz', 'tea'].map((kind, i) => by(who, act, W1.from + (i + 2) * H, kind)));

test('a skim of three thirds at 4.5 pays 5: no amount is rounded before the multiplication', () => {
  const r = at45('mute', [Z, on('skim', { target: 'q', quadrant: 'excitedPositive' })], onQ('q'));
  assert.deepEqual(amounts(r, 's2'), { 'card.skim': 5 });
});

test('a ride of three thirds on each quadrant at 4.5 pays 14', () => {
  const caught = post('c', 'm', W1.from + H, { kind: 'card', card: 'plain', target: 'q' });
  const r = at45('mute', [Z, caught, on('ride', { target: 'q' })], onQ('c'));
  /* Nine thirds of a vote of 1 are 3, and at 4.5 that is 13.5, which is 14. Each rounded first, the nine are 2.999997, which pays 13. */
  assert.deepEqual(amounts(r, 's2'), { 'card.ride': 14 });
});

test('a flat earn of three thirds at 4.5 pays 5', () => {
  assert.equal(amounts(at45('mute', [P, on('flat')], thirds('p')))['card.boost'], 5);
});

test('a boost of three thirds at 4.5 pays 5', () => {
  assert.equal(amounts(at45('fan', [P, on('boost')], thirds('p')))['card.boost'], 5);
});

test('a reveal perk of three thirds at 4.5 pays 5', () => {
  const r = at45('fan', [P], thirds('p'), tuned({ vote: 1, revealPerk: 1 }), { reveals: [0] });
  assert.equal(amounts(r)['reveal.perk'], 5);
});

test('a cushion of three thirds at 4.5 gives back 5', () => {
  assert.deepEqual(amounts(at45('fan', [P, on('cushion')], thirds('p'))), { 'fan.love': 5, 'fan.groan': -5, 'card.cushion': 5 });
});

test('the crowd floor of three thirds at 4.5 pays 14 on three quadrants', () => {
  const r = at45('mute', [P], thirds('p'), tuned({ vote: 1, crowdFloor: 1 }));
  assert.deepEqual(amounts(r), { 'crowd.floor': 14 });
});

test('a class is told the window\'s multiplier only where it is not 1', () => {
  const seen: unknown[] = [];
  const spy: ClassRules = { key: 'spy', name: 'Spy', earn: (i) => { seen.push('multiplier' in i ? i.multiplier : 'absent'); return []; } };
  const input = { window: W1, characters: cast('spy'), acts: [P], reactions: [by('x', 'p', W1.from + H)] };
  const world = { ...instance, classes: [...instance.classes, spy] } as Instance;
  for (const multiplier of [undefined, 1, 3]) settle({ ...input, ...(multiplier === undefined ? {} : { multiplier }) }, world);
  assert.deepEqual(seen, ['absent', 'absent', 3]);
});

/* ---- which multiplier a vote moves at ---- */

test('a vote with a paid row and no span moves at 1 while the window is at 3, and a new vote beside it is paid at 3', () => {
  const [, second] = chain([[W1, 1], [W2, 3]], { characters: cast('fan'), acts: [P, post('r', 'm', 21 * H)], reactions: [by('x', 'p', W1.from + H), by('x', 'p', W2.from + H, 'zzz'), by('y', 'r', W2.from + H)] });
  assert.deepEqual(second!.details.map((d) => [d.act, d.reason, d.amount]).sort(), [['p', 'fan.groan', -5], ['p', 'fan.love', -5], ['r', 'fan.love', 30]]);
});

test('a vote first reacted in an old span but never paid is paid at the window\'s multiplier', () => {
  const r = settle({ window: W2, characters: cast('fan'), acts: [P], reactions: [by('x', 'p', W1.from + H), by('x', 'p', W2.from + H, 'heart')], paid: [], multiplier: 3, multipliers: [{ from: W1.from, to: W1.to, multiplier: 2 }] } as SettlementInput, instance);
  assert.deepEqual(amounts(r), { 'fan.love': 30 });
});

test('a skim on a caster that changed hands, and the post\'s author, each move a vote at the multiplier that reading was paid at', () => {
  /* x held the skimming mask between w and s, and what x left then is no vote its card was paid. So x's vote is first counted for the
     card in the second window, and for the post's author in the first. */
  const k = mask('k', 's', 'mute', { before: [{ player: 'w', until: W1.from + 2 * H }, { player: 'x', until: W2.from }] });
  const skim = post('sk', 'k', W1.from, { kind: 'card', card: 'halfskim', target: 'p', quadrant: 'excitedPositive', ends: W4.to });
  const rs = chain([[W1, 2], [W2, 3], [W3, 0.5]], { characters: [...cast('fan'), k], acts: [P, skim], reactions: [by('x', 'p', W1.from + 3 * H), by('x', 'p', W2.from + H, 'heart'), by('x', 'p', W3.from + H, 'zzz')] });
  assert.deepEqual(rs.map((r) => amounts(r, 'k')), [{}, { 'card.skim': 15 }, { 'card.skim': -8 }]);
  assert.deepEqual(rs.map((r) => amounts(r, 'm')), [{ 'fan.love': 20 }, {}, { 'fan.love': -7, 'fan.groan': -7 }]);
});

test('an author back from the Pound twice moves a vote at the first multiplier it was counted at, and a card at its own', () => {
  const m = { away: [{ from: W1.from, to: W2.from }, { from: W3.from, to: W3.from + 2 * H }] };
  const skim = post('sk', 's2', W1.from, { kind: 'card', card: 'halfskim', target: 'p', quadrant: 'excitedPositive', ends: W4.to });
  const reactions = [by('x', 'p', W1.from + H), by('x', 'p', W2.from + H, 'heart'), by('x', 'p', W3.from + H, 'tea'), by('x', 'p', W4.from + H, 'zzz')];
  const rs = chain([[W1, 2], [W2, 3], [W3, 5], [W4, 0.5]], { characters: cast('fan', m), acts: [P, skim], reactions });
  /* The author: paid at 3 in the second window; the third window's reaction landed in the Pound; in the fourth, half the hype moves to
     groan at 3. The card: paid at 2 in the first window, a third of it taken back in the third and a sixth more in the fourth, at 2. */
  assert.deepEqual(rs.map((r) => amounts(r, 'm')), [{}, { 'fan.love': 30 }, {}, { 'fan.love': -15, 'fan.groan': -15 }]);
  assert.deepEqual(rs.map((r) => amounts(r, 's2')), [{ 'card.skim': 10 }, {}, { 'card.skim': -3 }, { 'card.skim': -2 }]);
});

test('a card whose first counted reaction no window settled moves the vote at the multiplier of the window that first paid the card', () => {
  /* w played the skim and x then held its mask through the first window, so what x left then is no vote its card was paid. x's next reaction fell in a day no
     window settled, and the third day's window is the first to pay the card, at 3. */
  const k = mask('k', 's', 'mute', { before: [{ player: 'w', until: W1.from + 2 * H }, { player: 'x', until: W2.from }] });
  const skim = post('sk', 'k', W1.from, { kind: 'card', card: 'halfskim', target: 'p', quadrant: 'excitedPositive', ends: W4.to });
  const rs = chain([[W1, 2], [W3, 3], [W4, 0.5]], { characters: [...cast('mute'), k], acts: [P, skim], unsettled: [{ from: null, to: W1.from }, { from: W2.from, to: W2.to }],
    reactions: [by('x', 'p', W1.from + 3 * H), by('x', 'p', W2.from + H, 'heart'), by('x', 'p', W3.from + H), by('x', 'p', W4.from + H, 'zzz')] });
  assert.deepEqual(rs.map((r) => amounts(r, 'k')), [{}, { 'card.skim': 15 }, { 'card.skim': -5 }]);
});

/** A repeatable sequence of numbers in [0, 1). */
function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const KINDS = ['fire', 'tomato', 'tea', 'zzz'];
const MULTIPLIERS = [0.3, 0.5, 1, 1.5, 1.85, 2, 3, 4.5, 6];

test('over chains at random multipliers, each vote sums to its final share at its first multiplier, within each window\'s rounding', () => {
  const world = tuned({ vote: 997 });
  for (let seed = 1; seed <= 150; seed++) {
    const next = rng(seed);
    const pick = <T>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)]!;
    const stages = [W1, W2, W3, W4].map((w) => [w, pick(MULTIPLIERS)] as const);
    /* One voter and one post for each author, so an author's entries are one vote's. */
    const voters = ['x', 'y', 'z', 'w'];
    const characters = [...voters.map((v) => mask(`of-${v}`, `author-${v}`, 'each')), ...voters.map((v) => mask(`${v}2`, v))];
    const acts = voters.map((v) => post(`p-${v}`, `of-${v}`, 20 * H));
    const reactions: InputReaction[] = [];
    for (const v of voters) {
      const left = [...KINDS];
      for (const [w] of stages) if (left.length > 1 && next() < 0.6) reactions.push(by(v, `p-${v}`, w.from + H, ...left.splice(Math.floor(next() * left.length), 1)));
    }
    const rs = chain(stages, { characters, acts, reactions }, world);
    for (const v of voters) {
      const mine = reactions.filter((r) => r.player === v);
      if (!mine.length) continue;
      const first = stages.find(([w]) => mine[0]!.at >= w.from && mine[0]!.at < w.to)![1];
      for (const kind of KINDS) {
        const q = world.reactions.find((r) => r.key === kind)!.quadrant as Quadrant;
        const total = rs.flatMap((r) => r.entries).filter((e) => e.character === `of-${v}` && e.reason === `each.${q}`).reduce((t, e) => t + e.amount, 0);
        const want = (mine.filter((r) => r.kind === kind).length / mine.length) * 997 * first;
        assert.ok(Math.abs(total - want) <= 0.5 * stages.length, `seed ${seed}, ${v} ${q}: ${total} against ${want}`);
      }
    }
  }
});

test('the rows\' order changes nothing at any multiplier', () => {
  const next = rng(5);
  const shuffled = <T>(xs: readonly T[]) => xs.map((x) => [next(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  const voters = ['x', 'y', 'z', 's', 'w'];
  const acts = [P, post('r', 'm', 21 * H)];
  const early = voters.flatMap((v) => [by(v, 'p', W1.from + H), by(v, 'r', W2.from + H, 'tea')]);
  const later = voters.flatMap((v) => [by(v, 'p', W3.from + H, 'zzz'), by(v, 'r', W3.from + H, 'fire')]);
  const base: SettlementInput = { window: W3, characters: cast('each'), acts, reactions: [...early, ...later], multiplier: 1.85, multipliers: [{ from: W1.from, to: W1.to, multiplier: 3 }, { from: W2.from, to: W2.to, multiplier: 0.5 }],
    paid: chain([[W1, 3], [W2, 0.5]], { characters: cast('each'), acts, reactions: early })[1]!.paid };
  const want = settle(base, instance);
  assert.notDeepEqual(want.entries, settle({ ...base, multiplier: 1, multipliers: [] }, instance).entries, 'the multipliers do something here');
  for (let i = 0; i < 20; i++) {
    const r = settle({ ...base, characters: shuffled(base.characters), acts: shuffled(base.acts), reactions: shuffled(base.reactions), paid: shuffled(base.paid!) }, instance);
    assert.deepEqual(r, want);
  }
});

test('a class is handed two votes that come to the same amount at different multipliers in one order, whatever order the rows came in', () => {
  const seen: unknown[] = [];
  const spy: ClassRules = { key: 'spy', name: 'Spy', earn: (i) => { seen.push(i.standings); return []; } };
  const world = { ...instance, classes: [...instance.classes, spy] } as Instance;
  /* A whole vote first paid at 1 and half a vote first paid at 2 are both 1 in a window at 1. */
  const hype = { excitedPositive: 1, excitedNegative: 0, calmPositive: 0, boredNegative: 0 };
  const paid = [{ player: 'x', act: 'p', weight: 1, shares: hype }, { player: 'y', act: 'p', weight: 0.5, shares: hype }];
  const reactions = [by('x', 'p', W1.from + H), by('y', 'p', W2.from + H), by('z', 'p', W3.from + H)];
  for (const rows of [paid, [...paid].reverse()]) settle({ window: W3, characters: cast('spy'), acts: [P], reactions, paid: rows, multipliers: [{ from: W2.from, to: W2.to, multiplier: 2 }] }, world);
  assert.deepEqual((seen[0] as { before: unknown }[])[0]!.before, [{ ...hype }, { ...hype, ratio: 2 }]);
  assert.deepEqual(seen[1], seen[0]);
});

test('a multiplier that is no number above 0 is refused', () => {
  const input = { window: W2, characters: cast('fan'), acts: [P], reactions: [by('x', 'p', W2.from + H)] };
  for (const bad of [0, -1, NaN, Infinity]) {
    assert.throws(() => settle({ ...input, multiplier: bad }, instance), /^Error: settle: .*multiplier/, `multiplier ${bad}`);
    assert.throws(() => settle({ ...input, multipliers: [{ from: W1.from, to: W1.to, multiplier: bad }] }, instance), /^Error: settle: .*multiplier/, `span at ${bad}`);
  }
  /* The database sends null where it has none. */
  assert.deepEqual(settle({ ...input, multiplier: null, multipliers: null } as unknown as SettlementInput, instance), settle(input, instance));
});

/* ---- the masks: what the estimate shows reads each reaction by its own time, never by who left it before ---- */

test('the estimate and the shares are the same whether the open window\'s reaction is by an earlier reactor or a new one', () => {
  const world = (who: string): SettlementInput => ({ window: W2, characters: cast('fan'), acts: [P], multiplier: 0.5, multipliers: [{ from: W1.from, to: W1.to, multiplier: 3 }],
    reactions: [by('x', 'p', W1.from + H), by(who, 'p', W2.from + H, 'zzz')] });
  const [again, fresh] = [world('x'), world('y')];
  const estimate = estimateForOwner(again, instance, 'a');
  assert.deepEqual(estimate.lines.map((l) => [l.reason, l.amount]), [['fan.groan', -5]]);
  assert.deepEqual(estimate, estimateForOwner(fresh, instance, 'a'));
  const entries = settle(fresh, instance).entries;
  assert.deepEqual(shareEntries(again, instance, entries), shareEntries(fresh, instance, entries));
});

/* ---- a busy post ---- */

test('a post 20,000 players move their votes on, over 60,000 earlier multipliers, settles in the time the plain one takes', () => {
  const players = 20_000, spans = 60_000;
  const characters = [mask('author', 'pa', 'each'), ...Array.from({ length: players }, (_, i) => mask(`c${i}`, `p${i}`))];
  const multipliers = Array.from({ length: spans }, (_, i) => ({ from: i * H, to: (i + 1) * H, multiplier: 2 }));
  const from = spans * H;
  const reactions: InputReaction[] = Array.from({ length: players }, (_, i) => [
    { act: 'hot', player: `p${i}`, character: `c${i}`, kind: 'fire', at: i * (spans / players) * H + 1 },
    { act: 'hot', player: `p${i}`, character: `c${i}`, kind: 'zzz', at: from + i },
  ]).flat();
  const paid = Array.from({ length: players }, (_, i) => ({ player: `p${i}`, act: 'hot', weight: 1, shares: { excitedPositive: 1, excitedNegative: 0, calmPositive: 0, boredNegative: 0 } }));
  const input: SettlementInput = { window: { id: 'hot', from, to: from + players + 1 }, characters, acts: [post('hot', 'author', 0)], reactions, paid };
  const timed = (i: SettlementInput) => { const start = performance.now(); const r = settle(i, instance); return { r, ms: performance.now() - start }; };
  const plain = timed(input);
  const counted = timed({ ...input, multiplier: 0.5, multipliers });
  console.log(`  moved ${players} votes in ${Math.round(counted.ms)} ms over ${spans} multipliers, ${Math.round(plain.ms)} ms with none`);
  assert.deepEqual(amounts(counted.r), { 'each.excitedPositive': 2 * amounts(plain.r)['each.excitedPositive']!, 'each.boredNegative': 2 * amounts(plain.r)['each.boredNegative']! });
  assert.ok(counted.ms < 3 * plain.ms + 1_000, `took ${Math.round(counted.ms)} ms against ${Math.round(plain.ms)} ms`);
});
