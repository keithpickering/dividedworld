/**
 * The Tweener: splits the room. It earns when a post or card of its own draws hype (excited-positive) and heat
 * (excited-negative) in equal measure, paid on the smaller side, and when its card on another's post sets that post
 * arguing among players who arrived after the card. Each other player is counted once, by their net lean between hype
 * and heat, so one player hedging both ways never pays it. Its weakness is the shrug: calm-positive and bored-negative
 * reactions on its Acts. Design, sections 1 to 4.
 *
 * It also earns when its post sets others debating and it stays out (the Tweener catalyst design). A post's debate is every post that
 * quotes it, transitively, and the spin and posts of each thread another player spun from it. A spark pays `tweener.catalyst` once, under
 * `tweener.litTheFuse`, in the window in which its debate first holds `tweener.catalystVoices` other players of whom
 * `tweener.catalystReturned` posted twice or more, if that moment is within `debateDays` of the spark, the author's player has no post in
 * the debate up to that moment, and the spark is in no debate of an earlier post by the same player. A character's further paying sparks
 * in a window each pay `settings.halving` of the one before, in the order they crossed. Its stirs halve the same way: in a window the stirs
 * that pay (`tweener.stirredThePot`) are taken in the order played, and the n-th pays `settings.halving ** n` of its full amount; a stir
 * that pays nothing is not in the chain. Class balance design, section 6.
 *
 * And the debate outvotes the nods. For a spark that has paid to a Tweener (its `tweener.litTheFuse` tally is above 0, or this stretch's own
 * crossing pays it), the refund standing is `(1 - cushioned)` times half a vote's worth of the shrugs cancelled: each other player with a post
 * in the debate within `debateDays` of the spark cancels one vote's worth of the calm and bored votes standing on it, at their weights, those
 * with the highest multiplier first, and each at its own multiplier, so at one price it is the smaller of the two counts. It is worked in the
 * hundredths really paid, as the tally is, and handed back over the window's multiplier, which the settlement applies. A stretch that the debate is placed in pays, under `tweener.outvoted`, the refund standing at its end less the sum of
 * what earlier windows paid under that reason (`SparkedDebate.paid`); both reasons are tallied. So the running total is never below 0, and a
 * spark that crossed while another class held the character, or never paid, has no refund to give or take. Once the debate is no longer followed
 * (`input.from` at or past `debateDays` after the spark) the target is held to what was paid, so a nod then is charged as any other and a nod
 * that moves away takes its refund back. It carries no `votes`, so no cushion reads it: the cut by `cushioned` is what keeps a cushion and the
 * refund from summing past the loss.
 */
import type { ClassInput, ClassRules, EconomyRead, Earning, Quadrant, Settings, SparkedDebate, Standing } from '../../../engine/rules/types.ts';
import { economyOf } from '../../../engine/rules/cards.ts';

/** The Tweener's catalyst numbers, in the order its rule reads them: one list, which its `reads` is too. The floor of 3 on the voices is the design's section 7: no result names a pair of characters. */
const READS: readonly EconomyRead[] = ['tweener.catalyst', { key: 'tweener.catalystVoices', whole: true, min: 3 }, { key: 'tweener.catalystReturned', whole: true, min: 1 }];
const keyOf = (r: EconomyRead) => (typeof r === 'string' ? r : r.key);
/** The catalyst numbers in force, read from `READS` in its order. */
const catalystOf = (settings: Settings) => {
  const [catalyst, voices, returned] = READS.map((r) => economyOf(settings, keyOf(r))) as [number, number, number];
  return { catalyst, voices, returned };
};
const DAY = 86_400_000;
/** What a calm-positive or bored-negative vote costs the Tweener, as a share of a vote: `tweener.shrugged` charges it and the refund counts the allowance in it. */
const HALF = 0.5;

/** The smaller of the hype and heat sides: each vote counted once, by its net lean between the two. */
export function smallerSide(votes: readonly Standing[]): number {
  let hype = 0;
  let heat = 0;
  for (const v of votes) {
    const lean = v.excitedPositive - v.excitedNegative;
    if (lean > 0) hype += lean; else heat -= lean;
  }
  return Math.min(hype, heat);
}
const nothing = (x: number) => Math.abs(x) < 1e-12;
const SHRUG: readonly Quadrant[] = ['calmPositive', 'boredNegative'];

/** The earliest time at which the members so far hold `voices` voices above 0, `returned` of them with two or more posts; null if never. */
export function crossedAt(debate: SparkedDebate, voices: number, returned: number): number | null {
  const posts = new Map<number, number>();
  let back = 0;
  for (const p of debate.posts) {
    if (p.voice === 0) continue;
    const n = (posts.get(p.voice) ?? 0) + 1;
    posts.set(p.voice, n);
    if (n === 2) back += 1;
    if (posts.size >= voices && back >= returned) return p.at;
  }
  return null;
}

/** The time a spark pays at, by its debate alone, or null where it never does: crossed in time, kept out of by the author's player, and in no earlier debate of theirs. */
function paysAt(debate: SparkedDebate, settings: Settings): number | null {
  if (debate.inOwnDebate) return null;
  const { voices, returned } = catalystOf(settings);
  const at = crossedAt(debate, voices, returned);
  if (at === null || at - debate.at >= settings.debateDays * DAY) return null;
  return debate.posts.some((p) => p.voice === 0 && p.at <= at) ? null : at;
}

