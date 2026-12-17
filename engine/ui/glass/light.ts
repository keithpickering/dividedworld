/**
 * The light (the glass look plan, Task 4; the glass language design, section 6): the one light a glass surface answers. A pane's face and
 * edge brighten near the pointer, and so does the one lit control under it. The module holds the pointer's place and one animation frame
 * loop for the whole page, and it runs only while it has a reason to:
 *
 *  - at least one receiver is registered (a `Pane` registers itself unless it says `live={false}`, so every glass page, overlay and float is live, and
 *    the hand's drawer while the hand is open on the Phone board's sheet). The HUD's bar is not a pane, but a lit control is written whether or not a
 *    pane is near it, so the bar is parked by a mark of its own, `data-kb-parked` (below), which the drawer being open on the phone still needs;
 *  - the device has a pointer that hovers (`(hover: hover)`);
 *  - motion is not reduced: the root's `data-kb-motion` mark where the player has set one, else the device's setting. Under reduced motion the
 *    light is parked at the place the styles name and does not follow.
 *
 * While those hold there is one `pointermove` listener on the window (and a `pointerout` that tells it the pointer left), and one
 * `requestAnimationFrame` loop that eases the light toward the pointer and writes each receiver whose element is on screen. Which are on
 * screen is told by one `IntersectionObserver` where the window has one (a receiver it has not yet reported is read), so a frame reads the
 * box of only those; without one, every receiver's box is read. The loop stops
 * when the light has arrived and starts on the next move. A receiver is written where the light already is as it registers, so a pane that
 * arrives (a new screen's, its title's included) is lit from its first frame, not from the next move. When the pointer leaves the window, or a
 * condition stops holding, each receiver is called with `null` and clears what it wrote, so the styles' resting place shows. The last receiver
 * leaving parks the light only once the task it left in is over: a screen change removes the leaving screen's panes and registers the arriving
 * screen's in one commit, and the light keeps the pointer's place across it (#1866). A touch pointer is never the light.
 *
 * A receiver is given the light's place in its own element's box, in pixels, and writes it on that element: a property changed on the root
 * restyles every element under it on every frame, so the root is never written. The lit control (`LIT_SELECTOR`) is found by the same
 * listener, by the element under the pointer, and written the same way; it is lit by a rule, and only the light on it is written here.
 *
 * `createLight(win)` takes the window as an argument so the unit test can count every listener and frame; the page's one `light` is made on
 * the real window the first time something registers.
 */
import { useLayoutEffect, useRef } from 'react';

/** What the light reads of a window: the listeners and frames it adds are the ones the unit test counts. */
export interface LightWindow {
  readonly innerWidth: number;
  readonly innerHeight: number;
  readonly document: { readonly documentElement: Element };
  addEventListener(type: string, listener: EventListener): void;
  removeEventListener(type: string, listener: EventListener): void;
  requestAnimationFrame(callback: FrameRequestCallback): number;
  cancelAnimationFrame(id: number): void;
  matchMedia?(query: string): { readonly matches: boolean; addEventListener?(type: 'change', listener: () => void): void; removeEventListener?(type: 'change', listener: () => void): void };
  MutationObserver?: typeof MutationObserver;
  IntersectionObserver?: typeof IntersectionObserver;
}

/** A receiver's write: the light's place in its element's box in pixels, or `null` to clear what it wrote. */
export type LightWrite = (x: number | null, y?: number) => void;

/** The controls the light lights by a rule (the glass look plan, Task 6): the one under the pointer is written. */
export const LIT_SELECTOR = '.kb-glass-button, .kb-glass-tab, .kb-glass-lit';

/**
 * A host that says `data-kb-lit-host` has the light written into its own box wherever the pointer is on it, and a lit control inside it lights the host's box,
 * not its own: a standings row's name is the lit state's link, but the fill is the row's (rankings.css) and lit by the pointer anywhere on the row, so the light
 * is written into the row, in the row's own box, where the fill's highlight reads it.
 */
export const LIT_HOST = '[data-kb-lit-host]';

export interface Light {
  /** Adds a receiver and returns what removes it. */
  register(el: Element, write: LightWrite): () => void;
}

const X = '--kb-light-x';
const Y = '--kb-light-y';
/** Each frame the light covers this share of its distance to the pointer. */
const EASE = 0.22;
/** The light has arrived when it is this close, in pixels. */
const ARRIVED = 0.5;

