/**
 * The ink (the glass flat controls plan, Task 1; design section 5): where and when a press inks a lit control. A lit control (a glass
 * button, a tab, a `.kb-glass-lit` surface, or a `data-kb-lit-host` that stands for its own lit children) answers a press with one pulse
 * drawn by the styles from two properties and one mark: `--kb-ink-x` and `--kb-ink-y` (the press's place in the control's own box) and
 * `data-kb-ink`, which alternates `a` and `b` so a second press before the first has ended changes the animation's name and restarts it.
 * The module writes only those three, and only on the control. The styles end the mark by their animation, and `animationend` removes it; `animationcancel` does the same where the browser cancels the animation (the `::after` hidden mid-pulse). Nothing starts in the high key, where the `::after` is `display: none` and no animation would end.
 *
 * The page has four listeners of this module's on the window while at least one hold is out, and none otherwise. The press handler runs
 * on every press anywhere on the page, a post included, so it looks for a control with one `closest` and returns where there is
 * none; the motion setting and layout are read only once a live control is found. A press that navigates or closes may take the control off the page before its
 * `animationend`, so nothing here depends on the end: a mark left on a removed node is harmless, and a node React reuses with a stale
 * mark is restarted by the next press (`a` to `b`), never replayed by this module.
 *
 * `createInk(win)` takes the window so a test can count every listener; the page's one `ink` is made on the real window at its first hold.
 */
import { useEffect } from 'react';
import { LIT_HOST, LIT_SELECTOR } from './light.ts';

/** What the ink reads of a window. */
export interface InkWindow {
  readonly document: { readonly documentElement: Element };
  addEventListener(type: string, listener: EventListener): void;
  removeEventListener(type: string, listener: EventListener): void;
  matchMedia?(query: string): { readonly matches: boolean };
}
export interface Ink {
  /** Asks the ink to listen; returns what releases the hold. */
  hold(): () => void;
}

/** The control a press lands on, and whether the press has a place of its own (a card's plate has none). */
interface Found {
  readonly control: HTMLElement;
  readonly placed: boolean;
}

export function createInk(win: InkWindow): Ink {
  /* The names and selectors the ink alone reads. */
  const MARK = 'data-kb-ink';
  const X = '--kb-ink-x';
  const Y = '--kb-ink-y';
  const CARD = '.kb-glass-lit-host';
  /** A card's plate: its lit surface, never a button or tab it also holds. */
  const PLATE = '.kb-glass-lit';
  /** Any of the three: one `closest` settles a press on nothing lit, which is nearly every press on the page. */
  const ANY = `${LIT_HOST}, ${LIT_SELECTOR}, ${CARD}`;
  const OFF = ':disabled, [aria-disabled="true"], [aria-busy="true"]';
  const REDUCE = '(prefers-reduced-motion: reduce)';

  /** Rules 1 to 3 of the plan, from an element: a host, else a control, else the plate of a card. */
  function find(target: Element): Found | null {
    if (!target.closest(ANY)) return null;
    const host = target.closest(LIT_HOST);
    if (host) return { control: host as HTMLElement, placed: true };
    const control = target.closest(LIT_SELECTOR);
    if (control) return { control: control as HTMLElement, placed: true };
    const plate = target.closest(CARD)?.querySelector(PLATE);
    return plate ? { control: plate as HTMLElement, placed: false } : null;
  }

  /** The control a key press lands on: an input's own face is its next sibling, else a lit label around it; any other target as a press. A key's press has no place. */
  function findForKey(target: Element, isInput: boolean): HTMLElement | null {
    if (!isInput) {
      const found = find(target);
      return found ? found.control : null;
    }
    const next = target.nextElementSibling;
    return (next?.matches(LIT_SELECTOR) ? next : target.closest(LIT_SELECTOR)) as HTMLElement | null;
  }

  const root = win.document.documentElement;
  let holds = 0;

  /** Motion is read at each press: the root's mark wins, and the device's setting speaks where the mark is neither `full` nor `reduce`. */
  const motionOff = (): boolean => {
    const mark = root.getAttribute('data-kb-motion');
    if (mark === 'reduce') return true;
    if (mark === 'full') return false;
    return win.matchMedia?.(REDUCE).matches === true;
  };

  /** No ink where nothing is drawn: in the high key the `::after` is `display: none`, so no animation would end and a mark would be left. */
  const inkOff = (): boolean => root.getAttribute('data-kb-contrast') === 'high' || motionOff();

  const start = (control: HTMLElement, at: [number, number] | null): void => {
    if (at) {
      control.style.setProperty(X, `${at[0]}px`);
      control.style.setProperty(Y, `${at[1]}px`);
    } else {
      control.style.removeProperty(X);
      control.style.removeProperty(Y);
    }
    control.setAttribute(MARK, control.getAttribute(MARK) === 'a' ? 'b' : 'a');
  };

  const onPointerDown: EventListener = (event) => {
    const e = event as PointerEvent;
    if (e.button !== 0 || !(e.target instanceof Element)) return;
    const found = find(e.target);
    if (!found || found.control.matches(OFF) || inkOff()) return;
    const { control, placed } = found;
    if (placed) {
      const r = control.getBoundingClientRect();
      start(control, [e.clientX - r.left, e.clientY - r.top]);
    } else {
      start(control, null);
    }
  };

  const onKeyDown: EventListener = (event) => {
    const e = event as KeyboardEvent;
    if (e.repeat || !(e.target instanceof Element)) return;
    const isInput = e.target.localName === 'input';
    if (e.key !== ' ' && (e.key !== 'Enter' || isInput)) return;
    const control = findForKey(e.target, isInput);
    if (!control || control.matches(OFF) || inkOff()) return;
    start(control, null);
  };

  /**
   * An ink ends by its animation ending, whatever kb-ink animation it was, or by the browser cancelling it (its `::after` hidden mid-pulse). A cancel
   * clears the mark only for the pulse the mark names: a second press renames the animation from a to b, which cancels a, and that cancel is the first
   * pulse's, which must leave the second's mark.
   */
  const clear = (event: Event, cancelled: boolean): void => {
    const e = event as AnimationEvent;
    const t = e.target;
    if (!(t instanceof Element) || typeof e.animationName !== 'string' || !e.animationName.startsWith('kb-ink')) return;
    const mark = t.getAttribute(MARK);
    if (mark === null || (cancelled && !e.animationName.endsWith(`-${mark}`))) return;
    t.removeAttribute(MARK);
    /* An HTML or an SVG control: both carry an inline style, as the press that marked it wrote. */
    const { style } = t as HTMLElement | SVGElement;
    style.removeProperty(X);
    style.removeProperty(Y);
  };
  const onEnd: EventListener = (event) => clear(event, false);
  const onCancel: EventListener = (event) => clear(event, true);

  const listeners: ReadonlyArray<readonly [string, EventListener]> = [
    ['pointerdown', onPointerDown],
    ['keydown', onKeyDown],
    ['animationend', onEnd],
    ['animationcancel', onCancel],
  ];

  return {
    hold() {
      if (holds++ === 0) for (const [type, fn] of listeners) win.addEventListener(type, fn);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        if (--holds === 0) for (const [type, fn] of listeners) win.removeEventListener(type, fn);
      };
    },
  };
}

let page: Ink | undefined;
/** The page's one ink, made on the real window at the first hold. */
export const ink: Ink = { hold: () => (page ??= createInk(window)).hold() };

/** Holds `source` (the page's ink by default) while the component is mounted. */
export function useInk(source: Ink = ink): void {
  useEffect(() => source.hold(), [source]);
}
