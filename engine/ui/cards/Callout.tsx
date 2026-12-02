/**
 * The first-time callout (docs/plans/2026-10-31-marks-and-the-lens-design.md, section 5): a small glass bubble off the
 * page's first mark of a card kind the reader has not met, saying the card's name in the display face, its one-line
 * `CardUi.hint` and "Got it". It replaces the hint #97's plate showed on every post forever.
 *
 * Met is the account's own (`Preferences.cardsMet`, read with the page's preferences and handed to `CalloutProvider`),
 * so a visitor, who has no account to remember it on, sees none. A callout goes away on "Got it", or when the card's
 * effect reports its first use (`EffectProps.met`); both call `meetCard` once and hide it at once, and a write that fails
 * leaves it hidden for the page and unmet on the account, so the next read shows it again.
 *
 * The callouts are tips (docs/plans/2026-11-02-onboarding-plan.md, Task 4): they show nothing while the account's tips are off (Skip all
 * tips), and share the page's one-tip budget with the spotlight, which comes first (engine/ui/tips/store.ts).
 *
 * Which marks offer themselves: a mark whose card gives a hint, while its kind is unmet; and, whatever the card (a hintless card, a card back), the
 * first card mark a player ever sees, while the `first-card` line is still to be carried (`CalloutStore.setLens`). The hintless bubble is the card's name and that
 * line alone: "Got it" ends the line, as does opening the Lens, and it meets no kind, so `meetCard` is never called for it.
 *
 * The first callout a player ever sees also carries the `first-card` line (`ui.onboarding.tips`, "the mark opens the Lens") and marks that
 * tip seen as it shows, so no later callout carries it. The line is fixed when the bubble mounts, so marking it seen does not take it away.
 *
 * "At a busy instance's scale": one page shows one callout at most, for the kind whose first mark comes first in the
 * page's reading order. Marks do not subscribe to a shared value that wakes every post: each eligible mark (a hint, an
 * unmet kind) registers with the page's store, which keeps the one that is first in document order and tells only the
 * mark that stops being it and the mark that becomes it. Registering a mark compares it with the chosen one alone.
 * Nothing in the bubble is in the page's flow (marks.css), and it is no live region and holds no focus: "Got it" is the
 * next control after the mark in tab order, and Escape and every other key are left to the page.
 */
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { useKayfa } from '../context.tsx';
import { useTipsStore } from '../tips/Tips.tsx';
import { useLensHost } from './Lens.tsx';

interface Entry { readonly kind: string; readonly el: HTMLElement; readonly held: boolean; readonly hinted: boolean }

export interface CalloutStore {
  /** Whether this registered mark is the page's one callout now. */
  chosen(id: string): boolean;
  /** Listen for a change in whether `id` is the chosen mark. */
  subscribe(id: string, listener: () => void): () => void;
  /** Offer a mark; the returned function withdraws it. */
  register(id: string, kind: string, el: HTMLElement, held?: boolean, hinted?: boolean): () => void;
  /** The kind was met (Got it, or the card's first use): hide it now and tell the account once. */
  meet(kind: string): void;
  /** What the page read: the kinds met, or null where nothing is remembered (a visitor, or before the read). */
  setMet(met: readonly string[] | null): void;
  /** The page is going (or back): marks withdrawing while it goes need no rescan. */
  closing(closing: boolean): void;
  /** Whether the tips allow a callout now (`TipsStore.calloutOpen`): tips on, and no spotlight first. A store is open until told. */
  setOpen(open: boolean): void;
  /** Whether the `first-card` line is still to be carried (`TipsStore.unseen`): the marks whose cards give no hint offer themselves while it is. */
  setLens(unseen: boolean): void;
}

type Meet = (card: string) => Promise<unknown>;

