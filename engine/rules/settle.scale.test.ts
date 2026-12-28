/**
 * The settlement at a busy instance's scale ("Weigh a design at the scale of a busy
 * instance"): one window with many players, characters, Acts and reactions, timed. The bound
 * is loose on purpose, many times the measured time, so it fails on a cost that grows with
 * the product of two lists (each card scanning every vote, each spin every Act), not on a
 * slow machine. It asserts a wall-clock bound, so test:engine runs alone in the build
 * (tools/build.mjs, SERIAL).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settle, shareEntries } from './settle.ts';
import type { ClassRules, Instance, InputAct, InputReaction, SettlementInput } from './types.ts';
import { systemSettings, testCosmeticsContent, testSystem, testGroups } from './test-system.ts';

const counting: ClassRules = {
  key: 'counting',
  name: 'Counting',
  earn: (i) => [
    ...i.received.map((r) => ({ reason: 'busy.received', amount: r.votes, act: r.act, quadrant: r.quadrant })),
    ...i.held.map((g) => ({ reason: 'busy.held', amount: g.rank <= 3 ? 1 : 0, act: g.act })),
    ...i.cardsPlayed.map((c) => ({ reason: 'busy.card', amount: c.votes - c.targetVotes, act: c.act })),
    ...i.threadsSpun.map((t) => ({ reason: 'busy.spun', amount: t.repliersNow - t.repliersBefore, act: t.act })),
    ...i.standings.map((s) => ({ reason: 'busy.standing', amount: s.before.length + s.now.length, act: s.act })),
    ...i.debates.map((d) => ({ reason: 'busy.debate', amount: d.posts.length + d.standing.now.length, act: d.act })),
    ...i.cardsPlayed.map((c) => ({ reason: 'busy.drawn', amount: c.drawnAfter?.now.length ?? 0, act: c.act })),
  ],
};
const kinds = ['fire', 'tomato', 'tea', 'zzz'] as const;
const instance: Instance = {
  key: 'busy', name: 'Busy', system: testSystem, classes: [counting], withdrawn: [], ranks: [{ name: 'Rookie', from: 0 }], groups: testGroups, pipStyles: [{ key: 'default', name: 'Default', full: '●', empty: '○' }], boards: [{ slug: 'b', name: 'B', description: '' }],
  copy: { rosterThreadTitle: 'S{season} Promos' },
  packs: [], machine: [], ...testCosmeticsContent,
  cards: [{ key: 'splat', name: 'Splat', alignment: 'salty', rarity: 'common', playPrice: () => 0, canApply: () => ({ ok: true, value: undefined }), validateConfig: (c) => ({ ok: true, value: c }) }],
  reactions: [
    { key: 'fire', emoji: '🔥', quadrant: 'excitedPositive' }, { key: 'tomato', emoji: '🍅', quadrant: 'excitedNegative' },
    { key: 'tea', emoji: '☕', quadrant: 'calmPositive' }, { key: 'zzz', emoji: '💤', quadrant: 'boredNegative' },
  ],
  settings: {
    walletCap: 600, vote: 10, halving: 0.5, revealPerk: 0.2, debateDays: 3, reactionCap: 3, postEffects: 8, crowdPayEach: 2, crowdFloor: 2, crowdPayMost: 10, charactersPerPlayer: 6, settlementCron: '17 8 * * *', viewCountCron: '41 * * * *', invitesPerPlayer: 3, inviteLifetime: { unit: 'day', count: 7 }, editGrace: { unit: 'minute', count: 2 }, presenceWindow: { unit: 'minute', count: 5 }, presenceNames: 15, presencePollSeconds: 30, setLasts: { unit: 'day', count: 7 }, reachRarity: { character: 'uncommon', thread: 'rare', board: 'legendary' }, reachLasts: { character: { unit: 'day', count: 7 }, thread: { unit: 'day', count: 1 }, board: { unit: 'day', count: 1 } },  jobGraceMinutes: {}, hints: { least: 10, share: 0.6, split: 0.3, window: { unit: 'minute', count: 360 } }, toastDefaults: ['quote'],
    settlementLength: { unit: 'day', count: 1 }, seasonLength: { unit: 'month', count: 3 }, turnCooldown: { unit: 'day', count: 30 }, registrationMode: 'invite', postMaxLength: 20000, pollOptionsMax: 10, pollQuestionMax: 200, pollOptionMax: 100, pollLastsMin: { unit: 'hour', count: 1 }, pollLastsMax: { unit: 'day', count: 14 }, titleMaxLength: 120, postsPerPage: 20, hotReplies: 10, searchLanguage: 'english', searchRankPool: 5000, cardSettings: {}, economy: { 'splat.price': 100 }, ...systemSettings,
  },
};

/** A deterministic pseudo-random sequence, so the window is the same every run. */
function rng(seed: number) { return () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; }; }

