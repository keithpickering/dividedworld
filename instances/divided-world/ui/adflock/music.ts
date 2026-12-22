/**
 * AdFlock's music (docs/plans/2026-12-19-adflock-toys-plan.md, Task 6): which one window's track is heard. An ad that holds music plays its track while its window is open and on
 * screen, and the page plays one track at a time: the newest arrival that is open and in view. Each window tells the board where it stands, the board says whose music plays, and
 * each window ramps its own loop up or down to match (Effect.tsx). Nothing here is saved or sent: the board is the page's memory and goes with the page.
 */

/** How long a track takes to fade in or out as the board hands the music from one window to another, in milliseconds. */
export const MUSIC_FADE_MS = 500;

/** A window as the board knows it: when it arrived (a number that rises with each arrival), whether it is open, and whether it is on screen. */
export interface MusicEntry { readonly arrived: number; readonly open: boolean; readonly inView: boolean }

export interface MusicBoard {
  set(id: number, entry: MusicEntry): void;
  remove(id: number): void;
  /** The id of the window whose music plays: of those open and in view, the greatest `arrived` (the greater id on a tie); null when there is none. */
  playing(): number | null;
  /** Tell `fn`, with no arguments, after each `set` and `remove` that changes `playing()`; returns the way to stop. */
  subscribe(fn: () => void): () => void;
}

export function createMusicBoard(): MusicBoard {
  const entries = new Map<number, MusicEntry>();
  const listeners = new Set<() => void>();
  const playing = (): number | null => {
    let best: number | null = null;
    let at = -Infinity;
    for (const [id, e] of entries) {
      if (!e.open || !e.inView) continue;
      if (e.arrived > at || (e.arrived === at && best !== null && id > best)) { best = id; at = e.arrived; }
    }
    return best;
  };
  /* Runs a change, then tells the listeners if it moved the music. A copy is iterated, so a listener may unsubscribe while it is told. */
  const changing = (change: () => void): void => {
    const was = playing();
    change();
    if (playing() === was) return;
    for (const fn of [...listeners]) if (listeners.has(fn)) fn();
  };
  return {
    set(id, entry) { changing(() => { entries.set(id, entry); }); },
    remove(id) { changing(() => { entries.delete(id); }); },
    playing,
    subscribe(fn) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
  };
}

/** The page's one board: every AdFlock window on the page tells it, so one track is heard however many posts hold ads. */
export const musicBoard: MusicBoard = createMusicBoard();