export function createCalloutStore(meetCard: Meet, shown: () => void = () => {}): CalloutStore {
  const entries = new Map<string, Entry>();
  const listeners = new Map<string, Set<() => void>>();
  let met: ReadonlySet<string> | null = null;
  let open = true;
  /* Kinds hidden on this page, whether or not the account took the write: a failed write is tried again on the next read. */
  const hidden = new Set<string>();
  let current: string | null = null;
  /* Whether the `first-card` line is still to be carried: a hintless mark offers itself only while it is. */
  let lens = false;
  const kindShows = (kind: string) => open && met !== null && !met.has(kind) && !hidden.has(kind);
  const shows = (e: Entry) => (e.hinted ? kindShows(e.kind) : open && met !== null && lens);
  let closing = false;
  /*
   * Which of two marks holds the callout: a mark in a takeover's view (`held`, Stick Around's hold) over the page's, which
   * is inert under it; a mark not inert over one that is; then the earlier in document order.
   */
  const first = (a: Entry | undefined, b: Entry) => {
    if (!a) return b;
    if (a.held !== b.held) return a.held ? a : b;
    const ia = a.el.closest('[inert]') !== null;
    const ib = b.el.closest('[inert]') !== null;
    if (ia !== ib) return ia ? b : a;
    return (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_PRECEDING) !== 0 ? b : a;
  };
  const wake = (id: string | null) => { if (id) for (const l of [...(listeners.get(id) ?? [])]) l(); };
  const choose = (next: string | null) => { if (next === current) return; const was = current; current = next; wake(was); wake(next); if (next !== null) shown(); };
  const scan = () => {
    let best: [string, Entry] | undefined;
    for (const [id, e] of entries) if (shows(e) && (!best || first(best[1], e) === e)) best = [id, e];
    choose(best?.[0] ?? null);
  };
  return {
    chosen: (id) => current === id,
    subscribe(id, listener) {
      let set = listeners.get(id);
      if (!set) listeners.set(id, (set = new Set()));
      set.add(listener);
      return () => { set.delete(listener); if (set.size === 0) listeners.delete(id); };
    },
    register(id, kind, el, held = false, hinted = true) {
      const entry: Entry = { kind, el, held, hinted };
      entries.set(id, entry);
      /* Compared with the chosen mark alone; the page's other marks are not looked at. */
      if (shows(entry)) {
        const cur = current ? entries.get(current) : undefined;
        if (!cur || first(cur, entry) !== cur) choose(id);
      }
      return () => { entries.delete(id); if (current === id) { current = null; if (!closing) scan(); } };
    },
    meet(kind) {
      if (!kindShows(kind)) return;
      hidden.add(kind);
      scan();
      void Promise.resolve(meetCard(kind)).catch(() => {});
    },
    closing(next) { closing = next; },
    setOpen(next) {
      if (open === next) return;
      open = next;
      scan();
    },
    setLens(next) {
      if (lens === next) return;
      lens = next;
      scan();
    },
    setMet(next) {
      const was = met;
      met = next === null ? null : new Set(next);
      if (was === null && met === null) return;
      scan();
    },
  };
}

const inert: CalloutStore = createCalloutStore(async () => {});
const CalloutCtx = createContext<CalloutStore>(inert);

