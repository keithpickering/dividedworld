/**
 * The cue store (docs/plans/2026-12-11-effect-cues-design.md, sections 5 and 6): which card's cue shows on a page, and when.
 * Pure, no React; the marks register with it and a hook reads `showing()`. Timers are `setTimeout`.
 *
 * What is due (section 5): a card's cue is due until its ✕ was pressed (closed, for good on the account) or its call to action
 * was carried out (followed, which also counts toward the lesson), and on an account none is due once `CUE_LESSON` different
 * cards were followed. The account's lists come with the page's read (`setMemory`); a visitor's page keeps its own, so only
 * what was closed and followed through this store counts, and it has no lesson: the front door is a demonstration, so each
 * card's cue there shows until that card is closed or followed (the owner's call, 2026-12-13, after the design's record). Nothing is due while nothing is read, but a follow in that gap still counts: it is
 * kept on this page at once (so the card is not due once the read arrives) and remembered as pending. When the read brings account
 * memory, each pending follow is written to the account if it would have been due under that memory at that moment, taken in the
 * order followed: the card is in neither of the account's lists and the account had followed fewer than `CUE_LESSON` cards (each
 * pending write counts toward that). With page memory nothing is written. A card is followed whether or not its
 * cue was up: a reader who scrubbed the goop first has learned what the cue teaches. Opening the Lens from a cued mark
 * (`hide`) keeps that card's cue off this page without closing it or counting it.
 *
 * When it shows (section 6): a mark shows after it has been in view `CUE_DELAY_MS` without a break, one at a time, the
 * earliest in document order of those whose clocks have run. The marks of one post (`CuePlace.pile`) are one candidate among
 * those, the one whose effect is drawn outermost: the rest wait behind it while it is due, and it gives way to the next one
 * in when it is not (issue #2410). A mark whose effect is under something shut is not due at all, and an effect that nobody
 * could see has not been in view: its clock begins when it is uncovered. A mark with no place is a post of its own. When a cue stops for any reason (it left view, was withdrawn,
 * its card was hidden, closed or followed, or the tips closed) the next shows `CUE_DELAY_MS` after that moment, or after its
 * own entry into view, whichever is later. A cue that is up when its effect finishes for everyone (`CuePlace.finished`) goes
 * with it, and is not shown for that effect again on this page while it stays finished: the live one's comes next (issue #2450).
 * One that finished before its cue was up only waits behind the live ones. Leaving view quietly stops a cue: nothing is closed, followed or written.
 *
 * "At a busy instance's scale": a mark registers only while its card's cue is due, and a registered mark costs a map entry
 * and nothing else until its post is in view. The store keeps the marks in view apart; a decision looks at those alone (a
 * window holds a handful of posts, however long the thread), never at every mark of the page, and `register` does no scan.
 * `due` is a set lookup, and the outermost of each post is found in one pass into a map that is kept, so a decision allocates nothing per mark. One timer is armed at a time, for the
 * soonest moment any mark in view could show. Listeners are woken only when `showing()` changes.
 */
export const CUE_LESSON = 2;
export const CUE_DELAY_MS = 1500;
export type CueMemory =
  | { readonly kind: 'account'; readonly closed: readonly string[]; readonly followed: readonly string[] }
  | { readonly kind: 'page' };
/** Where a mark's effect stands among those on its post, for a mark that knows (the pile is the post's). */
export interface CuePlace {
  /** The marks of one pile are one post's: they are ordered by `rank`, and piles by the document. */
  readonly pile: string;
  /** Where the effect is drawn, from the innermost out: the highest is the outermost. -1 for one that is not drawn, or whose effect is finished for everyone. */
  readonly rank: number;
  /** Whether something shut for this reader is over it: then its cue may not show. */
  readonly under: boolean;
  /** Whether the effect is finished for everyone (its time is up, or it was cleared for every version), and not only undrawn, as an opened cover is: a cue that is up as it finishes goes. */
  readonly finished?: boolean;
}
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
  /** Offer a mark of `card` whose cue is due; `el` places it in document order, and `place` among the marks of its own post. Returns its withdrawal. */
  register(id: string, card: string, el: Element, place?: CuePlace): () => void;
  /** A registered mark's place has changed: a cover landed or opened over it, or the pile was drawn in another order. */
  setPlace(id: string, place: CuePlace): void;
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
  /** Whether `card`'s cue is still due: memory read, not closed, not followed, and on an account fewer than CUE_LESSON cards followed. */
  due(card: string): boolean;
}

