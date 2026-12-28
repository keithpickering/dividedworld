/**
 * The multiplier over generated histories, with Divided World's own classes, cards and settings: several players with several
 * characters, some changed hands, some away in the Pound, spans no window settled, posts, quotes, spins, replies, plays of every
 * paying kind, reveals, the crowd floor and Turns, settled window after window as the job settles them.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateForOwner, settle, shareEntries } from '../../../engine/rules/settle.ts';
import type { InputAct, InputCharacter, InputReaction, Instance, Quadrant, SettlementInput } from '../../../engine/rules/types.ts';
import { instance } from '../index.ts';

const boost = { ...instance.cards.find((c) => c.gimmick?.kind === 'earn')!, key: 'test-boost', gimmick: { kind: 'earn' as const, by: 0.3, quadrants: ['excitedPositive' as const, 'calmPositive' as const] } };
export const world = (of: Instance): Instance => ({ ...of, cards: [...of.cards, boost], settings: { ...of.settings, crowdFloor: 2, revealPerk: 0.2 } });

const DAY = 86_400_000;
const WINDOWS = [10, 11, 12, 13, 14].map((d) => ({ id: `w${d}`, from: d * DAY, to: (d + 1) * DAY }));
const QUADRANTS: readonly Quadrant[] = ['excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative'];

/** A repeatable sequence of numbers in [0, 1). */
export function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function history(seed: number) {
  const next = rng(seed);
  const below = (n: number) => Math.floor(next() * n);
  const pick = <T>(xs: readonly T[]) => xs[below(xs.length)]!;
  const time = (from = 8 * DAY, to = 15 * DAY) => from + below(to - from);
  const players = ['p0', 'p1', 'p2', 'p3', 'p4', 'p5'];
  const characters: InputCharacter[] = players.flatMap((player, i) => [0, 1].map((n): InputCharacter => {
    const classes = [{ class: pick(instance.classes).key, from: 0 }];
    if (next() < 0.2) classes.push({ class: pick(instance.classes).key, from: time(10 * DAY) });
    const left = time(9 * DAY, 13 * DAY), back = left + below(2 * DAY) + 1;
    const moved = next() < 0.2;
    return {
      id: `c${i}-${n}`, player, classes,
      ...(moved ? { before: [{ player: players[(i + 1) % players.length]!, until: time(9 * DAY, 13 * DAY) }] } : {}),
      ...(next() < 0.25 ? { away: [{ from: left, to: back }, ...(next() < 0.4 ? [{ from: back + DAY / 2, to: next() < 0.3 ? null : back + DAY }] : [])] } : {}),
      ...(next() < 0.2 ? { reveals: [time()] } : {}),
    };
  }));
  const holderAt = (c: InputCharacter, t: number) => c.before?.find((b) => b.until > t)?.player ?? c.player;

  const acts: InputAct[] = [];
  const quotes: { act: string; quoted: string }[] = [];
  const paying = world(instance).cards.filter((c) => c.skim || c.gimmick?.kind === 'ride' || c.gimmick?.kind === 'earn' || c.gimmick?.kind === 'cushion');
  const trap = instance.cards.find((c) => c.trap?.outcome?.kind === 'ride')!;
  const at = Array.from({ length: 40 }, () => time()).sort((a, b) => a - b);
  at.forEach((t, i) => {
    const id = `a${i}`, character = pick(characters).id;
    const posts = acts.filter((a) => a.kind === 'post');
    const casts = acts.filter((a) => a.kind === 'card' && a.reach === undefined);
    const roll = next();
    if (roll < 0.3 && posts.length) {
      const card = next() < 0.6 ? pick(paying) : pick(instance.cards);
      const reach = (card.gimmick?.kind === 'earn' || card.gimmick?.kind === 'cushion') && next() < 0.4;
      const target = pick([...posts, ...posts, ...casts]).id;
      acts.push({ id, character, kind: 'card', at: t, thread: 't', card: card.key, ends: t + 1 + below(4 * DAY), ...(reach ? { reach: 'character' as InputAct['reach'], on: pick(characters).id } : { target }), ...(card.skim ? { quadrant: pick(QUADRANTS) } : {}) });
    } else if (roll < 0.36 && casts.length) {
      const cast = pick(casts);
      if (cast.target && posts.some((p) => p.id === cast.target)) acts.push({ id, character, kind: 'spring', at: t, thread: 't', card: trap.key, target: cast.target, by: cast.id, quadrant: pick(QUADRANTS) });
    } else if (roll < 0.43 && posts.length) {
      acts.push({ id, character, kind: 'spin', at: t, thread: `s${i}`, target: pick(posts).id });
    } else {
      const spins = acts.filter((a) => a.kind === 'spin');
      acts.push({ id, character, kind: 'post', at: t, thread: spins.length && next() < 0.3 ? pick(spins).thread : 't' });
      if (posts.length && next() < 0.6) quotes.push({ act: id, quoted: pick(posts).id });
    }
  });

  const reactions: InputReaction[] = [];
  for (const a of acts) {
    for (const player of players) {
      if (next() > 0.45) continue;
      const kinds = instance.reactions.filter((r) => !r.retired);
      const used = new Set<string>();
      let t = time(a.at, 15 * DAY);
      for (let n = 1 + below(instance.settings.reactionCap); n > 0 && t < 15 * DAY; n--) {
        const kind = pick(kinds).key;
        const masks = characters.filter((c) => holderAt(c, t) === player);
        if (!used.has(kind) && masks.length) reactions.push({ act: a.id, player, character: pick(masks).id, kind, at: t });
        used.add(kind);
        t += 1 + below(2 * DAY);
      }
    }
  }
  /* Sometimes a window in the middle is never settled. */
  const skipped = next() < 0.4 ? 1 + below(2) : -1;
  const windows = WINDOWS.filter((_, i) => i !== skipped);
  const unsettled = [{ from: null, to: WINDOWS[0]!.from }, ...(skipped < 0 ? [] : [{ from: WINDOWS[skipped]!.from, to: WINDOWS[skipped]!.to }])];
  return { next, players, characters, acts, quotes, reactions, windows, unsettled };
}

