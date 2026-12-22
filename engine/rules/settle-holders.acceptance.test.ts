/**
 * Acceptance tests for Task 5 of The Pound: the settlement with earlier holders (`before`) and time in the Pound
 * (`away`). Written from the Spec before the code.
 *
 * "fan" pays 10 for each excited-positive vote and charges 10 for each bored-negative one; "scribe" pays 7 a post; "echo" pays 1 for each vote a character gave
 * or held. Mask `m` is made with the class a case needs, A made its post `p` in an earlier window, and `z` is another
 * player's post. The window is a day.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateForOwner, settle } from './settle.ts';
import type { ClassRules, Earning, InputAct, InputCharacter, InputReaction, Instance, SettlementInput } from './types.ts';
import { systemSettings, testCosmeticsContent, testGroups, testSystem } from './test-system.ts';

const fan: ClassRules = {
  key: 'fan',
  name: 'Fan',
  earn: (input, settings) => input.received.flatMap((r): Earning[] => {
    const line = { votes: r.votes, act: r.act, quadrant: r.quadrant, at: r.at, kind: r.kind };
    if (r.quadrant === 'excitedPositive') return [{ reason: 'fan.love', amount: settings.vote * r.votes, ...line }];
    if (r.quadrant === 'boredNegative') return [{ reason: 'fan.groan', amount: -settings.vote * r.votes, ...line }];
    return [];
  }),
};
const scribe: ClassRules = { key: 'scribe', name: 'Scribe', earn: (input) => input.posts.map((p) => ({ reason: 'scribe.post', amount: 7, act: p.act })) };
const echo: ClassRules = {
  key: 'echo',
  name: 'Echo',
  earn: (input) => [
    ...input.given.map((g) => ({ reason: 'echo.gave', amount: 1, act: g.act })),
    ...input.held.map((h) => ({ reason: 'echo.held', amount: 1, act: h.act })),
  ],
};
const card = { alignment: 'sweet' as const, rarity: 'common' as const, playPrice: () => 0, canApply: () => ({ ok: true as const, value: undefined }), validateConfig: (c: unknown) => ({ ok: true as const, value: c }) };

const instance = {
  key: 'test-world',
  name: 'Test World',
  system: testSystem,
  withdrawn: [],
  classes: [fan, scribe, echo],
  cards: [
    { key: 'skim', name: 'Skim', ...card, skim: { share: 0.5 } },
    { key: 'ride', name: 'Ride', ...card, gimmick: { kind: 'ride', share: 0.5 } },
    { key: 'trap', name: 'Trap', ...card, play: 'set', trap: { trigger: 'cast', outcome: { kind: 'ride', share: 0.5, every: true } } },
    { key: 'plain', name: 'Plain', ...card },
  ],
  reactions: [
    { key: 'fire', emoji: '🔥', quadrant: 'excitedPositive' },
    { key: 'heart', emoji: '❤️', quadrant: 'excitedPositive' },
    { key: 'zzz', emoji: '💤', quadrant: 'boredNegative' },
    { key: 'tea', emoji: '☕', quadrant: 'calmPositive' },
  ],
  settings: {
    walletCap: 600, vote: 10, halving: 0.5, revealPerk: 0, debateDays: 3, reactionCap: 3, postEffects: 8, crowdPayEach: 2, crowdFloor: 2, crowdPayMost: 10, charactersPerPlayer: 6, settlementCron: '17 8 * * *', viewCountCron: '41 * * * *', invitesPerPlayer: 3, inviteLifetime: { unit: 'day', count: 7 }, editGrace: { unit: 'minute', count: 2 }, presenceWindow: { unit: 'minute', count: 5 }, presenceNames: 15, presencePollSeconds: 30, setLasts: { unit: 'day', count: 7 }, reachRarity: { character: 'uncommon', thread: 'rare', board: 'legendary' }, reachLasts: { character: { unit: 'day', count: 7 }, thread: { unit: 'day', count: 1 }, board: { unit: 'day', count: 1 } }, jobGraceMinutes: {}, hints: { least: 10, share: 0.6, split: 0.3, window: { unit: 'minute', count: 360 } }, toastDefaults: ['quote'],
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

const H = 3_600_000;
const FROM = 100 * H;
const TO = 124 * H;
const NOON = 112 * H;
const EARLIER = 20 * H;

/** A character as this task's input has it, whether or not the type says so yet. */
type Held = InputCharacter & {
  readonly before?: readonly { readonly player: string; readonly until: number }[];
  readonly away?: readonly { readonly from: number; readonly to: number | null }[];
};

