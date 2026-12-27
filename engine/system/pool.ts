/**
 * The posting pool's daily pick (the staff roster design, sections 4 to 6; its plan, Task 9), in plain code. The steps, none of
 * them a model's (the back-off and the joiners after the first are the staff loop's):
 *
 *   candidates(signals, roster, memories, phase, ctx)   who has a reason to post today, and about what
 *   backOff(candidates, chains, keep, day)              a reason that quotes a long run of staff posts is kept by odds, re-aimed or left out
 *   joiners(chains, roster, ctx, keep, day, backedOff)  a long run of staff posts is by odds a reason for a persona outside it to post there
 *   priority(tally)                                      how loudly the crowd answers a persona's posts
 *   pick(candidates, priorities, allowance, ...)         who posts, at most once each, up to the day's allowance
 *
 * Every input is public play. The signals are `pool_signals` (supabase/migrations/0088_pool_signals.sql), which the digest role
 * computes without who owns a character, a class or who reacted; a persona's memory and office are facts about a staff character,
 * who has no owner. Nothing here reads a private fact ("A response never proves a private fact"). A seeded random number breaks
 * ties, seeded from the day, so a run repeated on the same day picks the same.
 *
 * Portable by construction: no vendor client is imported, and the engine knows no instance.
 */
import type { PoolSettings, Persona, Settings } from '../rules/types.ts';
import type { Memory } from './memory.ts';
import { phaseAt, type SeasonSpan } from './phases.ts';

/** `mentioned` (the staff mentions design, section 1), the design's eight triggers (section 6) and the staff loop's `chain` (its design, section 3), a fixed list: adding one is engine work in a plan. */
export const TRIGGERS = ['mentioned', 'named', 'quoted', 'legacy', 'successorStumbles', 'oldFlame', 'homeTurf', 'seasonTurn', 'hotOnBeat', 'chain'] as const;
export type PoolTrigger = (typeof TRIGGERS)[number];
/** The triggers an instance's settings must give a strength. `mentioned` and `chain` are the two they need not: without one, `strengthOf` gives the engine's own.
 * Both stay optional: a stored or imported `pool` row written before the trigger existed has no such key, and requiring one would refuse that row until a seed ran. */
export type SettingTrigger = Exclude<PoolTrigger, 'mentioned' | 'chain'>;

/** The engine's default strengths: the first five outrank the last three, and `mentioned` outranks them all. An instance's settings may carry any whole number from 1. */
export const DEFAULT_STRENGTHS: Readonly<Record<SettingTrigger, number>> = Object.freeze({
  named: 5, quoted: 5, legacy: 5, successorStumbles: 5, oldFlame: 5, homeTurf: 2, seasonTurn: 2, hotOnBeat: 2,
});

/* ----------------------------------------------------------------------------------------------------- the signals ---- */

/** A post in the window that tags, names, or replies to a post of, a persona (`mentioned`, `named`, `quoted`); `n` is the persona's total before the cap of five newest. */
export interface PostSignal { readonly staff: string; readonly act: string; readonly thread: string; readonly n: number }

/** A move ended or kept that is not the current Boss's own making (`legacy`): `staff` its owner at the Act, `maker` the writer. */
export interface LegacySignal {
  readonly staff: string;
  readonly maker: string;
  readonly move: string;
  readonly act: string;
  /** The thread of `act`, which is the move's own thread. */
  readonly thread: string;
  /** The end's reason (met, expired, reversed, superseded, spent) or `kept`. */
  readonly how: string;
  readonly n: number;
}

/** An admin's reversal of one of the current Boss's moves. */
export interface ReversalSignal { readonly staff: string; readonly move: string; readonly act: string; readonly thread: string }

/** A season handover that landed in the window. */
export interface HandoverSignal {
  readonly season: number;
  readonly outgoing: string | null;
  readonly boss: string | null;
  readonly how: string;
  readonly at: string;
  /** The new Boss's arrival post and its thread; both null where the arrival was not said (it is best effort). */
  readonly act: string | null;
  readonly thread: string | null;
}