/** One callout for the page below. `met` is the kinds the signed-in account has met; null for a visitor, or while it is not read. */
export function CalloutProvider({ met, children }: { readonly met: readonly string[] | null; readonly children: ReactNode }) {
  const { api } = useKayfa();
  const apiRef = useRef(api);
  apiRef.current = api;
  const tips = useTipsStore();
  /* The first callout shown spends the page's one-tip budget, which a spotlight shares (tips/store.ts). */
  const store = useMemo(() => createCalloutStore((card) => apiRef.current.meetCard(card), () => tips.spend('callout')), [tips]);
  /* Callouts are tips: none while they are off, and a spotlight first. */
  const open = useSyncExternalStore(tips.subscribe, tips.calloutOpen, tips.calloutOpen);
  useLayoutEffect(() => { store.setOpen(open); }, [store, open]);
  /* The first card mark ever carries the Lens line whatever its card, so a hintless mark offers itself while the line is still to be carried. */
  const lens = useSyncExternalStore(tips.subscribe, () => tips.unseen('first-card'), () => tips.unseen('first-card'));
  useLayoutEffect(() => { store.setLens(lens); }, [store, lens]);
  /* A layout effect runs before any mark's passive one, so a mark registering finds the answer. */
  useLayoutEffect(() => { store.setMet(met); }, [store, met]);
  /* Parents' cleanups run before their children's: the marks leaving with the page do not each rescan it. */
  useLayoutEffect(() => { store.closing(false); return () => store.closing(true); }, [store]);
  return <CalloutCtx.Provider value={store}>{children}</CalloutCtx.Provider>;
}

export const useCalloutStore = (): CalloutStore => useContext(CalloutCtx);

/** The effect's `met()`, for one card on this page: stable, and a no-op once the kind is met. */
export function useMeet(card: string): () => void {
  const store = useCalloutStore();
  const { ui } = useKayfa();
  /* A card with no hint has no callout to hide, and its key is not spent on the account's 64. */
  const hinted = ui.cards.find((c) => c.key === card)?.hint !== undefined;
  return useCallback(() => { if (hinted) store.meet(card); }, [store, card, hinted]);
}

/**
 * Every mark offers itself for the callout: one whose card gives a hint while its kind is unmet, one whose card gives none while the `first-card` line is
 * still to be carried. Answers the id of the bubble's paragraph (what the mark is described by) while this mark is the page's one, else null; the mark
 * names it as its description.
 */
export function useCallout(kind: string, hint: string | undefined, el: RefObject<HTMLElement | null>): string | null {
  const store = useCalloutStore();
  const id = useId();
  const held = useLensHost() !== document.body;
  useEffect(() => {
    if (!el.current) return;
    return store.register(id, kind, el.current, held, Boolean(hint));
  }, [store, id, kind, hint, el, held]);
  const subscribe = useCallback((l: () => void) => store.subscribe(id, l), [store, id]);
  const mine = useSyncExternalStore(subscribe, () => store.chosen(id), () => false);
  return mine ? `${id}-hint` : null;
}

/** marks.css's `@media (max-width: 40em)` is this same breakpoint; change the two together. */
const PHONE_QUERY = '(max-width: 40em)';

/**
 * On a phone (marks.css's `max-width: 40em`, the post's own stacked layout) a callout on a post's date row takes its own room between that row
 * and the words, and one on a postbit's mark takes it between the postbit and the date row, so it covers none of what a card makes tappable
 * and the engine learns nothing of any card. It stays where it is in the DOM, after its mark, so reading and focus order do not change; what
 * moves is its box. Here it is only measured, and only while the window is that narrow (`PHONE_QUERY`; above it nothing is observed or set,
 * and what was set is removed): the row's width and the callout's place from its strip (`--kb-callout-left`, `--kb-callout-top`,
 * `--kb-callout-width` on the callout) and the height the row gives up under itself (`--kb-callout-room` on the row, marked
 * `data-kb-callout-row`), which marks.css uses below the breakpoint alone. The body moves down by the callout's height when it appears and
 * back up when it goes, once per card kind per account; scroll anchoring covers only content above the window.
 * A callout on any other strip (a thread's head, a board's banner) is not measured and keeps its hung place.
 */
