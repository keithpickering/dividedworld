/**
 * The desktop behind the board's window (the board-window design, section 4; the window toy's design, sections 2 and 3): the glass's haze, the
 * same field the HUD and the pause menu draw, in the instance's `desktop` recipe. Drawn while the board is windowed (the browser is wider than
 * the window; `useWindowed`) and while the window is away (minimized or closed), at every width, so a maximized board pays nothing for it
 * until the window goes. The haze is paint: hidden from a screen reader, and frame.css gives the desktop no press but its two buttons'. Its
 * smoke is on the page's layer, so a modal's hold holds it as it holds a glass page's haze (base.css). The frame's own ground lies over it
 * inside the window.
 *
 * While the window is away the desktop also holds what brings it back, outside the `aria-hidden` paint: the icon (the document's icon under
 * the site's name; closed or minimized) and the taskbar item (the icon and the page's title; minimized only). A mouse selects the icon with one
 * click and opens with two; a touch, a pen and the keyboard open it at once, so nobody has to double anything without a mouse. A press anywhere
 * else lets go of the selection. Focus goes to the item when the window is minimized (once the caption has reached it) and to the icon, selected, when it is closed.
 *
 * The caption travels (Zoom.tsx; design, section 5): Minimize's zoom ends at the item, which is drawn at opacity 0 until it does; the item and the icon, pressed
 * to open, zoom from their own box (the icon's picture) to where the title bar will stand, and the window is back when that zoom ends. A press while a zoom runs is
 * ignored. Where nothing travels (reduced motion, no animation, no box) the window is back in the press itself.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useKayfa } from '../context.tsx';
import { Smoke } from '../glass/Smoke.tsx';
import { PAGE_LAYER } from '../glass/smoke-hold.ts';
import { useShownTitle } from '../title.ts';
import { useFavicon } from './favicon.ts';
import { useWindowed } from './windowed.ts';
import { useWindow } from './window.tsx';
import { isAway } from './window-state.ts';
import { barPlace, cancelZoom, takeAway, travel, travels, useItemHidden, whenShown, zooming } from './Zoom.tsx';

export function Desktop() {
  const windowed = useWindowed();
  const { state, send } = useWindow();
  const away = isAway(state);
  if (!windowed && !away) return null;
  return (
    <div className="kb-desktop">
      <div className="kb-desktop-paint" aria-hidden="true">
        <Smoke surface="desktop" loop layer={PAGE_LAYER} />
      </div>
      {away && <Away state={state === 'closed' ? 'closed' : 'minimized'} open={(from) => restore(from, () => send({ type: 'open' }))} />}
    </div>
  );
}

/** Brings the window back from `from`'s box: at once where nothing travels, else when the caption reaches the bar's place. One at a time. */
function restore(from: HTMLElement | null, open: () => void): void {
  if (zooming()) return;
  /* Minimize's own zoom still runs (the item is drawn unseen): the press waits for it, then goes on as any press would, a second one having found the zoom back running.
     A move that brought the window back meanwhile took the item and the icon off the desktop, and the press is spent: nothing flies over the open window. */
  const shown = whenShown();
  if (shown !== null) { void shown.then(() => { if (from?.isConnected === true) restoreNow(from, open); }); return; }
  restoreNow(from, open);
}

function restoreNow(from: HTMLElement | null, open: () => void): void {
  if (zooming()) return;
  if (from === null || !travels()) { open(); return; }
  /* Only a zoom that ended as the latest opens the window: one a move or a newer zoom overtook leaves the window as that other road left it. */
  void travel(from.getBoundingClientRect(), barPlace()).then((latestOne) => { if (latestOne) open(); });
}

function Away({ state, open }: { readonly state: 'minimized' | 'closed'; readonly open: (from: HTMLElement | null) => void }) {
  const { ui } = useKayfa();
  const icon = useFavicon();
  const title = useShownTitle();
  const [selected, setSelected] = useState(state === 'closed');
  const item = useRef<HTMLButtonElement>(null);
  const desk = useRef<HTMLButtonElement>(null);
  /* The pointer of the press that leads to the click: a mouse's first click only selects. */
  const pointer = useRef('');

  /* Minimize's zoom, waiting for the item to be laid out, goes on to its box. A layout effect: the item is drawn hidden from its first paint. */
  const hidden = useItemHidden();
  useLayoutEffect(() => {
    if (state === 'minimized') takeAway(item.current);
  }, [state]);
  /* The desktop going (the window came back by a move, say) drops a zoom still waiting or running. */
  useLayoutEffect(() => cancelZoom, []);
  useEffect(() => {
    if (state === 'closed') { setSelected(true); desk.current?.focus({ preventScroll: true }); return; }
    if (hidden) return;
    /* The caption has reached the item: focus follows unless the player has since put it somewhere (it is on the bar they pressed, or nowhere). */
    const there = document.activeElement;
    if (there === null || there === document.body || there.closest('.kb-titlebar')) item.current?.focus({ preventScroll: true });
  }, [state, hidden]);
  const fromIcon = () => desk.current?.querySelector('img') ?? desk.current;

  useEffect(() => {
    const clear = (e: PointerEvent) => { if (!desk.current?.contains(e.target as Node)) setSelected(false); };
    document.addEventListener('pointerdown', clear, true);
    return () => document.removeEventListener('pointerdown', clear, true);
  }, []);

  const picture = icon !== null ? <img src={icon} alt="" width={32} height={32} /> : null;
  return (
    <>
      <button ref={desk} className="kb-desktop-icon" type="button" data-kb-selected={selected ? '' : undefined}
        onPointerDown={(e) => { pointer.current = e.pointerType; }}
        onClick={(e) => {
          /* A click whose detail is 0 is the keyboard's (or a script's); a touch's and a pen's open at once; only a mouse's single click selects.
             The press before the click names its pointer where the click does not, and is used once, so a stale mouse press names no later click. */
          const kind = (e.nativeEvent as PointerEvent).pointerType || pointer.current;
          pointer.current = '';
          if (e.detail === 0 || kind !== 'mouse') { open(fromIcon()); return; }
          setSelected(true);
        }}
        onDoubleClick={() => open(fromIcon())}>
        {picture}
        <span className="kb-desktop-icon-name">{ui.copy.siteName}</span>
      </button>
      {state === 'minimized' && (
        <button ref={item} className="kb-taskbar-item" type="button" style={hidden ? { opacity: 0 } : undefined} onClick={() => open(item.current)}>
          {icon !== null && <img src={icon} alt="" width={16} height={16} />}
          <span className="kb-taskbar-item-title">{title}</span>
        </button>
      )}
    </>
  );
}
