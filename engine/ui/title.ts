/**
 * The page's title (the window title bar design, section 5): every screen says its main heading's words as a reader sees them, and the
 * title is `<page> - <site>` (the site's name alone for the Index, which says null). One small store holds it, so the title bar (and a
 * window of plan 2) reads it as a value, and `document.title` is written whenever it changes.
 *
 * A screen calls `useTitle` once it renders its own heading. A page that is still loading has not, so the title stays what it was
 * until the new page lands; a screen going away does not clear it either.
 */
import { useLayoutEffect, useSyncExternalStore } from 'react';
import { useKayfaIfAny } from './context.tsx';

interface Held { readonly page: string | null; readonly site: string }

let held: Held | null = null;
const listeners = new Set<() => void>();

/** The words `<page> - <site>`, or the site alone for a null page. */
function shownOf({ page, site }: Held): string {
  return page === null ? site : `${page} - ${site}`;
}

function set(next: Held): void {
  const same = held !== null && held.page === next.page && held.site === next.site;
  held = next;
  /* Written whenever a screen sets it, so a page something else retitled gets its title back; the listeners hear only a change. */
  if (typeof document !== 'undefined') document.title = shownOf(next);
  if (!same) for (const l of listeners) l();
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const snapshot = () => (held ? shownOf(held) : null);

/** The words of the shown page's heading, or null on the Index or before any page has said one. */
export const pageName = (): string | null => held?.page ?? null;

/** Called by a screen with the words of its main heading as shown, or null for the Index (the site's name alone). */
export function useTitle(page: string | null): void {
  /* Outside a KayfaProvider there is no site name to put in a title, so no title is written (a screen never crashes for it). */
  const site = useKayfaIfAny()?.ui.copy.siteName ?? null;
  useLayoutEffect(() => { if (site !== null) set({ page, site }); }, [page, site]);
}

/** The title as shown, which the title bar draws: the last page's, or the site's name before any page has said one. */
export function useShownTitle(): string {
  const site = useKayfaIfAny()?.ui.copy.siteName ?? '';
  return useSyncExternalStore(subscribe, snapshot, snapshot) ?? site;
}

/** `useTitle` as an element, for a screen that draws its heading in a branch (a closed board, the front door's early return) where a hook cannot go. */
export function PageTitle({ page }: { readonly page: string | null }): null {
  useTitle(page);
  return null;
}
