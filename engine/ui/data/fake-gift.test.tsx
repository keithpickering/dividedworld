/**
 * A card wrapped in another, as the fake holds it (docs/plans/2026-11-27-season-two-cards-design.md, section 1.4). Its own file, beside fake.test.tsx's play tests,
 * so the screens' imports (Effects.tsx) are not loaded to ask the fake a question about a present.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { Instance, Settings } from '../../rules/types.ts';
import { gearNotFreeWords, landsOn, type CardEffect, type CardTarget } from '../../rules/cards.ts';
import type { Refusal } from './api.ts';
import { createFake } from './fake.ts';
import { systemSettings, testCosmeticsContent, testSystem, testGroups } from '../../rules/test-system.ts';

const settings: Settings = {
  walletCap: 600, vote: 10, halving: 0.5, revealPerk: 0.2, debateDays: 3, reactionCap: 3, postEffects: 8, crowdPayEach: 2, crowdFloor: 2, crowdPayMost: 10, charactersPerPlayer: 3,
  settlementCron: '17 8 * * *', viewCountCron: '41 * * * *', settlementLength: { unit: 'day', count: 1 },
  seasonLength: { unit: 'month', count: 3 }, turnCooldown: { unit: 'day', count: 30 }, registrationMode: 'invite',
  invitesPerPlayer: 2, inviteLifetime: { unit: 'day', count: 7 }, applicationLifetime: { unit: 'day', count: 7 }, profileFields: [], editGrace: { unit: 'minute', count: 2 }, presenceWindow: { unit: 'minute', count: 5 }, presenceNames: 15, presencePollSeconds: 30, setLasts: { unit: 'day', count: 7 }, reachRarity: { character: 'uncommon', thread: 'rare', board: 'legendary' }, reachLasts: { character: { unit: 'day', count: 7 }, thread: { unit: 'day', count: 1 }, board: { unit: 'day', count: 1 } }, jobGraceMinutes: {},
  hints: { least: 10, share: 0.6, split: 0.3, window: { unit: 'minute', count: 360 } }, toastDefaults: ['quote'],
  postMaxLength: 50, pollOptionsMax: 10, pollQuestionMax: 200, pollOptionMax: 100, pollLastsMin: { unit: 'hour', count: 1 }, pollLastsMax: { unit: 'day', count: 14 }, titleMaxLength: 20, postsPerPage: 2, hotReplies: 10, searchLanguage: 'english', searchRankPool: 5000, cardSettings: {}, economy: {}, ...systemSettings,
};

const earn = () => [];
const instance: Instance = {
  key: 'test', name: 'Test', withdrawn: [],
  copy: { rosterThreadTitle: 'Season {season}: Roster Report' },
  packs: [], machine: [], ...testCosmeticsContent,
  classes: [{ key: 'face', name: 'Face', earn }, { key: 'heel', name: 'Heel', earn }, { key: 'lurker', name: 'Lurker', earn }],
  cards: [],
  reactions: [
    { key: 'fire', emoji: 'F', quadrant: 'excitedPositive' }, { key: 'tomato', emoji: 'T', quadrant: 'excitedNegative' },
    { key: 'tea', emoji: 'E', quadrant: 'calmPositive' }, { key: 'zzz', emoji: 'Z', quadrant: 'boredNegative' },
  ],
  settings,
  system: testSystem,
  boards: [
    { slug: 'general', name: 'General', description: 'Anything.' },
    { slug: 'announcements', name: 'The System', description: 'Its words.', system: true },
  ],
  ranks: [{ name: 'Jobber', from: 0 }],
  pipStyles: [{ key: 'default', name: 'Default', full: 'f.svg', empty: 'e.svg' }],
  groups: testGroups,
};

const refused = (error: string, field?: string): Refusal => (field === undefined ? { ok: false, error } : { ok: false, error, field });
const must = <T,>(a: { ok: true; value: T } | Refusal): T => {
  if (!a.ok) throw new Error(`expected an answer, got a refusal: ${a.error}`);
  return a.value;
};

describe('a card wrapped in another, as the server holds it (season two design, section 1.4)', () => {
  const okv = <T,>(value: T) => ({ ok: true as const, value });
  const base = { playPrice: () => 0, validateConfig: (c: unknown) => okv(c ?? {}) };
  /* A Move that costs 0.50 more on a long post, a Use that wards, and the present (1.50, one to a post). */
  const blot = { ...base, key: 'blot', name: 'Blot', alignment: 'salty' as const, rarity: 'common' as const, stack: 2, playPrice: (_s: Settings, t: CardTarget) => (t.reach === 'post' && t.length > 20 ? 50 : 0), canApply: () => okv(undefined) };
  const shield = { ...base, key: 'shield', name: 'Shield', alignment: 'sweet' as const, rarity: 'uncommon' as const, play: 'use' as const, gimmick: { kind: 'ward' as const, upTo: 'uncommon' as const }, lasts: { unit: 'day' as const, count: 7 }, canApply: () => okv(undefined) };
  const box = { ...base, key: 'present', name: 'Present For You', alignment: 'sweet' as const, rarity: 'uncommon' as const, wraps: true as const, stack: 1, playPrice: () => 150, canApply: (t: CardTarget, e: readonly CardEffect[], _c: unknown, now?: Date) => landsOn({ key: 'present', stack: 1 }, t, e, now) };
  const world: Instance = { ...instance, cards: [blot, shield, box], settings: { ...settings, economy: {} } };
  function setup(wallet = 600, hand: Record<string, number> = { present: 2, blot: 2 }) {
    return setupIn(world, hand, wallet);
  }
  function setupIn(inWorld: Instance, hand: Record<string, number> = { present: 2, blot: 2 }, wallet = 600) {
    const fake = createFake({ instance: inWorld });
    const ana = fake.seed.account('ana');
    const bo = fake.seed.account('bo');
    const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
    const boFace = fake.seed.character(bo, 'Bo Face', 'face');
    const { thread, act: opener } = fake.seed.thread('general', boFace, 'Hello', 'x'.repeat(30));
    fake.seed.cards(ana, hand);
    fake.seed.cards(bo, { shield: 1 });
    fake.seed.wallet(ana, wallet);
    fake.signInAs(ana);
    return { fake, ana, bo, anaFace, boFace, thread, opener };
  }
  const gift = { kind: 'card' as const, card: 'blot', config: {}, how: 'spring' as const };
  const held = async (fake: { myCards(): Promise<readonly { card: string; held: number }[]> }) => Object.fromEntries((await fake.myCards()).map((c) => [c.card, c.held]));

  test('a box takes two cards and charges its price plus the gift\'s, and its Act and payload hold no gift', async () => {
    const { fake, anaFace, opener } = setup();
    expect(await fake.playCard('present', anaFace, opener, {}, '')).toEqual(refused('Present For You holds a card: choose the card to wrap in it', 'gift'));
    expect(await fake.playCard('blot', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift)).toEqual(refused('only a present holds a card, and Blot is not one', 'gift'));
    expect(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, { kind: 'card', card: 'present', config: {}, how: 'spring' })).toEqual(refused("a present can't hold another present", 'gift'));
    expect(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, { kind: 'card', card: 'shield', config: {}, how: 'spring' })).toEqual(refused('a present holds a Move that is cast on a post', 'gift'));
    expect(await held(fake)).toEqual({ present: 2, blot: 2 });
    const wrapped = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift));
    /* The post is 30 characters: the gift's own 0.50 and the box's 1.50. */
    expect((await fake.wallet()).balance).toBe(400);
    expect(await held(fake)).toEqual({ present: 1, blot: 1 });
    expect(JSON.stringify(wrapped)).not.toMatch(/blot|gift/);
    expect(wrapped.payload).toMatchObject({ card: 'present', config: {} });
    for (const a of (await fake.postPlays([opener])).plays) expect(JSON.stringify(a)).not.toMatch(/blot|gift/);
  });

  test('only the post\'s author opens a box; the author\'s open lands the gift as the giver\'s play and frees the box\'s slot', async () => {
    const { fake, ana, bo, anaFace, opener } = setup();
    const wrapped = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift));
    expect(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift)).toEqual(refused('this post already carries that card', 'config'));
    expect(await fake.openGift(wrapped.id)).toEqual(refused("only this post's author can open it"));
    fake.signInAs(bo);
    const opened = must(await fake.openGift(wrapped.id));
    expect(opened).toMatchObject({ box: wrapped.id, did: 'landed', why: null, inside: { card: 'blot' } });
    expect(opened.gift).toMatchObject({ kind: 'card', character: anaFace, targetActId: opener, payload: { card: 'blot' } });
    expect(await fake.openGift(wrapped.id)).toEqual(refused('this present was already opened or ended'));
    /* Nothing more was charged for the open, and the box's slot is free again for another present. */
    fake.signInAs(ana);
    expect((await fake.wallet()).balance).toBe(400);
    must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift));
  });

  test('a gift a ward turns away comes back to the giver\'s hand with the ward\'s words', async () => {
    const { fake, ana, bo, boFace, anaFace, opener } = setup();
    const wrapped = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift));
    fake.signInAs(bo);
    must(await fake.useCard('shield', boFace, opener, {}, ''));
    const opened = must(await fake.openGift(wrapped.id));
    expect(opened).toMatchObject({ did: 'returned', gift: null, why: 'this post\'s Shield turns away cards up to uncommon' });
    fake.signInAs(ana);
    expect(await held(fake)).toEqual({ present: 1, blot: 2 });
  });

  test('an admin\'s end of an unopened box returns the gift to the giver, and the box can then never be opened', async () => {
    const { fake, ana, bo, anaFace, opener } = setup();
    const wrapped = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift));
    const boss = fake.seed.account('boss', { admin: true });
    fake.signInAs(boss);
    must(await fake.reverseCard(wrapped.id));
    fake.signInAs(ana);
    expect(await held(fake)).toEqual({ present: 1, blot: 2 });
    fake.signInAs(bo);
    expect(await fake.openGift(wrapped.id)).toEqual(refused('this present was already opened or ended'));
  });
  test('an open on a post under a live author veil is shown under the stand-in, whether opened before the veil or after it, as acts_public shows the author\'s other Acts', async () => {
    const whodunnit = { ...base, key: 'whodunnit', name: 'Whodunnit?', alignment: 'pepperoni' as const, rarity: 'rare' as const, reaches: ['post' as const], lasts: { unit: 'day' as const, count: 3 }, veil: 'author' as const, canApply: () => okv(undefined) };
    const { fake, ana, bo, anaFace, boFace, opener } = setupIn({ ...world, anonymous: { name: 'Nobody', tagline: '' }, cards: [...world.cards, whodunnit] });
    const cy = fake.seed.account('cy');
    const cyFace = fake.seed.character(cy, 'Cy Face', 'face');
    fake.seed.cards(cy, { whodunnit: 1 });
    /* Two presents on Bo's post; Bo opens the first in the open, then Cy veils the post, then Bo opens the second. */
    const first = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift));
    fake.signInAs(bo);
    const before = must(await fake.openGift(first.id));
    fake.signInAs(cy);
    must(await fake.playCard('whodunnit', cyFace, opener, {}, ''));
    const stand = (await fake.act(opener))!.character!;
    expect(stand).not.toBe(boFace);
    fake.signInAs(ana);
    const second = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift));
    fake.signInAs(bo);
    const after = must(await fake.openGift(second.id));
    for (const reader of [ana, cy, bo]) {
      fake.signInAs(reader);
      const opens = await fake.cardEnds([first.id, second.id]);
      expect(opens.map((a) => [a.kind, a.character])).toEqual([['open_gift', stand], ['open_gift', stand]]);
      expect(JSON.stringify(opens)).not.toContain(boFace);
      expect((await fake.postPlays([opener])).plays.filter((a) => a.kind === 'open_gift').every((a) => a.character === stand)).toBe(true);
    }
    expect(before.did).toBe('landed');
    expect(after.did).toBe('landed');
  });
  test('an open is its own Act, and no feed of an admin\'s ended cards reads it as one', async () => {
    const { fake, ana, bo, boFace, anaFace, opener } = setup();
    const wrapped = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift));
    fake.signInAs(bo);
    const opened = must(await fake.openGift(wrapped.id));
    const act = (await fake.characterActs(boFace, ['open_gift'], { offset: 0, limit: 5 }))[0];
    expect(act).toMatchObject({ kind: 'open_gift', targetActId: wrapped.id, payload: { box: wrapped.id, did: 'landed', gift: opened.gift!.id, why: null } });
    /* The box's end rides the reads a page draws plays from, as a card_end does, though it is no admin's. */
    expect((await fake.cardEnds([wrapped.id])).map((a) => [a.kind, a.id])).toEqual([['open_gift', act!.id]]);
    expect((await fake.postPlays([opener])).plays.filter((a) => a.kind === 'open_gift').map((a) => a.id)).toEqual([act!.id]);
    const boss = fake.seed.account('boss', { admin: true });
    fake.signInAs(boss);
    expect((await fake.adminQueue()).ended).toEqual([]);
    for (const who of [ana, bo]) {
      fake.signInAs(who);
      expect((await fake.log(null)).ended).toEqual([]);
    }
  });

  test('a returned open says why in its Act, and an ended box cannot be ended again by an admin: it was opened', async () => {
    const { fake, bo, boFace, anaFace, opener } = setup();
    const wrapped = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift));
    fake.signInAs(bo);
    must(await fake.useCard('shield', boFace, opener, {}, ''));
    const returned = must(await fake.openGift(wrapped.id));
    const act = (await fake.characterActs(boFace, ['open_gift'], { offset: 0, limit: 5 }))[0];
    expect(act?.payload).toMatchObject({ box: wrapped.id, did: 'returned', how: 'spring', inside: { card: 'blot' }, gift: null, why: returned.why });
    const boss = fake.seed.account('boss', { admin: true });
    fake.signInAs(boss);
    expect(await fake.reverseCard(wrapped.id)).toEqual(refused('that present was already opened'));
  });
  test('a present is left on a post one of the players can open: a staff character\'s is refused in plain words, and the giver\'s own is allowed', async () => {
    const { fake, anaFace, thread } = setup();
    const mod = fake.seed.staff('mod', 'Mod Bot', 'mod');
    const staffPost = fake.seed.staffPost(mod, thread, 'A staff post.');
    expect(await fake.playCard('present', anaFace, staffPost, {}, '', 'post', undefined, undefined, undefined, undefined, gift)).toEqual(refused("a present is left on a player's post, since only its author can open it", 'target'));
    expect(await held(fake)).toEqual({ present: 2, blot: 2 });
    expect((await fake.wallet()).balance).toBe(600);
    /* Their own post: they are its author, so they can open it. */
    const mine = fake.seed.thread('general', anaFace, 'Mine', 'x'.repeat(30));
    const wrapped = must(await fake.playCard('present', anaFace, mine.act, {}, '', 'post', undefined, undefined, undefined, undefined, gift));
    expect(must(await fake.openGift(wrapped.id))).toMatchObject({ did: 'landed' });
  });

  test('a wrap writes a card-ledger row for the box at its own price and one for the gift at the gift\'s extra price; a return writes a returned row for the gift', async () => {
    const { fake, ana, bo, boFace, anaFace, opener } = setup();
    const wrapped = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift));
    const played = async () => (await fake.log()).cards.filter((e) => e.kind === 'played').map((e) => ({ card: e.card, act: e.act, price: e.price }));
    const rows = await played();
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(expect.arrayContaining([{ card: 'present', act: wrapped.id, price: 150 }, { card: 'blot', act: wrapped.id, price: 50 }]));
    fake.signInAs(bo);
    must(await fake.useCard('shield', boFace, opener, {}, ''));
    fake.signInAs(ana);
    const before = (await fake.wallet()).balance;
    fake.signInAs(bo);
    const returned = must(await fake.openGift(wrapped.id));
    expect(returned.did).toBe('returned');
    fake.signInAs(ana);
    const open = (await fake.characterActs(boFace, ['open_gift'], { offset: 0, limit: 5 }))[0]!;
    /* The gift's own price comes back with the card, once, as a refund naming the open (#1280); the box's 150 stays paid. */
    expect((await fake.log()).cards.filter((e) => e.kind === 'returned')).toMatchObject([{ card: 'blot', act: open.id, price: 50 }]);
    expect((await fake.wallet()).balance).toBe(before + 50);
    expect((await fake.log()).wallet.filter((w) => w.kind === 'refund' && w.ref === open.id)).toMatchObject([{ change: 50 }]);
    expect(await played()).toHaveLength(2);
  });

  test('a returned open refunds what the wallet takes under its cap, and the ledger row says that amount (wallet_move)', async () => {
    const { fake, ana, bo, boFace, anaFace, opener } = setup();
    const wrapped = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift));
    fake.signInAs(bo);
    must(await fake.useCard('shield', boFace, opener, {}, ''));
    fake.signInAs(ana);
    const cap = (await fake.wallet()).cap;
    fake.seed.wallet(ana, cap - 20);
    fake.signInAs(bo);
    expect(must(await fake.openGift(wrapped.id)).did).toBe('returned');
    fake.signInAs(ana);
    expect((await fake.wallet()).balance).toBe(cap);
    const open = (await fake.characterActs(boFace, ['open_gift'], { offset: 0, limit: 5 }))[0]!;
    expect((await fake.log()).cards.filter((e) => e.kind === 'returned')).toMatchObject([{ act: open.id, price: 20 }]);
    expect((await fake.log()).wallet.filter((w) => w.kind === 'refund' && w.ref === open.id)).toMatchObject([{ change: 20 }]);
  });

  test('a gift a trap catches at the open counts as landed: the open says so and the card is the setter\'s, not the giver\'s', async () => {
    const trapped = { ...base, key: 'snare', name: 'Snare', alignment: 'salty' as const, rarity: 'uncommon' as const, play: 'set' as const, trap: { trigger: { on: 'cast' as const } }, catches: () => 'blot', canApply: () => okv(undefined) };
    const { fake, ana, bo, boFace, anaFace, opener } = setupIn({ ...world, cards: [...world.cards, trapped] });
    fake.seed.cards(bo, { snare: 1 });
    fake.signInAs(bo);
    must(await fake.setCard('snare', boFace, opener, {}));
    fake.signInAs(ana);
    const wrapped = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift));
    fake.signInAs(bo);
    const opened = must(await fake.openGift(wrapped.id));
    expect(opened).toMatchObject({ did: 'landed', why: null });
    expect(opened.gift!.payload.caught).toBeDefined();
    const act = (await fake.characterActs(boFace, ['open_gift'], { offset: 0, limit: 5 }))[0]!;
    expect(act.payload).toEqual({ box: wrapped.id, did: 'landed', how: 'spring', inside: { card: 'blot' }, gift: opened.gift!.id, why: null });
    expect((await held(fake)).blot).toBe(1);
    fake.signInAs(ana);
    expect(await held(fake)).toEqual({ present: 1, blot: 1 });
  });

  test('the box\'s slot is freed before the gift is tried: on a one-slot post, an effect-drawing gift lands from an effect-drawing box', async () => {
    const drawing = { ...box, drawsEffect: {}, canApply: (t: CardTarget, e: readonly CardEffect[], _c: unknown, now?: Date) => landsOn({ key: 'present', stack: 1, drawsEffect: {} }, t, e, now) };
    const ink = { ...blot, key: 'ink', name: 'Ink', drawsEffect: {}, canApply: (t: CardTarget, e: readonly CardEffect[], _c: unknown, now?: Date) => landsOn({ key: 'ink', stack: 2, drawsEffect: {} }, t, e, now) };
    const tight: Instance = { ...world, cards: [ink, drawing], settings: { ...settings, postEffects: 1 } };
    const { fake, ana, bo, anaFace, opener } = setupIn(tight, { present: 1, ink: 1 });
    const wrapped = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, { kind: 'card', card: 'ink', config: {}, how: 'spring' }));
    /* The box holds the post's one slot while it waits: a second effect is refused there. */
    expect((await fake.playCard('ink', anaFace, opener, {}, '')).ok).toBe(false);
    fake.signInAs(bo);
    const opened = must(await fake.openGift(wrapped.id));
    expect(opened).toMatchObject({ did: 'landed', why: null });
    expect(opened.gift).toMatchObject({ kind: 'card', payload: { card: 'ink' } });
    fake.signInAs(ana);
    expect(await held(fake)).toEqual({});
  });

  test('an open pokes both the opener and the giver with self (the open Act names the box\'s character, whose hand changes on a return)', async () => {
    const { fake, ana, bo, boFace, anaFace, opener } = setup();
    const wrapped = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift));
    fake.signInAs(bo);
    must(await fake.useCard('shield', boFace, opener, {}, ''));
    const from = fake.broadcast.log.length;
    must(await fake.openGift(wrapped.id));
    const topics = fake.broadcast.log.slice(from).filter((e) => e.event === 'self').map((e) => e.topic);
    expect(topics).toEqual(expect.arrayContaining([`account:${ana}`, `account:${bo}`]));
  });

  test('a wrap is refused when the giver holds no copy of the gift, or the wallet is short of the box and the gift together, and nothing changes hands', async () => {
    const none = setup(600, { present: 1 });
    expect(await none.fake.playCard('present', none.anaFace, none.opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift)).toEqual(refused('You hold no Blot card to wrap; the Vending Machine sells them.', 'gift'));
    expect(await held(none.fake)).toEqual({ present: 1 });
    expect((await none.fake.wallet()).balance).toBe(600);
    /* The box is 1.50 and the gift 0.50 more on this post: 1.99 pays the box and not both. */
    const poor = setup(199);
    expect(await poor.fake.playCard('present', poor.anaFace, poor.opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift)).toEqual(refused('that costs 2.00, and your wallet holds 1.99'));
    expect(await held(poor.fake)).toEqual({ present: 2, blot: 2 });
    expect((await poor.fake.wallet()).balance).toBe(199);
    expect((await poor.fake.postPlays([poor.opener])).plays).toEqual([]);
  });

  /* A present may hold a card that writes (#1274): the giver pays the card's price, its write, at the wrap and never gets it back for the box going unopened or being ended; the open lands the write. */
  describe('a card that writes in a present', () => {
    const typewriter = { ...base, key: 'typewriter', name: 'Typewriter', alignment: 'salty' as const, rarity: 'common' as const, stack: 1, playPrice: () => 70, canApply: () => okv(undefined), writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 40, frame: () => ({ prompt: '', stop: [] as string[] }) } };
    const writing: Instance = { ...world, cards: [...world.cards, typewriter], settings: { ...world.settings, oldVoice: true } };
    const voiceless: Instance = { ...writing, settings: { ...writing.settings, oldVoice: false } };
    const writer = { kind: 'card' as const, card: 'typewriter', config: {}, how: 'spring' as const };
    const hand = { present: 2, typewriter: 2 };

    test('the wrap charges the box and the write together; the open lands the gift with the tokens bought and queues its write', async () => {
      const { fake, ana, bo, anaFace, opener } = setupIn(writing, hand);
      const wrapped = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, writer));
      expect((await fake.wallet()).balance).toBe(600 - 150 - 70);
      expect((await fake.log()).cards.filter((e) => e.kind === 'played').map((e) => [e.card, e.price])).toEqual(expect.arrayContaining([['present', 150], ['typewriter', 70]]));
      expect(await fake.tails([opener])).toEqual([]);
      fake.signInAs(bo);
      const opened = must(await fake.openGift(wrapped.id));
      expect(opened).toMatchObject({ did: 'landed', why: null });
      expect(opened.gift!.payload).toMatchObject({ card: 'typewriter', tokens: 40 });
      expect(await fake.tails([opener])).toMatchObject([{ play: opened.gift!.id, waiting: true }]);
      fake.signInAs(ana);
      expect((await fake.wallet()).balance).toBe(600 - 150 - 70);
    });

    test('a box never opened or ended refunds nothing of the write: the card comes back and the Aura does not', async () => {
      const { fake, ana, anaFace, opener } = setupIn(writing, hand);
      const wrapped = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, writer));
      fake.signInAs(fake.seed.account('boss', { admin: true }));
      must(await fake.reverseCard(wrapped.id));
      fake.signInAs(ana);
      expect(await held(fake)).toEqual({ present: 1, typewriter: 2 });
      expect((await fake.wallet()).balance).toBe(600 - 150 - 70);
    });

    test('a gift a ward turns away at the open comes back with its words, writing or not, and the write is not made', async () => {
      const { fake, bo, boFace, anaFace, opener } = setupIn(writing, hand);
      const wrapped = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, writer));
      fake.signInAs(bo);
      must(await fake.useCard('shield', boFace, opener, {}, ''));
      expect(must(await fake.openGift(wrapped.id))).toMatchObject({ did: 'returned', gift: null, why: 'this post\'s Shield turns away cards up to uncommon' });
      expect(await fake.tails([opener])).toEqual([]);
    });

    test('where the old voice is off a present holds no card that writes, said at the wrap in the words of any play of it', async () => {
      const { fake, anaFace, opener } = setupIn(voiceless, hand);
      expect(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, writer)).toEqual(refused("The old voice isn't running on this forum, so this card can't be played.", 'gift'));
      expect((await fake.wallet()).balance).toBe(600);
      expect(await held(fake)).toEqual(hand);
    });

    test('a card that needs words of its own is still no gift (#1263)', async () => {
      const talker = { ...blot, key: 'talker', name: 'Talker', needsMessage: 'Say something.' };
      const { fake, anaFace, opener } = setupIn({ ...writing, cards: [...writing.cards, talker] }, { present: 1, talker: 1 });
      expect(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, { kind: 'card', card: 'talker', config: {}, how: 'spring' })).toEqual(refused("a present can't hold a card that needs words of its own", 'gift'));
    });
  });

  test('the open Act has one shape, the database\'s: box, did, gift and why, for a landing, a caught gift and a return alike (#1278)', async () => {
    const trapped = { ...base, key: 'snare', name: 'Snare', alignment: 'salty' as const, rarity: 'uncommon' as const, play: 'set' as const, trap: { trigger: { on: 'cast' as const } }, catches: () => 'blot', canApply: () => okv(undefined) };
    const { fake, bo, boFace, anaFace, opener } = setupIn({ ...world, cards: [...world.cards, trapped] });
    fake.seed.cards(bo, { snare: 1 });
    const wrapped = must(await fake.playCard('present', anaFace, opener, {}, '', 'post', undefined, undefined, undefined, undefined, gift));
    fake.signInAs(bo);
    must(await fake.setCard('snare', boFace, opener, {}));
    const opened = must(await fake.openGift(wrapped.id));
    const [open] = await fake.cardEnds([wrapped.id]);
    expect(Object.keys(open!.payload).sort()).toEqual(['box', 'did', 'gift', 'how', 'inside', 'why']);
    expect(open!.payload).toEqual({ box: wrapped.id, did: 'landed', how: 'spring', inside: { card: 'blot' }, gift: opened.gift!.id, why: null });
    expect(opened.gift!.payload.caught).toBeDefined();
    /* The database's own: every open Act open_gift writes (the landing's, written first, and the return's) names these keys, read from the migration that holds the function (0463 copies it whole from 0458). */
    const sql = readFileSync('supabase/migrations/0463_giftbox_gives.sql', 'utf8');
    const body = sql.slice(sql.indexOf('create or replace function open_gift'), sql.indexOf('revoke execute on function open_gift'));
    const written = [...body.matchAll(/'open_gift', b\.thread, b\.id, (jsonb_build_object\(([^;]*?)\)) returning id into open_id/gu)].map((m) => [...m[2]!.matchAll(/'(\w+)',/gu)].map((k) => k[1]!).filter((k) => ['box', 'did', 'how', 'inside', 'gift', 'why'].includes(k)).sort());
    /* Every writer, however many there are (the landing's, the return's, the give's and a gone card's), writes the one shape. */
    expect(written.length).toBeGreaterThanOrEqual(3);
    expect(written).toEqual(Array(written.length).fill(['box', 'did', 'gift', 'how', 'inside', 'why']));
    expect(Object.keys(open!.payload).sort()).toEqual(written[0]);
  });

  describe('a box that gives (gear in the giftbox, task 2)', () => {
    const ok2 = <T,>(value: T) => ({ ok: true as const, value });
    const hatWorld: Instance = {
      ...world,
      cards: [...world.cards, { ...base, key: 'old', name: 'Old Move', alignment: 'salty' as const, rarity: 'common' as const, retired: true as const, canApply: () => ok2(undefined) }],
      gear: [{ key: 'hat', name: 'Hat', line: 'A hat.', rarity: 'common' }, { key: 'mustache', name: 'Mustache', line: 'A mustache.', rarity: 'rare' }],
    };
    const gear = (key: string) => ({ kind: 'gear' as const, gear: key });
    const give = (card: string) => ({ kind: 'card' as const, card, config: {}, how: 'give' as const });
    const wear = (id: string, g: string) => ({ gear: g, x: 0.5, y: 0.5, w: 0.4, turn: 0, layer: 0, view: null as null });
    const play = (f: ReturnType<typeof setupIn>, g: object) => f.fake.playCard('present', f.anaFace, f.opener, {}, '', 'post', undefined, undefined, undefined, undefined, g as never);
    const wardrobe = async (fake: { wardrobe(): Promise<Refusal | { ok: true; value: readonly { gear: string; held: number }[] }> }) => {
      const w = must(await fake.wardrobe());
      return Object.fromEntries(w.map((i) => [i.gear, i.held]));
    };

    test('a gear wrap takes one free copy out of the wardrobe at the wrap, and an admin\'s end gives it back; the box says nothing of it', async () => {
      const f = setupIn(hatWorld); f.fake.seed.gear(f.ana, { hat: 2 });
      const wrapped = must(await play(f, gear('hat')));
      expect(await wardrobe(f.fake)).toEqual({ hat: 1 });
      expect((await f.fake.wallet()).balance).toBe(450);
      expect(await held(f.fake)).toEqual({ present: 1, blot: 2 });
      expect(JSON.stringify(wrapped)).not.toMatch(/hat|gear/);
      const boss = f.fake.seed.account('boss', { admin: true });
      f.fake.signInAs(boss);
      must(await f.fake.reverseCard(wrapped.id));
      f.fake.signInAs(f.ana);
      expect(await wardrobe(f.fake)).toEqual({ hat: 2 });
      expect(must(await f.fake.wardrobe()).find((i) => i.gear === 'hat')!.wornBy).toEqual([]);
    });

    test('a copy a mask wears is not free: the wrap is refused in the engine\'s words, with the gear\'s name, and changes nothing', async () => {
      const f = setupIn(hatWorld); f.fake.seed.gear(f.ana, { hat: 1, mustache: 1 });
      must(await f.fake.setOutfit(f.anaFace, [wear(f.anaFace, 'hat')]));
      expect(await play(f, gear('hat'))).toEqual(refused(gearNotFreeWords('Hat'), 'gift'));
      expect(await play(f, gear('hat'))).toEqual(refused("You hold no free Hat. Gear your masks wear can't be wrapped: take it off on the dress-up page first.", 'gift'));
      expect(await play(f, gear('crown'))).toEqual(refused('there is no gear "crown"', 'gift'));
      expect(await wardrobe(f.fake)).toEqual({ hat: 1, mustache: 1 });
      expect((await f.fake.wallet()).balance).toBe(600);
      expect(await held(f.fake)).toEqual({ present: 2, blot: 2 });
      /* One copy of two worn leaves one free, and the last free copy goes once. */
      f.fake.seed.gear(f.ana, { hat: 1 });
      must(await play(f, gear('hat')));
      const other = f.fake.seed.thread('general', f.boFace, 'Other', 'x'.repeat(30)).act;
      expect(await f.fake.playCard('present', f.anaFace, other, {}, '', 'post', undefined, undefined, undefined, undefined, gear('hat') as never)).toEqual(refused(gearNotFreeWords('Hat'), 'gift'));
    });

    test('the open of a gear box puts the copy in the opener\'s wardrobe, unworn, and the Act names it', async () => {
      const f = setupIn(hatWorld); f.fake.seed.gear(f.ana, { hat: 1 });
      const wrapped = must(await play(f, gear('hat')));
      expect(await wardrobe(f.fake)).toEqual({});
      f.fake.signInAs(f.bo);
      expect(await wardrobe(f.fake)).toEqual({});
      const opened = must(await f.fake.openGift(wrapped.id));
      expect(opened).toMatchObject({ box: wrapped.id, did: 'given', gift: null, why: null });
      expect(await wardrobe(f.fake)).toEqual({ hat: 1 });
      expect(must(await f.fake.wardrobe())[0]!.wornBy).toEqual([]);
      const [open] = await f.fake.cardEnds([wrapped.id]);
      expect(open!.payload).toEqual({ box: wrapped.id, did: 'given', how: 'give', inside: { gear: 'hat' }, gift: null, why: null });
      f.fake.signInAs(f.ana);
      expect(await wardrobe(f.fake)).toEqual({});
      expect(await f.fake.openGift(wrapped.id)).toEqual(refused("only this post's author can open it"));
      f.fake.signInAs(f.bo);
      expect(await f.fake.openGift(wrapped.id)).toEqual(refused('this present was already opened or ended'));
    });

    test('a card to give leaves the hand at the wrap, at the box\'s price alone, and the open puts it in the opener\'s hand at price 0, landing nothing', async () => {
      const f = setupIn(hatWorld, { present: 2, blot: 1, shield: 1 });
      const wrapped = must(await play(f, give('shield')));
      expect((await f.fake.wallet()).balance).toBe(450);
      expect(await held(f.fake)).toEqual({ present: 1, blot: 1 });
      expect(await f.fake.playCard('present', f.anaFace, f.opener, {}, '', 'post', undefined, undefined, undefined, undefined, give('shield'))).toEqual(refused('this post already carries that card', 'config'));
      f.fake.signInAs(f.bo);
      const before = (await held(f.fake)).shield ?? 0;
      const opened = must(await f.fake.openGift(wrapped.id));
      expect(opened).toMatchObject({ did: 'given', gift: null, why: null });
      expect((await held(f.fake)).shield).toBe(before + 1);
      expect((await f.fake.log()).cards.filter((e) => e.kind === 'given')).toMatchObject([{ card: 'shield', price: 0 }]);
      const [open] = await f.fake.cardEnds([wrapped.id]);
      expect(open!.payload).toMatchObject({ did: 'given', how: 'give', inside: { card: 'shield' }, gift: null });
      expect((await f.fake.postPlays([f.opener])).plays.filter((a) => a.kind === 'card' && a.payload.card === 'shield')).toEqual([]);
      f.fake.signInAs(f.ana);
      expect((await f.fake.wallet()).balance).toBe(450);
    });

    test('a given card may be a present, needs a second copy when it is the box\'s own kind, and is refused when out of print', async () => {
      const f = setupIn(hatWorld, { present: 1, old: 1 });
      expect(await play(f, give('present'))).toEqual(refused('You hold no Present For You card to wrap; the Vending Machine sells them.', 'gift'));
      expect(await play(f, give('old'))).toEqual(refused("Old Move is out of print, so it can't be given", 'gift'));
      expect(await play(f, give('blot'))).toEqual(refused('You hold no Blot card to wrap; the Vending Machine sells them.', 'gift'));
      expect(await held(f.fake)).toEqual({ present: 1, old: 1 });
      expect((await f.fake.wallet()).balance).toBe(600);
      f.fake.seed.cards(f.ana, { present: 2, old: 1 });
      const had = (await held(f.fake)).present!;
      expect(had).toBeGreaterThanOrEqual(2);
      must(await play(f, give('present')));
      expect((await held(f.fake)).present ?? 0).toBe(had - 2);
      f.fake.seed.cards(f.ana, { present: 2, old: 1 });
      expect(must(await f.fake.playCard('present', f.anaFace, f.fake.seed.thread('general', f.boFace, 'T2', 'x'.repeat(30)).act, {}, '', 'post', undefined, undefined, undefined, undefined, { kind: 'card', card: 'old', config: {}, how: 'spring' })).id).toBeTruthy();
    });

    test('a Move that went back at the open names its card on the open Act, and the giver gets it back', async () => {
      const f = setupIn(hatWorld);
      const wrapped = must(await play(f, gift));
      f.fake.signInAs(f.bo);
      must(await f.fake.useCard('shield', f.boFace, f.opener, {}, ''));
      expect(must(await f.fake.openGift(wrapped.id)).did).toBe('returned');
      const [open] = await f.fake.cardEnds([wrapped.id]);
      expect(open!.payload).toMatchObject({ did: 'returned', how: 'spring', inside: { card: 'blot' }, gift: null });
    });

    test('an admin\'s end of an unopened card to give returns the card to the giver', async () => {
      const f = setupIn(hatWorld, { present: 2, shield: 1 });
      const wrapped = must(await play(f, give('shield')));
      f.fake.signInAs(f.fake.seed.account('boss', { admin: true }));
      must(await f.fake.reverseCard(wrapped.id));
      f.fake.signInAs(f.ana);
      expect(await held(f.fake)).toEqual({ present: 1, shield: 1 });
    });
  });
});