type History = ReturnType<typeof history>;
type Result = ReturnType<typeof settle>;
/** Each window's input, settled in order by `settled`, which hands back what the next window reads; `count` gives each window its multiplier. */
export function inputs(h: History, settled: (input: SettlementInput) => Result, count: (i: number) => number | undefined = () => undefined): SettlementInput[] {
  const paid = new Map<string, Result['paid'][number]>();
  const tallied = new Map<string, Result['tallied'][number]>();
  const multipliers: { from: number; to: number; multiplier: number }[] = [];
  return h.windows.map((window, i) => {
    const multiplier = count(i);
    const input: SettlementInput = {
      window, characters: h.characters, quotes: h.quotes, acts: h.acts.filter((a) => a.at < window.to), reactions: h.reactions.filter((r) => r.at < window.to),
      unsettled: h.unsettled.filter((u) => u.to <= window.from), paid: [...paid.values()], tallied: [...tallied.values()],
      ...(multiplier === undefined ? {} : { multiplier, multipliers: [...multipliers] }),
    };
    const r = settled(input);
    for (const p of r.paid) paid.set(`${p.player} ${p.act}`, p);
    for (const t of r.tallied) tallied.set(`${t.act} ${t.reason}`, { ...t, amount: (tallied.get(`${t.act} ${t.reason}`)?.amount ?? 0) + t.amount });
    if (multiplier !== undefined && multiplier !== 1) multipliers.push({ from: window.from, to: window.to, multiplier });
    return input;
  });
}

test('over generated histories, a multiplier of 1 and no earlier multipliers answer as neither field does', () => {
  const real = world(instance);
  const reasons = new Set<string>();
  let entries = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const h = history(seed);
    for (const input of inputs(h, (i) => settle(i, real))) {
      const same: SettlementInput = { ...input, multiplier: 1, multipliers: [] };
      const r = settle(input, real);
      for (const e of r.entries) reasons.add(e.reason);
      entries += r.entries.length;
      assert.deepEqual(settle(same, real), r, `seed ${seed} ${input.window.id}`);
      assert.deepEqual(shareEntries(same, real, r.entries), shareEntries(input, real, r.entries), `seed ${seed} shares`);
      const player = h.players[seed % h.players.length]!;
      assert.deepEqual(estimateForOwner(same, real, player), estimateForOwner(input, real, player), `seed ${seed} estimate`);
    }
  }
  /* The histories reach what they are meant to. */
  for (const reason of ['card.boost', 'card.skim', 'card.ride', 'card.cushion', 'reveal.perk', 'crowd.floor', 'tweener.outvoted', 'tweener.splitTheRoom']) assert.ok(reasons.has(reason), `no history paid ${reason}`);
  assert.ok(entries > 3_000, `${entries} entries`);
});

/* Every amount a window pays is in proportion to the vote, the crowd floor and the set amounts the classes read, so settling with each of them
   times a hundred million, and no multiplier, gives each entry unrounded. `tweener.outvoted` floors to a whole hundredth, so it is left out. */
const K = 100_000_000;
const SET_AMOUNTS = ['lurker.earlyMatch', 'lurker.spunThread', 'lurker.overPosting', 'tweener.catalyst', 'heel.saltyOutdraws', 'face.cardOutdraws', 'jabroni.saltyLanded', 'technician.evergreen'];
const scaled = (of: Instance): Instance => ({ ...of, settings: { ...of.settings, vote: of.settings.vote * K, crowdFloor: of.settings.crowdFloor * K, economy: { ...of.settings.economy, ...Object.fromEntries(SET_AMOUNTS.map((k) => [k, of.settings.economy[k]! * K])) } } });

test('over generated single windows of new votes, each entry is its unrounded amount times the multiplier, rounded once', () => {
  const real = world(instance);
  let compared = 0;
  for (let seed = 1; seed <= 600; seed++) {
    const h = history(seed);
    const window = h.windows[h.windows.length - 2]!;
    const input: SettlementInput = { window, characters: h.characters, quotes: h.quotes, acts: h.acts.filter((a) => a.at < window.to), reactions: h.reactions.filter((r) => r.at >= window.from && r.at < window.to) };
    const multiplier = [0.3, 0.5, 1.5, 1.85, 2, 3, 4.5, 6][seed % 8]!;
    const rows = (r: Result, of: (amount: number) => number) => r.entries.filter((e) => e.reason !== 'tweener.outvoted')
      .map((e) => [e.player, e.character, e.reason, e.params?.card ?? '', of(e.amount)] as const).filter((e) => e[4] !== 0);
    const want = rows(settle(input, scaled(real)), (amount) => {
      const x = Math.round(Math.abs(amount / K * multiplier) * 1e6) / 1e6;
      return Math.sign(amount) * Math.round(x) || 0;
    });
    const got = settle({ ...input, multiplier }, real);
    assert.deepEqual(rows(got, (a) => a), want, `seed ${seed} at ${multiplier}`);
    for (const e of got.entries) assert.equal(got.details.filter((d) => d.player === e.player && d.character === e.character && d.reason === e.reason && d.params?.card === e.params?.card).reduce((t, d) => t + d.amount, 0), e.amount, `seed ${seed} details`);
    compared += want.length;
  }
  assert.ok(compared > 3_000, `${compared} entries`);
});
