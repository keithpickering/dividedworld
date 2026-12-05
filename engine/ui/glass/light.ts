/**
 * The light (the glass look plan, Task 4; the glass language design, section 6): the one light a glass surface answers. A pane's face and
 * edge brighten near the pointer, and so does the one lit control under it. The module holds the pointer's place and one animation frame
 * loop for the whole page, and it runs only while it has a reason to:
 *
 *  - at least one receiver is registered (a `Pane` registers itself, so every glass page, overlay and float is live, and the hand's drawer;
 *    nothing in the HUD's bar is a pane, so the bar is parked);
 *  - the device has a pointer that hovers (`(hover: hover)`);
 *  - motion is not reduced: the root's `data-kb-motion` mark where the player has set one, else the device's setting. Under reduced motion the
 *    light is parked at the place the styles name and does not follow.
 *
 * While those hold there is one `pointermove` listener on the window (and a `pointerout` that tells it the pointer left), and one
 * `requestAnimationFrame` loop that eases the light toward the pointer and writes each receiver whose element is on screen. The loop stops
 * when the light has arrived and starts on the next move. When the pointer leaves the window, or a condition stops holding, each receiver is
 * called with `null` and clears what it wrote, so the styles' resting place shows. A touch pointer is never the light.
 *
 * A receiver is given the light's place in its own element's box, in pixels, and writes it on that element: a property changed on the root
 * restyles every element under it on every frame, so the root is never written. The lit control (`LIT_SELECTOR`) is found by the same
 * listener, by the element under the pointer, and written the same way; it is lit by a rule, and only the light on it is written here.
 *
 * `createLight(win)` takes the window as an argument so the unit test can count every listener and frame; the page's one `light` is made on
 * the real window the first time something registers.
 */
import { useEffect, type RefObject } from 'react';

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
}

/** A receiver's write: the light's place in its element's box in pixels, or `null` to clear what it wrote. */
export type LightWrite = (x: number | null, y?: number) => void;

/** The controls the light lights by a rule (the glass look plan, Task 6): the one under the pointer is written. */
export const LIT_SELECTOR = '.kb-glass-button, .kb-glass-tab, .kb-glass-lit';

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
  const receivers = new Set<{ readonly el: Element; readonly write: LightWrite }>();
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

  /** Writes every receiver on screen, and the lit control: the boxes are all read first, then every write is made. */
  function paint(): void {
    if (!light) return;
    const { x, y } = light;
    const reads: { write: LightWrite; rect: DOMRect }[] = [];
    for (const r of receivers) { const rect = r.el.getBoundingClientRect(); if (onScreen(rect)) reads.push({ write: r.write, rect }); }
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
    const target = e.target instanceof Element ? e.target.closest(LIT_SELECTOR) : null;
    if (target !== lit) { if (lit) writeOwn(lit)(null); lit = target; }
    if (frame === null) frame = win.requestAnimationFrame(step);
  };
  /** The pointer left the window: `pointerout` with nothing it went to. */
  const onOut: EventListener = (event) => {
    if ((event as PointerEvent).relatedTarget === null) clear();
  };

  /** Brings the listeners in line with the conditions: on while a receiver is registered and they hold, off otherwise. */
  function sync(): void {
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
  }

  /** Watches what the conditions depend on, while a receiver is registered: the two media and the root's mark. */
  function watch(on: boolean): void {
    if (on === watching) return;
    watching = on;
    if (on) {
      for (const q of ['(hover: hover)', '(prefers-reduced-motion: reduce)']) {
        const list = media(q);
        if (list) { list.addEventListener?.('change', sync); queries.push({ list }); }
      }
      const Observer = win.MutationObserver;
      if (Observer) { observer = new Observer(sync); observer.observe(win.document.documentElement, { attributes: true, attributeFilter: ['data-kb-motion'] }); }
    } else {
      for (const { list } of queries.splice(0)) list.removeEventListener?.('change', sync);
      observer?.disconnect();
      observer = null;
    }
  }

  return {
    register(el, write) {
      const entry = { el, write };
      receivers.add(entry);
      watch(true);
      sync();
      return () => {
        if (!receivers.delete(entry)) return;
        write(null);
        if (receivers.size === 0) watch(false);
        sync();
      };
    },
  };
}

let page: Light | undefined;
/** The page's one light, made on the real window when something first registers. */
export const light: Light = { register: (el, write) => (page ??= createLight(window)).register(el, write) };

/** Registers an element with the light for a component's life; `write` defaults to setting the element's own `--kb-light-x` and `--kb-light-y`. */
export function useLight(ref: RefObject<Element | null>, write?: LightWrite, source: Light = light): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return source.register(el, write ?? writeOwn(el));
  }, [ref, write, source]);
}