function busyWindow(players: number, actsCount: number, reactionsCount: number): SettlementInput {
  const next = rng(7);
  const characters = Array.from({ length: players * 6 }, (_, i) => ({ id: `c${i}`, player: `p${Math.floor(i / 6)}`, classes: [{ class: 'counting', from: 0 }] }));
  const acts: InputAct[] = [];
  for (let i = 0; i < actsCount; i++) {
    const character = `c${Math.floor(next() * characters.length)}`;
    const at = 1_000 + i;
    const roll = next();
    if (roll < 0.05 && i > 0) acts.push({ id: `a${i}`, character, kind: 'card', at, thread: `t${i % 200}`, target: `a${Math.floor(next() * i)}`, card: 'splat' });
    else if (roll < 0.08) acts.push({ id: `a${i}`, character, kind: 'spin', at, thread: `s${i}`, ...(i > 0 ? { target: `a${Math.floor(next() * i)}` } : {}) });
    else acts.push({ id: `a${i}`, character, kind: 'post', at, thread: next() < 0.3 ? `s${Math.floor(next() * i)}` : `t${i % 200}` });
  }
  const reactions: InputReaction[] = [];
  for (let i = 0; i < reactionsCount; i++) {
    const p = Math.floor(next() * players);
    reactions.push({ act: `a${Math.floor(next() * actsCount)}`, player: `p${p}`, character: `c${p * 6 + Math.floor(next() * 6)}`, kind: kinds[Math.floor(next() * 4)]!, at: 1_000 + actsCount + i });
  }
  return { window: { id: 'busy', from: 0, to: 10_000_000 }, characters, acts, reactions };
}

test('one window with 500 players, 3,000 characters, 20,000 Acts and 100,000 reactions settles in seconds', () => {
  const input = busyWindow(500, 20_000, 100_000);
  const start = performance.now();
  const r = settle(input, instance);
  const ms = performance.now() - start;
  console.log(`  settled ${input.reactions.length} reactions on ${input.acts.length} Acts into ${r.entries.length} entries in ${Math.round(ms)} ms`);
  assert.ok(r.entries.length > 1000);
  const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
  assert.equal(sum(r.standings.map((x) => x.amount)), sum(r.entries.map((e) => e.amount)), 'the standings are the entries');
  for (const e of r.entries.slice(0, 500)) {
    assert.equal(sum(r.details.filter((d) => d.character === e.character && d.reason === e.reason).map((d) => d.amount)), e.amount, 'the log adds up');
  }
  assert.ok(r.crowd.length > 100, 'crowd pay is paid to many players');
  assert.ok(r.crowd.every((c) => c.acts.length >= 1 && c.acts.length <= instance.settings.crowdPayMost && c.amount === c.acts.length * instance.settings.crowdPayEach), 'each row is its Acts, flat, under the cap');
  assert.ok(ms < 15_000, `took ${Math.round(ms)} ms`);
});

