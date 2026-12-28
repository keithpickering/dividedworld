/**
 * The landing rule of a post's stamp (docs/plans/2026-12-20-press-and-landing-sounds-plan.md, Task 5; the design is
 * docs/plans/2026-12-20-press-and-landing-sounds-design.md, section 4). A post that lands in a thread plays its stamp or shares another's.
 * What it plays and when it shows is one pure function of the thread's last stamp, the clock, the sound's lead and the motion setting. The
 * caller asks it only when a stamp would be heard: otherwise a post shows at once and nothing plays.
 *
 * With motion, a post that lands while a stamp is still ahead joins it: it plays nothing and appears at that stamp. Otherwise it plays
 * the full sound now and appears `leadMs` later, and that stamp is now ahead. Under reduced motion, a post plays the still render and
 * appears at once, unless a stamp is ahead (it appears at that stamp) or one fell less than `leadMs` ago (it appears at once, with no
 * sound). Either way there is at most one stamp each `leadMs` window, however busy the thread.
 *
 * `land` is pure: it is given its clock and reads none, sets no timer and changes no state it is handed. The clock must never run
 * backward (`performance.now()`, not `Date.now()`): a device clock set back an hour would hold every post for an hour, for a stamp already
 * heard. The expectations take the same clock.
 *
 * The expectations are the document's one set, in memory: a form that made or posted to a thread expects it, and the first page of it shown
 * takes the expectation. It is taken once, so Back, Forward and Refresh never replay a landing, and one not taken within
 * LANDING_EXPECT_MS (15 seconds) no longer counts.
 *
 * The engine knows the lead and nothing else of the sound: the instance names the sounds and their lead.
 */

/** The stamp the thread last played or holds ahead: its time, in the clock `land` is given; null before any. */
export interface LandingState { readonly stampAt: number | null }
export const NO_LANDING: LandingState = { stampAt: null };

/** What a post's landing plays: the full sound, its still render, or nothing (it joins a stamp). */
export type LandingPlay = 'full' | 'still' | null;
export interface Landed { readonly state: LandingState; readonly play: LandingPlay; readonly showAt: number }

/** A post lands at `now`; `leadMs` is how far into the full sound its stamp falls; `motion` is false under reduced motion. */
export function land(state: LandingState, now: number, leadMs: number, motion: boolean): Landed {
  if (state.stampAt !== null && now < state.stampAt) return { state, play: null, showAt: state.stampAt };
  if (motion) {
    const stampAt = now + leadMs;
    return { state: { stampAt }, play: 'full', showAt: stampAt };
  }
  if (state.stampAt !== null && now - state.stampAt < leadMs) return { state, play: null, showAt: now };
  return { state: { stampAt: now }, play: 'still', showAt: now };
}

/** How long a thread a form made waits to be shown with its stamp. */
export const LANDING_EXPECT_MS = 15000 as const;
export interface LandingExpectations {
  /** A form made or posted to `thread` and is moving there: its first page shown takes the stamp. */
  expect(thread: string, now: number): void;
  /** Whether `thread` was expected less than LANDING_EXPECT_MS before `now`; true once, then forgotten. */
  take(thread: string, now: number): boolean;
}

/** Expectations in memory: each thread's time expected, taken once and then forgotten, whether or not it was still in time. */
export function createLandingExpectations(): LandingExpectations {
  const expected = new Map<string, number>();
  return {
    expect(thread, now) {
      expected.set(thread, now);
    },
    take(thread, now) {
      const at = expected.get(thread);
      if (at === undefined) return false;
      expected.delete(thread);
      return now - at < LANDING_EXPECT_MS;
    },
  };
}

/** The document's one set. */
export const postLandings: LandingExpectations = createLandingExpectations();
