/**
 * The glass's overlay (the web plan's glass amendment to Task 3): a dialog over the page it was
 * opened from, on its own surface's smoke, with the page dimmed and inert behind it. It is the
 * board's modal layer underneath (useModalLayer, engine/ui/modal.tsx): focus moves inside when it
 * opens, Tab is held inside, Esc and a press on the dimmed page close it, and focus returns to the
 * control that opened it. The two kinds share one stack, so Esc closes only the top one, and an Esc
 * an overlay answers never reaches the glass page's Back (MenuBar.tsx).
 *
 * Most overlays stand in the middle of the window. One opened by a part of the page it belongs to
 * (the React picker, by its post's reactions) is given that part as its `anchor`: where the window
 * has the room its popover needs (`sheetBelow`, its width with the phone's gutters) it stands below
 * the anchor, its left edge at the anchor's, or above it where below would run under the HUD, kept
 * inside the window (place.ts); in a narrower window it is a sheet the width of the window, standing
 * on the HUD's top edge. A window can be wide and short (a phone on its side, a large text size): where the popover
 * would be cut too short to show one whole row of what it holds (SHORT), it is the sheet there too, and where the room
 * above the HUD is as short for the sheet, the sheet stands on the window's foot, over the HUD, which is dimmed and inert
 * under every overlay (#2689). The room is the popover's own, not the HUD's switch between the boards'
 * layouts: the React board draws the popover in a 900px window, below that switch. It is placed as it
 * opens, and again, at most once a frame, when the window resizes, the page under it scrolls, its own
 * content changes size, or it has just changed from popover to sheet or back (what it holds is laid
 * out anew for that). It tells its opener which it took (`onPlace`), so what it holds can be laid
 * out for it. Each placement is measured from the box's unplaced state, never from the last one's.
 *
 * Beside the side HUD (the root's mark, side.ts) an anchored overlay is a sheet before any of that, whatever the window's size: from the rail
 * (shell.css) to the window's right edge, on the window's foot, or on a keyboard's top edge, and as tall as what it holds up to 4px under the
 * top of what is in view. The rail is dimmed under it, a late settlement's note with it. It is placed again when the mark comes or goes, and when a
 * keyboard moves the visual viewport.
 *
 * An overlay may have a foot (`foot`): what stays in view under the part that scrolls (the picker's control hints). One that draws nothing
 * takes no room. It counts toward the box's size, so it is placed for it, again when it comes; and where the room left to scroll beside it
 * is under FOOT_ROOM, the foot gives way (`data-kb-foot`): the box is laid as with none, and the foot is left to a screen reader alone.
 * Beside the side HUD it gives way as soon as what the box holds would scroll with it, so that what fits without it is in view.
 *
 * Over a glass page it leaves the menu bar in view (the web plan's 2026-10-30 amendment to Task 9;
 * the Turn board draws it so): the overlay starts under the bar's foot, and the bar is dimmed
 * (`data-kb-dimmed`, shell.css) and inert with the rest of the page, so the player sees where
 * Close and Esc put them and cannot reach it until they do. A bar scrolled out of the window is not
 * made room for. Nested overlays share one dimming: the bar is lit again when the last one closes.
 */
