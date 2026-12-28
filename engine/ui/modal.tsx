/**
 * A modal: the board's own box over a dimmed page, used where it is the best experience (quoting someone from
 * the composer). It is a dialog named by its title. Focus moves inside when it opens
 * (to the first control of its body, else its Close button), Tab and Shift+Tab are held inside it,
 * Esc and a press on the dimmed page close it, and focus returns to the control that opened it. If
 * that control is gone by then (the row it sat in changed under the dialog), focus goes to the
 * place the screen names with `returnFocusTo`, so a keyboard never lands on the page's top.
 *
 * While any modal is open the page behind cannot scroll (its overflow is restored exactly as it
 * was when the last one closes) and everything behind the top modal is `inert`, so no keyboard,
 * pointer or reader can reach it. Modals nest: a module-level stack makes only the top one answer
 * Esc, Tab and stray focus. The app root is not named here: every direct child of the body other
 * than the top modal's overlay is the page behind, which holds in the web app, in stories and in tests.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { motion, useIsPresent } from 'motion/react';
import { useKayfaIfAny } from './context.tsx';
import { isLeaving } from './glass/Held.tsx';
import { holdSmoke } from './glass/smoke-hold.ts';
import { focusFell, useLayer } from './glass/layer.tsx';
import './modal.css';
import { BoardButton } from './button/BoardButton.tsx';

export interface ModalProps {
  readonly title: ReactNode;
  readonly onClose: () => void;
  readonly children: ReactNode;
  /** Where focus goes on close when the control that opened the dialog is no longer on the page. */
  readonly returnFocusTo?: () => HTMLElement | null;
}

export const TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/*
 * A control taken out of the Tab order (`tabindex="-1"`, as a roving grid does with all but its one
 * stop) is no stop of Tab's, so it is neither the first nor the last the dialog holds Tab between.
 * Nor is a radio left unchecked in a group that has a checked one: the browser's Tab stops on a
 * group once, at its checked radio, so a dialog opened on a choice already made (a pending Turn's
 * class) puts focus on that choice. A group with nothing checked keeps its radios.
 */
const unchosen = (el: HTMLElement, box: HTMLElement) =>
  el instanceof HTMLInputElement && el.type === 'radio' && el.name !== '' && !el.checked
  && [...box.querySelectorAll<HTMLInputElement>('input[type="radio"]')].some((r) => r.name === el.name && r.form === el.form && r.checked);
export const tabbables = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => !el.closest('[hidden]') && el.getAttribute('aria-hidden') !== 'true' && el.tabIndex >= 0 && !unchosen(el, box));

/* The open modals, lowest first. A parent renders before its child, so its sequence number is lower even though a child's effects run first. */
interface Entry { readonly seq: number; overlay: HTMLElement | null }
const stack: Entry[] = [];
let sequence = 0;
let saved: { readonly overflow: string; readonly paddingRight: string } | null = null;
const wasInert = new Map<Element, boolean>();
/* The overlays of layers that are leaving (glass/layer.tsx): held inert by their own render, so what the stack leaves alone neither marks nor lifts. */
const going = new WeakSet<Element>();

/* Who follows how many are open (useModalOpen); told after every push and splice, and nothing else about the stack changes. */
const watchers = new Set<() => void>();
const told = () => { for (const w of watchers) w(); };
const watch = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };

const isTop = (entry: Entry) => stack[stack.length - 1] === entry;

/** Whether any modal surface is open: a layer that is not modal (the Lens, glass/Float.tsx) leaves Esc to it while one is. */
export const modalOpen = (): boolean => stack.length > 0;

/** Whether any modal surface is open, for what draws differently behind one (the title bar's gray, frame/window-active.ts). It reads the boolean, so a second modal opening re-renders nothing. */
export const useModalOpen = (): boolean => useSyncExternalStore(watch, () => stack.length > 0, () => false);

/**
 * Whether `el` stands inside the top modal surface: a float hosted in a takeover's dialog (the Lens in Stick Around's view) is
 * above that dialog's layer, so Esc is the float's while nothing newer (a picker opened from it) is open over both.
 */
export const topModalHolds = (el: Node | null): boolean => el !== null && (stack[stack.length - 1]?.overlay?.contains(el) ?? false);

