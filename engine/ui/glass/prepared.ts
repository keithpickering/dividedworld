/**
 * An overlay that reads opens only once its data has landed (the glass-load design, section 4): its trigger spins meanwhile, the
 * pointer's rest or focus on the trigger starts the read early, and Escape cancels. `usePrepared` is that, once:
 *
 * - `early()` asks for the read through the document's one read-ahead gate (`readAhead`, shared with the router's links), so it may
 *   wait for the read in flight; it returns a withdraw that gives up its place. Once started it keeps its answer 30 seconds; a second
 *   `early` or an `open` within that time shares it, so a rest followed by a press makes one read.
 * - `open()` never goes through the gate and never waits: it uses that answer, or starts the read at once, and sets `data` when it lands. The caller mounts its overlay only with `data`,
 *   so the entrance plays over finished content. While the read is out `busy` is true (the trigger is a `GlassButton busy`).
 * - `cancel()` (Escape does it while busy, where the key is not meant for a text field or a dialog above the trigger) aborts the read's
 *   signal, and nothing opens. It also clears `data`, so a caller's close is `cancel()`.
 * - An `open` whose read has not answered in LOAD_LIMIT_MS has failed, as a page's load has: its signal is aborted, and a later answer is nothing.
 * - A read that fails sets `failed` until the next `open()`; the caller shows `PREPARED_FAILED` under the trigger.
 *
 * The answer of an `open` is not kept: the next open reads again, so an overlay reopened later never shows a stale one.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { LOAD_LIMIT_MS, readAhead } from '../ahead.ts';
import { pageEscape } from './keys.ts';

/** The plain line under a trigger whose read failed. */
export const PREPARED_FAILED = 'That didn’t load. Try again.';

/** How long a read started early is kept. */
export const KEEP_MS = 30_000;
/** How long the pointer or focus rests on a trigger before its read starts (the router's `Link`). */
export const REST_MS = 100;

export interface Prepared<T, A = void> {
  readonly data: T | null;
  readonly busy: boolean;
  readonly failed: boolean;
  /** Resolves with the answer, or null when it failed or was cancelled. */
  readonly open: (arg: A) => Promise<T | null>;
  /** Asks for the read through the read-ahead gate; the returned function withdraws the ask. */
  readonly early: (arg: A) => () => void;
  readonly cancel: () => void;
}

interface Held<T> {
  readonly key: string;
  readonly controller: AbortController;
  readonly promise: Promise<T>;
  timer: ReturnType<typeof setTimeout> | undefined;
}

/** The `open` that is out. */
interface Out<T> {
  readonly give: (value: T | null) => void;
  readonly limit: ReturnType<typeof setTimeout>;
  /** What had focus as it began: the trigger, for a press. */
  readonly focused: Element | null;
}

/** Whether `target` is in a modal dialog that does not hold `focused`: one opened over it, whose Escape is its own. */
function inDialogOver(target: EventTarget | null, focused: Element | null): boolean {
  const dialog = target instanceof Element ? target.closest('[aria-modal="true"]') : null;
  return dialog !== null && !dialog.contains(focused);
}

/**
 * `read` gets the signal and, for a trigger that can open one of several things (a ghost mark on any post), the argument the trigger
 * passes to `early` and `open`; `keyOf` names what that argument reads, and a held answer for another key is not used.
 */
