/**
 * A page that was open across a release (issue #2760). A code file is named by a hash of its content and a release replaces them all, so a
 * page opened before it asks for a screen's file by a name that is gone. The router (router.tsx) then loads the address as a whole page; this
 * file says when: the error is an import's own, and the site now starts from another script than this page did.
 *
 * The site is asked because no browser tells a missing file from a dropped connection. A page fresh from the site starts from the same
 * script as the site, so its own failure is never taken for a release, with nothing to remember between the two.
 */

/** Each engine's words for an import that brought no script (Chromium, Firefox, and Safari's two), and the bundler's for a stylesheet a screen comes with. */
const NO_FILE = /dynamically imported module|Importing a module script failed|is not a valid JavaScript MIME type|^Unable to preload CSS/u;

/** Whether an error is a code file that did not arrive, not one that ran and threw. */
export const codeFileFailed = (error: unknown): boolean => error instanceof Error && NO_FILE.test(error.message);

/** The script a page starts from, by its address in the page. */
const startOf = (doc: Document): string | null => doc.querySelector('script[type="module"][src]')?.getAttribute('src') ?? null;

/** Whether the site now starts from another script than the page in `w`. False where the site does not say. */
export async function releasedSince(w: Window, signal: AbortSignal): Promise<boolean> {
  try {
    const answer = await fetch('/', { cache: 'no-store', signal });
    if (!answer.ok) return false;
    const here = startOf(w.document);
    const there = startOf(new DOMParser().parseFromString(await answer.text(), 'text/html'));
    return here !== null && there !== null && here !== there;
  } catch { return false; }
}

/** Whether the page holds work the browser would ask about before it left. */
export const asksToLeave = (w: Window): boolean => !w.dispatchEvent(new Event('beforeunload', { cancelable: true }));

/** Opens an address as a whole page. Where the page asks first, a reader who stays has everything as it was. */
export const openPage = (w: Window, to: string, replace: boolean): void => { if (replace) w.location.replace(to); else w.location.assign(to); };

/** Loads the page again at the address and history entry it is at. */
export const reloadPage = (w: Window): void => { w.location.reload(); };