test('the same busy window\'s shares add up to every entry, and the second run fits beside the first', () => {
  const input = busyWindow(500, 20_000, 100_000);
  const start = performance.now();
  const r = settle(input, instance);
  const settled = performance.now();
  const shares = shareEntries(input, instance, r.entries);
  const ms = performance.now() - start;
  console.log(`  settled in ${Math.round(settled - start)} ms and shared ${r.entries.length} entries into ${shares.length} shares in ${Math.round(performance.now() - settled)} ms more`);
  const totals = new Map<string, number>();
  for (const s of shares) { const k = `${s.player}\u0000${s.character}\u0000${s.reason}`; totals.set(k, (totals.get(k) ?? 0) + s.amount); }
  assert.ok(shares.length > 1000);
  for (const e of r.entries) {
    const k = `${e.player}\u0000${e.character}\u0000${e.reason}`;
    if (totals.has(k)) assert.equal(totals.get(k), e.amount, `${e.character} ${e.reason}`);
  }
  console.log(`  ${totals.size} of ${r.entries.length} entries shared`);
  assert.ok(totals.size >= 0.9 * r.entries.length, `${totals.size} of ${r.entries.length} entries shared`);
  assert.ok(ms < 30_000, `took ${Math.round(ms)} ms`);
});

test('one post that 20,000 players first react to in one window settles in seconds', () => {
  // A hot post: the cost of every per-Act list (its reactors, its arrivals) must grow with the
  // post's players, never with their square.
  const players = 20_000;
  const characters = [{ id: 'author', player: 'pa', classes: [{ class: 'counting', from: 0 }] },
    ...Array.from({ length: players }, (_, i) => ({ id: `c${i}`, player: `p${i}`, classes: [{ class: 'counting', from: 0 }] }))];
  const reactions: InputReaction[] = Array.from({ length: players }, (_, i) => ({ act: 'hot', player: `p${i}`, character: `c${i}`, kind: kinds[i % 4]!, at: 2_000 + i }));
  const input: SettlementInput = { window: { id: 'hot', from: 0, to: 10_000_000 }, characters, acts: [{ id: 'hot', character: 'author', kind: 'post', at: 1_000, thread: 't' }], reactions };
  const start = performance.now();
  const r = settle(input, instance);
  const ms = performance.now() - start;
  console.log(`  settled ${players} first reactions on one post in ${Math.round(ms)} ms`);
  assert.ok(r.entries.length > 0);
  assert.ok(ms < 3_000, `took ${Math.round(ms)} ms`);
});

test('earn gimmicks on many characters cost their earnings times the gimmicks on each character, not the instance\'s', () => {
  const input = busyWindow(500, 20_000, 100_000);
  const next = rng(11);
  const quad: ClassRules = {
    key: 'counting', name: 'Counting',
    earn: (i) => i.received.map((r) => ({ reason: 'busy.received', amount: r.votes, act: r.act, quadrant: r.quadrant, at: r.at, kind: r.kind })),
  };
  const earnWorld: Instance = { ...instance, classes: [quad], cards: [...instance.cards, { ...instance.cards[0]!, key: 'boost', gimmick: { kind: 'earn', quadrants: ['excitedPositive', 'calmPositive'], by: 0.1 } }] };
  // Two earn gimmicks on each of 3,000 characters, 6,000 in all, each up for the whole window.
  const gimmicks: InputAct[] = input.characters.flatMap((c, i): InputAct[] => [0, 1].map((n) => ({
    id: `g${i}-${n}`, character: c.id, kind: 'card', at: 500 + n, thread: 'g', card: 'boost', reach: 'character', on: c.id, ends: 9_000_000 + Math.floor(next() * 100),
  })));
  const start = performance.now();
  const r = settle({ ...input, acts: [...input.acts, ...gimmicks] }, earnWorld);
  const ms = performance.now() - start;
  console.log(`  settled with ${gimmicks.length} earn gimmicks into ${r.entries.length} entries in ${Math.round(ms)} ms`);
  assert.ok(r.entries.some((e) => e.reason === 'card.boost'));
  assert.ok(ms < 15_000, `took ${Math.round(ms)} ms`);
});