/**
 * What `voices` votes' worth of the shrugs standing cost, the dearest first: half a vote for each calm or bored vote, at its weight and at its
 * own multiplier (its ratio times the window's). So the refund never falls because the multiplier did, and a new shrug never lowers it.
 */
function shrugsCancelled(standing: readonly Standing[], voices: number, settings: Settings, multiplier: number): number {
  const shrugs = standing
    .map((v) => ({ price: (v.ratio ?? 1) * multiplier, size: (v.calmPositive + v.boredNegative) / (v.ratio ?? 1) }))
    .sort((a, b) => b.price - a.price);
  let left = voices;
  let cost = 0;
  for (const s of shrugs) {
    const taken = Math.min(left, s.size);
    left -= taken;
    cost += taken * s.price;
  }
  return HALF * settings.vote * cost;
}

/**
 * The refund standing at `upTo`, in hundredths really paid, if the spark has paid: whether it has is for the tally and the stretch's own
 * crossing to say, not this. `multiplier` is the window's.
 */
export function refundAt(debate: SparkedDebate, upTo: number, standing: readonly Standing[], settings: Settings, multiplier = 1): number {
  const voices = new Set(debate.posts.filter((p) => p.voice !== 0 && p.at <= upTo && p.at - debate.at < settings.debateDays * DAY).map((p) => p.voice)).size;
  /* Floored to a whole ledger unit (`settle` rounds each line to a whole unit): a cushion's line rounds up by at most a half, and the floor here
     gives that back, so within one window the cushion, refund and shrugs never sum past the loss. Across windows a cushion rounds up in each,
     and one played after the refund paid recuts the start's standing, so the sum can drift up by a unit a window: #860 asks the owner.
     Tidied first, so 10.499999 of float noise is not 10. */
  const standingNow = (1 - debate.cushioned) * shrugsCancelled(standing, voices, settings, multiplier);
  return Math.floor(Math.round(standingNow * 1e6) / 1e6);
}

export const tweener: ClassRules = {
  key: 'tweener',
  name: 'Tweener',
  reads: READS,
  earn: (input, settings) => [
    ...input.standings
      .map((s): Earning => ({ reason: 'tweener.splitTheRoom', amount: settings.vote * 2 * (smallerSide(s.now) - smallerSide(s.before)), act: s.act, at: s.at, fromReactions: true }))
      .filter((e) => !nothing(e.amount)),
    ...input.cardsPlayed
      .flatMap((c) => (c.onOthers && c.drawnAfter ? [{ card: c, drawn: c.drawnAfter }] : []))
      .filter(({ drawn }) => !nothing(smallerSide(drawn.now)))
      .sort((a, b) => a.card.at - b.card.at)
      .map(({ card, drawn }, n): Earning => ({ reason: 'tweener.stirredThePot', amount: settings.vote * 2 * smallerSide(drawn.now) * settings.halving ** n, act: card.act, at: drawn.at })),
    ...input.received
      .filter((r) => SHRUG.includes(r.quadrant))
      .map((r): Earning => ({ reason: 'tweener.shrugged', amount: -HALF * settings.vote * r.votes, act: r.act, quadrant: r.quadrant, at: r.at, kind: r.kind, votes: r.votes })),
    ...fuse(input, settings),
  ],
};

function fuse(input: ClassInput, settings: Settings): Earning[] {
  const { catalyst, voices, returned } = catalystOf(settings);
  const lit = input.debates
    .map((debate) => ({ debate, at: paysAt(debate, settings) }))
    .filter((x): x is { debate: SparkedDebate; at: number } => x.at !== null && x.at >= input.from && x.at < input.to)
    .sort((x, y) => x.at - y.at || (x.debate.act < y.debate.act ? -1 : x.debate.act > y.debate.act ? 1 : 0));
  const litNow = new Set(lit.map((x) => x.debate.act));
  const multiplier = input.multiplier ?? 1;
  const outvoted = input.debates
    .filter((d) => d.placed)
    .map((d): Earning => {
      const paid = d.paid['tweener.outvoted'] ?? 0;
      /* Paid in an earlier window (the tally), or by this stretch's own fuse. A crossing paid by an earlier stretch of this same window is in
         neither, so its refund waits a window and target − paid then catches it up whole. */
      const spent = (d.paid['tweener.litTheFuse'] ?? 0) > 0 || litNow.has(d.act);
      const standing = spent ? refundAt(d, input.to, d.standing.now, settings, multiplier) : 0;
      // The clamp: a stretch that starts once the debate is no longer followed only takes back. The stretch holding that moment is still followed.
      const target = input.from >= d.at + settings.debateDays * DAY ? Math.min(standing, paid) : standing;
      const inside = d.posts.filter((p) => p.at <= input.to);
      const latest = inside[inside.length - 1]?.at ?? input.to;
      return { reason: 'tweener.outvoted', amount: (target - paid) / multiplier, act: d.act, at: latest >= input.from ? latest : input.to, tally: true };
    })
    .filter((e) => !nothing(e.amount));
  return [
    ...lit.map(({ debate, at }, i): Earning => ({ reason: 'tweener.litTheFuse', amount: catalyst * settings.halving ** i, act: debate.act, at, tally: true, params: { 'tweener.catalystVoices': voices, 'tweener.catalystReturned': returned, debateDays: settings.debateDays } })),
    ...outvoted,
  ];
}
