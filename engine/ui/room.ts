/**
 * The page's room: whether the page is laid out narrow (docs/plans/2026-12-30-landscape-phone-plan.md, Task 3). Every narrow rule
 * of the stylesheets hangs on the root's `data-kb-room`, which `watchRoom` keeps, and `useNarrow` (media.ts) answers from here.
 * With no side HUD it is the window's own answer, the media query's, so a browser's own font size counts in it. Beside the side
 * HUD (side.ts) it is the room the rail, and a Lens beside the page, leave, against the same 40em at the player's text size. A page being printed is wide.
 */
import { textSize } from './appearance.ts';
import { hudSide, onHudInset } from './frame/hud-inset.ts';

/** The window's narrow width, as a media query asks it (media.ts too). */
export const NARROW = '(max-width: 40em)';
/** The same 40em in pixels at 100% text, which the room beside the rail is held to. */
const LINE = 640;

/** `window`: whether the window itself is at most 40em wide, as the media query answers it. */
export function roomNarrow(r: { readonly side: boolean; readonly window: boolean; readonly room: number; readonly textSize: number }): boolean {
  return r.side ? r.room <= (LINE * r.textSize) / 100 : r.window;
}

/* The answer while a watch runs, which is what the root is marked with; null while none does. */
let answer: boolean | null = null;
const listeners = new Set<() => void>();
const tell = (): void => { for (const l of [...listeners]) l(); };

/** Whether the page is narrow, or null where no watch runs. */
export function watchedNarrow(): boolean | null {
  return answer;
}

let reread: (() => void) | null = null;

/** Reads the room again at once: for a float that has just said what it takes of the page, and measures the page next. */
export function readRoom(): void {
  reread?.();
}

/** Calls `listener` when what `watchedNarrow` answers changes; the returned function stops. */
export function onRoom(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function start(doc: Document): () => void {
  const root = doc.documentElement;
  const query = typeof globalThis.matchMedia === 'function' ? globalThis.matchMedia(NARROW) : null;
  /* A page being printed is taken as wide, which A4 and Letter are; the screen's own answer waits. */
  let printing = false;
  const read = (): void => {
    const narrow = !printing && roomNarrow({
      side: root.getAttribute('data-kb-hud') === 'side',
      window: query?.matches ?? false,
      /* What the rail leaves of the window, less what a Lens beside the page takes (glass/Float.tsx). */
      room: globalThis.innerWidth - hudSide() - (Number.parseFloat(root.style.getPropertyValue('--kb-float-right')) || 0),
      textSize: textSize(doc),
    });
    if (narrow === answer) return;
    answer = narrow;
    root.setAttribute('data-kb-room', narrow ? 'narrow' : 'wide');
    tell();
  };
  /* Each of these reports before the paint of the frame that changed what it watches. */
  query?.addEventListener('change', read);
  globalThis.addEventListener('resize', read);
  const print = (): void => { printing = true; read(); };
  const printed = (): void => { printing = false; read(); };
  globalThis.addEventListener('beforeprint', print);
  globalThis.addEventListener('afterprint', printed);
  const offRail = onHudInset(read);
  const marks = new MutationObserver(read);
  marks.observe(root, { attributes: true, attributeFilter: ['data-kb-hud', 'data-kb-text-size'] });
  reread = read;
  read();
  return () => {
    reread = null;
    query?.removeEventListener('change', read);
    globalThis.removeEventListener('resize', read);
    globalThis.removeEventListener('beforeprint', print);
    globalThis.removeEventListener('afterprint', printed);
    offRail();
    marks.disconnect();
    answer = null;
    root.removeAttribute('data-kb-room');
    tell();
  };
}

/* The app and the stories' preview may both start it on one page (the end-to-end build's story route): one watch behind them. */
let held = 0;
let stop: (() => void) | null = null;

/** Marks the root `data-kb-room` 'narrow' or 'wide' and keeps it current; the returned function stops and unmarks. */
export function watchRoom(doc: Document = document): () => void {
  if (held === 0) stop = start(doc);
  held += 1;
  let mine = true;
  return () => {
    if (!mine) return;
    mine = false;
    held -= 1;
    if (held === 0) stop?.();
  };
}
