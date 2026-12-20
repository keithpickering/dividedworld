/**
 * The catching toys' game (docs/plans/2026-12-19-adflock-toys-plan.md, Task 9), pure: ready until the first press, playing from it, won
 * at the toy's hits, timed out when its seconds run out (a toy with no seconds never does). The clock starts at the first press, hit or
 * miss; every function returns the next game and leaves the one it was given as it was. Where the target shows and what a pointer
 * crosses are here too, so the screen only draws them.
 */
import type { Toy } from '../../ads.ts';

export type CatchToy = Extract<Toy, { kind: 'catch' }>;
export type CatchPhase = 'ready' | 'playing' | 'won' | 'timeout';
export interface Catch {
  readonly toy: CatchToy;
  readonly phase: CatchPhase;
  readonly hits: number;
  readonly misses: number;
  /** When the first press was made, in the caller's milliseconds; null while ready. */
  readonly started: number | null;
}

/** How many holes the whack game has, and how long the target stays up and then down. */
export const HOLES = 6;
export const UP_MS = 900;
export const DOWN_MS = 400;

export const catchGame = (toy: CatchToy): Catch => ({ toy, phase: 'ready', hits: 0, misses: 0, started: null });

const over = (c: Catch): boolean => c.phase === 'won' || c.phase === 'timeout';
const limit = (c: Catch): number | null => (c.toy.seconds === null ? null : c.toy.seconds * 1000);

/** Whole seconds left, rounded up; null with no limit. A game not begun has all its seconds. */
export function left(c: Catch, now: number): number | null {
  const ms = limit(c);
  if (ms === null) return null;
  if (c.started === null) return c.toy.seconds;
  return Math.max(0, Math.ceil((ms - (now - c.started)) / 1000));
}

/** A game that has run out of its seconds by `now` is timed out; one that is over, ready or unlimited is as it was. */
export function tick(c: Catch, now: number): Catch {
  const ms = limit(c);
  if (c.phase !== 'playing' || ms === null || c.started === null || now - c.started < ms) return c;
  return { ...c, phase: 'timeout' };
}

/** A press: starts the clock if it is the first, then counts. The seconds are checked first, so a press after the limit is a timeout. */
function press(c: Catch, now: number, kind: 'hits' | 'misses'): Catch {
  if (over(c)) return c;
  const started = tick({ ...c, phase: 'playing', started: c.started ?? now }, now);
  if (started.phase === 'timeout') return started;
  const next = { ...started, [kind]: c[kind] + 1 };
  return next.hits >= c.toy.hits ? { ...next, phase: 'won' } : next;
}

export const hit = (c: Catch, now: number): Catch => press(c, now, 'hits');
export const miss = (c: Catch, now: number): Catch => press(c, now, 'misses');

/** A fresh game of the same toy, after a win or a timeout; a game still going is left alone. */
export const again = (c: Catch): Catch => (over(c) ? catchGame(c.toy) : c);

/** The hole the target comes up in next: 0 to 5, never the one it was just in. `random` is in [0, 1). */
export function nextHole(current: number | null, random: () => number): number {
  if (current === null) return Math.min(HOLES - 1, Math.floor(random() * HOLES));
  const k = Math.min(HOLES - 2, Math.floor(random() * (HOLES - 1)));
  return k >= current ? k + 1 : k;
}

/** Whether the point lies inside the box, its edges included. */
export const crossing = (target: { x: number; y: number; w: number; h: number }, cross: { x: number; y: number }): boolean =>
  cross.x >= target.x && cross.x <= target.x + target.w && cross.y >= target.y && cross.y <= target.y + target.h;