/** One of the window's hottest threads. `boardMaker` is null until an Act records a board's creation. */
export interface HotSignal {
  readonly thread: string;
  readonly board: string;
  readonly heat: number;
  readonly starter: string | null;
  readonly starterStaff: string | null;
  readonly staffStarted: boolean;
  /** Each of the ten most frequent authors, with `top`: that author's most reacted post in the thread inside the window (a tie to the newer; a post under a live totals veil counts none). */
  readonly authors: readonly { readonly character: string; readonly posts: number; readonly top: string | null }[];
  /** The thread's two most reacted posts in the window, by two different characters, by the same order. */
  readonly tops: readonly { readonly act: string; readonly character: string }[];
  readonly boardMaker: string | null;
}

/** A persona's posts in the last `priorityDays` and the public tallies on them. */
export interface TallySignal { readonly staff: string; readonly posts: number; readonly reactions: number }

/** What `pool_signals(since, until)` returns, as its migration documents it. */
export interface PoolSignals {
  /** Posts that tag a persona. Absent where the database does not list them yet: none. */
  readonly mentioned?: readonly PostSignal[];
  readonly named: readonly PostSignal[];
  readonly quoted: readonly PostSignal[];
  readonly legacy: readonly LegacySignal[];
  readonly reversals: readonly ReversalSignal[];
  readonly handovers: readonly HandoverSignal[];
  readonly hot: readonly HotSignal[];
  readonly tallies: readonly TallySignal[];
}

/* ---------------------------------------------------------------------------------------------------- candidates ---- */

/** The offices whose posts the pool pays for: every one that writes. A waiting persona is not debuted, a benched one is silent. */
export const POSTING_OFFICES = ['boss', 'mod', 'member'] as const;
export type PostingOffice = (typeof POSTING_OFFICES)[number];

/** A reason for a persona to post: where, about which post (if any), and the Act that set it off (if any). */
export interface Candidate {
  readonly staff: string;
  /** The office the persona holds now, read once from `ctx.offices` where `candidates` checks that it posts: the frame its prompt is set in. */
  readonly office: PostingOffice;
  readonly trigger: PoolTrigger;
  /**
   * The thread the reply goes in: the trigger's own. Null only where the trigger has no thread: a stumble from the Boss entering its
   * meltdown (a phase crossing, no Act), or a handover whose arrival was not said. Task 10 treats a thread-null pick as a thread start
   * when the week's thread share allows one, and skips it otherwise.
   */
  readonly thread: string | null;
  /**
   * The post the reply quotes: the Act that set it off where it has a thread (a post, a move's end or keep, a reversal, an arrival); else null.
   * For the hot triggers it is the flame's (`oldFlame`) or the thread's (`homeTurf`, `hotOnBeat`) most reacted post in the window.
   */
  readonly quoting: string | null;
  /** The Act that set it off, a post or a move's end, a keep, a reversal; null where none did. For the hot triggers it equals `quoting`. */
  readonly act: string | null;
  /** The character the trigger is about: the flame for `oldFlame`; null for every other trigger. */
  readonly subject: string | null;
  /** The thread is on The System's board, which takes no reply: this post is a spin off `act`, or it is not posted. */
  readonly mustSpin: boolean;
  /** The back-off turned this reason into a reply to a player's post nobody answered (`backOff`): `quoting` and `act` are that post. Absent on every other candidate. */
  readonly reaimed?: boolean;
}

/** The season and the window `successorStumbles` reads, with the two staff it turns on. */
export interface PoolPhase {
  readonly season: SeasonSpan;
  /** The window, in epoch milliseconds: [since, until). */
  readonly since: number;
  readonly until: number;
  readonly settings: Pick<Settings, 'phases'>;
  /** The staff key of the current Boss, and of the Boss before it (whom the Boss's stumble touches); either may be null. */
  readonly boss: string | null;
  readonly predecessor: string | null;
}