/** Everything in the body but the top modal's overlay is inert; what was inert before stays inert after. */
function settle() {
  const top = stack[stack.length - 1]?.overlay ?? null;
  if (stack.length === 0) {
    for (const [el, was] of wasInert) if (!was && !going.has(el)) el.removeAttribute('inert');
    wasInert.clear();
    if (saved) { document.body.style.overflow = saved.overflow; document.body.style.paddingRight = saved.paddingRight; saved = null; }
    return;
  }
  if (!saved) {
    saved = { overflow: document.body.style.overflow, paddingRight: document.body.style.paddingRight };
    const bar = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    /* The page keeps its width when its scrollbar goes. */
    if (bar > 0 && document.documentElement.clientWidth > 0) document.body.style.paddingRight = `calc(${getComputedStyle(document.body).paddingRight} + ${bar}px)`;
  }
  for (const el of Array.from(document.body.children)) {
    if (going.has(el)) continue;
    if (el === top) {
      if (wasInert.has(el) && !wasInert.get(el)) el.removeAttribute('inert');
      continue;
    }
    if (!wasInert.has(el)) wasInert.set(el, el.hasAttribute('inert'));
    el.setAttribute('inert', '');
  }
}

export interface ModalLayer {
  readonly overlay: RefObject<HTMLDivElement | null>;
  readonly box: RefObject<HTMLDivElement | null>;
  readonly closeButton: RefObject<HTMLButtonElement | null>;
  /**
   * An element beside the dialog's box, in the same overlay, that is part of the layer's scope: focus in it is not pulled back into
   * the box and Tab in it is not wrapped. A takeover hosts the Lens there (glass/Overlay.tsx `onBeside`), outside the box's
   * chamfer, which would clip it.
   */
  readonly beside: RefObject<HTMLElement | null>;
}

/**
 * The layer every modal surface is: the board's Modal here, and the glass's Overlay
 * (engine/ui/glass/Overlay.tsx), so the two share one stack and only the top one of either kind
 * answers Esc, Tab and stray focus. The caller renders the overlay, the dialog box and its Close
 * button with the refs this returns.
 */
