/**
 * What the window's drawn scrollbar reads the scroll through (the board-window design, section 12): one interface, so the bar knows
 * nothing of the document. The document's source is the only one today.
 */
export interface ScrollSource {
  /** The viewport's height, the content's whole height and how far it is scrolled, in px. */
  read(): { readonly view: number; readonly content: number; readonly scroll: number };
  scrollTo(y: number): void;
  /** Calls `changed` after the scroll, the viewport's size or the content's height changes; returns the unsubscribe. */
  subscribe(changed: () => void): () => void;
}

/** The page's own scroll: `innerHeight`, the root's `scrollHeight` and `scrollY`; moved without easing, and watched on scroll, resize and a size change of the root or the body. */
export function documentSource(win: Window = window): ScrollSource {
  return {
    read: () => ({ view: win.innerHeight, content: win.document.documentElement.scrollHeight, scroll: win.scrollY }),
    scrollTo: (y) => win.scrollTo({ top: y, behavior: 'instant' }),
    subscribe(changed) {
      win.addEventListener('scroll', changed, { passive: true });
      win.addEventListener('resize', changed);
      const Observer = (win as Window & { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
      const watch = Observer ? new Observer(() => changed()) : null;
      watch?.observe(win.document.documentElement);
      if (win.document.body) watch?.observe(win.document.body);
      return () => {
        win.removeEventListener('scroll', changed);
        win.removeEventListener('resize', changed);
        watch?.disconnect();
      };
    },
  };
}