test('flat earns on many characters cost the votes times the plays on each character, not the instance\'s', () => {
  const input = busyWindow(500, 20_000, 100_000);
  const next = rng(13);
  const flatWorld: Instance = { ...instance, cards: [...instance.cards, { ...instance.cards[0]!, key: 'flat', gimmick: { kind: 'earn', quadrants: ['excitedPositive', 'calmPositive'], flat: 0.5 } }] };
  // Two flat earns on each of 3,000 characters, 6,000 in all, each up for the whole window from before any reaction.
  const gimmicks: InputAct[] = input.characters.flatMap((c, i): InputAct[] => [0, 1].map((n) => ({
    id: `f${i}-${n}`, character: c.id, kind: 'card', at: 500 + n, thread: 'g', card: 'flat', reach: 'character', on: c.id, ends: 9_000_000 + Math.floor(next() * 100),
  })));
  const start = performance.now();
  const r = settle({ ...input, acts: [...input.acts, ...gimmicks] }, flatWorld);
  const ms = performance.now() - start;
  console.log(`  settled with ${gimmicks.length} flat earns into ${r.entries.length} entries in ${Math.round(ms)} ms`);
  assert.ok(r.entries.some((e) => e.reason === 'card.boost' && e.params?.flat === 0.5));
  assert.ok(ms < 15_000, `took ${Math.round(ms)} ms`);
});

/* Skim and ride (docs/plans/2026-11-11-card-notes-part-6-plan.md, Task 3): their indexes are built once, so a window's cost grows with the
   plays and votes it reads and never with their product. */
const payWorld: Instance = {
  ...instance,
  cards: [
    ...instance.cards,
    { ...instance.cards[0]!, key: 'mooch', skim: { share: 0.1 } },
    { ...instance.cards[0]!, key: 'chess', play: 'set', trap: { trigger: { on: 'cast' }, outcome: { kind: 'ride', share: 1 } }, catches: () => 'splat' },
  ],
};
const calm = 'tea';

test('a thousand ride springs, each on its own cast, settle in time that grows with the rows read', () => {
  const n = 1_000;
  const characters = [...Array.from({ length: n }, (_, i) => ({ id: `s${i}`, player: `ps${i}`, classes: [{ class: 'counting', from: 0 }] })),
    { id: 'author', player: 'pa', classes: [{ class: 'counting', from: 0 }] }, { id: 'caster', player: 'pc', classes: [{ class: 'counting', from: 0 }] },
    ...Array.from({ length: 50 }, (_, i) => ({ id: `v${i}`, player: `pv${i}`, classes: [{ class: 'counting', from: 0 }] }))];
  const acts: InputAct[] = [{ id: 'post', character: 'author', kind: 'post', at: 1_000, thread: 't' }];
  const reactions: InputReaction[] = [];
  for (let i = 0; i < n; i++) {
    acts.push({ id: `cast${i}`, character: 'caster', kind: 'card', at: 2_000 + i, thread: 't', target: 'post', card: 'splat' });
    acts.push({ id: `sp${i}`, character: `s${i}`, kind: 'spring', at: 5_000 + i, thread: 't', target: 'post', card: 'chess', by: `cast${i}`, quadrant: 'calmPositive' });
    for (let j = 0; j < 5; j++) reactions.push({ act: `cast${i}`, player: `pv${(i + j) % 50}`, character: `v${(i + j) % 50}`, kind: calm, at: 100_000 + i * 5 + j });
  }
  const start = performance.now();
  const r = settle({ window: { id: 'ride', from: 0, to: 10_000_000 }, characters, acts, reactions }, payWorld);
  const ms = performance.now() - start;
  console.log(`  settled ${n} ride springs on ${reactions.length} votes in ${Math.round(ms)} ms`);
  assert.equal(r.entries.filter((e) => e.reason === 'card.ride').length, n, 'one entry per setter');
  assert.ok(ms < 15_000, `took ${Math.round(ms)} ms`);
});

