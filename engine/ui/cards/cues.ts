/**
 * The cue store (docs/plans/2026-12-11-effect-cues-design.md, sections 5 and 6): which card's cue shows on a page, and when.
 * Pure, no React; the marks register with it and a hook reads `showing()`. Timers are `setTimeout`.
 *
 * What is due (section 5): a card's cue is due until its ✕ was pressed (closed, for good on the account) or its call to action
 * was carried out (followed, which also counts toward the lesson), and none is due once `CUE_LESSON` different cards were
 * followed. The account's lists come with the page's read (`setMemory`); a visitor's page keeps its own, so only what was
 * closed and followed through this store counts. Nothing is due while nothing is read. A card is followed whether or not its
 * cue was up: a reader who scrubbed the goop first has learned what the cue teaches. Opening the Lens from a cued mark
 * (`hide`) keeps that card's cue off this page without closing it or counting it.
 *
 * When it shows (section 6): a mark shows after it has been in view `CUE_DELAY_MS` without a break, one at a time, the
 * earliest in document order of those whose clocks have run. When a cue stops for any reason (it left view, was withdrawn,
 * its card was hidden, closed or followed, or the tips closed) the next shows `CUE_DELAY_MS` after that moment, or after its
 * own entry into view, whichever is later. Leaving view quietly stops a cue: nothing is closed, followed or written.
 *
 * "At a busy instance's scale": a mark registers only while its card's cue is due, and a registered mark costs a map entry
 * and nothing else until its post is in view. The store keeps the marks in view apart; a decision looks at those alone (a
 * window holds a handful of posts, however long the thread), never at every mark of the page, and `setInView` of a mark out
 * of view, `register` and withdrawing a mark that is not showing do no scan at all. One timer is armed at a time, for the
 * soonest moment any mark in view could show. Listeners are woken only when `showing()` changes.
 */
export const CUE_LESSON = 2;
export const CUE_DELAY_MS = 1500;
export type CueMemory =
  | { readonly kind: 'account'; readonly closed: readonly string[]; readonly followed: readonly string[] }
  | { readonly kind: 'page' };
export interface CueHandlers {
  /** Write that the account closed `card`'s cue. Called only with account memory. */
  readonly close: (card: string) => Promise<unknown>;
  /** Write that the account followed `card`'s cue. Called only with account memory. */
  readonly follow: (card: string) => Promise<unknown>;
  /** A cue was shown (the page's tip budget is spent). */
  readonly shown?: () => void;
}
export interface CueStore {
  /** What the page read; null (the default) while nothing is read: then no cue is due. */
  setMemory(memory: CueMemory | null): void;
  /** Whether the tips allow a cue now (on, no spotlight, no held screen). True until told. */
  setOpen(open: boolean): void;
  /** Offer a mark of `card` whose cue is due; `el` places it in document order. Returns its withdrawal. */
  register(id: string, card: string, el: Element): () => void;
  /** A registered mark's post entered or left view. A mark starts out of view. */
  setInView(id: string, inView: boolean): void;
  /** The id of the mark whose cue shows now, or null. */
  showing(): string | null;
  /** Called on every change of `showing()`. */
  subscribe(listener: () => void): () => void;
  /** ✕ on `card`'s cue. */
  close(card: string): void;
  /** The reader carried out `card`'s call to action (EffectProps.followed). */
  followed(card: string): void;
  /** The Lens was opened from `card`'s mark: its cue shows no more on this page. */
  hide(card: string): void;
  /** Whether `card`'s cue is still due: memory read, not closed, not followed, and fewer than CUE_LESSON cards followed. */
  due(card: string): boolean;
}

interface Mark { readonly card: string; readonly el: Element; since: number }

export function createCueStore(handlers: CueHandlers): CueStore {
  const marks = new Map<string, Mark>();
  /* The marks in view, by id: the only ones a decision looks at. */
  const inView = new Set<string>();
  const listeners = new Set<() => void>();
  let memory: CueMemory | null = null;
  let open = true;
  /* Closed and followed through this store, and the cards hidden on this page. */
  const closedHere = new Set<string>();
  const followedHere = new Set<string>();
  const hidden = new Set<string>();
  let current: string | null = null;
  /* No cue shows before this moment: the delay counted from when the last one stopped (or the tips reopened). */
  let notBefore = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const due = (card: string): boolean => {
    if (memory === null) return false;
    if (closedHere.has(card) || followedHere.has(card)) return false;
    if (memory.kind === 'account' && (memory.closed.includes(card) || memory.followed.includes(card))) return false;
    const followed = new Set(followedHere);
    if (memory.kind === 'account') for (const c of memory.followed) followed.add(c);
    return followed.size < CUE_LESSON;
  };
  const eligible = (id: string): boolean => {
    const m = marks.get(id);
    return m !== undefined && open && inView.has(id) && !hidden.has(m.card) && due(m.card);
  };
  const ready = (m: Mark) => Math.max(m.since + CUE_DELAY_MS, notBefore);

  const stop = () => {
    if (current === null) return;
    current = null;
    notBefore = Date.now() + CUE_DELAY_MS;
    for (const l of [...listeners]) l();
  };
  /* Stop a cue that no longer may show, then arm one timer for the soonest moment any mark in view could. */
  const settle = () => {
    if (current !== null && !eligible(current)) stop();
    if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
    if (current !== null || !open) return;
    let soonest = Infinity;
    for (const id of inView) if (eligible(id)) soonest = Math.min(soonest, ready(marks.get(id)!));
    if (soonest === Infinity) return;
    timer = setTimeout(fire, Math.max(0, soonest - Date.now()));
  };
  const fire = () => {
    timer = undefined;
    const now = Date.now();
    let best: string | undefined;
    for (const id of inView) {
      if (!eligible(id) || ready(marks.get(id)!) > now) continue;
      if (best === undefined || (marks.get(best)!.el.compareDocumentPosition(marks.get(id)!.el) & Node.DOCUMENT_POSITION_PRECEDING) !== 0) best = id;
    }
    if (best === undefined) { settle(); return; }
    current = best;
    for (const l of [...listeners]) l();
    handlers.shown?.();
  };
  /* A write that fails (or throws) leaves the store as if it had succeeded: a failed write is the account's to try again. */
  const write = (send: (card: string) => Promise<unknown>, card: string) => {
    try { void Promise.resolve(send(card)).catch(() => {}); } catch { /* as above */ }
  };

  return {
    setMemory(next) { memory = next; settle(); },
    setOpen(next) {
      if (open === next) return;
      open = next;
      if (next) notBefore = Math.max(notBefore, Date.now() + CUE_DELAY_MS);
      settle();
    },
    register(id, card, el) {
      marks.set(id, { card, el, since: 0 });
      return () => {
        marks.delete(id);
        const wasIn = inView.delete(id);
        /* Only a mark in view can show, and only the showing one changes what is armed. */
        if (current === id || (wasIn && timer !== undefined)) settle();
      };
    },
    setInView(id, into) {
      const m = marks.get(id);
      if (!m || inView.has(id) === into) return;
      if (into) { inView.add(id); m.since = Date.now(); } else inView.delete(id);
      settle();
    },
    showing: () => current,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    close(card) {
      if (!due(card)) return;
      closedHere.add(card);
      if (memory?.kind === 'account') write(handlers.close, card);
      settle();
    },
    followed(card) {
      if (!due(card)) return;
      followedHere.add(card);
      if (memory?.kind === 'account') write(handlers.follow, card);
      settle();
    },
    hide(card) { hidden.add(card); settle(); },
    due,
  };
}