function useRoomOnAPhone(box: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = box.current;
    const strip = el?.parentElement;
    const anchor = strip?.closest('.kb-marks-anchor');
    const cell = anchor?.parentElement;
    /* The line a post's strip hangs from (a `header`), or the postbit a character's strip is laid over the corner of. */
    const row = cell?.classList.contains('kb-postbit-marks')
      ? cell.closest<HTMLElement>('.kb-postbit')
      : cell?.tagName === 'HEADER' ? cell : null;
    if (!el || !strip || !row) return;
    const set = (to: HTMLElement, name: string, px: number) => {
      const v = `${Math.round(px * 100) / 100}px`;
      if (to.style.getPropertyValue(name) !== v) to.style.setProperty(name, v);
    };
    const fit = () => {
      const at = strip.getBoundingClientRect();
      const r = row.getBoundingClientRect();
      set(el, '--kb-callout-left', r.left - at.left);
      set(el, '--kb-callout-top', r.bottom - at.top + 4);
      set(el, '--kb-callout-width', r.width);
      set(row, '--kb-callout-room', el.offsetHeight + 8);
    };
    let stop: (() => void) | null = null;
    const start = () => {
      el.dataset.kbCalloutFlow = '';
      row.dataset.kbCalloutRow = '';
      fit();
      const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
      watch?.observe(el);
      watch?.observe(row);
      /* A mark gained or lost moves the strip's left without resizing the callout or the row, so the strip itself is watched. */
      watch?.observe(strip);
      window.addEventListener('resize', fit);
      stop = () => {
        watch?.disconnect();
        window.removeEventListener('resize', fit);
        for (const name of ['--kb-callout-left', '--kb-callout-top', '--kb-callout-width']) el.style.removeProperty(name);
        row.style.removeProperty('--kb-callout-room');
        delete el.dataset.kbCalloutFlow;
        delete row.dataset.kbCalloutRow;
        stop = null;
      };
    };
    /* No media queries (a test's bare DOM): nothing is measured, as with no ResizeObserver. */
    if (typeof window.matchMedia !== 'function') return;
    const phone = window.matchMedia(PHONE_QUERY);
    const follow = () => {
      if (phone.matches && !stop) start();
      else if (!phone.matches) stop?.();
    };
    follow();
    phone.addEventListener('change', follow);
    return () => {
      phone.removeEventListener('change', follow);
      stop?.();
    };
  }, [box]);
}

/**
 * The bubble: out of the page's flow, a sibling of the mark and never inside its button. `id` is the hint's (the first-card line's, with no hint), which the mark
 * is described by. Its outer box carries the glow, since a clip-path would cut it off the chamfered panel inside.
 */
export function Callout({ id, kind, name, hint }: { readonly id: string; readonly kind: string; readonly name: string; readonly hint?: string }) {
  const store = useCalloutStore();
  const tips = useTipsStore();
  const { ui } = useKayfa();
  /* A callout only shows with the tips on and read, so the account's answer is known when this mounts. */
  const [first] = useState(() => tips.unseen('first-card'));
  useEffect(() => { if (first) tips.note('first-card'); }, [first, tips]);
  const extra = first ? ui.onboarding.tips['first-card'].line : null;
  const box = useRef<HTMLDivElement>(null);
  useRoomOnAPhone(box);
  const got = () => {
    /* The bubble goes with the press, so focus goes back to the mark it hung from (the sibling before it). */
    const mark = box.current?.previousElementSibling;
    if (mark instanceof HTMLElement) mark.focus();
    /* A hintless bubble has no kind to meet: done takes the line away, and with it every hintless mark's offer. */
    tips.done('first-card');
    if (hint) store.meet(kind);
  };
  return (
    <div className="kb-callout" ref={box} role="note" data-kb-callout={kind}>
      <div className="kb-callout-panel kb-glass kb-glass-cut-panel">
        <p className="kb-callout-name kb-glass-display">{name}</p>
        {hint && <p className="kb-callout-hint" id={id}>{hint}</p>}
        {extra && <p className={hint ? 'kb-callout-hint kb-callout-first' : 'kb-callout-hint'} id={hint ? undefined : id}>{extra}</p>}
        <button type="button" className="kb-callout-got kb-glass-skew" onClick={got}><b className="kb-glass-upright">Got it</b></button>
      </div>
    </div>
  );
}