interface Mark { readonly id: string; readonly card: string; readonly el: Element; place: CuePlace | undefined; since: number }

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
  /* What `due` reads, as sets: here and on the account together. Rebuilt when the page's read arrives, added to as cards close and follow. */
  const closedAll = new Set<string>();
  const followedAll = new Set<string>();
  const hidden = new Set<string>();
  /* The effects whose cue was up as they finished: each card by its pile. One is not shown again while its effect stays finished, wherever its mark is offered from. */
  const ended = new Map<string, Set<string>>();
  /* The card and pile of the mark last withdrawn with its cue up and its effect not finished, until a mark of the two is offered again or another cue shows. A fold's bar goes in the update that finishes its effect, so its mark is withdrawn and offered again already finished, and no `setPlace` hears the end (issue #2480). */
  let left: { readonly card: string; readonly pile: string } | null = null;
  /* Followed before the page's read arrived, in order: written (or not) when `setMemory` brings account memory. */
  let pending: string[] = [];
  /* The candidates of the decision being made: each post's outermost eligible mark, by its pile (a mark with no place by itself). Kept, and filled again for each decision. */
  const tops = new Map<string | Mark, Mark>();
  let current: string | null = null;
  /* No cue shows before this moment: the delay counted from when the last one stopped (or the tips reopened). */
  let notBefore = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const due = (card: string): boolean => {
    if (memory === null || closedAll.has(card) || followedAll.has(card)) return false;
    return memory.kind === 'page' || followedAll.size < CUE_LESSON;
  };
  const notify = () => {
    /* A snapshot: a listener added now waits for the next change, and one removed meanwhile is not called. */
    for (const l of [...listeners]) if (listeners.has(l)) l();
  };
  /* An effect that is up is finished no more: what was said of its last end is dropped, so its next one is judged by itself. */
  const forgetEnd = (card: string, place: CuePlace | undefined) => { if (place !== undefined && place.finished !== true) ended.get(place.pile)?.delete(card); };
  const wentWith = (card: string, pile: string) => {
    const cards = ended.get(pile);
    if (cards) cards.add(card); else ended.set(pile, new Set([card]));
  };
  /* Before a mark is taken out: what it was, where its cue is up. */
  const leaving = (m: Mark) => { if (current === m.id && m.place !== undefined && m.place.finished !== true) left = { card: m.card, pile: m.place.pile }; };
  const eligible = (id: string): boolean => {
    const m = marks.get(id);
    if (m === undefined || !open || !inView.has(id) || m.place?.under === true || hidden.has(m.card)) return false;
    return !(m.place?.finished === true && ended.get(m.place.pile)?.has(m.card) === true) && due(m.card);
  };
  const ready = (m: Mark) => Math.max(m.since + CUE_DELAY_MS, notBefore);
  const earlier = (a: Mark, b: Mark): boolean => (b.el.compareDocumentPosition(a.el) & Node.DOCUMENT_POSITION_PRECEDING) !== 0;
  const findTops = () => {
    tops.clear();
    for (const id of inView) {
      if (!eligible(id)) continue;
      const m = marks.get(id)!;
      const pile = m.place?.pile ?? m;
      const top = tops.get(pile);
      /* Two of one pile both have a place: a mark with none is a pile of its own. */
      if (top === undefined || m.place!.rank > top.place!.rank || (m.place!.rank === top.place!.rank && earlier(m, top))) tops.set(pile, m);
    }
  };

  const stop = () => {
    current = null;
    notBefore = Date.now() + CUE_DELAY_MS;
    notify();
  };
  /* Stop a cue that no longer may show, then arm one timer for the soonest moment any mark in view could. */
  const settle = () => {
    if (current !== null && !eligible(current)) stop();
    if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
    if (current !== null) return;
    let soonest = Infinity;
    findTops();
    for (const m of tops.values()) soonest = Math.min(soonest, ready(m));
    if (soonest === Infinity) return;
    timer = setTimeout(fire, soonest - Date.now());
  };
  const fire = () => {
    timer = undefined;
    const now = Date.now();
    let top: Mark | undefined;
    findTops();
    for (const m of tops.values()) if (ready(m) <= now && (top === undefined || earlier(m, top))) top = m;
    if (top === undefined) { settle(); return; }
    const best = top.id;
    current = best;
    left = null;
    /* The budget is spent before any listener runs: one that closes the cue at once does not undo the spend's order. A
       `shown` that itself ended the cue (the tips closing) has already woken the listeners with the stop. */
    handlers.shown?.();
    if (current === best) notify();
  };
  /* A write that fails (or throws) leaves the store as if it had succeeded: a failed write is the account's to try again. */
  const write = (send: (card: string) => Promise<unknown>, card: string) => {
    try { void Promise.resolve(send(card)).catch(() => {}); } catch { /* as above */ }
  };

  return {
    setMemory(next) {
      memory = next;
      closedAll.clear();
      followedAll.clear();
      for (const c of closedHere) closedAll.add(c);
      for (const c of followedHere) followedAll.add(c);
      if (next?.kind === 'account') {
        for (const c of next.closed) closedAll.add(c);
        for (const c of next.followed) followedAll.add(c);
        /* What the account itself had followed, before this page's follows, is what the lesson was at that moment. */
        const accountFollowed = new Set(next.followed);
        const closedOnAccount = new Set(next.closed);
        for (const c of pending) {
          if (closedOnAccount.has(c) || accountFollowed.has(c) || accountFollowed.size >= CUE_LESSON) continue;
          accountFollowed.add(c);
          write(handlers.follow, c);
        }
        pending = [];
      } else if (next !== null) pending = [];
      settle();
    },
    setOpen(next) {
      if (open === next) return;
      open = next;
      if (next) notBefore = Date.now() + CUE_DELAY_MS;
      settle();
    },
    register(id, card, el, place) {
      /* The id offered again replaces its mark: the old one is withdrawn first, and its own withdrawal then does nothing. */
      const before = marks.get(id);
      if (before) {
        leaving(before);
        marks.delete(id);
        inView.delete(id);
        if (current === id) settle();
      }
      forgetEnd(card, place);
      if (left !== null && left.card === card && left.pile === place?.pile) {
        if (place.finished === true) wentWith(card, place.pile);
        left = null;
      }
      const mark: Mark = { id, card, el, place, since: 0 };
      marks.set(id, mark);
      return () => {
        if (marks.get(id) !== mark) return;
        leaving(mark);
        marks.delete(id);
        const wasIn = inView.delete(id);
        /* Only a mark in view can show, and only the showing one changes what is armed. */
        if (current === id || (wasIn && timer !== undefined)) settle();
      };
    },
    setPlace(id, place) {
      const m = marks.get(id);
      if (!m) return;
      const was = m.place;
      if (was !== undefined && was.pile === place.pile && was.rank === place.rank && was.under === place.under && (was.finished === true) === (place.finished === true)) return;
      m.place = place;
      forgetEnd(m.card, place);
      if (current === id && place.finished === true && was?.finished !== true) wentWith(m.card, place.pile);
      if (!inView.has(id)) return;
      if (was?.under === true && !place.under) m.since = Date.now();
      settle();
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
      closedAll.add(card);
      if (memory?.kind === 'account') write(handlers.close, card);
      settle();
    },
    followed(card) {
      if (memory === null) {
        if (followedHere.has(card)) return;
        followedHere.add(card);
        followedAll.add(card);
        pending.push(card);
        settle();
        return;
      }
      if (!due(card)) return;
      followedHere.add(card);
      followedAll.add(card);
      if (memory?.kind === 'account') write(handlers.follow, card);
      settle();
    },
    hide(card) { hidden.add(card); settle(); },
    due,
  };
}
