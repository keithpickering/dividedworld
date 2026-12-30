/**
 * The glass dialog's one frame (the glass polish plan, "Modals"; the glass look plan, Task 3): the Reveal modal's look, worn by every
 * dialog, the Turn, the Reveal, the play form, card info, the React picker and the Lens. A dialog's box is a `Pane` (Pane.tsx) of the
 * pane kind with the dialog's cut, wearing `FRAME` (sized by shell.css's four tokens and nobody else's): its face and its edge are the
 * box's own first children, laid over the frame's opaque ground and its own window of the field (the Smoke), so the face's backdrop is
 * that air and nothing a player reads. The box never scrolls, so neither does the face: what scrolls is inside it, the overlay's
 * `FRAME_SCROLL` (its bar and body, with the overlay's `FRAME_FOOT` under it where it has one) or what a float holds (the Lens's body). A dialog opens with a `DialogBar` (the title row, sticky
 * while the body scrolls) and closes with a `CloseCross` (the one look of Close, a square with a cross, its word kept for its name and
 * hidden). Overlay.tsx and Float.tsx are the two things that stand a dialog; neither draws a frame of its own, and a test holds that
 * (frame.test.tsx).
 */
import { useLayoutEffect, useRef, type FocusEvent, type MouseEventHandler, type ReactNode, type Ref } from 'react';

/** The class of every dialog's box, which is a `Pane` of kind `pane` and cut `dialog`. */
export const FRAME = 'kb-glass-dialog';

/** The class of the part of an overlay's frame that scrolls (its bar and its body), inside the box, beside the face and the edge. */
export const FRAME_SCROLL = 'kb-glass-dialog-scroll';

/** The class of an overlay's foot: what stands at the foot of the frame, after the part that scrolls and outside it (Overlay's `foot`). */
export const FRAME_FOOT = 'kb-glass-dialog-foot';

/**
 * What a frame's scroll keys move: the part that scrolls inside the box (an overlay's `FRAME_SCROLL`, the Lens's body) wears this
 * attribute and `tabIndex={-1}`. The box is no scroller, so PageDown, Space and the arrows pressed with focus on the box would scroll
 * nothing in it; a press on the words focuses the nearest thing that takes focus, which is then this part, and focus that comes to the
 * box itself (`toFrameScroll`) is handed on to it. It takes focus without being a Tab stop, and the dialog around it is still what is named.
 */
export const FRAME_SCROLLS = 'data-kb-frame-scrolls';

/** The box's `onFocus`: focus that lands on the box itself goes on to the part that scrolls, where there is one. */
export function toFrameScroll(e: FocusEvent<HTMLElement>) {
  if (e.target === e.currentTarget) e.currentTarget.querySelector<HTMLElement>(`[${FRAME_SCROLLS}]`)?.focus({ preventScroll: true });
}

/**
 * Close: the one look, a square with a cross. Its word is its name and is hidden. A held Enter never presses it by its repeats (a native button
 * clicks on every Enter keydown): where focus opens on Close, the Enter that opened the dialog would close it again while still held (#2698).
 */
export function CloseCross({ onClick, buttonRef }: { readonly onClick: MouseEventHandler<HTMLButtonElement>; readonly buttonRef?: Ref<HTMLButtonElement> }) {
  return <button ref={buttonRef} type="button" className="kb-glass-dialog-close" onClick={onClick} onKeyDown={(e) => { if (e.key === 'Enter' && e.repeat) e.preventDefault(); }}><span className="kb-visually-hidden">Close</span></button>;
}

/**
 * The title row: what names the dialog, whatever the title sets beside it, and Close. It stays in view while the body scrolls.
 *
 * It sits over what scrolls under it, so a control the browser scrolls into view (Shift+Tab, going up) must be scrolled clear of the bar
 * (WCAG 2.4.11). The bar's height is its content's (a title that wraps at large text makes it several times Close's 52px), so the bar writes the
 * height its foot stands at when stuck, `--kb-dialog-bar-stuck`, on its dialog and on the overlay around it, and shell.css's `scroll-padding-top` on
 * every scroll container of a dialog reads it (with Close's own height and the stuck offset as the fallback before this runs).
 *
 * The holders are the bar's parent (an overlay's `FRAME_SCROLL`, or a float's box) and the overlay around the frame, the two things that
 * can scroll under it.
 *
 * The value also rests on the holders' padding, which changes without the bar's size changing: the root's layout swaps the overlay's
 * padding at the phone breakpoint, and a Float's or an overlay's place moves it between popover and sheet. So the bar measures again when
 * the window resizes, when the root's `data-kb-layout` changes, and when a holder's or the frame's class, style or `data-kb-place` does.
 */
export function DialogBar({ children, close }: { readonly children: ReactNode; readonly close?: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = bar.current;
    const parent = el?.parentElement;
    if (!el || !parent) return undefined;
    const frame = parent.closest<HTMLElement>(`.${FRAME}`);
    const overlay = frame?.parentElement?.classList.contains('kb-glass-overlay') ? frame.parentElement : null;
    const holders = [parent, ...(overlay ? [overlay] : [])];
    const write = () => {
      /* Where the stuck bar's foot lies from a scrollport's top: the holder's own padding (a bar sticks inside it), the sticky offset and the bar's height. */
      const lift = parseFloat(getComputedStyle(el).top) + el.getBoundingClientRect().height;
      for (const h of holders) {
        const stuck = lift + parseFloat(getComputedStyle(h).paddingTop);
        const value = `${Math.ceil(stuck) + 4}px`;
        /* Not written again when it is the same: a write to the style is itself a change the holders' observer would hear. */
        if (Number.isFinite(stuck) && h.style.getPropertyValue('--kb-dialog-bar-stuck') !== value) h.style.setProperty('--kb-dialog-bar-stuck', value);
      }
    };
    write();
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(write);
    resize?.observe(el);
    const mutate = typeof MutationObserver === 'undefined' ? null : new MutationObserver(write);
    for (const h of new Set([...holders, ...(frame ? [frame] : [])])) mutate?.observe(h, { attributes: true, attributeFilter: ['class', 'style', 'data-kb-place'] });
    mutate?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-kb-layout'] });
    window.addEventListener('resize', write);
    return () => {
      resize?.disconnect();
      mutate?.disconnect();
      window.removeEventListener('resize', write);
      for (const h of holders) h.style.removeProperty('--kb-dialog-bar-stuck');
    };
  }, []);
  return <div ref={bar} className="kb-glass-dialog-bar">{children}{close}</div>;
}
