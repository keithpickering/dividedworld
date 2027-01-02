/**
 * Makes the page's parts of the frame inert while a float covers the room (Float.tsx), so Tab, a press and a screen reader never
 * land on what is hidden under it. The frame itself is never marked: it holds the HUD, the hand and the toasts.
 */
/* What stays in use, the same the window leaves when it is away (frame.css), less the glass host, whose bars belong to the page. */
const STAYS = '.kb-hud, .kb-hand-drawer, .kb-hand-backdrop, .kb-hand-peek, .kb-toasts, .kb-toasts-live, .kb-window-status';
/* The quote offer is the page's, drawn on the body. */
const PARTS = `.kb-frame > :not(${STAYS}), body > .kb-selection-quote`;

/** Marks them, and any that come later, until the returned function is called. Focus in one moves to `float`. */
export function coverPage(float: HTMLElement): () => void {
  const marked = new Set<Element>();
  const mark = () => {
    for (const part of document.querySelectorAll(PARTS)) {
      /* Already inert, by someone else's doing or ours: it is theirs to lift. */
      if (part.hasAttribute('inert')) continue;
      const held = part.contains(document.activeElement);
      part.setAttribute('inert', '');
      marked.add(part);
      if (held) float.focus({ preventScroll: true });
    }
  };
  mark();
  const watch = new MutationObserver(mark);
  for (const holder of [document.body, ...document.querySelectorAll('.kb-frame')]) watch.observe(holder, { childList: true });
  return () => {
    watch.disconnect();
    for (const part of marked) part.removeAttribute('inert');
  };
}