export function useModalLayer({ onClose, returnFocusTo, smoke = 'modal', focusFirst = 'content' }: Pick<ModalProps, 'onClose' | 'returnFocusTo'> & {
  /**
   * What the layer holds of the haze (glass/smoke-hold.ts): `modal`, the default, holds the page's canvas alone (the page is bare ground behind it) and every other keeps moving; `full` is a layer
   * that hides every window (the pack opening), under which nothing moves and the loop's video pauses.
   */
  readonly smoke?: 'modal' | 'full';
  /**
   * What takes focus as the layer opens. `content`, the default, is the first control in the box other than Close, where a dialog's work
   * is (a form's first field). `close` is for a dialog that is read: focus on Close, which stands in the bar at the top, leaves the
   * dialog at its top, where the reading starts (a first control found down the page would scroll the reader past what they came to read),
   * and a screen reader announces the dialog's name and then Close, the way a reading dialog is usually opened.
   */
  readonly focusFirst?: 'content' | 'close';
}): ModalLayer {
  const box = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  /* The latest props, read by listeners that live as long as the dialog does. */
  const latest = useRef({ onClose, returnFocusTo });
  latest.current = { onClose, returnFocusTo };
  /* Cleared first thing when the dialog closes, so giving focus back is not mistaken for focus escaping. */
  const open = useRef(true);
  const overlay = useRef<HTMLDivElement>(null);
  const beside = useRef<HTMLElement>(null);
  const [entry] = useState<Entry>(() => ({ seq: ++sequence, overlay: null }));
  /* A layer under `Layers` that its caller has closed stays mounted while it exits: it is not open from that render on (glass/layer.tsx). */
  const present = useIsPresent();

  /*
   * The haze under a layer that covers the page stands still (glass/smoke-hold.ts), for as long as the layer is mounted: through its exit too,
   * which plays over the page, so the frames of the exit are not the drift's. It drifts on from where it stood.
   */
  useLayoutEffect(() => holdSmoke(smoke === 'full' ? { kind: 'full' } : { kind: 'modal' }), [smoke]);

  useLayoutEffect(() => {
    if (!present) return;
    const layer = overlay.current;
    if (layer) going.delete(layer);
    /* Not a control inside a layer that is leaving (a dialog that closed as this one opened is still mounted, inert, exiting): there is no opener then, and `returnFocusTo` is the way back. */
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const opener = active?.closest('[data-kb-exiting]') ? null : active;
    entry.overlay = overlay.current;
    stack.push(entry);
    stack.sort((a, b) => a.seq - b.seq);
    told();
    settle();
    /* With nothing in it to focus, the box itself, which hands focus on to what scrolls in it where it has such a part (glass/Frame.tsx). */
    const first = focusFirst === 'close'
      ? closeButton.current ?? tabbables(box.current!)[0] ?? box.current
      : tabbables(box.current!).find((el) => el !== closeButton.current) ?? closeButton.current ?? box.current;
    if (isTop(entry)) first?.focus();
    open.current = true;
    return () => {
      open.current = false;
      if (layer) going.add(layer);
      stack.splice(stack.indexOf(entry), 1);
      told();
      settle();
      /*
       * After the commit that closes it: the control that opened it may be replaced by that same commit. Only where focus
       * fell to the page, as it does when what held it leaves with the dialog: a control the same commit opened and
       * focused (a play's panel closes as the spin form it asked for opens) keeps it. A layer that is leaving is still on the page,
       * holding focus until the browser lets go of what is inert, so focus inside it is as good as fallen.
       */
      queueMicrotask(() => {
        if (!focusFell(layer)) return;
        if (opener?.isConnected && opener !== document.body) opener.focus();
        else latest.current.returnFocusTo?.()?.focus();
      });
    };
  }, [present]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const dialog = box.current;
      if (!dialog || !isTop(entry) || isLeaving(dialog)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        latest.current.onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const stops = tabbables(dialog);
      if (stops.length === 0) { e.preventDefault(); return; }
      const [head, tail] = [stops[0]!, stops[stops.length - 1]!];
      const at = document.activeElement;
      /* Inside what stands beside the box (the Lens), Tab is that element's own. */
      if (at instanceof Node && beside.current?.contains(at)) return;
      /* Focus on something before every stop (the box, or the part of a glass frame that scrolls and holds them all) goes round on Shift+Tab, as from the first stop; after every stop, likewise on Tab. */
      const follows = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
      if (at === null || !dialog.contains(at)) { e.preventDefault(); head.focus(); }
      else if (e.shiftKey && (at === head || follows(at, head))) { e.preventDefault(); tail.focus(); }
      else if (!e.shiftKey && (at === tail || (follows(tail, at) && !tail.contains(at)))) { e.preventDefault(); head.focus(); }
    };
    /* Focus that lands outside (a script, a click through) is brought back in. */
    const onFocus = (e: FocusEvent) => {
      const dialog = box.current;
      if (open.current && isTop(entry) && dialog && e.target instanceof Node && !dialog.contains(e.target) && !beside.current?.contains(e.target)) (tabbables(dialog)[0] ?? dialog).focus();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', onFocus);
    };
  }, []);

  return { overlay, box, closeButton, beside };
}

export function Modal({ title, onClose, children, returnFocusTo }: ModalProps) {
  const id = useId();
  const { overlay, box, closeButton } = useModalLayer({ onClose, returnFocusTo });
  /* Rises as the glass's modal does, the dim in step; its close plays out on this same tree, held inert until it ends (glass/layer.tsx). */
  const lifted = useLayer({ box, kind: 'modal', overrides: useKayfaIfAny()?.ui.glass.motion });
  return createPortal(
    <motion.div ref={overlay} className="kb-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} {...lifted.root}>
      <motion.div ref={box} className="kb-modal" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} {...lifted.box}>
        <div className="kb-modal-bar">
          <h2 id={id} className="kb-modal-head">{title}</h2>
          <BoardButton glyph="cancel" ref={closeButton} type="button" press="quiet" className="kb-modal-close" onClick={onClose}>Close</BoardButton>
        </div>
        {children}
      </motion.div>
    </motion.div>,
    document.body,
  );
}