const mask = (player: string, over: Partial<Held> = {}, cls = 'fan'): Held => ({ id: 'm', player, classes: [{ class: cls, from: 0 }], ...over });
/** `m` as given, and one character for each of the other hands that touch it. */
const cast = (m: Held): Held[] => [m, ...['a', 'b', 'c', 'x', 'y', 'z'].map((p): Held => ({ id: `${p}2`, player: p, classes: [{ class: 'scribe', from: 0 }] }))];
const post = (id: string, character: string, at: number, over: Partial<InputAct> = {}): InputAct => ({ id, character, kind: 'post', at, thread: 't1', ...over });
/** A reaction by a player's other character. */
const by = (player: string, act: string, at: number, kind = 'fire'): InputReaction => ({ act, player, character: `${player}2`, kind, at });
/** A reaction left through the mask by the player given. */
const through = (player: string, act: string, at: number): InputReaction => ({ act, player, character: 'm', kind: 'fire', at });

const P = post('p', 'm', EARLIER);
const Z = post('z', 'z2', EARLIER + H);

function input(m: Held, reactions: InputReaction[], acts: InputAct[] = [P, Z], over: Partial<SettlementInput> = {}): SettlementInput {
  return { window: { id: 'w1', from: FROM, to: TO }, characters: cast(m), acts, reactions, ...over };
}
type Result = ReturnType<typeof settle>;
const ofMask = (r: Result) => r.entries.filter((e) => e.character === 'm').map(({ player, reason, amount }) => ({ player, reason, amount }));
const crowdActs = (r: Result, player: string): string[] => [...(r.crowd.find((c) => c.player === player)?.acts ?? [])].sort();
const love = (player: string, amount = 10) => [{ player, reason: 'fan.love', amount }];

/** `m` was A's until noon and is B's from it, and was in the Pound from before the window to noon. */
const ADOPTED = mask('b', { before: [{ player: 'a', until: NOON }], away: [{ from: FROM - H, to: NOON }] });
/** A's until before the window, B's since. */
const MOVED = mask('b', { before: [{ player: 'a', until: FROM - H }] });
/** Still A's, and waiting since before the window. */
const WAITING = mask('a', { away: [{ from: FROM - H, to: null }] });

test('with no before and no away, a window settles as it does today [holds]', () => {
  const r = settle(input(mask('a'), [by('x', 'p', FROM + H), by('a', 'p', FROM + 2 * H)]), instance);
  assert.deepEqual(ofMask(r), love('a'));
  assert.deepEqual(crowdActs(r, 'x'), ['p']);
  assert.deepEqual(crowdActs(r, 'a'), []);
});

test('what a mask earns goes to its holder at the window\'s end, on posts an earlier holder made', () => {
  assert.deepEqual(ofMask(settle(input(MOVED, [by('x', 'p', FROM + H)]), instance)), love('b'));
  assert.deepEqual(ofMask(settle(input(MOVED, [by('a', 'p', FROM + H)]), instance)), [], 'the maker\'s own reaction pays nothing');
  assert.deepEqual(ofMask(settle(input(MOVED, [by('b', 'p', FROM + H)]), instance)), [], 'the holder\'s own reaction pays nothing');
});

test('whoever held the mask when the Act was made gets nothing from reacting to it, mask or crowd', () => {
  const r = settle(input(MOVED, [by('a', 'p', FROM + H), by('a', 'z', FROM + H), by('x', 'p', FROM + 2 * H)]), instance);
  assert.deepEqual(ofMask(r), love('b'));
  assert.deepEqual(crowdActs(r, 'a'), ['z']);
});

test('the earlier holder may react to what the new holder posts', () => {
  const q = post('q', 'm', FROM + 2 * H);
  const r = settle(input(MOVED, [by('a', 'q', FROM + 3 * H), by('a', 'p', FROM + 3 * H)], [P, Z, q]), instance);
  assert.deepEqual(ofMask(r), love('b'), 'q alone pays');
  assert.deepEqual(crowdActs(r, 'a'), ['q']);
});

test('the coming holder\'s reaction from before they held the mask still counts, and one while they hold it does not', () => {
  const later = mask('b', { before: [{ player: 'a', until: NOON }] });
  const early = settle(input(later, [by('b', 'p', NOON - H)]), instance);
  assert.deepEqual(ofMask(early), love('b'));
  assert.deepEqual(crowdActs(early, 'b'), ['p']);
  for (const at of [NOON, NOON + H]) {
    const late = settle(input(later, [by('b', 'p', at)]), instance);
    assert.deepEqual(ofMask(late), [], 'held at the reaction\'s time');
    assert.deepEqual(crowdActs(late, 'b'), []);
  }
});