/** The default write: the two properties, on the element and never on the root. */
export function writeOwn(el: Element): LightWrite {
  const style = (el as HTMLElement).style;
  return (x, y) => {
    if (x === null) { style.removeProperty(X); style.removeProperty(Y); return; }
    style.setProperty(X, `${x}px`);
    style.setProperty(Y, `${y}px`);
  };
}

export function createLight(win: LightWindow): Light {
  interface Receiver { readonly el: Element; readonly write: LightWrite; hidden: boolean }
  const receivers = new Set<Receiver>();
  const byElement = new Map<Element, Receiver[]>();
  let seen: IntersectionObserver | null = null;
  let listening = false;
  let watching = false;
  let frame: number | null = null;
  let pointer: { x: number; y: number } | null = null;
  let light: { x: number; y: number } | null = null;
  let lit: Element | null = null;
  const queries: { readonly list: NonNullable<ReturnType<NonNullable<LightWindow['matchMedia']>>> }[] = [];
  let observer: MutationObserver | null = null;

  const media = (q: string) => win.matchMedia?.(q);
  const reduced = (): boolean => {
    const mark = win.document.documentElement.getAttribute('data-kb-motion');
    if (mark === 'reduce') return true;
    if (mark === 'full') return false;
    return media('(prefers-reduced-motion: reduce)')?.matches ?? false;
  };
  const holds = (): boolean => (media('(hover: hover)')?.matches ?? false) && !reduced();

  const onScreen = (r: DOMRect) => r.right > 0 && r.bottom > 0 && r.left < win.innerWidth && r.top < win.innerHeight;

  /**
   * Writes one receiver that has just registered, where the light already is: a pane that arrives (a new screen's) is lit from its first frame,
   * not from the next move (#1866). Before the light has a place, or for a receiver off the screen, nothing is written; the next frame writes it.
   */
  function paintOne(r: Receiver): void {
    if (!light || !listening) return;
    const rect = r.el.getBoundingClientRect();
    if (onScreen(rect)) r.write(light.x - rect.left, light.y - rect.top);
  }

  /** Writes every receiver on screen, and the lit control: the boxes are all read first, then every write is made. */
  function paint(): void {
    if (!light) return;
    const { x, y } = light;
    const reads: { write: LightWrite; rect: DOMRect }[] = [];
    for (const r of receivers) {
      if (r.hidden) continue;
      const rect = r.el.getBoundingClientRect();
      if (onScreen(rect)) reads.push({ write: r.write, rect });
    }
    if (lit && !lit.isConnected) lit = null;
    const litRect = lit?.getBoundingClientRect();
    for (const { write, rect } of reads) write(x - rect.left, y - rect.top);
    if (lit && litRect) writeOwn(lit)(x - litRect.left, y - litRect.top);
  }

  function clear(): void {
    if (frame !== null) { win.cancelAnimationFrame(frame); frame = null; }
    pointer = null;
    light = null;
    if (lit) { writeOwn(lit)(null); lit = null; }
    for (const r of receivers) r.write(null);
  }

  function step(): void {
    frame = null;
    if (!pointer) return;
    if (!light) light = { ...pointer };
    else {
      light = { x: light.x + (pointer.x - light.x) * EASE, y: light.y + (pointer.y - light.y) * EASE };
      if (Math.abs(pointer.x - light.x) < ARRIVED && Math.abs(pointer.y - light.y) < ARRIVED) light = { ...pointer };
    }
    paint();
    if (light.x !== pointer.x || light.y !== pointer.y) frame = win.requestAnimationFrame(step);
  }

  const onMove: EventListener = (event) => {
    const e = event as PointerEvent;
    if (e.pointerType === 'touch') return;
    pointer = { x: e.clientX, y: e.clientY };
    /*
     * A host is lit wherever the pointer is on it; any other lit control, where it is on the control. A region marked `data-kb-parked` (the glass screens plan, Task 8; the design's sections 4 and 6) is never lit
     * by the light: a lit control inside one is lit by its rule alone, with the light at the styles' resting place. The HUD's bar is one: it is on screen the whole time the board is read, and the hand's
     * drawer, a live pane beside it, would otherwise make the light follow the pointer over Menu, Alerts and Hand.
     */
    const host = e.target instanceof Element && e.target.closest('[data-kb-parked]') === null ? e.target.closest(LIT_HOST) ?? e.target.closest(LIT_SELECTOR) : null;
    const target = host?.isConnected ? host : null;
    if (target !== lit) { if (lit) writeOwn(lit)(null); lit = target; }
    if (frame === null) frame = win.requestAnimationFrame(step);
  };
  /** The pointer left the window: `pointerout` with nothing it went to. */
  const onOut: EventListener = (event) => {
    const e = event as PointerEvent;
    if (e.pointerType === 'touch') return;
    if (e.relatedTarget === null) clear();
  };

  /**
   * Whether a park for want of receivers is waiting for the task to end. A screen change unmounts the leaving screen's panes and mounts the
   * arriving screen's in one commit, the leaving first, so the count passes through zero on the way (#1866): the light parks only if it is still
   * zero once that task is over, and the arriving panes find it lit where the pointer is.
   */
  let emptying = false;

  /** Brings the listeners in line with the conditions: on while a receiver is registered and they hold, off otherwise. */
  function sync(settled = false): void {
    if (!settled && receivers.size === 0 && listening && holds()) {
      if (!emptying) { emptying = true; queueMicrotask(() => { emptying = false; if (receivers.size === 0) sync(true); }); }
      return;
    }
    const want = receivers.size > 0 && holds();
    if (want && !listening) {
      win.addEventListener('pointermove', onMove);
      win.addEventListener('pointerout', onOut);
      listening = true;
    } else if (!want && listening) {
      win.removeEventListener('pointermove', onMove);
      win.removeEventListener('pointerout', onOut);
      listening = false;
      clear();
    }
    /* The watchers go once the light has stopped with no receiver, by whichever path it stopped. */
    if (receivers.size === 0 && !listening) watch(false);
  }

  /** What a condition changing calls: `sync` with nothing settled (a media event or a mutation list is not the flag). */
  const resync = (): void => { sync(); };

  /** Watches what the conditions depend on, while a receiver is registered: the two media and the root's mark. */
  function watch(on: boolean): void {
    if (on === watching) return;
    watching = on;
    if (on) {
      for (const q of ['(hover: hover)', '(prefers-reduced-motion: reduce)']) {
        const list = media(q);
        if (list) { list.addEventListener?.('change', resync); queries.push({ list }); }
      }
      const Seen = win.IntersectionObserver;
      if (Seen) {
        seen = new Seen((entries) => {
          for (const entry of entries) for (const r of byElement.get(entry.target) ?? []) r.hidden = !entry.isIntersecting;
        });
        for (const el of byElement.keys()) seen.observe(el);
      }
      const Observer = win.MutationObserver;
      if (Observer) { observer = new Observer(resync); observer.observe(win.document.documentElement, { attributes: true, attributeFilter: ['data-kb-motion'] }); }
    } else {
      for (const { list } of queries.splice(0)) list.removeEventListener?.('change', resync);
      observer?.disconnect();
      observer = null;
      seen?.disconnect();
      seen = null;
    }
  }

  return {
    register(el, write) {
      const entry: Receiver = { el, write, hidden: false };
      receivers.add(entry);
      const same = byElement.get(el) ?? [];
      same.push(entry);
      byElement.set(el, same);
      watch(true);
      if (same.length === 1) seen?.observe(el);
      sync();
      paintOne(entry);
      return () => {
        if (!receivers.delete(entry)) return;
        const left = (byElement.get(el) ?? []).filter((r) => r !== entry);
        if (left.length > 0) byElement.set(el, left);
        else { byElement.delete(el); seen?.unobserve(el); }
        write(null);
        sync();
      };
    },
  };
}

let page: Light | undefined;
/** The page's one light, made on the real window when something first registers. */
export const light: Light = { register: (el, write) => (page ??= createLight(window)).register(el, write) };

/**
 * Registers an element with the light for as long as it is the element: `el` is the node itself (a component holds it in state, set by a
 * callback ref), so a node that is swapped is unregistered and the new one registered. `write` defaults to setting the element's own
 * `--kb-light-x` and `--kb-light-y`; the latest `write` is the one called, and a new one each render does not register again.
 */
export function useLight(el: Element | null, write?: LightWrite, source: Light = light): void {
  const latest = useRef(write);
  useLayoutEffect(() => { latest.current = write; });
  /* A layout effect, so a pane is registered, and written where the light already is, in the commit that mounts it, before the browser paints it (#1866). */
  useLayoutEffect(() => {
    if (!el) return;
    const own = writeOwn(el);
    return source.register(el, (x, y) => (latest.current ?? own)(x, y));
  }, [el, source]);
}
