/**
 * Turns: which of the waiting summonses a run of the summons function answers (the chattier staff design; the summoned staff design), in plain code. A persona with a session open
 * spends turns in it, each answering the waiting replies in one thread. Which of them are due is engine/system/summons.ts's; here are two pure functions:
 *
 *   planTurns(open, sessions, turns, slot)   which turns the caps allow, hottest thread first
 *   pacer(available)                         whether the next turn may start, as each turn's size is learned
 *
 * Every input is public play (a persona's threads, the replies waiting on it, the public reaction total on its turns, the sessions drawn
 * for it): nothing here reads who owns a character, a class or who reacted. A seeded tie-break from the slot makes a rerun of a run plan
 * the same. Portable by construction: no vendor client is imported, and the engine knows no instance.
 */
import type { PoolSettings } from '../rules/types.ts';
import { byUnit, seededRng } from './pool.ts';

/** A reply waiting on a persona's post. `at` is when it was written (ISO), which gives the wait its age. */
export interface WaitingReply { readonly act: string; readonly author: string; readonly at: string }

/** A persona's thread with replies waiting, newest last, and the public reaction total on the persona's turns there. */
export interface OpenThread {
  readonly staff: string;
  readonly thread: string;
  readonly replies: readonly WaitingReply[];
  readonly heat: number;
  /** When the persona's latest call for this thread failed (ISO), or null or absent where its latest did not: the thread waits a while from then. */
  readonly failedAt?: string | null;
}

/** A persona's session open now, with the turns it has spent in it in all and per thread. */
export interface AwakeSession {
  readonly staff: string;
  readonly session: number;
  readonly spent: number;
  readonly spentByThread: Readonly<Record<string, number>>;
  /** The visit's start and end (ISO), the end with what overtime it has gained. A summons is answered counting from the start, and nothing is written past the end. */
  readonly startsAt: string;
  readonly endsAt: string;
  /** The minutes of overtime the visit may still gain (the database's `sessions_awake`). */
  readonly overtimeLeft: number;
}

/** One turn to write: the reply it quotes (the newest waiting) and every reply it answers. */
export interface PlannedTurn {
  readonly staff: string;
  readonly session: number;
  readonly thread: string;
  readonly quoting: string;
  readonly answers: readonly string[];
}

/**
 * The run's turns: personas in session only, ranked by heat, then by how many replies wait, then by the oldest wait,
 * then a tie-break seeded from the slot; one turn per persona per thread, inside `perThread` and `perSession`. Every turn the caps
 * allow is returned, in ranked order; the run decides how many to start (`pacer`).
 */
export function planTurns(
  open: readonly OpenThread[],
  sessions: readonly AwakeSession[],
  turns: PoolSettings['turns'],
  slot: number,
): PlannedTurn[] {
  // A persona's sessions in a fixed order; a turn goes to the first with room.
  const sessionsOf = new Map<string, AwakeSession[]>();
  for (const s of [...sessions].sort((a, b) => a.session - b.session)) {
    const held = sessionsOf.get(s.staff);
    if (held) held.push(s); else sessionsOf.set(s.staff, [s]);
  }
  // The candidates in a fixed order, each given its tie-breaker from the one generator, so the same slot and the same threads plan the
  // same whatever order they arrive in. One per persona per thread.
  const seen = new Set<string>();
  const ordered = open
    .filter((o) => o.replies.length > 0 && sessionsOf.has(o.staff))
    .sort((a, b) => byUnit(a.staff, b.staff) || byUnit(a.thread, b.thread))
    .filter((o) => { const k = `${o.staff}\u0000${o.thread}`; if (seen.has(k)) return false; seen.add(k); return true; });
  const rng = seededRng(`kayfabb-turns:${slot}`);
  const ranked = ordered.map((o) => {
    const oldest = Math.min(...o.replies.map((r) => Date.parse(r.at)));
    return { o, tie: rng(), waiting: o.replies.length, oldest: Number.isNaN(oldest) ? Infinity : oldest };
  }).sort((a, b) => b.o.heat - a.o.heat || b.waiting - a.waiting || a.oldest - b.oldest || b.tie - a.tie);

  const planned: PlannedTurn[] = [];
  const spentNow = new Map<number, number>();
  for (const { o } of ranked) {
    const s = (sessionsOf.get(o.staff) ?? []).find((x) =>
      x.spent + (spentNow.get(x.session) ?? 0) < turns.perSession && (x.spentByThread[o.thread] ?? 0) < turns.perThread);
    if (!s) continue;
    spentNow.set(s.session, (spentNow.get(s.session) ?? 0) + 1);
    planned.push({ staff: o.staff, session: s.session, thread: o.thread, quoting: o.replies.at(-1)!.act, answers: o.replies.map((r) => r.act) });
  }
  return planned;
}

/**
 * Pacing a run by characters. A turn's size is known only after it is built, so the run asks `mayStart()` before each turn and
 * `charge(size)` after it: a turn may start while anything is available (`available > 0`) and may overdraw, so `remaining()` goes negative.
 */
export function pacer(available: number): { mayStart(): boolean; charge(size: number): void; remaining(): number } {
  let left = available;
  return { mayStart: () => left > 0, charge: (size) => { left -= size; }, remaining: () => left };
}