test('a thousand skim plays on a thousand posts, and one post of five thousand votes under one skim play, settle in time that grows with the rows read', () => {
  // A skim pays each vote it covers, so many plays on one post would be their product in output by design: the plays here are on posts of their own.
  const casters = 1_000, voters = 5_000;
  const characters = [{ id: 'author', player: 'pa', classes: [{ class: 'counting', from: 0 }] },
    ...Array.from({ length: casters }, (_, i) => ({ id: `k${i}`, player: `pk${i}`, classes: [{ class: 'counting', from: 0 }] })),
    ...Array.from({ length: voters }, (_, i) => ({ id: `v${i}`, player: `pv${i}`, classes: [{ class: 'counting', from: 0 }] }))];
  const acts: InputAct[] = [{ id: 'hot', character: 'author', kind: 'post', at: 1_000, thread: 't' },
    { id: 'hotm', character: 'k0', kind: 'card', at: 2_000, thread: 't', target: 'hot', card: 'mooch', quadrant: 'calmPositive', ends: 9_000_000 }];
  const reactions: InputReaction[] = Array.from({ length: voters }, (_, i) => ({ act: 'hot', player: `pv${i}`, character: `v${i}`, kind: calm, at: 100_000 + i }));
  for (let i = 1; i < casters; i++) {
    acts.push({ id: `p${i}`, character: 'author', kind: 'post', at: 1_000 + i, thread: 't' });
    acts.push({ id: `m${i}`, character: `k${i}`, kind: 'card', at: 2_000 + i, thread: 't', target: `p${i}`, card: 'mooch', quadrant: 'calmPositive', ends: 9_000_000 });
    for (let j = 0; j < 5; j++) reactions.push({ act: `p${i}`, player: `pv${(i + j) % voters}`, character: `v${(i + j) % voters}`, kind: calm, at: 200_000 + i * 5 + j });
  }
  const start = performance.now();
  const r = settle({ window: { id: 'skim', from: 0, to: 10_000_000 }, characters, acts, reactions }, payWorld);
  const ms = performance.now() - start;
  console.log(`  settled ${casters} skim plays on ${reactions.length} votes, one post holding ${voters}, in ${Math.round(ms)} ms`);
  assert.equal(r.entries.filter((e) => e.reason === 'card.skim').length, casters, 'one entry per caster');
  assert.ok(r.entries.find((e) => e.character === 'k0' && e.reason === 'card.skim')!.amount > 0);
  assert.ok(ms < 15_000, `took ${Math.round(ms)} ms`);
});

test('a 2,000-post quote chain in one window hands each post its debate in seconds', () => {
  // Every post quotes the one before it, so every post is a spark whose debate is the rest of the chain: each spark costs its own
  // debate's size (quotes indexed once), never a walk per post from scratch.
  const posts = 2_000;
  const players = 40;
  const characters = Array.from({ length: players }, (_, i) => ({ id: `c${i}`, player: `p${i}`, classes: [{ class: 'counting', from: 0 }] }));
  const acts: InputAct[] = Array.from({ length: posts }, (_, i) => ({ id: `a${i}`, character: `c${i % players}`, kind: 'post', at: 1_000 + i, thread: 'chain' }));
  const quotes = Array.from({ length: posts - 1 }, (_, i) => ({ act: `a${i + 1}`, quoted: `a${i}` }));
  const input: SettlementInput = { window: { id: 'chain', from: 0, to: 10_000_000 }, characters, acts, reactions: [], quotes };
  const start = performance.now();
  const r = settle(input, instance);
  const ms = performance.now() - start;
  const sparks = r.entries.filter((e) => e.reason === 'busy.debate');
  console.log(`  handed ${posts - 1} debates of a ${posts}-post quote chain in ${Math.round(ms)} ms`);
  assert.equal(sparks.reduce((n, e) => n + e.amount, 0), (posts * (posts - 1)) / 2, 'each post but the last has a debate, which is the rest of the chain');
  assert.ok(ms < 20_000, `took ${Math.round(ms)} ms`);
});