test('a holder between two others reacts to nothing of the mask\'s while holding it', () => {
  const m = mask('c', { before: [{ player: 'a', until: FROM + 6 * H }, { player: 'b', until: FROM + 18 * H }] });
  const theirs = post('q', 'm', FROM + 7 * H);
  const held = settle(input(m, [by('b', 'p', FROM + 8 * H)]), instance);
  assert.deepEqual(ofMask(held), [], 'an older post, reacted to while held');
  assert.deepEqual(crowdActs(held, 'b'), []);
  const after = settle(input(m, [by('b', 'q', FROM + 19 * H)], [P, Z, theirs]), instance);
  assert.deepEqual(ofMask(after), [], 'their own post, reacted to after losing the mask');
  assert.deepEqual(crowdActs(after, 'b'), []);
});

test('a reaction through the mask must be left by whoever held it then', () => {
  const later = mask('b', { before: [{ player: 'a', until: NOON }] });
  const run = (player: string, at: number) => settle(input(later, [through(player, 'z', at)]), instance);
  assert.doesNotThrow(() => run('a', NOON - 1), 'the earlier holder, in their time');
  assert.doesNotThrow(() => run('b', NOON), 'the new holder, from the instant of the move');
  assert.throws(() => run('b', NOON - 1), 'the new holder, too soon');
  assert.throws(() => run('a', NOON), 'the earlier holder, too late');
});

test('votes an earlier holder left through the mask give its class nothing, given or held', () => {
  const m = mask('b', { before: [{ player: 'a', until: NOON }] }, 'echo');
  const other = post('y', 'x2', EARLIER + 2 * H);
  const acts = [P, Z, other];
  /* A's vote on z is from this window and A's on y from an earlier one; others arrive on both, so a held vote is due. */
  const theirs = [through('a', 'z', FROM + H), through('a', 'y', FROM - 2 * H), by('y', 'z', FROM + 2 * H), by('y', 'y', FROM + 2 * H)];
  assert.deepEqual(ofMask(settle(input(m, theirs, acts), instance)), []);
  const own = [through('b', 'z', NOON + H), by('y', 'z', NOON + 2 * H)];
  assert.deepEqual(ofMask(settle(input(m, own, acts), instance)), [{ player: 'b', reason: 'echo.gave', amount: 1 }, { player: 'b', reason: 'echo.held', amount: 1 }], 'the holder\'s own votes still give');
});

test('a player who held the mask, lost it and holds it again gives through it from their first stretch too', () => {
  const m = mask('a', { before: [{ player: 'a', until: FROM + 6 * H }, { player: 'b', until: NOON }] }, 'echo');
  const other = post('y', 'x2', EARLIER + 2 * H);
  /* A's vote on z is from A's first stretch and B's on y from the stretch between; another player arrives on both. */
  const reactions = [through('a', 'z', FROM + H), through('b', 'y', FROM + 8 * H), by('y', 'z', FROM + 2 * H), by('y', 'y', FROM + 9 * H)];
  assert.deepEqual(ofMask(settle(input(m, reactions, [P, Z, other]), instance)), [{ player: 'a', reason: 'echo.gave', amount: 1 }, { player: 'a', reason: 'echo.held', amount: 1 }]);
});

test('a waiting mask is paid nothing for a reaction, which still pays the reactor\'s crowd', () => {
  const r = settle(input(WAITING, [by('x', 'p', FROM + H), by('y', 'p', FROM + 2 * H, 'tea')]), instance);
  assert.deepEqual(ofMask(r), []);
  assert.deepEqual(crowdActs(r, 'x'), ['p']);
  assert.deepEqual(crowdActs(r, 'y'), ['p']);
});

test('time in the Pound is not scored: a post from before it pays, a reaction inside it does not', () => {
  const made = post('q', 'm', FROM + H);
  const scored = settle(input(mask('a', { away: [{ from: NOON, to: null }] }, 'scribe'), [], [P, Z, made]), instance);
  assert.deepEqual(ofMask(scored), [{ player: 'a', reason: 'scribe.post', amount: 7 }]);

  const m = mask('a', { away: [{ from: NOON, to: NOON + 2 * H }] });
  const amount = (at: number) => ofMask(settle(input(m, [by('x', 'p', at)]), instance));
  assert.deepEqual(amount(NOON - 1), love('a'), 'just before it went');
  assert.deepEqual(amount(NOON), [], 'the instant it went');
  assert.deepEqual(amount(NOON + 2 * H - 1), [], 'just before it came back');
  assert.deepEqual(amount(NOON + 2 * H), love('a'), 'the instant it came back');
});

