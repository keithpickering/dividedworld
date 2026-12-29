/**
 * Summons: when a persona answers one (the summoned staff design, section 2). A persona online takes its own pace over a reply that waits on it: a wait drawn between its least and
 * its most minutes, seeded from the persona and the reply, so every run of the minute works out the same time and none has to be stored. Pure: the caller hands the clock in.
 */
import { seededRng } from './pool.ts';
import type { AwakeSession, OpenThread } from './turns.ts';

/** A persona's pace, in whole minutes: it answers no sooner than `least` after a summons and no later than `most`. */
export interface Pace { readonly least: number; readonly most: number }

/** The pace of a persona whose file gives none. */
export const DEFAULT_PACE: Pace = Object.freeze({ least: 1, most: 4 });
/** How long a thread waits after a call that failed before it is asked again. */
export const FAILED_WAIT_MS = 5 * 60_000;
/** The longest pace a persona may have: a visit is short, and a summons that waits past it waits for the next. */
const PACE_MOST = 30;
const MIN = 60_000;

/** What is wrong with a pace, as a sentence, or null where it is one. */
export function paceProblem(pace: unknown): string | null {
  const shape = `it is { least, most }, whole minutes from 0 to ${PACE_MOST}, least not above most`;
  if (typeof pace !== 'object' || pace === null || Array.isArray(pace)) return shape;
  const given = pace as Record<string, unknown>;
  const stray = Object.keys(given).find((k) => k !== 'least' && k !== 'most');
  if (stray !== undefined) return `${shape}; "${stray}" is not one of its fields`;
  const whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= PACE_MOST;
  const { least, most } = given;
  if (!whole(least) || !whole(most) || least > most) return shape;
  return null;
}

/** The later of the times that are times; 0 where neither is, which has long passed: a time that cannot be read never leaves a summons waiting for ever. */
const laterOf = (...times: number[]): number => Math.max(0, ...times.filter(Number.isFinite));

/** When the persona answers a reply (epoch milliseconds): its drawn wait after the later of the reply (`at`) and the start of its visit (`onlineSince`). */
export function dueAt(s: { staff: string; act: string; at: number; onlineSince: number; pace: Pace }): number {
  const least = s.pace.least * MIN;
  const most = s.pace.most * MIN;
  const draw = seededRng(`kayfabb-summons:${s.staff}:${s.act}`)();
  return laterOf(s.at, s.onlineSince) + least + Math.floor(draw * (most - least + 1));
}

/**
 * The threads to answer now: of the persona's waiting replies, any one due makes the whole thread due, with every reply it had. A persona with no session open has none,
 * and a thread whose last call failed waits `FAILED_WAIT_MS`. A visit counts from the earliest start of the persona's open sessions. The order is the order given.
 */
export function dueThreads(open: readonly OpenThread[], sessions: readonly AwakeSession[], paceOf: (staff: string) => Pace, now: number): OpenThread[] {
  const since = new Map<string, number>();
  for (const s of sessions) {
    const start = Date.parse(s.startsAt);
    const had = since.get(s.staff);
    since.set(s.staff, had === undefined || Number.isNaN(had) || start < had ? start : had);
  }
  return open.filter((o) => {
    const onlineSince = since.get(o.staff);
    if (onlineSince === undefined) return false;
    // A time that cannot be read compares false, so it holds nothing back.
    if (o.failedAt != null && now - Date.parse(o.failedAt) < FAILED_WAIT_MS) return false;
    const pace = paceOf(o.staff);
    return o.replies.some((r) => dueAt({ staff: o.staff, act: r.act, at: Date.parse(r.at), onlineSince, pace }) <= now);
  });
}