export function usePrepared<T, A = void>(read: (signal: AbortSignal, arg: A) => Promise<T>, keyOf: (arg: A) => string = () => ''): Prepared<T, A> {
  const [data, setData] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const reader = useRef(read);
  reader.current = read;
  const keyer = useRef(keyOf);
  keyer.current = keyOf;
  const held = useRef<Held<T> | null>(null);
  /* The current `open`: a cancel, a newer open or the unmount ends it with null, and its read's answer is then nothing. */
  const out = useRef<Out<T> | null>(null);
  const end = useCallback((value: T | null) => {
    const was = out.current;
    if (was === null) return;
    out.current = null;
    clearTimeout(was.limit);
    was.give(value);
  }, []);
  useEffect(() => () => { end(null); if (held.current) { clearTimeout(held.current.timer); held.current.controller.abort(); held.current = null; } }, [end]);

  const drop = useCallback((h: Held<T>, abort: boolean) => {
    clearTimeout(h.timer);
    if (abort) h.controller.abort();
    if (held.current === h) held.current = null;
  }, []);

  const start = useCallback((arg: A): Held<T> => {
    const k = keyer.current(arg);
    if (held.current && held.current.key === k) return held.current;
    if (held.current) drop(held.current, true);
    const controller = new AbortController();
    const promise = Promise.resolve().then(() => reader.current(controller.signal, arg));
    const h: Held<T> = { key: k, controller, promise, timer: undefined };
    held.current = h;
    /* The keep starts when the answer is in, so it never aborts a read that is still out (an `open` may have adopted it). */
    promise.then(() => { if (held.current === h) h.timer = setTimeout(() => drop(h, true), KEEP_MS); }, () => undefined);
    /* A read that fails is not kept: the next press reads again. */
    promise.catch(() => drop(h, false));
    return h;
  }, [drop]);

  const early = useCallback((arg: A): (() => void) => {
    const k = keyer.current(arg);
    /* An answer for this key is held: nothing to read, so no place in the gate. */
    if (held.current && held.current.key === k) return () => undefined;
    return readAhead(() => { const p = start(arg).promise; p.catch(() => undefined); return p; });
  }, [start]);

  const open = useCallback((arg: A): Promise<T | null> => {
    end(null);
    setFailed(false);
    setBusy(true);
    const h = start(arg);
    return new Promise((give) => {
      const land = (value: T) => {
        if (out.current !== mine) return;
        drop(h, false);
        setData(value);
        setBusy(false);
        end(value);
      };
      const fail = () => {
        if (out.current !== mine) return;
        drop(h, true);
        setFailed(true);
        setBusy(false);
        end(null);
      };
      const mine: Out<T> = { give, focused: document.activeElement, limit: setTimeout(fail, LOAD_LIMIT_MS) };
      out.current = mine;
      h.promise.then(land, fail);
    });
  }, [start, drop, end]);

  const cancel = useCallback(() => {
    end(null);
    if (held.current) drop(held.current, true);
    setBusy(false);
    setData(null);
  }, [drop, end]);

  useEffect(() => {
    if (!busy) return undefined;
    /* The Escape that cancels the wait is consumed: the same press does not also disarm a card or close a Lens. Captured at the window so it comes first. */
    const onKey = (e: KeyboardEvent) => {
      if (!pageEscape(e) || inDialogOver(e.target, out.current?.focused ?? null)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      cancel();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [busy, cancel]);

  return { data, busy, failed, open, early, cancel };
}

/**
 * The pointer-rest and focus handlers of a trigger, which call `early` after REST_MS as `Link` does. Spread onto the trigger.
 * A press (pointer down, or Enter or Space) drops both pending timers: the press starts the read itself, and a rest timer that fired
 * after it would start a second read whose landing could race the press's own (a failure note that flashes and goes).
 */
export function useRest(early: () => (() => void) | void) {
  /* The latest `early`, so a trigger may pass a closure over what it renders. */
  const latest = useRef(early);
  latest.current = early;
  /* The withdraw of the asks in the read-ahead gate, and which triggers still want them: the read starts if the pointer or the focus
     is still on the trigger, so a leave or a blur gives up the place only when the other is gone as well. */
  const withdraw = useRef<(() => void) | undefined>(undefined);
  const resting = useRef({ pointer: false, focus: false });
  const give = () => { const w = withdraw.current; withdraw.current = undefined; w?.(); };
  const go = useCallback((trigger: 'pointer' | 'focus') => {
    resting.current[trigger] = true;
    const next = latest.current();
    if (!next) return;
    /* An ask that waits is kept until the new one is made, so one that asked for nothing never drops it. */
    const old = withdraw.current;
    withdraw.current = old ? () => { old(); next(); } : next;
  }, []);
  const leave = (trigger: 'pointer' | 'focus') => {
    resting.current[trigger] = false;
    if (!resting.current.pointer && !resting.current.focus) give();
  };
  const pointer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const focus = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { clearTimeout(pointer.current); clearTimeout(focus.current); withdraw.current?.(); }, []);
  /* A mouse press focuses the trigger after its pointer down, so that focus belongs to the press: until the blur it arms no timer. */
  const pressing = useRef(false);
  const press = () => { clearTimeout(pointer.current); clearTimeout(focus.current); resting.current = { pointer: false, focus: false }; give(); };
  return {
    onPointerDown: () => { pressing.current = true; press(); },
    onKeyDown: (e: { readonly key: string }) => { if (e.key === 'Enter' || e.key === ' ') press(); },
    onPointerEnter: () => { clearTimeout(pointer.current); pointer.current = setTimeout(() => go('pointer'), REST_MS); },
    onPointerLeave: () => { clearTimeout(pointer.current); leave('pointer'); },
    onFocus: () => { clearTimeout(focus.current); if (pressing.current) return; focus.current = setTimeout(() => go('focus'), REST_MS); },
    onBlur: () => { pressing.current = false; clearTimeout(focus.current); leave('focus'); },
  } as const;
}