test('each stay in the Pound counts', () => {
  const m = mask('a', { away: [{ from: FROM + H, to: FROM + 3 * H }, { from: FROM + 5 * H, to: null }] });
  const paid = (at: number) => ofMask(settle(input(m, [by('x', 'p', at)]), instance));
  assert.deepEqual(paid(FROM + 2 * H), []);
  assert.deepEqual(paid(FROM + 4 * H), love('a'));
  assert.deepEqual(paid(FROM + 6 * H), []);
});

test('an adopted mask pays its new holder for what lands after it came out, and nothing for what landed inside', () => {
  const paid = (...reactions: InputReaction[]) => ofMask(settle(input(ADOPTED, reactions), instance));
  assert.deepEqual(paid(by('x', 'p', NOON - H)), []);
  assert.deepEqual(paid(by('x', 'p', NOON + H)), love('b'));
  assert.deepEqual(paid(by('x', 'p', NOON - H), by('x', 'p', NOON + H, 'heart')), love('b'));
});

test('a reaction left on a waiting mask pays it nothing in a later window either, and a moved vote takes nothing back', () => {
  const m = mask('a', { away: [{ from: FROM - H, to: TO }] });
  const landed = by('x', 'p', FROM + H);
  const first = settle(input(m, [landed]), instance);
  assert.deepEqual(ofMask(first), [], 'the window it landed in');
  const next = (reactions: InputReaction[]) => settle(input(m, reactions, [P, Z], { window: { id: 'w2', from: TO, to: TO + 24 * H }, paid: first.paid }), instance);
  assert.deepEqual(ofMask(next([landed, by('y', 'p', TO + H)])), love('a'), 'only the new player\'s vote');
  /* The love left while the mask waited is as if it had never been left: the vote is all boredom, and the love never paid is not taken back. */
  assert.deepEqual(ofMask(next([landed, by('x', 'p', TO + H, 'zzz')])), [{ player: 'a', reason: 'fan.groan', amount: -10 }]);
});

test('another player\'s card pays no share to a mask that is away when the vote lands', () => {
  const waiting = mask('a', { away: [{ from: NOON, to: null }] }, 'scribe');
  const ends = TO + 24 * H;
  /* The mask's skim on z's post, its ride on z2's post, and its trap on another, sprung by x's card. Each pays it half of a vote. */
  const w = post('w', 'z2', EARLIER + 2 * H);
  const acts = [
    Z, w,
    post('skimmed', 'm', FROM + H, { kind: 'card', card: 'skim', target: 'z', quadrant: 'excitedPositive', ends }),
    post('rides', 'm', FROM + H, { kind: 'card', card: 'ride', target: 'w', ends }),
    post('onW', 'x2', FROM + 2 * H, { kind: 'card', card: 'plain', target: 'w' }),
    post('onZ', 'y2', FROM + 2 * H, { kind: 'card', card: 'plain', target: 'z' }),
    post('sprung', 'm', FROM + 2 * H, { kind: 'spring', card: 'trap', target: 'z', by: 'onZ' }),
  ];
  const share = (r: Result, player: string, reason: string) => r.entries.filter((e) => e.player === player && e.reason === reason).reduce((sum, e) => sum + e.amount, 0);
  const run = (at: number) => settle(input(waiting, [by('c', 'z', at), by('c', 'onW', at), by('c', 'onZ', at)], acts), instance);
  const before = run(NOON - H);
  assert.equal(share(before, 'a', 'card.skim'), 5, 'before it went, the skim pays');
  assert.equal(share(before, 'a', 'card.ride'), 10, 'and both rides');
  assert.deepEqual(run(NOON + H).entries.filter((e) => e.reason === 'card.skim' || e.reason === 'card.ride'), [], 'away: nobody is paid');
});

test('the live estimate names only the holder\'s masks and leaves out the same reactions', () => {
  const reactions = [by('a', 'p', NOON + H), by('x', 'p', NOON - H), by('y', 'p', NOON + 2 * H)];
  const of = (player: string) => estimateForOwner(input(ADOPTED, reactions), instance, player);
  assert.deepEqual(of('b').entries.filter((e) => e.character === 'm').map((e) => ({ reason: e.reason, amount: e.amount })), [{ reason: 'fan.love', amount: 10 }], 'y\'s vote alone');
  assert.deepEqual(of('a').entries.filter((e) => e.character === 'm'), []);
  assert.deepEqual(of('a').lines.filter((l) => l.character === 'm'), []);
  assert.deepEqual(of('a').crowd, null, 'the maker\'s own reaction is no crowd pay');
});