/** What the pick knows about the board that the signals do not carry. */
export interface PoolContext {
  /** Each persona's office now (`staff_office_now`): boss, mod, member, benched or waiting. */
  readonly offices: Readonly<Record<string, string>>;
  /** A board's id, as `hot` names it, to its slug, as `persona.beats` names it. */
  readonly boards: Readonly<Record<string, string>>;
  /** A persona's staff key to its character's id, as `hot.authors` and memory opinions name characters. */
  readonly characters: Readonly<Record<string, string>>;
  /** Threads a staff character is locked out of (`pool_context`'s `lockouts`): staff character id and thread id. */
  readonly lockouts: readonly { readonly staff: string; readonly thread: string }[];
  /** Threads on The System's board (`on_system_board`). Absent: none. */
  readonly systemThreads?: ReadonlySet<string>;
}

/** An opinion at or above this is a favorite for `oldFlame`; a grudge is any grudge the memory holds. */
export const FAVORITE_SCORE = 3;

export function candidates(
  signals: PoolSignals,
  roster: readonly Persona[],
  memories: Readonly<Record<string, Memory | undefined>>,
  phase: PoolPhase,
  ctx: PoolContext,
): Candidate[] {
  const byKey = new Map(roster.map((p) => [p.key, p]));
  const officeOf = (key: string | null | undefined): PostingOffice | null => {
    const office = key != null && byKey.has(key) ? ctx.offices[key] : undefined;
    return (POSTING_OFFICES as readonly string[]).includes(office ?? '') ? (office as PostingOffice) : null;
  };
  const out: Candidate[] = [];
  // A locked-out persona cannot post in that thread; a candidate with no thread (a thread start) is never dropped.
  const locked = new Set(ctx.lockouts.map((l) => JSON.stringify([l.staff, l.thread])));
  // A thread on The System's board takes no reply: a persona's candidate there is a spin off its Act (`mustSpin`), for a voice that can give a title and an Act to spin off; else it is dropped.
  const onSystem = ctx.systemThreads ?? new Set<string>();
  const add = (staff: string | null | undefined, trigger: PoolTrigger, thread: string | null, quoting: string | null, act: string | null, subject: string | null = null) => {
    const office = officeOf(staff);
    if (staff == null || office === null || (thread !== null && locked.has(JSON.stringify([ctx.characters[staff], thread])))) return;
    const mustSpin = thread !== null && onSystem.has(thread);
    if (mustSpin && (act === null || byKey.get(staff)!.voice !== 'chat')) return;
    out.push({ staff, office, trigger, thread, quoting, act, subject, mustSpin });
  };

  for (const s of signals.mentioned ?? []) add(s.staff, 'mentioned', s.thread, s.act, s.act);
  for (const s of signals.named) add(s.staff, 'named', s.thread, s.act, s.act);
  for (const s of signals.quoted) add(s.staff, 'quoted', s.thread, s.act, s.act);
  // Legacy is the maker's: the persona that wrote the move in an earlier reign, whoever owns it now.
  for (const s of signals.legacy) add(s.maker, 'legacy', s.thread, s.act, s.act);

  // Successor stumbles is the Boss before the current one watching it fall: the current Boss entering its meltdown inside the window,
  // or an admin reversing one of its moves.
  if (phase.predecessor !== null && phase.predecessor !== phase.boss) {
    const bossPersona = phase.boss === null ? undefined : byKey.get(phase.boss);
    const at = (t: number) => phaseAt(phase.season, t, phase.settings, bossPersona).phase;
    if (phase.until > phase.since && at(phase.since) !== 'meltdown' && at(phase.until - 1) === 'meltdown') {
      add(phase.predecessor, 'successorStumbles', null, null, null);
    }
    for (const r of signals.reversals) add(phase.predecessor, 'successorStumbles', r.thread, r.act, r.act);
  }

  // Season turn: a handover. The outgoing Boss, now a member, has a say, replying to the arriving Boss's announcement (a duty, not the pool's) where it was said.
  for (const h of signals.handovers) add(h.outgoing, 'seasonTurn', h.thread, h.act, h.act);

  for (const hot of signals.hot) {
    // The thread's most reacted post that is not the persona's own: the first of `tops`; none where only the persona posted.
    const topFor = (staff: string | null | undefined) => hot.tops.find((t) => t.character !== (staff == null ? undefined : ctx.characters[staff]))?.act ?? null;
    const addTop = (staff: string | null | undefined, trigger: PoolTrigger) => {
      const top = topFor(staff);
      if (top !== null) add(staff, trigger, hot.thread, top, top);
    };
    // Home turf: a thread a persona started, or a board it made, is hot.
    if (hot.staffStarted) addTop(hot.starterStaff, 'homeTurf');
    addTop(hot.boardMaker, 'homeTurf');
    // Old flame: a character its memory names as a favorite or a grudge wrote one of the day's hottest posts (and it is not its own).
    for (const p of roster) {
      const m = memories[p.key];
      if (!m) continue;
      const own = ctx.characters[p.key];
      const flames = new Set([...m.opinions.filter((o) => o.score >= FAVORITE_SCORE).map((o) => o.character), ...m.grudges.map((g) => g.character)]);
      // One candidate per flame, each quoting that flame's top post; `pick` keeps the persona's best.
      for (const a of hot.authors) if (flames.has(a.character) && a.character !== own && a.top !== null) add(p.key, 'oldFlame', hot.thread, a.top, a.top, a.character);
    }
    // Hot on its beat: a thread on a board of its beats is among the day's hottest.
    const slug = ctx.boards[hot.board];
    if (slug !== undefined) for (const p of roster) if (p.beats.includes(slug)) addTop(p.key, 'hotOnBeat');
  }

  const seen = new Set<string>();
  return out.filter((c) => {
    const k = JSON.stringify([c.staff, c.trigger, c.thread, c.quoting, c.act, c.subject]);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/* ------------------------------------------------------------------------------------------------------ priority ---- */

/** A persona with fewer posts than this in the window has too little history to rank: it counts as new. */
export const NEW_POSTS_BELOW = 3;

/**
 * The least a priority scores as, so a trigger's strength still counts for a persona the crowd ignores (or one with no history), whose
 * reactions per post would otherwise make every score zero and every strength moot: one reaction a post, a modest crowd.
 */
export const PRIORITY_FLOOR = 1;

export interface Priority {
  /** Reactions per post, every kind of reaction counted alike; 0 for a persona with no posts. */
  readonly value: number;
  /** Fewer than `NEW_POSTS_BELOW` posts in the window. */
  readonly isNew: boolean;
}

export function priority(tally: { readonly posts: number; readonly reactions: number }): Priority {
  const posts = Math.max(tally.posts, 0);
  return { value: posts > 0 ? Math.max(tally.reactions, 0) / posts : 0, isNew: posts < NEW_POSTS_BELOW };
}

/** Each persona's priority, by staff key, from `pool_signals`'s tallies. */
export function priorities(tallies: readonly TallySignal[]): Record<string, Priority> {
  return Object.fromEntries(tallies.map((t) => [t.staff, priority(t)]));
}

/* ----------------------------------------------------------------------------------------------------- allowance ---- */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Today's posts: what is left of the week's pool over the days left in the week (Monday to Sunday, UTC, today counted), rounded down,
 * and never below 0. A spent week gives 0; the remainder a floor leaves rolls into the days after.
 */
export function allowance(spentThisWeek: number, weekly: number, today: number): number {
  const sinceMonday = (new Date(today).getUTCDay() + 6) % 7;
  const daysLeft = 7 - sinceMonday;
  return Math.max(Math.floor((weekly - spentThisWeek) / daysLeft), 0);
}

/** The UTC day of an instant, `YYYY-MM-DD`: what `pool_spends` keys a day by and `dayRng` seeds from. */
export function dayOf(now: number): string {
  return new Date(Math.floor(now / DAY_MS) * DAY_MS).toISOString().slice(0, 10);
}

/* -------------------------------------------------------------------------------------------------------------- rng ---- */

/** A random number generator in [0, 1): mulberry32 over a string's hash (xmur3), so the same seed gives the same sequence anywhere. */
export function seededRng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = (Math.imul(h ^ (h >>> 16), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The generator for a day, so a rerun on the same day picks the same. */
export const dayRng = (day: string): (() => number) => seededRng(`kayfabb-pool:${day}`);

/** The generator for a persona's sessions on a day (the chattier staff design), so a rerun draws the same visits. */
export const sessionRng = (day: string, key: string): (() => number) => seededRng(`kayfabb-sessions:${day}:${key}`);

/* ---------------------------------------------------------------------------------------------------------- back-off ---- */

/** One of `pool_chains`'s objects: a post, its thread, how many staff posts in a row a reply to it would sit on, their authors, and the player's post nobody answered (null where none). */
export interface Chain { readonly act: string; readonly thread: string; readonly depth: number; readonly authors: readonly string[]; readonly reaim: string | null }

/**
 * The odds a reason to quote a post of chain depth `depth` is kept: `keep` to the power `depth`, so a reply to a player (depth 0) is never backed off and each
 * staff post in a row halves the odds at 0.5. A `keep` of 1 or more backs nothing off and 0 or less backs off every reason at depth 1 and deeper, so the setting's
 * two ends are exact rather than a rounding of the power.
 */
export function keepOdds(depth: number, keep: number): number {
  if (depth < 1 || keep >= 1) return 1;
  if (keep <= 0) return 0;
  return keep ** depth;
}

/** A persona and thread whose reasons were backed off: `reaimed` when the persona kept a re-aim there, else `dropped`; `depth` the deepest chain it backed off from. */
export interface BackedOff { readonly staff: string; readonly thread: string; readonly depth: number; readonly outcome: 'reaimed' | 'dropped' }

/**
 * The back-off (the staff loop's design, sections 1 and 2): a core's reason to quote a post of chain depth `d` is kept with odds `keepOdds(d, keep)`. The draw is
 * seeded on the day, the persona and the thread, so a rerun decides the same, the list's order does not matter, and a persona with three reasons in one thread gets one
 * draw, not three chances. A reason not kept whose quoted post's chain names a `reaim` (a player's post nobody answered) becomes a reply to that post instead; one
 * persona takes a re-aim at a post once, and where several personas would re-aim at the same post the one with the lowest seeded draw keeps it. The rest are left out.
 *
 * Left alone: a reason with no post to quote, a post with no chain or a chain of depth 0, a spin off The System's board (`mustSpin`: it opens a thread and answers
 * nothing) and a `chain` trigger (the pull on a core outside a chain is itself the reason).
 * Returns the candidates in the order given, kept as they are, changed into a re-aim or left out, and a record of each persona and thread backed off. Pure.
 */
export function backOff(
  cands: readonly Candidate[],
  chains: readonly Chain[],
  keep: number,
  day: string,
): { readonly kept: Candidate[]; readonly backedOff: BackedOff[] } {
  // A post listed twice is read from its first entry.
  const byAct = new Map<string, Chain>();
  for (const c of chains) if (!byAct.has(c.act)) byAct.set(c.act, c);
  const draws = new Map<string, number>();
  const drawFor = (staff: string, thread: string | null) => {
    const k = JSON.stringify([staff, thread]);
    if (!draws.has(k)) draws.set(k, seededRng(`kayfabb-backoff:${day}:${staff}:${thread ?? ''}`)());
    return draws.get(k)!;
  };
  // Each candidate: untouched, or not kept at the depth of its own quoted post, with the post it could be re-aimed at.
  type Slot = { readonly c: Candidate; readonly depth?: number; readonly reaim?: string | null };
  const slots: Slot[] = cands.map((c) => {
    const chain = c.quoting === null ? undefined : byAct.get(c.quoting);
    if (chain === undefined || chain.depth < 1 || c.mustSpin || c.trigger === 'chain') return { c };
    if (drawFor(c.staff, c.thread) < keepOdds(chain.depth, keep)) return { c };
    return { c, depth: chain.depth, reaim: chain.reaim };
  });
  // A persona's re-aims at one post collapse to its first; of the personas re-aiming at a post, the lowest seeded draw keeps it.
  const reaimKey = (staff: string, post: string) => JSON.stringify([staff, post]);
  const firstOf = new Map<string, Slot>();
  const winner = new Map<string, { readonly staff: string; readonly n: number }>();
  for (const s of slots) {
    if (s.reaim == null || firstOf.has(reaimKey(s.c.staff, s.reaim))) continue;
    firstOf.set(reaimKey(s.c.staff, s.reaim), s);
    const n = seededRng(`kayfabb-reaim:${day}:${s.reaim}:${s.c.staff}`)();
    const best = winner.get(s.reaim);
    if (best === undefined || n < best.n) winner.set(s.reaim, { staff: s.c.staff, n });
  }
  const kept: Candidate[] = [];
  const back = new Map<string, { staff: string; thread: string; depth: number; outcome: 'reaimed' | 'dropped' }>();
  for (const s of slots) {
    if (s.depth === undefined) { kept.push(s.c); continue; }
    const k = JSON.stringify([s.c.staff, s.c.thread]);
    const entry = back.get(k) ?? { staff: s.c.staff, thread: s.c.thread ?? '', depth: 0, outcome: 'dropped' as const };
    entry.depth = Math.max(entry.depth, s.depth);
    back.set(k, entry);
    if (s.reaim != null && firstOf.get(reaimKey(s.c.staff, s.reaim)) === s && winner.get(s.reaim)?.staff === s.c.staff) {
      kept.push({ ...s.c, quoting: s.reaim, act: s.reaim, subject: null, reaimed: true });
      entry.outcome = 'reaimed';
    }
  }
  return { kept, backedOff: [...back.values()] };
}

/* ------------------------------------------------------------------------------------------------------------ joiners ---- */

/** A `chain` candidate's strength where the settings give it none (the staff loop's design, section 3): the engine's default for a strong reason. */
export const CHAIN_STRENGTH = 5;

/** A `mentioned` candidate's strength where the settings give it none (the staff mentions design, section 1): above every other default. */
export const MENTIONED_STRENGTH = 8;

/** A trigger's strength: the settings' own, else the engine's for the two they may leave out. Every reader of the pool's strengths reads them here. */
export function strengthOf(settings: Pick<PoolSettings, 'strengths'>, trigger: PoolTrigger): number {
  return settings.strengths[trigger] ?? (trigger === 'mentioned' ? MENTIONED_STRENGTH : trigger === 'chain' ? CHAIN_STRENGTH : 0);
}

/**
 * The odds a chain of depth `depth` pulls a persona outside it: one less the odds that the run would have gone on a post sooner (`keepOdds(depth - 1, keep)`),
 * so they rise as the chain deepens, and are 0 below depth 2 and with a `keep` of 1.
 */
export function joinOdds(depth: number, keep: number): number {
  return depth < 2 ? 0 : 1 - keepOdds(depth - 1, keep);
}

/**
 * The pull on a persona outside a chain (the staff loop's design, section 3): for each thread among the chains, off The System's board, its deepest chain (a tie
 * to the lower `act`) is by `joinOdds` a `chain` reason to post there for each persona in a posting office who is not one of its authors and is not locked out of
 * the thread. No persona is marked for it. The draw is seeded on the day, the persona and the thread alone, so a rerun decides the same and the chains' order does not
 * matter, and a persona gets at most one a thread. The chains are the ones the caller has in hand (those of the posts the day's candidates quote). A persona
 * `backOff` dropped or re-aimed in a thread that day (`backedOff`) is not pulled back into it. Pure.
 */
export function joiners(
  chains: readonly Chain[],
  roster: readonly Persona[],
  ctx: PoolContext,
  keep: number,
  day: string,
  backedOff: readonly BackedOff[] = [],
): Candidate[] {
  const deepest = new Map<string, Chain>();
  for (const c of chains) {
    const held = deepest.get(c.thread);
    if (held === undefined || c.depth > held.depth || (c.depth === held.depth && byUnit(c.act, held.act) < 0)) deepest.set(c.thread, c);
  }
  const locked = new Set(ctx.lockouts.map((l) => JSON.stringify([l.staff, l.thread])));
  const backed = new Set(backedOff.map((b) => JSON.stringify([b.staff, b.thread])));
  const out: Candidate[] = [];
  for (const [thread, chain] of [...deepest].sort((a, b) => byUnit(a[0], b[0]))) {
    if (ctx.systemThreads?.has(thread)) continue;
    const odds = joinOdds(chain.depth, keep);
    for (const { key: staff } of roster) {
      const office = ctx.offices[staff];
      if (!(POSTING_OFFICES as readonly string[]).includes(office ?? '') || chain.authors.includes(staff)) continue;
      if (locked.has(JSON.stringify([ctx.characters[staff], thread])) || backed.has(JSON.stringify([staff, thread]))) continue;
      if (seededRng(`kayfabb-join:${day}:${staff}:${thread}`)() >= odds) continue;
      out.push({ staff, office: office as PostingOffice, trigger: 'chain', thread, quoting: chain.act, act: chain.act, subject: null, mustSpin: false });
    }
  }
  return out;
}

/* ------------------------------------------------------------------------------------------------------------- pick ---- */

export interface PoolPick {
  readonly staff: string;
  readonly office: PostingOffice;
  readonly trigger: PoolTrigger;
  readonly thread: string | null;
  readonly quoting: string | null;
  readonly act: string | null;
  /** The character the trigger is about (the flame for `oldFlame`), else null. */
  readonly subject: string | null;
  /** This post starts a thread (the day's highest scorer that is neither a re-aim nor a `chain` pick, while the week has a thread left). `thread` and `quoting` are its reply, should no board serve. */
  readonly startThread: boolean;
  /** The post may carry a card play, which costs one more slot of the pool: set on the top scorers, as many as slots remain. */
  readonly cardSlot: boolean;
  /** The pick's thread is on The System's board and it is the day's thread start: it spins off `act`. */
  readonly mustSpin: boolean;
  /** The pick's candidate was re-aimed by the back-off: its prompt says why it is posting, and that the staff's own back-and-forth is not the subject. */
  readonly reaimed: boolean;
}

/** What the pick reads of the pool's settings. */
export type PoolPickSettings = Pick<PoolSettings, 'strengths' | 'holdback'>;

export interface Picked {
  readonly picks: readonly PoolPick[];
  /** What remains of the day's allowance after the posts: the slots cards may take. */
  readonly cardSlots: number;
}

const key = (s: string | null) => s ?? '';
/** Code-unit order, never the locale's: two platforms must sort the same keys the same way, or one day's seed picks two winners. */
export const byUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function pick(
  cands: readonly Candidate[],
  priorityOf: Readonly<Record<string, Priority | undefined>>,
  allowanceToday: number,
  threadsLeft: number,
  rng: () => number,
  pool: PoolPickSettings,
): Picked {
  const slots = Math.max(Math.floor(allowanceToday), 0);
  // The candidates in a fixed order, each given its tie-breaker from the one generator, so the same day and the same candidates pick
  // the same whatever order they arrive in.
  const ordered = [...cands].sort((a, b) => byUnit(key(a.staff), key(b.staff)) || byUnit(a.trigger, b.trigger)
    || byUnit(key(a.thread), key(b.thread)) || byUnit(key(a.quoting), key(b.quoting)) || byUnit(key(a.act), key(b.act))
    || byUnit(key(a.subject), key(b.subject)));
  const scored = ordered.map((c) => {
    const p = priorityOf[c.staff];
    return { c, tie: rng(), isNew: p === undefined ? true : p.isNew, score: strengthOf(pool, c.trigger) * Math.max(p?.value ?? 0, PRIORITY_FLOOR) };
  });
  const better = (a: (typeof scored)[number], b: (typeof scored)[number]) => b.score - a.score || b.tie - a.tie;
  // The picks of the candidates still in the running, each with the tie drawn for it above.
  const choose = (live: readonly (typeof scored)[number][]) => {
    // One per persona: its best candidate.
    const best = new Map<string, (typeof scored)[number]>();
    for (const s of live) {
      const held = best.get(s.c.staff);
      if (!held || better(s, held) < 0) best.set(s.c.staff, s);
    }
    const ranked = [...best.values()].sort(better);
    // The holdback: a share of the day's posts goes to personas with little history first; what none of them fills goes back to the rest.
    const reserve = Math.min(Math.ceil(Math.round(slots * pool.holdback * 1e9) / 1e9), slots);
    const fromNew = ranked.filter((s) => s.isNew).slice(0, reserve);
    const taken = new Set(fromNew);
    return [...fromNew, ...ranked.filter((s) => !taken.has(s)).slice(0, slots - fromNew.length)].sort(better);
  };
  // The day's thread start goes to the first pick that is neither a re-aim nor a `chain` pick, which both always reply: a re-aim answers a player, and a chain
  // is a reason to post in that thread.
  const starter = (ranked: readonly (typeof scored)[number][]) => ranked.findIndex((s) => s.c.reaimed !== true && s.c.trigger !== 'chain');
  // A must-spin candidate posts only as the day's one thread start: with no thread left none can, and one that lands anywhere but that place is removed
  // and the picks made again, over the same ties, so a persona it displaced posts by its next best.
  let live = threadsLeft > 0 ? scored : scored.filter((s) => !s.c.mustSpin);
  let chosen = choose(live);
  const displaced = () => chosen.findIndex((s, i) => s.c.mustSpin && i !== starter(chosen));
  for (let past = displaced(); past >= 0; past = displaced()) {
    const out = chosen[past]!;
    live = live.filter((s) => s !== out);
    chosen = choose(live);
  }
  const cardSlots = slots - chosen.length;
  const start = threadsLeft > 0 ? starter(chosen) : -1;
  const picks = chosen.map((s, i): PoolPick => ({
    staff: s.c.staff, office: s.c.office, trigger: s.c.trigger, thread: s.c.thread, quoting: s.c.quoting, act: s.c.act, subject: s.c.subject,
    startThread: i === start,
    cardSlot: i < cardSlots,
    mustSpin: s.c.mustSpin,
    reaimed: s.c.reaimed === true,
  }));
  return { picks, cardSlots };
}

/** Where a pick posts. */
export type PickPlace =
  /** A spin off `pick.act`: the database places it in that Act's thread, so no board is named. */
  | { readonly kind: 'spin' }
  /** A plain thread start on that board. */
  | { readonly kind: 'start'; readonly board: string }
  /** A reply in `pick.thread`, quoting `pick.quoting`. */
  | { readonly kind: 'reply' }
  | { readonly kind: 'skip'; readonly why: string };

/**
 * Where a pick posts: a thread start (the pick's thread-null stumble, or the day's thread-start pick (`startThread`: the top scorer that is neither a re-aim nor a `chain` pick), while the week has a thread left and the persona
 * has a voice that can give a title) is a spin of its Act where it has one, in the Act's thread and on its board; else a plain start on a beats board
 * (`beatsBoard`, null where the persona has none); else a reply in its trigger's thread. A thread on The System's board takes no reply, so a pick that
 * would reply there is skipped: a pick kept before spins were required reaches here as any other.
 */
export function placePick(
  pick: Pick<PoolPick, 'startThread' | 'thread' | 'act'>,
  at: { readonly system: boolean; readonly threadsLeft: number; readonly voice: 'chat' | 'oldVoice'; readonly beatsBoard: string | null },
): PickPlace {
  const mayStart = (pick.startThread || pick.thread === null) && at.threadsLeft > 0 && at.voice === 'chat';
  if (mayStart && pick.act !== null && pick.thread !== null) return { kind: 'spin' };
  if (mayStart && at.beatsBoard !== null) return { kind: 'start', board: at.beatsBoard };
  if (pick.thread === null) return { kind: 'skip', why: at.threadsLeft > 0 ? 'no board on its beats to start a thread on' : 'no thread to reply in, and the week has no thread left' };
  if (at.system) return { kind: 'skip', why: "a thread on The System's board takes no reply, and this pick does not spin off it" };
  return { kind: 'reply' };
}