/* Earlier holders and time in the Pound (docs/plans/2026-12-21-the-pound-plan.md, Task 5): both are looked up per character, never scanned for. */
test('the busy window with an earlier holder and time away on every mask settles within the same bound', () => {
  const busy = busyWindow(500, 20_000, 100_000);
  /* Each mask was another player's until the Acts were half made, and was away for a while among the reactions. */
  const input: SettlementInput = {
    ...busy,
    characters: busy.characters.map((c, i) => ({ ...c, before: [{ player: `q${i}`, until: 11_000 }], away: [{ from: 40_000 + i, to: 50_000 + i }] })),
    reactions: busy.reactions.map((r) => (r.at < 11_000 ? { ...r, player: `q${r.character.slice(1)}` } : r)),
  };
  const start = performance.now();
  const r = settle(input, instance);
  const ms = performance.now() - start;
  console.log(`  settled ${input.reactions.length} reactions with every mask moved and once away in ${Math.round(ms)} ms`);
  assert.ok(r.entries.length > 1000);
  assert.ok(ms < 15_000, `took ${Math.round(ms)} ms`);
});

test('one post that 20,000 players first react to, every reactor\'s mask with time away, settles in seconds', () => {
  const players = 20_000;
  const away = [{ from: 5_000, to: 6_000 }, { from: 15_000, to: 30_000 }];
  const characters = [{ id: 'author', player: 'pa', classes: [{ class: 'counting', from: 0 }], away },
    ...Array.from({ length: players }, (_, i) => ({ id: `c${i}`, player: `p${i}`, classes: [{ class: 'counting', from: 0 }], away }))];
  const reactions: InputReaction[] = Array.from({ length: players }, (_, i) => ({ act: 'hot', player: `p${i}`, character: `c${i}`, kind: kinds[i % 4]!, at: 2_000 + i }));
  const input: SettlementInput = { window: { id: 'hot', from: 0, to: 10_000_000 }, characters, acts: [{ id: 'hot', character: 'author', kind: 'post', at: 1_000, thread: 't' }], reactions };
  const start = performance.now();
  const r = settle(input, instance);
  const ms = performance.now() - start;
  console.log(`  settled ${players} first reactions on one post, every mask with time away, in ${Math.round(ms)} ms`);
  assert.ok(r.entries.length > 0);
  assert.ok(ms < 3_000, `took ${Math.round(ms)} ms`);
});

test('a hundred casts by once-away masks on one post of 20,000 reactions cost their reading of it, never a copy of it each', () => {
  const casters = 100, players = 20_000;
  const characters = [{ id: 'author', player: 'pa', classes: [{ class: 'counting', from: 0 }] },
    ...Array.from({ length: casters }, (_, i) => ({ id: `m${i}`, player: `o${i}`, classes: [{ class: 'counting', from: 0 }], away: [{ from: 5_000, to: 5_100 }] })),
    ...Array.from({ length: players }, (_, i) => ({ id: `c${i}`, player: `p${i}`, classes: [{ class: 'counting', from: 0 }] }))];
  const acts: InputAct[] = [{ id: 'hot', character: 'author', kind: 'post', at: 1_000, thread: 't' },
    ...Array.from({ length: casters }, (_, i): InputAct => ({ id: `k${i}`, character: `m${i}`, kind: 'card', card: 'splat', target: 'hot', at: 1_100 + i, thread: 't' }))];
  const reactions: InputReaction[] = Array.from({ length: players }, (_, i) => ({ act: 'hot', player: `p${i}`, character: `c${i}`, kind: kinds[i % 4]!, at: 2_000 + i }));
  const run = (stays: boolean) => {
    const input: SettlementInput = { window: { id: 'hot', from: 0, to: 10_000_000 }, characters: stays ? characters : characters.map(({ id, player, classes }) => ({ id, player, classes })), acts, reactions };
    const start = performance.now();
    const r = settle(input, instance);
    return { ms: performance.now() - start, r };
  };
  const without = run(false);
  const once = run(true);
  console.log(`  settled ${casters} casts on ${players} reactions in ${Math.round(once.ms)} ms with a stay on each caster, ${Math.round(without.ms)} ms with none`);
  assert.equal(once.r.entries.find((e) => e.character === 'm0' && e.reason === 'busy.drawn')!.amount, players - 100, 'each reads the post without the hundred it missed');
  assert.ok(once.ms < 3 * without.ms + 1_000, `took ${Math.round(once.ms)} ms against ${Math.round(without.ms)} ms`);
});
