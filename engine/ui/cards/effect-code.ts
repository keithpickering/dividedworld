/**
 * The load of a card's code: what a card's `ui.ts` hands `lazy` for its `Effect` and its `Cover`. A load that failed is asked for once more, quietly, a moment later, since a connection drops for a moment
 * far more often than a file is gone (a release took it away: the second ask fails too, and the post says so, unloaded.tsx). It helps only where the browser asks the
 * network again: Chromium 159 does, and Chromium 153 keeps a failed import and answers with the same failure, so the post says so half a second later. It is never asked for again after that: the reader's Reload is.
 */
import { codeFileFailed } from '../release.ts';

/** How long after a failed load it is asked for again: the post's words stand on the page meanwhile, as they do while any effect loads. */
export const RETRY_MS = 500;

/* The bundler asks for a stylesheet once: after one failed, a second ask would land the script with no styles, and an obstacle drawn without them may cover nothing. */
const STYLESHEET = /^Unable to preload CSS/u;
const askAgain = (error: unknown): boolean => codeFileFailed(error) && !STYLESHEET.test((error as Error).message);

export async function loadTwice<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (!askAgain(error)) throw error;
    await new Promise((wait) => { setTimeout(wait, RETRY_MS); });
    return load();
  }
}
