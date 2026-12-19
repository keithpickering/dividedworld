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
 * else lets go of the selection. Focus goes to the item when the window is minimized and to the icon, selected, when it is closed.
 */
import { useEffect, useRef, useState } from 'react';
import { useKayfa } from '../context.tsx';
import { Smoke } from '../glass/Smoke.tsx';
import { PAGE_LAYER } from '../glass/smoke-hold.ts';
import { useShownTitle } from '../title.ts';
import { useFavicon } from './favicon.ts';
import { useWindowed } from './windowed.ts';
import { useWindow } from './window.tsx';
import { isAway } from './window-state.ts';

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
      {away && <Away state={state === 'closed' ? 'closed' : 'minimized'} open={() => send({ type: 'open' })} />}
    </div>
  );
}

function Away({ state, open }: { readonly state: 'minimized' | 'closed'; readonly open: () => void }) {
  const { ui } = useKayfa();
  const icon = useFavicon();
  const title = useShownTitle();
  const [selected, setSelected] = useState(state === 'closed');
  const item = useRef<HTMLButtonElement>(null);
  const desk = useRef<HTMLButtonElement>(null);
  /* The pointer of the press that leads to the click: a mouse's first click only selects. */
  const pointer = useRef('');

  useEffect(() => {
    if (state === 'closed') { setSelected(true); desk.current?.focus({ preventScroll: true }); }
    else item.current?.focus({ preventScroll: true });
  }, [state]);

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
          if (e.detail === 0 || kind !== 'mouse') { open(); return; }
          setSelected(true);
        }}
        onDoubleClick={open}>
        {picture}
        <span className="kb-desktop-icon-name">{ui.copy.siteName}</span>
      </button>
      {state === 'minimized' && (
        <button ref={item} className="kb-taskbar-item" type="button" onClick={open}>
          {icon !== null && <img src={icon} alt="" width={16} height={16} />}
          <span className="kb-taskbar-item-title">{title}</span>
        </button>
      )}
    </>
  );
}
