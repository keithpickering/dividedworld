/**
 * A board story's scripted moves, and the mark that says they are still to come.
 *
 * A board story opens what it shows as a player would: it waits for its world to be seeded, then presses a mark, a ghost
 * or a fold, and a dialog enters. A harness that reads the story (e2e/settled.ts, which the axe, glass text and board
 * snapshot reads go through) cannot tell a story that has nothing left to do from one that has not pressed yet: between
 * the seed and the press nothing animates. So every timer a story's moves run on goes through this module, which counts
 * the moves still pending on the root element's `data-kb-story-busy`, and the harness waits until the attribute is gone
 * before it waits for the page to settle. tools/check-story-moves.mjs refuses a timer in a board story that does not.
 *
 * The end-to-end build's story route (web/src/main.tsx) holds the mark from before the story loads until its first
 * commit, so a story's own hold (`useStoryMove`) is taken before the route lets go. A move that repeats for as long as the
 * story is up (`storyLoop`) is a loop, as an animation that repeats forever is (e2e/settled.ts): it is not waited on.
 */
import { useEffect, useLayoutEffect, useRef, type DependencyList } from 'react';

/** The root element's attribute: the number of scripted moves still pending, absent when there are none. */
export const STORY_BUSY = 'data-kb-story-busy';

/** The root element's attribute where a story could not draw: its error's message (web/src/StoryRoute.tsx), so the harness fails on it at once. */
export const STORY_FAILED = 'data-kb-story-failed';

/*
 * A move's mark is let go two frames after it has run, as e2e/settled.ts waits two frames: what a press sets is committed at once, but
 * an entrance it starts (Motion's, on its own frame loop) begins on the next frame, and before it the dialog sits at its first style.
 * Where there are no frames (a DOM with no requestAnimationFrame), a short timer stands in.
 */
const frame = (then: () => void): void => {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(then);
  else setTimeout(then, 16);
};
/** Lets `release` go once two frames have been drawn. */
function afterFrames(release: () => void): void {
  frame(() => frame(release));
}

/** Says on the root that the story could not draw, with its error's message (web/src/StoryRoute.tsx). */
export function storyFailed(error: unknown, doc: Document = document): void {
  doc.documentElement.setAttribute(STORY_FAILED, error instanceof Error ? error.message : String(error));
}

/** Marks the document busy with one more pending move; the function returned lets it go, once (a second call does nothing). */
export function storyBusy(doc: Document = document): () => void {
  const root = doc.documentElement;
  root.setAttribute(STORY_BUSY, String(Number(root.getAttribute(STORY_BUSY) ?? 0) + 1));
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    const left = Number(root.getAttribute(STORY_BUSY) ?? 1) - 1;
    if (left > 0) root.setAttribute(STORY_BUSY, String(left));
    else root.removeAttribute(STORY_BUSY);
  };
}

/**
 * Runs `step` every `every` ms until it returns true (a step that finds nothing to press yet returns false and is run again),
 * the document busy from this call until then. The function returned cancels it, and lets the mark go.
 */
export function storyPoll(step: () => boolean, every = 150): () => void {
  const release = storyBusy();
  const timer = setInterval(() => {
    /* A step that throws ends the poll as one that is done does: a story that cannot make its move does not poll for ever. */
    let done = true;
    try {
      done = step();
    } finally {
      if (done) { clearInterval(timer); afterFrames(release); }
    }
  }, every);
  return () => { clearInterval(timer); release(); };
}

/** Runs `act` once, `ms` from now, the document busy until it has run. The function returned cancels it, and lets the mark go. */
export function storyLater(act: () => void, ms: number): () => void {
  const release = storyBusy();
  const timer = setTimeout(() => {
    try { act(); } finally { afterFrames(release); }
  }, ms);
  return () => { clearTimeout(timer); release(); };
}

/** A pause of `ms` inside a story's async seeding or play, the document busy while it waits. */
export function storyWait(ms: number): Promise<void> {
  const release = storyBusy();
  return new Promise<void>((done) => { setTimeout(() => { release(); done(); }, ms); });
}

/** The document busy until `work` settles, whichever way: a story's async seeding, which draws what the story shows when it lands. */
export function storyWork<T>(work: Promise<T>): Promise<T> {
  const release = storyBusy();
  return work.finally(() => afterFrames(release));
}

/** Runs `act` every `ms` for as long as the story is up. A loop is not waited on, so it never marks the document busy. */
export function storyLoop(act: () => void, ms: number): () => void {
  const timer = setInterval(act, ms);
  return () => clearInterval(timer);
}

/**
 * What one run of a move keeps between its polls: the stage it has reached (a mark pressed, then a fold unfolded, then a row) and
 * what it has pressed once. Each run has its own, so a move polled again when its deps change starts at its first stage.
 */
export interface StoryRun {
  stage: number;
  readonly pressed: Set<string>;
}

/**
 * A component's scripted move: the document is busy from the component's mount until `step` has returned true once, so the
 * time a story spends seeding before its move can begin is covered too. `step` is polled every `every` ms (as `storyPoll`)
 * while it is a function; `null` says the move cannot begin yet (the hand does not hold the card), and keeps the mark;
 * `false` says this story has no move to make, and lets it go. When `deps` change the move is polled again, as the player
 * would press again for a new account, and the document is busy while it is. A move made in stages keeps them on the run
 * `step` is given (`StoryRun`), never in a ref of its own, which would carry the last run's stage into the next.
 */
export function useStoryMove(step: ((run: StoryRun) => boolean) | null | false, deps: DependencyList, every = 150): void {
  const done = useRef(false);
  const hold = useRef<(() => void) | null>(null);
  /* A move made lets the mark go two frames on; a story with no move lets it go at once. */
  const finish = (made: boolean) => {
    done.current = true;
    const release = hold.current;
    hold.current = null;
    if (release && made) afterFrames(release);
    else release?.();
  };
  useLayoutEffect(() => {
    if (done.current) return undefined;
    hold.current = storyBusy();
    return () => { hold.current?.(); hold.current = null; };
  }, []);
  useEffect(() => {
    if (step === false) { finish(false); return undefined; }
    if (step === null) return undefined;
    const run: StoryRun = { stage: 0, pressed: new Set() };
    return storyPoll(() => {
      if (!step(run)) return false;
      finish(true);
      return true;
    }, every);
    // The caller's deps decide when the move is made again, as useEffect's do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