import { createContext, useCallback, useContext, useId, useLayoutEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { motion, useIsPresent } from 'motion/react';
import { useKayfa } from '../context.tsx';
import { useModalLayer } from '../modal.tsx';
import { GlassWaits } from '../wait.ts';
import type { GlassSurface } from '../types.ts';
import { onHudInset } from '../frame/hud-inset.ts';
import { hudTopOf, placePopover } from './place.ts';
import { CloseCross, DialogBar, FRAME, FRAME_FOOT, FRAME_SCROLL, FRAME_SCROLLS, toFrameScroll } from './Frame.tsx';
import { Pane } from './Pane.tsx';
import { CalmRegion } from './Calm.tsx';
import { FIELD_PLACED } from './field.ts';
import { useDialogCues } from './useDialogCues.ts';
import { useLayer } from './layer.tsx';
import { Smoke, useSurfaceStyle } from './Smoke.tsx';
import './shell.css';
import './wait.css';

export interface OverlayProps {
  readonly title: ReactNode;
  readonly onClose: () => void;
  readonly children: ReactNode;
  /** Whose smoke the overlay's panel stands on. */
  readonly surface: GlassSurface;
  /** Where focus goes on close when the control that opened the overlay is no longer on the page. */
  readonly returnFocusTo?: () => HTMLElement | null;
  /** The dialog's name where it says more than the title shown (the React picker's "React to Alex's post", headed "React"). */
  readonly label?: string;
  /** The id of what describes the dialog (the picker's count of what is left). */
  readonly describedBy?: string | undefined;
  /** Stands at the frame's foot, under what scrolls and outside it: in view wherever the body of an anchored overlay is scrolled (one with no anchor scrolls whole, its foot with it). One that renders nothing takes no room. */
  readonly foot?: ReactNode;
  /** Set in the bar after the title. */
  readonly aside?: ReactNode;
  /**
   * Where Close stands: in the bar, the one look of it (Frame.tsx), or nowhere, for a view the reader leaves by its own way out
   * (Stick Around's bar) and not by closing it. Esc and a press on the dimmed page still call `onClose`, which then decides what
   * they mean.
   */
  readonly closeAt?: 'bar' | 'none';
  /** What the layer holds of the haze (useModalLayer): `modal` by default; `full` for a layer that hides every window (the pack opening). */
  readonly smoke?: 'modal' | 'full';
  /** What takes focus as it opens (useModalLayer): the first control in it by default; `close` for a dialog that is read (a card's info), which opens at its top. */
  readonly focusFirst?: 'content' | 'close';
  /**
   * Gives an element that stands beside the dialog's box in the overlay, inside the layer's focus scope and outside the box's chamfer:
   * where a takeover hosts the Lens (cards/Lens.tsx `LensHost`), which the clip would cut. Told with null when it is gone.
   */
  readonly onBeside?: (el: HTMLElement | null) => void;
  /**
   * Gives an empty element over the whole box and inside its cut corners (the box's own clip cuts it), above all the box holds and taking no pointer: where a takeover under a rewind draws what lies on its panel (`EffectProps.panel`). Told with null when it
   * is gone. Pass a stable function.
   */
  readonly onOver?: ((el: HTMLElement | null) => void) | undefined;
  /** The part of the page the overlay opens by, as a popover; with none it stands in the middle of the window. */
  readonly anchor?: RefObject<HTMLElement | null>;
  /** With an anchor: the window's width, in px, below which the overlay is a sheet above the HUD rather than a popover. A window too short for the popover makes it one at any width. */
  readonly sheetBelow?: number;
  /** With an anchor: told where the overlay was placed, each time it is. */
  readonly onPlace?: (place: Placed) => void;
  /** The dialog's own class, for its size and its parts. */
  readonly className?: string;
  /** A line over the title that says where the overlay is ("My characters › Turn"); not part of its name. */
  readonly kicker?: ReactNode;
  /** The dialog's own style over its smoke's (a play's panel sets its card's ink, `--kb-tag`). */
  readonly style?: CSSProperties;
  /** The dialog's own data attributes, by their names after `data-` (a play's panel says its card, its alignment and whether it is a sheet). */
  readonly data?: Readonly<Record<string, string | undefined>>;
  /** Which cues the overlay plays as it opens and as it leaves: a dialog's (the default) or a pane's. */
  readonly sounds?: 'dialog' | 'pane';
}

/** Whether what is drawn is inside a dialog; the glass's buttons read it to sound as a dialog's buttons do. */
const InDialog = createContext(false);
export const useInDialog = (): boolean => useContext(InDialog);

/* The overlays open now, so the menu bar is dimmed while any is and lit when the last one closes. */
const opened = new Set<object>();

const menuBar = () => document.querySelector<HTMLElement>('.kb-glass-page .kb-glass-menu');

/** How far down the window the overlay starts: under the menu bar's foot while any of the bar is in view, else at the top. */
function overlayTop(): number {
  const bar = menuBar()?.getBoundingClientRect();
  return bar && bar.bottom > 0 ? Math.round(bar.bottom) : 0;
}

/** Where an anchored overlay stands. */
export type Placed = 'below' | 'above' | 'sheet';

/** The room kept between the anchor and the overlay, and between the overlay and the window's edges. */
const GAP = 30;
const MARGIN = 4;
/** The least a foot leaves to scroll, between the stuck title row and the fade: about a row of the picker's tiles (58px and their gap). */
const FOOT_ROOM = 64;

/** The least an anchored overlay keeps under its title row: one whole reaction (58px) and the fade at the foot where no hints stand (36px, shell.css's `--kb-dialog-foot`). */
const SHORT = 94;

/**
 * Whether `box`, as placed and capped, is cut and leaves less than SHORT under its title row: one that shows all it holds is never short, however little that is. Measured with the foot given way, so hints that come or go never change where the box stands, and
 * from the title row as it is laid out now, never from `--kb-dialog-bar-stuck`, which is written a moment after a placing and may still tell of the last one.
 * jsdom lays nothing out, so a title row of no height is never short.
 */
function short(box: HTMLElement): boolean {
  const part = box.querySelector<HTMLElement>(`:scope > .${FRAME_SCROLL}`);
  const bar = part?.querySelector<HTMLElement>(':scope > .kb-glass-dialog-bar');
  if (!part || !bar || bar.offsetHeight === 0) return false;
  box.setAttribute('data-kb-foot', 'yield');
  const left = part.clientHeight - (parseFloat(getComputedStyle(bar).top) || 0) - bar.offsetHeight;
  const cut = part.scrollHeight > part.clientHeight;
  box.removeAttribute('data-kb-foot');
  return cut && left < SHORT;
}

/** Stands `box` as a sheet on `foot` (a height in the window), with the room above it, which starts at `top`. */
function sheetOn(box: HTMLElement, foot: number, viewportHeight: number, top = 0): void {
  box.style.bottom = `${Math.max(0, viewportHeight - foot)}px`;
  box.style.maxHeight = `${Math.max(0, foot - top - MARGIN)}px`;
}

/** Whether the HUD is a rail at the side: the root's mark, which useBoard.ts sets (side.ts). */
const railed = (): boolean => document.documentElement.getAttribute('data-kb-hud') === 'side';

/** Takes the foot's room back where `box`, as placed, leaves too little to scroll (the module comment). jsdom lays nothing out, so a box of no height is left alone. */
function yieldFoot(box: HTMLElement): void {
  const part = box.querySelector<HTMLElement>(`:scope > .${FRAME_SCROLL}`);
  const foot = box.querySelector(`:scope > .${FRAME_FOOT}`);
  if (!part || !foot?.hasChildNodes() || box.clientHeight === 0) return;
  const s = getComputedStyle(part);
  const cut = railed() && part.scrollHeight > part.clientHeight;
  if (cut || part.clientHeight - (parseFloat(s.scrollPaddingTop) || 0) - (parseFloat(s.scrollPaddingBottom) || 0) < FOOT_ROOM) box.setAttribute('data-kb-foot', 'yield');
}

/** What a placement writes on the box. */
const PLACED = ['top', 'left', 'bottom', 'maxHeight', 'maxWidth'] as const;

/** Places `box` by `anchor`, as the module comment says, measured from its unplaced state; returns the side it took. */
function place(box: HTMLElement, anchor: HTMLElement, sheetBelow: number): Placed {
  for (const k of PLACED) box.style[k] = '';
  box.removeAttribute('data-kb-place');
  box.removeAttribute('data-kb-foot');
  const viewport = { width: document.documentElement.clientWidth || window.innerWidth, height: window.innerHeight };
  if (railed()) {
    /* The room's foot, not `hudTopOf`'s, which stops at a late settlement's note: the note is the HUD's, dimmed under this. */
    const covered = (edge: string) => parseFloat(document.documentElement.style.getPropertyValue(edge)) || 0;
    box.setAttribute('data-kb-place', 'sheet');
    sheetOn(box, viewport.height - covered('--kb-room-foot'), viewport.height, covered('--kb-room-top'));
    return 'sheet';
  }
  const hudTop = hudTopOf(viewport.height);
  const sheet = (): Placed => {
    for (const k of PLACED) box.style[k] = '';
    box.setAttribute('data-kb-place', 'sheet');
    sheetOn(box, hudTop, viewport.height);
    if (short(box)) sheetOn(box, viewport.height, viewport.height);
    return 'sheet';
  };
  if (viewport.width < sheetBelow) return sheet();
  const a = anchor.getBoundingClientRect();
  /* Its size is its layout size, which no transform changes: the entrance (Motion runs it as an animation, which a style set here cannot undo) scales the box's rect for as long as it plays, and a width read from the rect would leave the box that far past the window's edge for good, since nothing places it again when the animation ends. */
  const width = box.offsetWidth;
  /* Placed against the window itself: the anchor's left edge is where the overlay starts. */
  const at = { left: a.left, top: 0, right: a.right, bottom: 0 };
  const p = placePopover({
    button: a, container: at, size: { width, height: box.scrollHeight + (box.offsetHeight - box.clientHeight) },
    viewport, hudTop, gap: GAP, margin: MARGIN,
  });
  box.style.top = `${p.top}px`;
  box.style.left = `${p.left + a.left}px`;
  box.style.maxWidth = `${p.maxWidth}px`;
  box.setAttribute('data-kb-place', p.side);
  if (p.maxHeight === null) return p.side;
  box.style.maxHeight = `${p.maxHeight}px`;
  return short(box) ? sheet() : p.side;
}

export function Overlay({ title, onClose, children, surface, returnFocusTo, label, describedBy, foot, aside, closeAt = 'bar', smoke, focusFirst, onBeside, onOver, anchor, sheetBelow = 0, onPlace, className, kicker, style, data, sounds }: OverlayProps) {
  const id = useId();
  const { overlay, box, closeButton, beside } = useModalLayer({ onClose, returnFocusTo, smoke, focusFirst });
  /* Whether the layer is open: false from the render in which its caller closed it, while its exit plays (layer.tsx). */
  const present = useIsPresent();
  const calm = useSurfaceStyle(surface);
  const { ui } = useKayfa();
  /* Its notes: one as it opens, one as it starts to leave, however it was closed (useDialogCues.ts). */
  useDialogCues(present, sounds);
  const besideTold = useRef(onBeside);
  besideTold.current = onBeside;
  const besideRef = useCallback((el: HTMLDivElement | null) => { beside.current = el; besideTold.current?.(el); }, [beside]);

  useLayoutEffect(() => {
    if (!present) return;
    const self = {};
    opened.add(self);
    const under = () => overlay.current?.style.setProperty('--kb-glass-overlay-top', `${overlayTop()}px`);
    under();
    menuBar()?.setAttribute('data-kb-dimmed', '');
    window.addEventListener('resize', under);
    return () => {
      window.removeEventListener('resize', under);
      opened.delete(self);
      if (opened.size === 0) menuBar()?.removeAttribute('data-kb-dimmed');
    };
  }, [present]);

  /* The part that scrolls: the bar and the body, inside the frame (Frame.tsx's `FRAME_SCROLL`). */
  const scroller = useRef<HTMLDivElement>(null);
  const told = useRef(onPlace);
  told.current = onPlace;
  useLayoutEffect(() => {
    const el = box.current;
    if (!anchor || !el || !present) return;
    let last: Placed | null = null;
    let frame: number | null = null;
    /* The height of the part that scrolls, as last placed; before the first placement nothing has cut it short. */
    let room = Infinity;
    const now = () => {
      frame = null;
      const target = anchor.current;
      if (!target) return;
      /* Unplaced for the measuring, the box's inner part is no scroller (its overflow is the placement's), so where it was scrolled to is put back after. */
      const part = scroller.current;
      const scrolled = part?.scrollTop ?? 0;
      const at = place(el, target, sheetBelow);
      yieldFoot(el);
      if (part) {
        /* What a scrollbar takes of the box's width, which the fade at its foot leaves whole (shell.css). */
        el.style.setProperty('--kb-dialog-scrollbar', `${part.offsetWidth - part.clientWidth}px`);
        part.scrollTop = scrolled;
        /* Less room than before (as it opens, focus having come before the placing; a foot come under it; a smaller window): what has focus in it is brought into view. */
        const focused = document.activeElement;
        if (part.clientHeight < room && focused instanceof HTMLElement && focused !== part && part.contains(focused)) focused.scrollIntoView?.({ block: 'nearest' });
        room = part.clientHeight;
      }
      /* The overlay's smoke is a window onto the field and reads where the box stands (Smoke.tsx), which was only just decided. */
      window.dispatchEvent(new Event(FIELD_PLACED));
      told.current?.(at);
      /* Popover to sheet or back: what it holds is laid out anew for it (the picker's kinds two or four across), so it is measured again once that has landed. */
      if (last !== null && at !== last) soon();
      last = at;
    };
    /* Placing reads the layout, so the events that ask for it (a scroll brings many) are gathered into one placement a frame. */
    const soon = () => { if (frame === null) frame = requestAnimationFrame(now); };
    now();
    window.addEventListener('resize', soon);
    /* The page scrolling moves the anchor; the overlay's own scrolling (its inner part's, or anything's in it) is no reason to place it again. */
    const onScroll = (e: Event) => { if (!(e.target instanceof Node && el.contains(e.target))) soon(); };
    window.addEventListener('scroll', onScroll, true);
    /* Its own content changing size (a refusal shown, a count changed) can move it to the other side or past the HUD. */
    const grown = typeof ResizeObserver === 'function' ? new ResizeObserver(soon) : null;
    grown?.observe(el);
    /* A capped box keeps its size while a foot comes into it, and the part that scrolls is what gives. */
    if (scroller.current) grown?.observe(scroller.current);
    /* The HUD can grow or shrink by itself (a settlement becomes late, frame/Hud.tsx), which moves the foot this stands on. */
    const unwatchHud = onHudInset(soon);
    /* The side HUD's mark comes or goes with a turn or a text size, after the resize that brought it; a keyboard moves only the visual viewport. */
    const marked = typeof MutationObserver === 'function' ? new MutationObserver(soon) : null;
    marked?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-kb-hud'] });
    const covered = () => { if (railed()) soon(); };
    window.visualViewport?.addEventListener('resize', covered);
    window.visualViewport?.addEventListener('scroll', covered);
    return () => {
      marked?.disconnect();
      window.visualViewport?.removeEventListener('resize', covered);
      window.visualViewport?.removeEventListener('scroll', covered);
      window.removeEventListener('resize', soon);
      window.removeEventListener('scroll', onScroll, true);
      grown?.disconnect();
      unwatchHud();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [anchor, box, sheetBelow, present]);

  /* Enters from its anchor where it has one, the dim in step; its close plays out on this same tree (layer.tsx), the origin measured after the placement above has run. */
  const lifted = useLayer({ box, kind: 'overlay', anchor, overrides: ui.glass.motion });

  return createPortal(
    <GlassWaits value={true}>
    <motion.div
      ref={overlay} className="kb-glass kb-glass-overlay" data-kb-anchored={anchor ? '' : undefined}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} {...lifted.root}
    >
      <Pane
        as={motion.div} kind="pane" cut="dialog"
        ref={box} className={`${FRAME}${className ? ` ${className}` : ''}`} role="dialog" aria-modal="true" {...lifted.box}
        aria-labelledby={label === undefined ? id : undefined} aria-label={label} aria-describedby={describedBy} tabIndex={-1} onFocus={toFrameScroll}
        style={{ ...calm, ...style, ...(anchor ? { position: 'absolute' } : {}) }}
        {...Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [`data-${k}`, v]))}
      >
        <InDialog.Provider value>
        <Smoke surface={surface} loop>
          {/* What scrolls (where the box is placed and capped): the bar and the body, inside the frame, so its face and edge stay. It holds the scroll keys (Frame.tsx's `FRAME_SCROLLS`). */}
          <div ref={scroller} className={FRAME_SCROLL} {...{ [FRAME_SCROLLS]: '' }} tabIndex={-1}>
            <DialogBar close={closeAt === 'bar' ? <CloseCross buttonRef={closeButton} onClick={onClose} /> : undefined}>
              {kicker ? (
                <div className="kb-glass-dialog-titles">
                  <p className="kb-glass-dialog-kicker">{kicker}</p>
                  <h2 id={id} className="kb-glass-dialog-head kb-glass-display">{title}</h2>
                </div>
              ) : <h2 id={id} className="kb-glass-dialog-head kb-glass-display">{title}</h2>}
              {aside}
            </DialogBar>
            <CalmRegion className="kb-glass-dialog-body">{children}</CalmRegion>
          </div>
          {foot !== undefined && <CalmRegion className={FRAME_FOOT}>{foot}</CalmRegion>}
        </Smoke>
        </InDialog.Provider>
        {onOver && <div ref={onOver} className="kb-glass-overlay-over" />}
      </Pane>
      {onBeside && <div ref={besideRef} className="kb-glass-overlay-beside" />}
    </motion.div>
    </GlassWaits>,
    document.body,
  );
}
