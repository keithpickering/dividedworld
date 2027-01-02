/**
 * The Lens (docs/plans/2026-10-31-marks-and-the-lens-design.md, section 2): the one floating glass panel a post's marks
 * open, where the cards played on it say what they are doing and who played them. It replaces #97's play panel (a modal
 * overlay over one play) and every card's plate under the post.
 *
 * Its tabs are the post's card kinds in the marks' order (a `tablist`; the arrow keys move between them and only the open
 * tab is a Tab stop). A tab is its kind's mark, larger (mark-face.tsx): the icon, the count as `×N` and the spent look the mark has, and no words; the card's name is its accessible name and its play count and ending its
 * description. The panel begins with the open card's name as a level 2 heading (the visit's tab "On a visit", a live back's "Card back"; the All grid has none). For the open tab it draws the card's line under
 * the heading (its summary, or a back's line: `lensAbout`), then three rows, the same for every card:
 *  - State: the card's view of itself (`CardView`): a short status of what it is doing to this reader now, the line under it
 *    for how it ends and, where a save did not get through, why; a card with no effect says its `status` (`defaultView`).
 *  - Act: the view's controls, drawn by the kit (Kit.tsx), so every card's Lens looks, sizes and reads alike. With controls, State and Act
 *    stand together in one "Controls" box (a fieldset).
 *  - Who: unfolded while any play of the kind is up now when the tab is first shown, else folded until opened ("3 plays · Gloomba, Pipewrench, Mrs. Hooligan"), then one row per play (`PlayRow`): #97's
 *    panel content for a play, an Act like a post, reacted to and spun from on its own. A card whose rules stack lists its
 *    rows by layer, top first, since which layer a stroke washes is what the rows explain; every other card in billing order.
 *    Every play of the kind has its row, so each can be reacted to, spun from and gone to.
 *
 * A card that landed from a back opens its spring's Acts for one line above its rows (sprung.ts), the one read the Lens makes when it draws.
 *
 * It is not modal (glass/Float.tsx): it dims and blocks nothing and makes nothing inert, so the ink can be scrubbed with it
 * open (except where it covers the whole room beside a HUD at the side); a press on the post leaves it open. It closes by Esc, its ×, its mark again, another post's Lens, or leaving the
 * page, and focus goes back to the mark. One is open on a page (`LensProvider`); a post subscribes to whether it is the
 * one, so opening a Lens redraws two posts and not the page. It reads nothing when it opens: the reactions and the spins
 * were read with the page (thread/Thread.tsx `prepare`).
 *
 * Where it renders is `useLensHost()`: the page's body, or the host a takeover gives (a card that carries the post's marks
 * lifts the post out of the thread and hosts the Lens beside it, Task 5 of the plan). The glow is the wrapper's drop
 * shadow (Float.tsx), in the open tab's ink.
 */
import {
  createContext, forwardRef, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type CSSProperties, type KeyboardEvent, type ReactNode,
} from 'react';
import { ENGINE_DEFAULT_PRONOUNS, type PronounSet } from '../../rules/pronouns.ts';
import { useKayfa } from '../context.tsx';
import { useWindow } from '../frame/window.tsx';
import { NOT_RUN, type Act, type Character, type Id, type PlayMoment, type SurfaceActs, type SurfaceThen, type Visit, type VisitEnd, type VisitStory } from '../data/api.ts';
import { Avatar } from '../glass/Avatar.tsx';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { Float, type FloatPlace } from '../glass/Float.tsx';
import { CloseCross, DialogBar, FRAME_SCROLLS } from '../glass/Frame.tsx';
import { Overlay } from '../glass/Overlay.tsx';
import { useFeel } from '../glass/motion.ts';
import { plainClick } from '../glass/keys.ts';
import { useCue, useWarmCues } from '../glass/useCue.ts';
import { tabbables } from '../modal.tsx';
import { usePlayer } from '../player.tsx';
import { usePlay } from './play.tsx';
import { SAFE_AGAIN } from '../once-words.ts';
import { useHeard, useOnce, useWaiting } from '../useOnce.ts';
import { Reactions, useReactionChips } from '../reactions/Reactions.tsx';
import type { Mine } from '../reactions/mine.ts';
import { Link } from '../router.tsx';
import { useShown, waitsLit } from '../wait.ts';
import { WaitSwap, waitAttrs } from '../glass/press.tsx';
import { WaitLine } from '../glass/WaitLine.tsx';
import { spunCount, useSpunInto } from '../spin/spun.ts';
import { day, when } from '../thread/lines.tsx';
import type { Tallies } from '../thread/tallies.ts';
import { inkOf, momentParts, useOnInk, useSheet, useUntil } from './Effects.tsx';
import { withCardEconomy } from './faces.ts';
import { Kit } from './Kit.tsx';
import { CUT_STATE, PRESENT_TILE, cutByWords, cutWords, hiddenWords, lensAbout, olderWords, pierceWords, surfaceShare, surfaceWords, shownAgainWords } from './lens-words.ts';
import { backWords, CAUGHT_STATE, caughtWords, ENDED_STATE, endedWords, endsWords, gimmickWords, kindsOf, openedWords, OVER_STATE, playsPhrase, sumOf, UNTAKEN_STATE, untakenWords } from './marks.ts';
import { disciplineNote, FALL_ENDS } from './discipline.ts';
import { duelNote } from './duel.ts';
import { CARD_BACK, asThen, backOver, defaultView, endedAt, inForce, inPlayOrder, isBack, keepingKeys, kindSpent, markedPlays, playOver, playsFallingOn, shownPlays, useCardView, useNearWalls, usePlays, useRewound, type Plays } from './plays.ts';
import { dayAndTime } from '../characters/format.ts';
import { usePast, useStanding } from './standing.ts';
import type { CardPlay, CardUi, CardView } from './types.ts';
import { onceFor } from './once.ts';
import { Stopwatch, VisitPanel, readVisit } from './Visit.tsx';
import { FaceCloud, FaceIcon, kindFace, faceStyle, orderCache, kindCount, inkOfKind, type Face } from './mark-face.tsx';
import { OlderButton, useOlder } from './Older.tsx';
import { useCaughtFate, useSprungWords } from './sprung.ts';
import { ReportLink, type ReportTo } from '../conduct/Report.tsx';
import { APPEAL_KIND, AppealForm, REPORT_KIND, ReportForm, formName, useAppealRead, useReportRead, type LensForm } from './Forms.tsx';
import { PREPARED_FAILED, usePrepared, useRest } from '../glass/prepared.ts';
import { Reading } from '../glass/Reading.tsx';
import { Spinner } from '../glass/Spinner.tsx';
import { Tag } from '../glass/Tag.tsx';
import { VISIT_KIND, markIcon, tabName, visitState } from './visit.ts';
import './lens.css';
import './visit.css';
import { Layers } from '../glass/layer.tsx';
import { useStaged } from '../staged.ts';
import { RefusalLine } from '../glass/RefusalLine.tsx';
import { cardNameOf } from '../../rules/card-names.ts';

/** A play's name, as its row is named and the spin form says it: "Mrs. Hooligan's Whoops!". */
export const playName = (caster: string, card: string): string => `${caster}'s ${card}`;

/** The Lens open on the page: whose strip opened it (`owner`), which tab, and the mark it gives focus back to. */
export interface LensOpen {
  readonly owner: string;
  readonly card: string;
  readonly opener: HTMLElement;
}

/** Whether `toggle(next)` closes the open Lens rather than opening `next`: the same strip's same tab. The one predicate the store and the sounds of a press both read, so a press sounds what the store does. */
export const togglesShut = (now: LensOpen | null, next: Pick<LensOpen, 'owner' | 'card'>): boolean => now?.owner === next.owner && now.card === next.card;

export interface LensStore {
  get(): LensOpen | null;
  subscribe(listener: () => void): () => void;
  /** Open this tab for this strip; its own open tab again closes it, and another strip's Lens is closed by it. */
  toggle(next: LensOpen): void;
  /** Move the open Lens to another tab. */
  select(card: string): void;
  close(): void;
  /**
   * Close the Lens as `close` does, but leave a present shown: for a Lens that goes by no press of the reader's (its strip leaves the page, a takeover lifts its post over it). The present's frame has its own way back to the rewind, and from then only that,
   * or another moment or present shown, ends it.
   */
  leave(): void;
  /**
   * The play whose moment the page shows (As it landed), or null. One shows on a page at a time, and it goes with its Lens: every
   * change of the open Lens (another strip's, or closed) clears it.
   */
  moment(): Id | null;
  /**
   * Show this play's moment in its post's body, in place of another's; null shows the post as it is now (Back to now). A moment newly shown starts a run of its own (`run`), so each As it landed
   * plays from the moment's states, never from what the reader opened in the last one (#1941).
   */
  showMoment(play: Id | null): void;
  /**
   * The rewind play whose post the page shows as it is now (Return to present, Time Machine design, 4.5), or null. It shares the one shown view with the moment: showing one clears the other, and `moment()`
   * is null while the present shows.
   */
  present(): Id | null;
  /** Show this rewind play's post as the present, in place of a moment or the rewind; null goes back to the rewind. */
  showPresent(play: Id | null): void;
  /** A moment read for the page, by play (undefined while it is not read): read once, since a moment never changes. */
  kept(play: Id): PlayMoment | null | undefined;
  /**
   * Read a play's moment for the page with `load`, once: a read already on its way is not sent again, and its answer is kept even if
   * the moment was hidden meanwhile. A failed read keeps nothing, and the promise rejects, so it can be asked again. Once `signal` says
   * the asker gave up, the next ask sends its own and does not join one that may never answer.
   */
  readMoment(play: Id, load: () => Promise<PlayMoment | null>, signal?: AbortSignal): Promise<void>;
  /**
   * Keep a moment the page already carried (the ORIGIN box's, `PageOrigin.moment`) as `readMoment` would keep one it read, so `useMomentRead` finds it kept and reads nothing. It never replaces a moment
   * already kept, and it wakes no one: it is called before the readers of the key are drawn, so none has seen the key unkept.
   */
  seedMoment(key: Id, moment: PlayMoment | null): void;
  /**
   * How many times a moment has been started again (0 until it is): by a Reset, or by `showMoment` showing it anew. Each run of the moment's effects and its row's state (what the reader folded open or
   * opened) is keyed by it, so either starts them all from the moment's states. The moment is keyed as `readMoment` keys it.
   */
  run(key: Id): number;
  /** Start the moment's effects again from the moment's states (Reset): adds one to its run and wakes. The read moment is kept. */
  reset(key: Id): void;
}

/** The Controls box: a fieldset that, as it unmounts (its cleanup runs before its node leaves the page), notes in `inBox` whether focus was inside it. */
function ControlsBox({ inBox, children }: { readonly inBox: { current: boolean }; readonly children: ReactNode }) {
  const fieldset = useRef<HTMLFieldSetElement>(null);
  useLayoutEffect(() => () => { inBox.current = fieldset.current?.contains(document.activeElement) ?? false; }, [inBox]);
  return <fieldset ref={fieldset} className="kb-lens-controls"><legend className="kb-glass-display">Controls</legend>{children}</fieldset>;
}

function createLensStore(): LensStore {
  let open: LensOpen | null = null;
  let shown: Id | null = null;
  /* The shown view is the present of the rewind play `shown`, and no moment. */
  let presenting = false;
  /* That present was left by its Lens (`leave`), so no Lens opened or closed since ends it. */
  let left = false;
  const moments = new Map<Id, PlayMoment | null>();
  const reading = new Map<Id, Promise<void>>();
  const runs = new Map<Id, number>();
  const listeners = new Set<() => void>();
  const wake = () => { for (const l of [...listeners]) l(); };
  const set = (next: LensOpen | null) => {
    if (next === open) return;
    /* Another strip's Lens, or none: the moment goes with the Lens it was shown from. A tab of the same Lens keeps it. A present left by its Lens (`leave`) goes with none: its frame has its own way back. */
    if (!(presenting && left) && (next === null || next.owner !== open?.owner)) { shown = null; presenting = false; }
    open = next;
    wake();
  };
  return {
    get: () => open,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    toggle(next) { set(togglesShut(open, next) ? null : next); },
    select(card) { if (open && open.card !== card) set({ ...open, card }); },
    close() { set(null); },
    leave() {
      if (!presenting) set(null);
      else if (open !== null) { left = true; open = null; wake(); }
    },
    moment: () => (presenting ? null : shown),
    showMoment(play) {
      if (play === shown && !presenting) return;
      shown = play;
      presenting = false;
      if (play !== null) runs.set(play, (runs.get(play) ?? 0) + 1);
      wake();
    },
    present: () => (presenting ? shown : null),
    showPresent(play) {
      if (play === null) { if (presenting) { shown = null; presenting = false; wake(); } return; }
      if (!presenting || shown !== play) { shown = play; presenting = true; left = false; wake(); }
    },
    kept: (play) => moments.get(play),
    seedMoment(key, moment) { if (!moments.has(key)) moments.set(key, moment); },
    run: (key) => runs.get(key) ?? 0,
    reset(key) { runs.set(key, (runs.get(key) ?? 0) + 1); wake(); },
    readMoment(play, load, signal) {
      if (moments.has(play)) return Promise.resolve();
      const forget = () => { if (reading.get(play) === read) reading.delete(play); };
      const read: Promise<void> = reading.get(play) ?? load().then((m) => { moments.set(play, m); wake(); }).finally(forget);
      reading.set(play, read);
      signal?.addEventListener('abort', forget, { once: true });
      return read;
    },
  };
}

const LensCtx = createContext<LensStore | null>(null);
/** Where the Lens renders when no takeover gives a host: the page's body. A takeover wraps what it hosts in this provider with its own element. */
export const LensHostCtx = createContext<HTMLElement | null>(null);

/** Where the Lens renders now: the nearest takeover's host, else the page's body. */
export const useLensHost = (): HTMLElement => useContext(LensHostCtx) ?? document.body;

/**
 * A takeover's view puts this around its content, naming an element inside its dialog (null while the element is not there yet):
 * the Lens a mark inside it opens renders there, so it stands inside the view's focus scope and is not made inert with the page.
 */
export function LensHost({ host, children }: { readonly host: HTMLElement | null; readonly children: ReactNode }) {
  return <LensHostCtx.Provider value={host}>{children}</LensHostCtx.Provider>;
}

/** Whether the reader is an admin, as the page knows it (`api.isAdmin`): only an admin's Lens offers "End this card". */
const LensAdminCtx = createContext(false);
export const useLensAdmin = (): boolean => useContext(LensAdminCtx);

/** Where the page takes in the characters an older page of plays names (`onCast`), so a paged row names its caster as every other does; none where the page has no counts to page by. */
const LensCastCtx = createContext<((cast: readonly Character[]) => void) | null>(null);
const useLensCast = (): ((cast: readonly Character[]) => void) | null => useContext(LensCastCtx);

/** One Lens for the page below: the thread, or a thread's ORIGIN box inside it. Leaving the page closes it. `admin` is what the page knows of the reader. */
export function LensProvider({ children, admin = false, onCast = null }: { readonly children: ReactNode; readonly admin?: boolean; readonly onCast?: ((cast: readonly Character[]) => void) | null }) {
  const store = useMemo(createLensStore, []);
  useEffect(() => () => store.close(), [store]);
  /* The Lens is anchored to a post, and the posts are not laid out while the window is away: it closes when the window goes. */
  const { state: windowState } = useWindow();
  useEffect(() => { if (windowState !== 'open') store.close(); }, [windowState, store]);
  /* The Lens sounds as the React button does (the owner, 2026-12-15), from the presses that open and close it, and its tabs and controls as buttons: warmed once for the page, not once per post. */
  useWarmCues(['picker.open', 'picker.close', 'pane.open', 'pane.close', 'dialog.open', 'dialog.close', 'btn.secondary']);
  return <LensCtx.Provider value={store}><LensAdminCtx.Provider value={admin}><LensCastCtx.Provider value={onCast}>{children}</LensCastCtx.Provider></LensAdminCtx.Provider></LensCtx.Provider>;
}

/**
 * The Lens's own notes, from the presses that open and close it (never from mount or unmount): the React button's, which is the tap and
 * then a dialog's note in the glass's feel (the owner, 2026-12-15: "a regular button press and dialog open, the same as pressing the 'React'
 * button"). `'open'` is picker.open and pane.open; `'close'` is picker.close and pane.close (the Lens is a pane, not a dialog: the pane sounds design, decision 3; End this card inside it is an Overlay and keeps the dialog's two).
 */
export function useLensCue(): (which: 'open' | 'close') => void {
  const { ui } = useKayfa();
  const cue = useCue();
  const feel = useFeel(ui.glass.motion);
  const feelNow = useRef(feel);
  feelNow.current = feel;
  return useCallback((which: 'open' | 'close') => {
    const variant = { feel: feelNow.current?.name ?? null };
    if (which === 'open') { cue('picker.open'); cue('pane.open', variant); } else { cue('picker.close'); cue('pane.close', variant); }
  }, [cue]);
}

/* Marks drawn where no page gave a provider (a story that draws a post alone) share one store: a document has one Lens in any case. */
let loose: LensStore | null = null;

export function useLensStore(): LensStore {
  return useContext(LensCtx) ?? (loose ??= createLensStore());
}

/** Whether a control can be seen, and so focused: not `display: none`, `visibility: hidden` or inert, itself or in an ancestor. */
function shown(el: HTMLElement): boolean {
  if (el.closest('[inert]')) return false;
  if (typeof el.checkVisibility === 'function') return el.checkVisibility({ visibilityProperty: true });
  for (let n: HTMLElement | null = el; n; n = n.parentElement) if (getComputedStyle(n).display === 'none') return false;
  return getComputedStyle(el).visibility !== 'hidden';
}

/** The Lens as this strip has it open, or null: a strip is redrawn when its own Lens opens or closes, and by no other post's. */
export function useLensFor(store: LensStore, owner: string): LensOpen | null {
  const snapshot = useCallback(() => { const o = store.get(); return o?.owner === owner ? o : null; }, [store, owner]);
  return useSyncExternalStore(store.subscribe, snapshot, () => null);
}

/** What "shown again" means, under a rewind with a picture: the picture's plays that are over now, each with when it ended, as the line and the way out say it. */
function shownAgain(past: ReadonlySet<Id>, plays: readonly CardPlay[], now: number, keeps: ReadonlySet<string>): ReadonlyMap<Id, number | null> {
  return new Map(plays.filter((p) => past.has(p.id) && playOver(p, now, keeps)).map((p) => [p.id, endedAt(p, plays, now)]));
}
const againWhen = (at: number | null): string => (at === null ? 'earlier' : dayAndTime(new Date(at).toISOString()));

/** A clock before every end, for a play shown as it stood (`then`): its timed end has not come, and its words say "Ends". It is a valid Date too. */
const BEFORE_EVERY_END = -8.64e15;

/**
 * The plays shown as they stood on this post: `then` (an ORIGIN box's other drawn plays) and, while a play's moment is shown over the post (As it landed), the plays that moment draws
 * (`momentParts`), whose timed ends came after the moment and so are no part of what it shows (spent-marks design, section 1, "In a moment"). It is the one `then` the mark's and the Lens's
 * spent and view judgments take, so the Lens speaks the moment's own view with its controls and Back to now judges the kind spent again. The Lens's rows keep the `then` they were given.
 */
export function useMomentThen(store: Plays, post: Id, then?: ReadonlySet<Id>): ReadonlySet<Id> | undefined {
  const { instance, ui } = useKayfa();
  const lens = useLensStore();
  const shown = useSyncExternalStore(lens.subscribe, lens.moment, () => null);
  const moment = useSyncExternalStore(lens.subscribe, () => (shown === null ? undefined : lens.kept(shown)), () => undefined);
  const onPost = shown !== null && store.get(post).plays.some((p) => p.id === shown);
  /* A rewind's picture is drawn as it stood too. None while the present is shown. */
  const { past } = usePast(store, post);
  return useMemo(() => {
    if (!onPost || !moment) return past.size === 0 ? then : new Set([...(then ?? []), ...past]);
    const drawn = momentParts(moment, instance.cards, ui.cards, () => '').drawn.map((p) => p.id);
    return new Set([...(then ?? []), ...drawn]);
  }, [onPost, moment, then, past, instance.cards, ui.cards]);
}

/**
 * A card's view on a post: the one its effect gave, else the engine's default for the card (its `summary`, no edge, no controls).
 * The card mechanic's kinds are the engine's to say (docs/plans/2026-11-01-card-plays-plan.md, Task 7): a card back says who set it
 * and when it ends, the same for every card face down, and on the setter's own screen which card it is; a ward says what it turns
 * away and until when; a caught play's note says what caught it.
 */
export function useResolvedView(store: Plays, post: Id, kind: string, nameOf?: (character: Id | null) => string, postAt?: string, shown?: ReadonlySet<Id>): CardView {
  const { api, instance, settings, ui } = useKayfa();
  const then = useMomentThen(store, post, shown);
  const { past } = usePast(store, post);
  const given = useCardView(store, post, kind);
  /*
   * What this kind's words read of the post, as one string: its plays (who, when, caught by what, ending when, starting when, revealed as what, configured how) and
   * the setter's own faces among them. A change elsewhere on the post leaves it equal, so a mark of another kind is not drawn again.
   */
  const subscribe = useCallback((l: () => void) => store.subscribe(post, l), [store, post]);
  /* The one clock, as it stands when a play of the kind ends (`useUntil`): the words that say when it ends say it ended, with no reopening. */
  const now = useUntil(store.get(post).plays.filter((p) => p.card === kind));
  const keeping = useMemo(() => keepingKeys(instance.cards), [instance.cards]);
  const signature = useSyncExternalStore(subscribe, () => {
    const held = store.get(post);
    const h = { ...held, plays: asThen(held.plays, then), billed: asThen(held.billed, then) };
    /* A play the strip and the tabs leave out for this post (an ended keeping play, written outside its window) is no part of what the words describe. */
    const marked = new Set(markedPlays(shownPlays(h.billed, now), now, keeping, postAt).map((p) => p.id));
    const dropped = new Set(shownPlays(h.billed, now).filter((p) => !marked.has(p.id)).map((p) => p.id));
    return JSON.stringify(h.plays.filter((p) => p.card === kind && !dropped.has(p.id)).map((p) => [p.id, p.caster, p.playedAt, p.caught ?? null, p.ends ?? null, p.revealed ?? null, h.faces[p.id] ?? null,
      p.caught ? h.plays.find((b) => b.id === p.caught)?.revealed?.card ?? null : null, p.reversed ?? null, p.opened ?? null, p.gone ?? null, p.untaken ?? null, p.takenBack ?? null, p.config, p.starts ?? null, p.endsAt ?? null, p.spent ?? null, p.instant ?? null, p.cut ?? null, p.opening ?? null]));
  });
  const here = useMemo(() => {
    const rows = JSON.parse(signature) as [Id, Id | null, string, Id | null, string | null, CardPlay['revealed'] | null, string | null, string | null, true | null, true | null, true | null, true | null, CardPlay['takenBack'] | null, CardPlay['config'], string | null, string | null, true | null, true | null, CardPlay['cut'] | null, CardPlay['opening'] | null][];
    return {
      plays: rows.map(([id, caster, playedAt, caught, ends, revealed, , , reversed, opened, gone, untaken, takenBack, config, starts, endsAt, spent, instant, cut, opening]): CardPlay => ({ id, card: kind, layer: 1, caster, message: '', config, playedAt, post, ...(starts ? { starts } : {}), ...(isBack(kind) ? { faceDown: true as const } : {}), ...(caught ? { caught } : {}), ...(ends ? { ends } : {}), ...(revealed ? { revealed } : {}), ...(reversed ? { reversed: true as const } : {}), ...(opened ? { opened: true as const } : {}), ...(gone ? { gone: true as const } : {}), ...(opening ? { opening } : {}), ...(untaken ? { untaken: true as const } : {}), ...(takenBack ? { takenBack } : {}), ...(endsAt ? { endsAt } : {}), ...(spent ? { spent: true as const } : {}), ...(instant ? { instant: true as const } : {}), ...(cut ? { cut } : {}) })),
      faces: Object.fromEntries(rows.filter((r) => r[6] !== null).map((r) => [r[0], r[6]!])) as Record<Id, string>,
      traps: Object.fromEntries(rows.filter((r) => r[7] !== null).map((r) => [r[0], r[7]!])) as Record<Id, string>,
    };
  }, [signature, kind, post]);
  const economy = useMemo(() => withCardEconomy(instance.settings, settings.cardEconomy), [instance.settings, settings.cardEconomy]);
  /* A kind is spent when every play of it is over (spent-marks design, section 1): the engine's view is then the only one, so an effect's last view, or an effect that forgot its own end, is never shown. */
  const spent = !isBack(kind) && kindSpent(here.plays, now, keeping, then);
  /* A play shown as it stood (a picture's, or a moment's) that is over now is drawn as it was, but its way out is never ahead: it says it ended (`shownAgain`). */
  const again = then === undefined ? NO_AGAIN : shownAgain(then, store.get(post).plays, now, keeping);
  const againKey = [...again].join();
  const fallback = useMemo(() => {
    const cardName = (key: string) => instance.cards.find((c) => c.key === key)?.name ?? key;
    const ofKind = here.plays.filter((p) => p.card === kind);
    /* One clock, judged per play as `playOver` does: a play in `then` that is still up is as it stood. No moment time reaches the Lens, so the clock that says so is one before every end. */
    const clockOf = (p: CardPlay) => (then?.has(p.id) && !again.has(p.id) ? BEFORE_EVERY_END : now);
    if (isBack(kind) && ofKind.length > 0) {
      const say = (p: CardPlay) => backWords(p, nameOf?.(p.caster) ?? 'someone', cardName, clockOf(p));
      const yours = (p: CardPlay) => (here.faces[p.id] ? `Yours: ${cardName(here.faces[p.id]!)}, which no other player can see.` : '');
      const first = say(ofKind[0]!);
      return { progress: null, state: first.state, ends: first.ends, yours: false, controls: [], notes: Object.fromEntries(ofKind.map((p) => [p.id, [say(p).note, yours(p)].filter((w) => w !== '').join(' ')])) };
    }
    const rules = instance.cards.find((c) => c.key === kind);
    const byEnd = (a: CardPlay, b: CardPlay) => Date.parse(b.ends!) - Date.parse(a.ends!);
    /* Any play with `ends` (a play beyond a post, a skim, a cast earn) ends on its timer: the view's way out says when, the latest of the kind's (each is drawn until its own), in the tense of the play it came from. */
    const latestPlay = ofKind.filter((p) => !p.caught && !p.reversed && !p.opened && !p.cut && !p.untaken && p.ends !== undefined && !(p.gone && Date.parse(p.ends) > now)).sort(byEnd)[0];
    /* The plays the card's status is given are the live ones that no filing has spent: a status that is a function of them (a fall's) reads "waiting" from a live play and "took it" from none, and a play an admin ended
       never reaches it (it is simply ended, below), so "took it" is said only of a fall a filing spent (`CardPlay.spent`, from the page). */
    const waiting = ofKind.filter((p) => !p.caught && !p.reversed && !p.opened && !p.cut && !p.gone && !p.untaken && !p.spent);
    const base = {
      ...defaultView({ name: rules?.name ?? kind, ...(rules?.keeps ? { keeps: true as const } : {}) }, ui.cards.find((c) => c.key === kind), economy, latestPlay?.ends, waiting, latestPlay ? clockOf(latestPlay) : now),
      /* A fall waiting has no time up: its way out is a filing or an admin. */
      ...(rules?.discipline?.kind === 'fall' && waiting.length > 0 ? { ends: FALL_ENDS } : {}),
    };
    const caught = Object.fromEntries(ofKind.filter((p) => p.caught).map((p) => {
      const trap = here.traps[p.id];
      return [p.id, caughtWords(trap ? cardName(trap) : null)];
    }));
    /* A play an admin ended says so, in plain words; its layer is off for everyone. */
    for (const p of ofKind) if (p.reversed) caught[p.id] = endedWords();
    /* A box its post's author opened says so in plain words: it is over, and no admin ended it (`openedWords`). */
    for (const p of ofKind) if (p.opened) caught[p.id] = openedWords(p.opening, p.opening ? { author: nameOf?.(p.opening.by) ?? 'someone', giver: nameOf?.(p.caster) ?? 'someone', card: (key) => cardNameOf(instance, key), gear: (key) => instance.gear.find((g) => g.key === key)?.name } : undefined);
    /* A Gimmick a cutting card ended says what ended it (`cutByWords`); an admin's end of that card brings it back, and this line with it. */
    for (const p of ofKind) if (p.cut && !p.reversed && !p.opened) caught[p.id] = cutByWords(cardName(p.cut.card));
    /* A play that did not take says so in plain words: its text never arrived, so it is not in effect (`untakenWords`). */
    for (const p of ofKind) if (p.untaken && !p.reversed && !p.opened && !p.cut) caught[p.id] = untakenWords();
    /* A play whose time ran out (not caught, ended, untaken, instant or spent, not in `then`, and its card does not keep) is over by its timer. */
    const timedOut = (p: CardPlay) => !p.caught && !p.reversed && !p.opened && !p.cut && !p.untaken && !p.instant && !p.spent && !p.revealed && !(p.gone && !(p.ends !== undefined && Date.parse(p.ends) <= now)) && playOver(p, now, keeping, then);
    const timed = ofKind.filter(timedOut);
    if (spent) {
      /* The heading follows the table of the spent-marks design, section 3; the way out is the latest timed end, past tense, and none where nothing timed out. */
      const all = (test: (p: CardPlay) => boolean) => ofKind.every(test);
      const state = all(timedOut) ? ENDED_STATE : all((p) => p.reversed === true) ? endedWords() : all((p) => p.opened === true) ? openedWords() : all((p) => p.cut !== undefined && !p.reversed && !p.opened) ? CUT_STATE : all((p) => p.untaken === true && !p.reversed && !p.opened) ? UNTAKEN_STATE : all((p) => p.caught !== undefined && !p.reversed && !p.opened && !p.untaken) ? CAUGHT_STATE : all((p) => p.instant === true || p.spent === true) ? base.state : OVER_STATE;
      const latestTimed = [...timed].sort(byEnd)[0];
      const { ends: _drop, ...rest } = base;
      return { ...rest, progress: null, controls: [], yours: false, state, ...(latestTimed ? { ends: endsWords(latestTimed.ends!, now) } : {}), notes: caught };
    }
    for (const p of timed) caught[p.id] = `${endsWords(p.ends!, now)}.`;
    if (rules?.gimmick) {
      /* The gimmick is live while a play of it is not over (a timed-out one is ended, and says so in its own row), and its way out is the latest of those. */
      const live = ofKind.filter((p) => !p.caught && !p.reversed && !p.opened && !p.cut && !p.gone && !p.untaken && !playOver(p, now, keeping, then));
      if (live.length > 0) {
        const latest = [...live].sort((a, b) => Date.parse(b.ends ?? '') - Date.parse(a.ends ?? ''))[0]!;
        const gimmick = gimmickWords(rules.gimmick, latest.ends, new Date(clockOf(latest)), cardName);
        return { ...base, state: gimmick.state, ...(gimmick.ends ? { ends: gimmick.ends } : {}), ...(gimmick.report ? { report: gimmick.report } : {}), notes: caught };
      }
    }
    return Object.keys(caught).length > 0 ? { ...base, notes: caught } : base;
  }, [instance.cards, ui.cards, kind, economy, here, nameOf, now, then, keeping, spent, againKey]);
  /* An effect's own view, with the catches the engine knows of beside its notes. */
  const view = !given || spent ? fallback : Object.keys(fallback.notes).length > 0 && !isBack(kind) ? { ...given, notes: { ...fallback.notes, ...given.notes } } : given;
  /* Where every play of the kind that is not over is one shown as it stood that is over by now (`again`), the way out says it ended. The engine's own words say what a card does while it is up, which an ended one
     no longer does, so the heading is `ENDED_STATE` with no report, or how the kind was spent where `fallback` says. An effect's own view says what is drawn, and stays: whole in a moment, and under a rewind with
     the way out put right. A play a rewind hides is still in force until it is over, so while one is, the kind says what it does. */
  const still = [...again.keys()].filter((id) => here.plays.some((p) => p.id === id));
  if (still.length === 0 || here.plays.some((p) => !again.has(p.id) && !playOver(p, now, keeping))) return view;
  if ((given || spent) && !still.some((id) => past.has(id))) return view;
  /* The latest end of the kind's: under a rewind of the cards it shows again alone, since it says nothing of one it hides. */
  /* `here` may hold them as they stood, without what ended them, so each is read as the post holds it. */
  const all = store.get(post).plays;
  const ended = past.size > 0 ? still.map((id) => again.get(id)) : here.plays.map((p) => endedAt(all.find((held) => held.id === p.id) ?? p, all, now));
  const last = Math.max(...ended.map((at) => at ?? -Infinity));
  const { report: _report, ...rest } = view;
  return { ...(given || spent ? view : { ...rest, state: ENDED_STATE }), ends: Number.isFinite(last) ? endsWords(new Date(last).toISOString(), now) : 'Ended earlier' };
}
const NO_AGAIN: ReadonlyMap<Id, number | null> = new Map();

/** Where the strip of tabs has more past its edges: `start` (scrolled off at the left), `end`, both, or none (all of it in view). */
export type TabFade = 'none' | 'start' | 'end' | 'both';
export function fadeOf(el: { readonly scrollLeft: number; readonly clientWidth: number; readonly scrollWidth: number }): TabFade {
  const start = el.scrollLeft > 1;
  const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
  return start && end ? 'both' : start ? 'start' : end ? 'end' : 'none';
}

/**
 * Whether the tabs do not all fit, so the bar offers All: the row's content is wider than the row would be with All gone. While All is drawn it has narrowed the row by `freed` (its width, its left margin and the
 * bar's gap), so that is given back; where All is not drawn `freed` is 0. Judged this way the answer is the same with All shown and with it hidden, so All never holds itself on the bar (it flickers or sticks) over
 * tabs that would fit without it.
 */
export const showAll = (el: { readonly clientWidth: number; readonly scrollWidth: number }, freed: number): boolean => el.scrollWidth > el.clientWidth + freed;

/** Whether a scrolling part has more below what it shows: the fade at the Lens's foot is there only while it has. A scroll position can be fractional (zoom), so it is rounded up: at the end it never reads as one px short. */
export const moreBelow = (el: { readonly scrollTop: number; readonly clientHeight: number; readonly scrollHeight: number }): boolean => Math.ceil(el.scrollTop) + el.clientHeight < el.scrollHeight;

/** Whether a scrolling part is scrolled off its top: the fade at the Lens body's top shows only then. A fractional offset (zoom) that rounds to 0 is the top. */
export const scrolledPast = (el: { readonly scrollTop: number }): boolean => Math.round(el.scrollTop) > 0;

/** The card a kind's tab stands for: the kind itself, or for a sprung back the card it became; none for a face-down back. The tab's name and its icon both read it. */
export function tabCard(kind: string, plays: readonly CardPlay[]): string | undefined {
  if (!isBack(kind)) return kind;
  /* A sprung back is a kind of its own, one back; a live kind's backs name no card. */
  return plays.find((p) => p.card === kind && p.revealed)?.revealed?.card;
}

/** A tab's name: the card's, or for the card backs, "Card back", and the card it was once one has sprung. */
export function kindName(instance: { readonly cards: readonly { readonly key: string; readonly name: string }[] }, kind: string, plays: readonly CardPlay[]): string {
  const card = tabCard(kind, plays);
  if (card === undefined) return 'Card back';
  return instance.cards.find((c) => c.key === card)?.name ?? (isBack(kind) ? 'Card back' : kind);
}

/** Whether this play has more public reactions than the post: a boolean, so only a change in the answer draws the row again. */
function useMoreThanPost(tallies: Tallies, play: Id, post: Id, compare: boolean): boolean {
  const subscribe = useCallback((changed: () => void) => {
    if (!compare) return () => {};
    const off = [tallies.subscribe(play, changed), tallies.subscribe(post, changed)];
    return () => { for (const o of off) o(); };
  }, [tallies, play, post, compare]);
  return useSyncExternalStore(subscribe, () => compare && sumOf(tallies.get(play)) > sumOf(tallies.get(post)));
}

function Spun({ play }: { readonly play: Id }) {
  const spun = useSpunInto(play);
  const n = spunCount(spun);
  if (n === 0) return null;
  return (
    <div className="kb-lens-spun">
      <p>{n === 1 ? '1 thread' : `${n}${spun.atLeast ? ' or more' : ''} threads`} spun from this play</p>
      <ul>
        {spun.threads.map((t) => <li key={t.id}><Link to={`/t/${t.id}`}>{t.title}</Link></li>)}
      </ul>
      {spun.more > 0 && <p>and {spun.more}{spun.atLeast ? ' or more' : ''} more</p>}
    </div>
  );
}

interface RowProps {
  readonly play: CardPlay;
  readonly caster: string;
  /** The caster's square picture, or none. */
  readonly face: string | null;
  /** The play's ink (`CardUi.tag`), drawn as the bar at the row's left edge where the card chooses one. */
  readonly ink?: string | undefined;
  readonly card: string;
  /** Names a character, for the lines a read moment says under As it landed. */
  readonly nameOf: (character: Id | null) => string;
  readonly view: CardView;
  readonly tallies: Tallies;
  readonly mine: Mine;
  readonly compare: boolean;
  /** The post the play landed on, where Go to post leads; null where it cannot be found, or where the Lens is on the page the post is on (the thread page's strips), so it would lead nowhere new. */
  readonly to: string | null;
  readonly onSpin: (play: CardPlay, name: string) => void;
  /** The store the play is kept in: an admin's end is added to it at once, so the layer comes off without waiting for the broadcast. */
  readonly store: Plays;
  /** The reader is an admin (what the page knows): a face-up play still in force offers "End this card". */
  readonly admin: boolean;
  /** Now, as the Lens counts it (it moves when a play's end passes). */
  readonly now: number;
  /** Whether each play on a post offers As it landed: not where the moment is already the content (a play-spun ORIGIN box). */
  readonly moments: boolean;
  /** The plays shown as they stood in a moment and not as the post has them: their rows draw the notes, head, message and Go to post alone. */
  readonly then?: ReadonlySet<Id> | undefined;
  /** The plays that have ended and a rewind shows again, with when each ended: their rows say so and draw what a `then` row does. Kept apart from `then`, which stops the paging of older plays. */
  readonly again?: ReadonlyMap<Id, number | null> | undefined;
}

/**
 * One play, in the Who row: #97's panel content (who played it and when, the caster's words, the play's reactions with
 * React, Spin thread with the threads spun from it, Go to post) with the card's note for the play, and "More reactions than the post"
 * where the play has drawn more public reactions than the post it landed on. It is a sign and not the settlement's word:
 * nothing here says a play "outdraws" anything, or that anyone won. The reader's own play says "Your play" in place of React
 * (decided on the reader's screen from their own characters, as the post's reactions decide it).
 */
/**
 * Return to present (Time Machine design, 4.5): a live rewind's tile that shows the post's newest version with every shown play and without the rewind's own effect, framed "The present". Pressed again it goes back
 * to the rewind. It takes the Lens store's one shown view, as As it landed does, and needs no read: the page holds the present.
 */
function ReturnToPresent({ play }: { readonly play: Id }) {
  const store = useLensStore();
  const pressed = useSyncExternalStore(store.subscribe, () => store.present() === play, () => false);
  const cue = useCue();
  return (
    <button type="button" className="kb-kit-tile kb-lens-action kb-glass-lit" aria-pressed={pressed} onClick={() => { cue('btn.secondary'); store.showPresent(pressed ? null : play); }}>
      <span className="kb-kit-tile-label">{PRESENT_TILE}</span>
    </button>
  );
}

/** The line under a live rewind's row that counts the cards it hides, from the plays the store holds on the post (`rewoundOf`'s hidden), in force and still showing. Nothing where none is hidden. */
function HiddenCount({ play, store }: { readonly play: CardPlay; readonly store: Plays }) {
  const { instance } = useKayfa();
  const rewound = useRewound(store, play.post);
  /* The post's thread and author layers, as the post draws them (Effects.tsx): a thread's or a character's play that falls on the post and the rewind hides is hidden here too. The view's version is the post's own Act. */
  const post = rewound?.rewind.version;
  const onThread = usePlays(store, post?.thread ?? '');
  const onAuthor = usePlays(store, post?.character ?? '');
  /* Woken when a play that may be hidden ends by its time (useUntil), so the count drops with no reopening. */
  const now = useUntil([...(rewound?.hidden ?? []), ...onThread.plays, ...onAuthor.plays]);
  if (rewound === null || rewound.rewind.play !== play.id || post === undefined) return null;
  const keeps = new Set(instance.cards.filter((c) => c.keeps === true).map((c) => c.key));
  const own = shownPlays(rewound.hidden, now).filter((p) => !playOver(p, now, keeps));
  const above = [...playsFallingOn(onThread.plays.filter((p) => p.reach === 'thread'), post, keeps, now), ...playsFallingOn(onAuthor.plays.filter((p) => p.reach === 'character'), post, keeps, now)]
    .filter((p) => !rewound.shows(p));
  const n = own.length + above.length;
  return n === 0 ? null : <p className="kb-lens-note">{hiddenWords(n)}</p>;
}

/**
 * As it landed: shows the play's moment in its post's body, in place of the live body, and pressed again shows the post as it is now
 * (docs/plans/2026-11-03-effect-history-design.md, section 4). One moment shows on the page, and it goes with this Lens.
 */
function AsItLanded({ play }: { readonly play: Id }) {
  const { api } = useKayfa();
  const store = useLensStore();
  const pressed = useSyncExternalStore(store.subscribe, () => store.moment() === play, () => false);
  /* The moment is read before it shows (the glass-load design, section 4): the button is busy over `playMoment`, and the post's body changes once it is in. */
  const read = usePrepared<true>(async (signal) => { await store.readMoment(play, () => api.playMoment(play), signal); return true; }, () => play);
  const rest = useRest(() => (!pressed && store.kept(play) === undefined ? read.early() : undefined));
  const cue = useCue();
  const press = () => {
    if (read.busy) return;
    cue('btn.secondary');
    if (pressed) { store.showMoment(null); return; }
    /* An earlier failure's note clears in `open`, which a kept answer's shortcut would skip; `open` on a kept answer reads nothing. */
    if (store.kept(play) !== undefined && !read.failed) { store.showMoment(play); return; }
    void read.open().then((landed) => { if (landed) store.showMoment(play); });
  };
  return (
    <>
      <button type="button" className="kb-kit-tile kb-lens-action kb-glass-lit" aria-pressed={pressed} {...waitAttrs(read.busy)} onClick={press} {...rest}>
        <WaitSwap on={read.busy}><span className="kb-kit-tile-label">As it landed</span></WaitSwap>
      </button>
      {/* refusal-line: the screen's own sentence, never server text */}
      {read.failed && <p role="alert" className="kb-lens-note">{PREPARED_FAILED}</p>}
    </>
  );
}

/**
 * What a read moment says of the post then, under the pressed As it landed: its own line, the cards it names and its not-recorded line (docs/plans/2026-12-19-moment-plate-design.md, section 2.3).
 * The foot's last item, after the buttons, so it spans the foot's width and Return to present, Take back and Go to post keep their line.
 */
function MomentThen({ play, nameOf }: { readonly play: Id; readonly nameOf: (character: Id | null) => string }) {
  const { instance, ui } = useKayfa();
  const store = useLensStore();
  const pressed = useSyncExternalStore(store.subscribe, () => store.moment() === play, () => false);
  const kept = useSyncExternalStore(store.subscribe, () => store.kept(play), () => undefined);
  const shown = pressed && kept ? kept : null;
  const then = shown ? { ...momentParts(shown, instance.cards, ui.cards, nameOf), recorded: shown.recorded } : null;
  if (!then || (then.own === null && then.named.length === 0 && then.recorded)) return null;
  return (
    <div className="kb-lens-then">
      {then.own !== null && <p className="kb-lens-note">{then.own}.</p>}
      {then.named.length > 0 && <p className="kb-lens-note">Also on the post then: {then.named.join(', ')}</p>}
      {!then.recorded && <p className="kb-lens-note">What else was on the post then wasn't recorded.</p>}
    </div>
  );
}

/* The presses of each, for one play (`about`). */
const END_KIND = 'reverseCard';
const TAKE_BACK_KIND = 'takeBack';

/**
 * The confirm of an admin's "End this card" (api.reverseCard), shared by the Lens and the admin queue: it says what it does in plain
 * words, then makes the call. A refusal's words are shown in the dialog, which stays open. The card's own name and its caster's public
 * name come from the caller, so the engine names no instance's card. `onEnded` gets the card_end's id once the play is ended.
 */
export function EndCardDialog({ play, card, caster, onClose, onEnded, returnFocusTo }: {
  readonly play: Id; readonly card: string; readonly caster: string;
  readonly onClose: () => void; readonly onEnded: (end: Id) => void | Promise<void>; readonly returnFocusTo: () => HTMLElement | null;
}) {
  const { api } = useKayfa();
  const once = useOnce();
  const waiting = useWaiting(END_KIND, play);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const pressing = useRef(false);
  /* What the screen does next (a reload) never reads as a failed send: the card has ended. */
  const done = async (end: Id) => { await Promise.resolve(onEnded(end)).catch(() => undefined); };
  useHeard(END_KIND, (came) => {
    if (came.about !== play) return false;
    if (came.landed) void done((came.value as { readonly act: Id }).act);
    else setRefusal(NOT_RUN);
    return true;
  });
  const submit = async () => {
    if (pressing.current) return;
    pressing.current = true;
    setBusy(true);
    setRefusal(null);
    let ended: Id | null = null;
    try {
      /* A card ends once and the press carries nothing else, so any earlier one that landed is this one. */
      const r = await once({ kind: END_KIND, about: play, said: END_KIND, changed: 'stop', send: () => api.reverseCard(play) });
      if (r.how === 'landed') ended = r.value.act;
      else if (r.how === 'stopped') setRefusal(SAFE_AGAIN);
      else if (r.how === 'answered') {
        if (r.answer.ok) ended = r.answer.value.act;
        else setRefusal(r.kept !== null ? SAFE_AGAIN : r.answer.error);
      }
    } catch {
      setRefusal('That could not be sent. Check your connection and look at the card before you try again.');
    } finally {
      pressing.current = false;
      setBusy(false);
    }
    if (ended !== null) await done(ended);
  };
  const line = refusal ?? (waiting && !busy ? SAFE_AGAIN : null);
  return (
    <Overlay title="End this card?" surface="settings" className="kb-lens-end" onClose={onClose} returnFocusTo={returnFocusTo}>
      <div className="kb-lens-end-body">
        <p>End this {card} by {caster}? Its layer comes off for everyone, and nothing is refunded.</p>
        {line && <RefusalLine className="kb-lens-end-refusal">{line}</RefusalLine>}
        <ButtonRow align="end">
          <GlassButton onClick={onClose}>Cancel</GlassButton>
          <GlassButton kind="primary" busy={busy} onClick={() => void submit()}>End it</GlassButton>
        </ButtonRow>
      </div>
    </Overlay>
  );
}

/** An admin's "End this card" in the Lens: the button, and the shared confirm. */
function EndCard({ play, end, card, caster, store }: { readonly play: Id; /** What the End names to the server: the play, or for a lockout back its spring. */ readonly end: Id; readonly card: string; readonly caster: string; readonly store: Plays }) {
  const { api } = useKayfa();
  const opener = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  const close = () => setAsking(false);
  const cue = useCue();
  return (
    <>
      <button ref={opener} type="button" className="kb-kit-tile kb-lens-action kb-glass-lit" aria-haspopup="dialog" onClick={() => { cue('btn.secondary'); setAsking(true); }}><span className="kb-kit-tile-label">End this card</span></button>
      <Layers>
      {asking && (
        <EndCardDialog
          play={end} card={card} caster={caster} onClose={close}
          onEnded={(endId) => {
            const ended: Act = { id: endId, character: null, kind: 'card_end', thread: '', targetActId: end, seq: null, createdAt: new Date(api.now()).toISOString(), payload: { why: 'reversed', by: 'admin' }, currentPayload: {}, editedAt: null, shownEditedAt: null };
            store.add([ended]);
            setAsking(false);
          }}
          returnFocusTo={() => (opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>('.kb-lens [role="tab"][aria-selected="true"]'))}
        />
      )}
      </Layers>
    </>
  );
}

/**
 * A setter's own live back's "Take back" (api.takeBack): the words say what it does, then it makes the call. A refusal's words are shown
 * and the Lens stays open; once the card is back in the hand the Lens closes (its mark is for a back that no longer holds the post), and
 * the back's take-back Act is added to the store at once, so the post reads it as ended without waiting for the broadcast.
 */
function TakeBack({ play, store }: { readonly play: CardPlay; readonly store: Plays }) {
  const { api } = useKayfa();
  const lens = useLensStore();
  const lensCue = useLensCue();
  const cue = useCue();
  const once = useOnce();
  const waiting = useWaiting(TAKE_BACK_KIND, play.id);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const said = useId();
  const pressing = useRef(false);
  /* The card leaves the post. Its mark goes with it, so focus goes to the post it was on (the mark is read before it goes): never to the page's body. */
  const off = (taken: Act): (() => void) => {
    const mark = document.querySelector<HTMLElement>('.kb-mark[aria-expanded="true"]');
    const post = mark?.closest<HTMLElement>('article') ?? null;
    store.add([taken]);
    return () => { setTimeout(() => { (mark?.isConnected ? mark : post)?.focus(); }, 0); };
  };
  /* The page asked by itself: a landed one is read into the post as an answered one is. */
  useHeard(TAKE_BACK_KIND, (came) => {
    if (came.about !== play.id) return false;
    if (came.landed) {
      /* Nobody pressed just now: the Lens closes with no sound, and focus moves only if it would be lost with it. */
      const inLens = document.activeElement?.closest('.kb-lens') !== null;
      const focusPost = off(came.value as Act);
      lens.close();
      if (inLens) focusPost();
    } else setRefusal(NOT_RUN);
    return true;
  });
  const press = async () => {
    const { caster } = play;
    if (pressing.current || caster === null) return;
    cue('btn.secondary');
    pressing.current = true;
    setBusy(true);
    setRefusal(null);
    /* The Lens this press was made in: the call takes a while, and the player may close it (or leave the page) meanwhile. */
    const pressedIn = lens.get()?.owner;
    try {
      const r = await once({ kind: TAKE_BACK_KIND, about: play.id, said: TAKE_BACK_KIND, changed: 'stop', send: () => api.takeBack(caster, play.id) });
      let taken: Act;
      if (r.how === 'landed') taken = r.value;
      else if (r.how === 'stopped') { setRefusal(SAFE_AGAIN); return; }
      else if (r.how !== 'answered') return;
      else if (r.answer.ok) taken = r.answer.value;
      else { setRefusal(r.kept !== null ? SAFE_AGAIN : r.answer.error); return; }
      const focusPost = off(taken);
      /* The card is gone and the Lens with it, by the player's own press: the close sounds as any deliberate close does, if the Lens is still open. A Lens already closed (the ×, Esc, leaving the page) sounded its own close or none, and another post's Lens is not this press's to close. */
      if (pressedIn !== undefined && lens.get()?.owner === pressedIn) {
        lensCue('close');
        lens.close();
      }
      focusPost();
    } catch {
      setRefusal('That could not be sent. Check your connection and look at the card before you try again.');
    } finally {
      pressing.current = false;
      setBusy(false);
    }
  };
  const line = refusal ?? (waiting && !busy ? SAFE_AGAIN : null);
  return (
    <>
      <button type="button" className="kb-kit-tile kb-lens-action kb-glass-lit" aria-describedby={said} {...waitAttrs(busy)} onClick={() => void press()}>
        <WaitSwap on={busy}><span className="kb-kit-tile-label">Take back</span></WaitSwap>
      </button>
      <p id={said} className="kb-lens-note">Take this card back into your hand. The card back leaves the post.</p>
      {line && <RefusalLine className="kb-lens-note">{line}</RefusalLine>}
    </>
  );
}

/**
 * Whether a play can be ended by an admin; it agrees with `inForce` (plays.ts) on every face-up play that is neither `instant` nor `spent`, which this does not read. A face-up play: not caught, not ended by an admin, not over because it did not take, not worn off, unless its card keeps (`keeps`): the level it left stays on
 * posts until an admin ends the play, which takes it off every post. A card back stays unendable, but for one that sprang into a lockout (`lockout`, the spring's `until`, read by `useLockoutOf`)
 * while that lockout is live: the lockout is what an admin ends, and it is not ended, past or caught.
 */
export const endable = (play: CardPlay, now: number, keeps: boolean, lockout?: { readonly until: string } | null): boolean => {
  if (play.faceDown) return lockout != null && play.revealed !== undefined && play.takenBack === undefined && play.caught === undefined && !play.reversed && !play.opened && Date.parse(lockout.until) > now;
  return play.caught === undefined && !play.reversed && !play.opened && !play.cut && !play.gone && !play.untaken && (keeps || !(play.ends !== undefined && Date.parse(play.ends) <= now));
};

/** The lockout a sprung back made, once its spring is read (a spring never changes, so it is read once for all viewers of it, as the Lens's other spring reads are: once.ts): `{ until }`, or null for a back that is not a lockout, is not read yet, or is shown to a reader who cannot end it (only an admin's Lens asks). */
function useLockoutOf(play: CardPlay, admin: boolean): { readonly until: string } | null {
  const { api } = useKayfa();
  const spring = admin && play.faceDown ? play.revealed?.spring : undefined;
  const [read, setRead] = useState<{ readonly spring: Id; readonly until: string | null } | null>(null);
  useEffect(() => {
    if (spring === undefined) return undefined;
    let live = true;
    /* The answer is an object either way, so a spring that is no lockout is kept too (a null answer is not kept). */
    onceFor(api, spring, 'lockout', async () => {
      const [found] = await api.actsById([spring]);
      if (!found) return null;
      return { until: found.kind === 'spring' && found.payload.did === 'lockedOut' && typeof found.payload.until === 'string' ? found.payload.until : null };
    }).then((answer) => { if (live && answer) setRead({ spring, until: answer.until }); }, () => { /* nothing is offered until the spring is read */ });
    return () => { live = false; };
  }, [api, spring]);
  return spring !== undefined && read?.spring === spring && read.until !== null ? { until: read.until } : null;
}

/** The note a row carries: a caught play says where its card went once the spring that caught it is read (the view's note, which claims nothing of the card, stands until then); else the view's. */
function useRowNote(play: CardPlay, view: CardView, store: Plays): string | undefined {
  const { instance } = useKayfa();
  const springOfCatch = play.caught ? store.get(play.post).plays.find((p) => p.id === play.caught)?.revealed?.spring : undefined;
  const fate = useCaughtFate(springOfCatch);
  const trapCard = play.caught ? store.get(play.post).plays.find((p) => p.id === play.caught)?.revealed?.card : undefined;
  return fate && trapCard ? caughtWords(instance.cards.find((c) => c.key === trapCard)?.name ?? trapCard, fate) : view.notes[play.id];
}

/** A row's head: the caster's face, the caster and when the play was played. A full row draws it between its notes and its words. */
function PlayHead({ play, caster, face }: { readonly play: CardPlay; readonly caster: string; readonly face: string | null }) {
  return (
    <div className="kb-lens-row-head">
      <Avatar className="kb-lens-row-avatar" src={face} name={caster} />
      <p className="kb-lens-by"><span className="kb-lens-who kb-glass-display">{caster}</span> · {play.faceDown ? 'set face down' : 'played'} <time dateTime={play.playedAt}>{when(play.playedAt)}</time></p>
    </div>
  );
}

/** Everything of a row under its head: the words, the notes, the reactions with React, the action tiles and the threads spun. An up-now row draws it always; an ended row, once it is opened. */
function PlayDetail({ play, caster, card, nameOf, view, tallies, mine, compare, to, moments, onSpin, store, admin, now, then, again, head }: Omit<RowProps, 'face' | 'ink'> & { readonly head?: ReactNode }) {
  const ended = again?.get(play.id);
  const past = then?.has(play.id) === true || ended !== undefined;
  const cue = useCue();
  const { characters } = usePlayer();
  const { instance } = useKayfa();
  const name = playName(caster, card);
  const nameOfCard = (key: string) => instance.cards.find((c) => c.key === key)?.name ?? key;
  const note = useRowNote(play, view, store);
  /* A card that landed from a back says who set it and what set it off, above the card's own rows. */
  const sprung = useSprungWords(play.spring);
  const lockout = useLockoutOf(play, admin);
  /* A rewind play's row is shown a tile for the present and its count of hidden cards, once the rewind is the post's live one. */
  const rewoundHere = useRewound(store, play.post);
  const rewinds = instance.cards.find((c) => c.key === play.card)?.rewind !== undefined && !play.faceDown && rewoundHere?.rewind.play === play.id;
  const more = useMoreThanPost(tallies, play.id, play.post, compare);
  const yours = play.caster !== null && characters.some((c) => c.id === play.caster);
  /* The setter's own back, still face down: not sprung, not taken back, not past its time (the same end every Set has). */
  const backTakeable = yours && play.faceDown === true && !play.revealed && !play.takenBack && !play.caught && !play.reversed && !play.opened && !backOver(play, now);
  /* In a Lens a takeover hosts, the page is inert behind it: the spin form opens there, where it cannot be used. */
  const hosted = useLensHost() !== document.body;
  /* A staged page's play is made up: no thread is spun from it, and none can be (staged.ts). */
  const staged = useStaged();
  return (
    <>
      {ended !== undefined && <p className="kb-lens-note">{shownAgainWords(againWhen(ended))}</p>}
      {sprung && <p className="kb-lens-note">{sprung}</p>}
      {note && <p className="kb-lens-note">{note}</p>}
      {head}
      {play.cuts && !play.reversed && !play.opened && <p className="kb-lens-note">{cutWords(nameOfCard(play.cuts.card))}</p>}
      {play.pierce && <p className="kb-lens-note">{pierceWords(nameOfCard(play.pierce.card), play.pierce.ward === undefined ? undefined : nameOfCard(play.pierce.ward))}</p>}
      {play.message && <blockquote className="kb-lens-message">“{play.message}”</blockquote>}
      {!past && more && <p className="kb-lens-more">More reactions than the post</p>}
      {!past && yours && <p className="kb-lens-yours">Your play</p>}
      {!past && rewinds && <HiddenCount play={play} store={store} />}
      <div className="kb-lens-row-foot">
        {!past && <Reactions act={play.id} author={play.caster} authorName={caster} subject={name} tallies={tallies} mine={mine} plays={store} pickerAt="button" />}
        <div className="kb-lens-actions">
          {past || staged ? null : hosted
            ? <p className="kb-lens-note">Spin a thread from this play once you are free of the hold.</p>
            : <button type="button" className="kb-kit-tile kb-lens-action kb-glass-lit" onClick={() => onSpin(play, name)}><span className="kb-kit-tile-label">Spin thread</span></button>}
          {!past && moments && !play.reach && <AsItLanded play={play.id} />}
          {!past && moments && !play.reach && rewinds && <ReturnToPresent play={play.id} />}
          {!past && backTakeable && <TakeBack play={play} store={store} />}
          {!past && admin && endable(play, now, instance.cards.find((c) => c.key === play.card)?.keeps === true, lockout) && <EndCard play={play.id} end={lockout ? play.revealed!.spring : play.id} card={card} caster={caster} store={store} />}
          {to && <Link className="kb-kit-tile kb-lens-action kb-glass-lit" to={to} onClick={(e) => { if (plainClick(e)) cue('btn.secondary'); }}><span className="kb-kit-tile-label">Go to post</span></Link>}
        </div>
        {!past && moments && !play.reach && <MomentThen play={play.id} nameOf={nameOf} />}
      </div>
      {!staged && !past && <Spun play={play.id} />}
    </>
  );
}

const inkStyle = (ink: string | undefined): CSSProperties | undefined => (ink ? ({ '--kb-play-ink': ink } as CSSProperties) : undefined);

function PlayRow(props: RowProps) {
  const { play, caster, face, ink } = props;
  return (
    <li className="kb-lens-row" data-kb-play={play.id} style={inkStyle(ink)}>
      <PlayDetail {...props} head={<PlayHead play={play} caster={caster} face={face} />} />
    </li>
  );
}

/** What an ended play's compact row says on its second line: a play that did not simply run its time says its fate (the row's note), else the caster's words. */
const becameWords = (card: string): string => `Became ${card}`;
const fateOf = (play: CardPlay, note: string | undefined): string | undefined => (play.reversed || play.opened || play.untaken || play.caught || play.cut || play.instant || play.spent ? note : undefined);

/**
 * An ended play, folded: one disclosure button of one or two lines (the caster and the day, then the play's fate or message with its reaction totals as text), and opened, the full row under it. `Who` opens one at a
 * time. The chips are the row's own (`useReactionChips`), so a total hidden from a reader on a full row is hidden here.
 */
function EndedRow({ open, onToggle, ...props }: RowProps & { readonly open: boolean; readonly onToggle: () => void }) {
  const { play, caster, face, ink, view, store, tallies, mine } = props;
  const id = useId();
  const note = useRowNote(play, view, store);
  const { shown } = useReactionChips(play.id, play.caster, tallies, mine, store);
  const { instance } = useKayfa();
  /* A cutting play (a Buzzkill) is over when it lands; its fate is what it ended, which the full row says above its words. */
  const cutting = play.cuts && !play.reversed && !play.opened ? cutWords(instance.cards.find((c) => c.key === play.cuts!.card)?.name ?? play.cuts.card) : undefined;
  /* A back that sprang is named for the card it became (its spring says), beside its fate where it has one. */
  const became = play.revealed ? becameWords(instance.cards.find((c) => c.key === play.revealed!.card)?.name ?? play.revealed.card) : undefined;
  const fate = cutting ?? fateOf(play, note);
  const words = became !== undefined ? (fate ? `${became} · ${fate}` : became) : fate ?? play.message;
  /* Opened, the body says the words (the note and the message), so line 2 keeps only its chips. */
  const shownWords = open ? undefined : words;
  const line = Boolean(shownWords) || shown.length > 0;
  return (
    <li className="kb-lens-row" data-kb-play={play.id} data-kb-ended="" style={inkStyle(ink)}>
      <button type="button" className="kb-lens-compact kb-glass-lit" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span className="kb-lens-fold-sign" aria-hidden="true" />
        <span className="kb-lens-compact-head">
          <Avatar className="kb-lens-row-avatar" src={face} name={caster} />
          <span className="kb-lens-who kb-glass-display">{caster}</span>
          <span className="kb-lens-compact-when">{play.faceDown ? 'set face down' : 'played'} <time dateTime={play.playedAt}>{day(play.playedAt)}</time></span>
        </span>
        {line && (
          <span className="kb-lens-compact-line">
            {shownWords && <span className="kb-lens-compact-words">{shownWords}</span>}
            {shown.length > 0 && <span className="kb-lens-compact-chips">{shown.map((c) => <Tag key={c.key} tone="outline" className="kb-lens-compact-chip">{c.emoji}{c.count === null ? '' : ` ${c.count}`}</Tag>)}</span>}
          </span>
        )}
      </button>
      <div id={id} hidden={!open}>{open && <PlayDetail {...props} />}</div>
    </li>
  );
}

const NAMES_SHOWN = 3;

/** Whether a play is up now, as Who draws it: held by a moment's box (`then`, an ORIGIN box) as it stood, else in force at the page's clock. Who's rows and a tab's first fold both ask this, so they cannot disagree. */
const isUpNow = (p: CardPlay, now: number, then: ReadonlySet<Id> | undefined, keeping: ReadonlySet<string>, again?: ReadonlyMap<Id, unknown>): boolean => then?.has(p.id) === true || again?.has(p.id) === true || inForce(p, now, keeping.has(p.card));

/**
 * Every kind the Lens holds, in the tabs' order, for a tab row too long to show them all (the All button). Each entry is a button with the kind's name, its count of plays and, where any play of it is
 * up now (`inForce`), a sign that is no more than a sign: its words for a screen reader are "N up now". The visit's tab, where there is one, is first and has no count. The grid is a way to the tabs; the tabs stay.
 */
function KindsGrid({ kinds, labelOf, artOf, billed, counts, now, keeping, onChoose }: {
  readonly kinds: readonly string[]; readonly labelOf: (kind: string) => string; readonly artOf: (kind: string) => CardUi['art'] | undefined; readonly billed: readonly CardPlay[]; readonly counts: ReadonlyMap<string, { readonly all: number }>; readonly now: number; readonly keeping: ReadonlySet<string>; readonly onChoose: (kind: string) => void;
}) {
  return (
    <ul className="kb-lens-kinds" aria-label="Every kind of card">
      {kinds.map((kind) => {
        const ofKind = kind === VISIT_KIND ? [] : billed.filter((p) => p.card === kind);
        const up = ofKind.filter((p) => inForce(p, now, keeping.has(p.card))).length;
        /* A kind's count is the post's whole history of it, where the store has one; a back's kinds are counted by the plays held. */
        const total = isBack(kind) ? ofKind.length : counts.get(kind)?.all ?? ofKind.length;
        return (
          <li key={kind}>
            <button type="button" className="kb-lens-kind kb-glass-lit" data-kb-card={kind} onClick={() => onChoose(kind)}>
              <TabIcon art={artOf(kind)} />
              <span className="kb-lens-kind-name">{labelOf(kind)}</span>
              {kind !== VISIT_KIND && <><span className="kb-lens-kind-count" aria-hidden="true">{total}</span><span className="kb-visually-hidden">{playsPhrase(total)}</span></>}
              {up > 0 && <><span className="kb-lens-kind-up" aria-hidden="true" /><span className="kb-visually-hidden">{up} up now</span></>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Whether Who is unfolded is the Lens's, per kind: a tab first shown opens it while any play of the kind is up now (`isUpNow`) and folds it when all have ended (decided once), and a press keeps for that tab alone; the next Lens decides again. */
function Who({ plays, nameOf, faceOf, inkOfPlay, card, unfolded, onToggle, post, stored, held, count, pageCard, ...row }: Omit<RowProps, 'play' | 'caster' | 'face' | 'ink'> & {
  /** The ink of each play, as the marks draw it. */
  readonly inkOfPlay: (play: CardPlay) => string | undefined;
  /** The post, and every play the store holds of it (the plays paged in are in it and in no billing). */
  readonly post: Id; readonly stored: readonly CardPlay[];
  /** The ids of every play the page billed: a play it sent is never a paged row. */
  readonly held: ReadonlySet<Id>;
  /** What the kind's plays are counted as: the server's count of all it has had, and how many of them the page holds (a back's kinds are counted together). Unset where nothing counts it. */
  readonly count: { readonly all: number; readonly held: number } | undefined;
  /** The kind to page by (null for card backs), or unset where this tab pages nothing. */
  readonly pageCard: string | null | undefined;
  readonly plays: readonly CardPlay[]; readonly nameOf: (character: Id | null) => string; readonly faceOf: (character: Id | null) => string | null; readonly unfolded: boolean; readonly onToggle: () => void;
}) {
  const id = useId();
  const cue = useCue();
  /* Each caster once by id, with the first play of each, so two characters that share a name each get a face; the words dedupe by name. */
  const { instance } = useKayfa();
  /* Up now and Ended, by `inForce`. A play a moment holds (`then`, an ORIGIN box) is judged as it stood, up then; so a moment's rows draw no heading, as today. */
  const keeping = useMemo(() => keepingKeys(instance.cards), [instance.cards]);
  const upNow = (p: CardPlay) => isUpNow(p, row.now, row.then, keeping, row.again);
  /* Partitioned only while Who is unfolded: folded, it draws no row. */
  const up = unfolded ? plays.filter(upNow) : [];
  const ended = (unfolded ? plays.filter((p) => !upNow(p)) : []).sort((a, b) => (a.playedAt < b.playedAt ? 1 : a.playedAt > b.playedAt ? -1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  /* The older plays paged in (Ended's foot), after the rows held and in the order they came; a moment's box (`then`) shows the plays as they stood and pages none. */
  const paging = pageCard !== undefined && row.then === undefined && count !== undefined;
  const older = useOlder({ post, card: pageCard ?? null, store: row.store, tallies: row.tallies, mine: row.mine, held, heldEnded: ended.length, onCast: useLensCast() });
  const paged = paging ? older.ids.filter((id) => !plays.some((p) => p.id === id)).flatMap((id) => stored.find((p) => p.id === id) ?? []) : [];
  const more = paging && !older.done ? Math.max(0, count.all - count.held - paged.length) : 0;
  const everyone = [...plays, ...paged];
  const firsts = everyone.filter((p, i) => everyone.findIndex((q) => q.caster === p.caster) === i);
  const names = [...new Set(everyone.map((p) => nameOf(p.caster)))];
  const shown = names.slice(0, NAMES_SHOWN).join(', ');
  const rest = names.length - NAMES_SHOWN;
  /* One ended row is open at a time; Who is keyed by its kind (the Lens), so another tab starts every row folded. */
  const [openRow, setOpenRow] = useState<Id | null>(null);
  /* A page that landed moves focus to a new row's button once it is drawn. */
  const endedList = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (older.focus === null) return;
    const rows_ = [...(endedList.current?.querySelectorAll<HTMLElement>('[data-kb-play]') ?? [])];
    const row_ = older.focus.id === null ? rows_.at(-1) : rows_.find((r) => r.getAttribute('data-kb-play') === older.focus!.id);
    row_?.querySelector<HTMLElement>('button.kb-lens-compact')?.focus();
  }, [older.focus]);
  const showEnded = unfolded && (ended.length > 0 || paged.length > 0 || more > 0);
  const rowOf = (p: CardPlay) => <PlayRow key={p.id} {...row} nameOf={nameOf} card={card} play={p} ink={inkOfPlay(p)} caster={nameOf(p.caster)} face={faceOf(p.caster)} />;
  return (
    <div className="kb-lens-section kb-lens-who-section">
      <button type="button" className="kb-lens-fold kb-glass-lit" aria-expanded={unfolded} aria-controls={id} onClick={onToggle}>
        <span className="kb-lens-fold-sign" aria-hidden="true" />
        <span className="kb-lens-faces" aria-hidden="true">
          {firsts.slice(0, NAMES_SHOWN).map((p) => {
            const ink = inkOfPlay(p);
            return (
              <span key={p.caster ?? 'staff'} className="kb-lens-face-ink" style={ink ? ({ '--kb-play-ink': ink } as CSSProperties) : undefined}>
                <Avatar className="kb-lens-face" src={faceOf(p.caster)} name={nameOf(p.caster)} />
              </span>
            );
          })}
        </span>
        <span className="kb-lens-fold-words">{playsPhrase(paging ? plays.length + paged.length + more : plays.length)} · {shown}{rest > 0 ? ` and ${rest} more` : ''}</span>
      </button>
      <ul id={id} className="kb-lens-rows" hidden={!unfolded}>
        {unfolded && (
          <>
            {up.length > 0 && (
              <li className="kb-lens-group">
                {showEnded && <h3 className="kb-lens-group-head kb-glass-display-face">Up now</h3>}
                <ul className="kb-lens-rows">{up.map(rowOf)}</ul>
              </li>
            )}
            {showEnded && (
              <li className="kb-lens-group">
                <h3 className="kb-lens-group-head kb-glass-display-face">Ended · {ended.length + paged.length + more}</h3>
                <ul ref={endedList} className="kb-lens-rows">{[...ended, ...paged].map((p) => <EndedRow key={p.id} {...row} nameOf={nameOf} card={card} play={p} ink={inkOfPlay(p)} caster={nameOf(p.caster)} face={faceOf(p.caster)} open={openRow === p.id} onToggle={() => { cue('btn.secondary'); setOpenRow((o) => (o === p.id ? null : p.id)); }} />)}</ul>
                {more > 0 && <OlderButton more={more} busy={older.busy} failed={older.failed} onPress={older.press} />}
              </li>
            )}
          </>
        )}
      </ul>
    </div>
  );
}

/**
 * A surface play's rows, below its Who: one for each live draw and wash, oldest first (`surface_acts`, 0317): who, when, what the card names of a draw (`CardUi.describeDraw`) and the share of the surface the
 * draw owns now, counted from the cells it owns; a wash says it washed. Under them one line for the draws no longer live, in the card's words (`CardUi.logDraw`). It is read when the tab opens and again each
 * time the page's live list for the play changes (a draw or a wash heard on the channel), so what shows is what the Acts say now. Who drew what is shown here and nowhere else (the design, section 8). A read that
 * fails shows nothing: the rows are the Lens's account of the layer, and the layer itself is on the post.
 */
function SurfaceRows({ play, live, then, near, nameOf, faceOf, card }: { readonly play: Id; readonly live: string; /** The wall as a rewind's picture holds it, listed in place of a read of the live one. */ readonly then?: SurfaceThen | undefined; /** Read that wall's strokes, where the page left them out. */ readonly near: () => void; readonly nameOf: (character: Id | null) => string; readonly faceOf: (character: Id | null) => string | null; readonly card: string }) {
  const { api, ui } = useKayfa();
  const [answered, setRead] = useState<SurfaceActs | null>(null);
  useEffect(() => {
    if (then !== undefined) { if (then.acts === null) near(); return undefined; }
    let current = true;
    void api.surfaceActs(play).then((r) => { if (current) setRead(r); }, () => { /* The rows are the Lens's own account; none is read, none is shown. */ });
    return () => { current = false; };
  }, [api, play, live, then, near]);
  const read = then ?? answered;
  if (read === null || read.acts === null || (read.acts.length === 0 && read.older === 0)) return null;
  const cardUi = ui.cards.find((c) => c.key === card);
  const words = surfaceWords(cardUi);
  return (
    <div className="kb-lens-section kb-lens-surface">
      {read.acts.length > 0 && (
        <ul className="kb-lens-draws" aria-label="Drawn and washed">
          {read.acts.map((a) => {
            const name = nameOf(a.character);
            const colors = a.kind === 'draw' ? cardUi?.describeDraw?.(a.payload)?.trim() : undefined;
            return (
              <li key={a.id} className="kb-lens-draw" data-kb-surface-act={a.kind}>
                <Avatar className="kb-lens-draw-avatar" src={faceOf(a.character)} name={name} />
                <p className="kb-lens-by">
                  <span className="kb-lens-who kb-glass-display">{name}</span> · <time dateTime={a.createdAt}>{when(a.createdAt)}</time>
                  {a.kind === 'draw' ? <>{colors ? ` · ${colors}` : ''} · {surfaceShare(a.share ?? 0, words.surface)}</> : ` · ${words.washVerb}`}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      {read.older > 0 && <p className="kb-lens-older">{olderWords(read.older, words)}</p>}
    </div>
  );
}

export interface LensProps {
  readonly open: LensOpen;
  /** What the marks are on, as the Lens is named for it: a post, or a character, a thread or a board. */
  readonly where?: string;
  /** When the post the marks are on was written, where it is a character's postbit: the plays listed are the ones its strip marks there (`markedPlays`). */
  readonly postAt?: string;
  readonly store: LensStore;
  /** The post the marks are on (the id its plays are kept under). */
  readonly post: Id;
  readonly plays: Plays;
  readonly tallies: Tallies;
  readonly mine: Mine;
  readonly compare: boolean;
  readonly to: string | null;
  readonly nameOf: (character: Id | null) => string;
  /** The author of the post the marks are on, for the words of a card that says whom it spares (a fall); absent for a character, a thread or a board. */
  readonly author?: Id | null | undefined;
  /** A character's picture URL, or null for none. */
  readonly faceOf: (character: Id | null) => string | null;
  /** The strip of marks the Lens opened from: where the mark of its kind (or the "+N" that hides it) is found again if the mark that opened it has left the page. */
  readonly strip?: () => HTMLElement | null;
  /** Spin a thread from a play: the Lens has closed. */
  readonly onSpin: (play: CardPlay, name: string, opener: HTMLElement) => void;
  /** Whether a play's row offers As it landed (true but where the moment is already shown: a play-spun ORIGIN box). */
  readonly moments?: boolean;
  /** Plays shown as they stood in a moment and not as the post has them (`RowProps.then`). */
  readonly then?: ReadonlySet<Id> | undefined;
  /** The post's visit: a tab ahead of the card kinds (Visit.tsx), "On a visit" or how it ended. */
  readonly visit?: {
    readonly visit: Visit; readonly thread: Id; readonly author: Id | null;
    readonly onSpinAct: ((act: Id, name: string, opener: HTMLElement) => void) | undefined; readonly onEnded: (end: VisitEnd) => void;
  } | undefined;
  /** The visit's Mod's pronouns, as the thread knows them (the character holding the office now); the engine's it/its where the thread has none. */
  readonly modPronouns?: PronounSet | undefined;
  /** A form the panel is open on (Forms.tsx): a post's report or an appeal. It is the panel's one view while it is open (a heading in the bar, no tabs), and the cards' and the visit's are not offered with it. */
  readonly form?: LensForm | undefined;
  /** Spin a thread from a form's answer (the Mod's verdict or ruling): the Lens has closed. Absent, the form offers none. */
  readonly onSpinAct?: ((act: Id, name: string, opener: HTMLElement) => void) | undefined;
  /** The post's Report to admins: a plain link at the very foot of the panel, under every tab, for a post whose current version is not hidden (a hidden one offers none). Absent for a character, a thread or a board. */
  readonly reportTo?: ReportTo | undefined;
}

/** A card's icon on its tab and on its entry in the kinds grid (spent-marks design, section 5): the mark in its own colors, a swatch where the art has no mark, nothing where there is no art. Decoration: the tab's name is its label. */
function TabIcon({ art }: { readonly art: CardUi['art'] | undefined }) {
  if (art === undefined) return null;
  if (art.mark) return <img className="kb-lens-tab-icon kb-glass-keyline" src={art.mark} alt="" draggable={false} />;
  return <span className="kb-lens-tab-icon kb-lens-tab-swatch" style={{ background: art.color }} aria-hidden="true" />;
}

/** What a tab draws of its kind, from what the mark of that kind draws (mark-face.tsx). */
interface TabFace {
  readonly name: string;
  /** The play count and the ending, the tab's description; none for the visit's tab. */
  readonly described: string | undefined;
  readonly count: number;
  readonly spent: boolean;
  readonly alignment: string | undefined;
  readonly down: boolean;
  readonly style: CSSProperties;
  readonly cloud: ReactNode;
  readonly icon: ReactNode;
}

/**
 * One tab of the Lens: a mark, larger (`kb-meta-tile`, as a mark is), never wearing `kb-mark`, which the strip and a mark's takeback find marks by. A tab that reads before it shows is busy while its read is out, and a rest or
 * focus on it starts the read early. `onPress` runs on every press, busy or not (it closes the kinds grid), and `onChoose` only on one that is not busy. Its name is visually hidden (the icon is the face), and the count and the ending are its description (Lens).
 */
const PreparedTab = forwardRef<HTMLButtonElement, {
  readonly id: string; readonly kind: string; readonly selected: boolean; readonly controls: string | undefined; readonly onChoose: () => void; readonly onPress: () => void; readonly describedBy: string | undefined; readonly face: TabFace;
  readonly read: { readonly data: unknown; readonly busy: boolean; readonly early: () => () => void } | null;
}>(function PreparedTab({ id, kind, selected, controls, onChoose, onPress, describedBy, face, read }, ref) {
  const rest = useRest(() => (read && read.data === null ? read.early() : undefined));
  const busy = read?.busy === true;
  const lit = waitsLit();
  const shown = useShown(lit && busy);
  return (
    <button
      ref={ref} type="button" role="tab" id={id} className="kb-lens-tab kb-meta-tile kb-glass-lit" aria-selected={selected} aria-controls={controls} aria-describedby={describedBy} aria-busy={busy ? 'true' : undefined}
      data-kb-card={kind} data-kb-alignment={face.alignment} data-kb-back={face.down ? 'down' : undefined} data-kb-spent={face.spent ? 'true' : undefined} style={face.style}
      tabIndex={selected ? 0 : -1} onClick={() => { onPress(); if (!busy) onChoose(); }} {...rest}
    >
      {face.cloud}
      <span className="kb-meta-tile-in" aria-hidden="true">
        {face.icon}
        {face.count > 1 && <span className={`kb-mark-count kb-lens-tab-count${face.down ? ' kb-glass-keyline' : ''}`}>×{face.count}</span>}
      </span>
      <span className="kb-lens-tab-name kb-visually-hidden">{face.name}</span>
      {busy && !lit && <Spinner />}
      {selected ? <span className="kb-glass-tab-bar" aria-hidden="true" /> : null}
      <WaitLine on={shown} />
    </button>
  );
});

/* A form's failed read, said with Try again under it. */
const FORM_FAILED = 'That didn’t load.';

export function Lens({ open, store, post, plays, tallies, mine, compare, to, nameOf, author = null, faceOf, strip, onSpin, where = 'post', postAt, moments = true, then, visit, modPronouns = ENGINE_DEFAULT_PRONOUNS, form, onSpinAct, reportTo }: LensProps) {
  const { api, instance, settings, ui } = useKayfa();
  const here = usePlays(plays, post);
  const narrow = useSheet();
  const onInk = useOnInk();
  const host = useLensHost();
  const now = useUntil(here.billed);
  /* Each tab's kind keeps its plays in play order while they are the same plays, so they are not sorted again on every draw of the Lens. */
  const orders = useRef(orderCache());
  const keeping = useMemo(() => keepingKeys(instance.cards), [instance.cards]);
  /* Each tab judges spent as its mark does, on this one clock (a tab arms no timer of its own): a moment shown over the post (As it landed) judges the kind as it stood. */
  const judged = useMomentThen(plays, post, then);
  const economy = useMemo(() => withCardEconomy(instance.settings, settings.cardEconomy), [instance.settings, settings.cardEconomy]);
  /* The list under a rewind with a picture also holds the picture's plays the page never billed, so a card that is on the post again has its row. */
  const { past, picture, rewound } = useStanding(plays, post);
  const nearThen = useNearWalls(plays, post, rewound?.rewind.play);
  const unbilled = past.size === 0 ? [] : here.plays.filter((p) => past.has(p.id) && !here.billed.some((b) => b.id === p.id));
  const listed = unbilled.length === 0 ? here.billed : [...here.billed, ...unbilled];
  const again = shownAgain(past, here.plays, now, keeping);
  const billed = markedPlays(shownPlays(asThen(listed, then), api.now()), now, keeping, postAt);
  const admin = useLensAdmin();
  const cardKinds = kindsOf(billed);
  /* A form is the panel's one view while it is open; a visit's tab is ahead of the cards'. */
  const onForm = form !== undefined && open.card === form.kind;
  /* A form's answer spins a thread from the post's host: the Lens closes first, as it does for a card's or a visit's Spin thread. */
  const spinAnswer = onSpinAct ? { onSpin: (act: Id, label: string) => { lensCue('close'); store.close(); onSpinAct(act, label, open.opener); } } : {};
  const kinds = useMemo(() => (onForm ? [form.kind] : visit ? [VISIT_KIND, ...cardKinds] : cardKinds), [onForm, form?.kind, visit, cardKinds.join('\u0000')]); // eslint-disable-line react-hooks/exhaustive-deps
  const card = kinds.includes(open.card) ? open.card : null;
  const onVisit = !onForm && card === VISIT_KIND && visit !== undefined;
  /*
   * A view that reads (Report, Appeal, the visit) shows once its read has landed (the glass-load design, section 4): the visit's tab,
   * or a form's body, with its meter in it, is busy meanwhile, and a press on the visit's tab among others moves to it when
   * the story is in. The panel is drawn from what was read.
   */
  const reportP = useReportRead();
  const appealP = useAppealRead(form?.kind === APPEAL_KIND ? form.infraction : '');
  const visitP = usePrepared<VisitStory>(() => readVisit(api, visit!.visit, visit!.thread, tallies, mine), () => visit?.visit.id ?? '');
  const formP = onForm ? (form.kind === REPORT_KIND ? reportP : appealP) : null;
  const formKey = onForm ? (form.kind === APPEAL_KIND ? form.infraction : form.post) : '';
  /* A form read is for the form it was asked for: a different form drops the kept answer and reads its own. */
  useEffect(() => { if (formP) { formP.cancel(); void formP.open(); } }, [formKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (onVisit && visitP.data === null) void visitP.open(); }, [onVisit]); // eslint-disable-line react-hooks/exhaustive-deps
  /* The story is the panel's once it has been drawn from: leaving the tab drops it, so the tab read again is not a story from before a try. */
  useEffect(() => { if (!onVisit && visitP.data !== null) visitP.cancel(); }, [onVisit]); // eslint-disable-line react-hooks/exhaustive-deps
  const readOf = (kind: string): { readonly data: unknown; readonly busy: boolean; readonly open: () => Promise<unknown>; readonly early: () => () => void } | null =>
    onForm ? (kind === form.kind ? formP : null) : kind === VISIT_KIND && visit ? visitP : null;
  /* The latest press on a tab: a read that lands after another tab was pressed does not take the reader back. */
  const pressed = useRef(0);
  /** Resolves true once the tab is the selected one (at once where nothing is read first), false where the press did not take. */
  const choose = (kind: string): Promise<boolean> => {
    const mine = ++pressed.current;
    const read = readOf(kind);
    if (read === null || read.data !== null) { store.select(kind); return Promise.resolve(true); }
    return read.open().then((landed) => {
      const took = landed !== null && !onForm && pressed.current === mine;
      if (took) store.select(kind);
      return took;
    });
  };
  /* The kind's plays are gone (a read of the page moved them): there is nothing to show. */
  useEffect(() => { if (card === null) store.close(); }, [card, store]);
  const view = useResolvedView(plays, post, open.card, nameOf, postAt, then);
  const ids = useId();
  const tabs = useRef(new Map<string, HTMLButtonElement>());
  /*
   * The anchor is live: the mark that opened the Lens can leave the page (a strip that narrows folds it into "+N", one that widens
   * unfolds "+N" into it), and Report can be hidden with its post's row when the reader folds it. So it is the opener while that is on the page
   * and shown, else the strip's mark for this kind, else its "+N", else its first mark.
   */
  const live = useRef({ open, strip });
  live.current = { open, strip };
  const anchor = useMemo(() => ({
    get current(): HTMLElement | null {
      const { open: o, strip: s } = live.current;
      if (o.opener.isConnected && o.opener.closest('[hidden]') === null) return o.opener;
      const root = s?.() ?? null;
      const marks = [...(root?.querySelectorAll<HTMLElement>('.kb-mark') ?? [])];
      return marks.find((m) => m.getAttribute('data-kb-card') === o.card) ?? marks.find((m) => m.classList.contains('kb-mark-more')) ?? marks[0] ?? null;
    },
  }), []);
  /* Whether Who is unfolded, per kind: undecided (absent) takes the tab's default below, which is recorded once the tab is first shown. */
  const [folds, setFolds] = useState<Readonly<Record<string, boolean>>>({});
  /* Esc and × are a deliberate close: focus goes back to the mark whatever held it (a press on the post moves it to the post). */
  const lensCue = useLensCue();
  const cue = useCue();
  const dismiss = () => {
    lensCue('close');
    store.close();
    queueMicrotask(() => { anchor.current?.focus(); });
  };
  const [placed, setPlaced] = useState<FloatPlace>(narrow ? 'sheet' : 'dock');
  /*
   * While a play's moment shows (As it landed), the sheet is held low and keeps the moment's content area above it, not the post's mark: the replay is what the reader
   * came to see, and the Lens still holds Back to now's press and its rows a scroll away. A moment goes with its Lens, so a shown one is this Lens's.
   */
  const replaying = useSyncExternalStore(store.subscribe, () => store.moment() !== null, () => false);
  const keep = () => {
    const post = anchor.current?.closest<HTMLElement>('article, .kb-origin') ?? null;
    const moment = replaying ? post?.querySelector<HTMLElement>('.kb-moment') ?? null : null;
    return moment?.closest<HTMLElement>('[data-kb-content-area]') ?? moment ?? post;
  };
  const body = useRef<HTMLDivElement>(null);
  /*
   * A card armed from the hand is for a post on the page, so a Lens that covers the page's room gives it back (#3158). Focus stays where the
   * hand left it, on the HUD's Hand button, which names the card. Held low for a moment it
   * waits, and goes as it would cover the room again. A form with words typed in it stays: they would go with it.
   */
  const armed = usePlay()?.armed ?? null;
  const armedWas = useRef(armed);
  useEffect(() => {
    if (armedWas.current === armed || placed === 'low') return;
    armedWas.current = armed;
    if (armed === null || placed !== 'over') return;
    if ([...(body.current?.querySelectorAll('textarea') ?? [])].some((t) => t.value.trim() !== '')) return;
    lensCue('close');
    store.close();
  }, [armed, placed, lensCue, store]);
  /* On open, focus moves to the open tab, or to a form's body. */
  useLayoutEffect(() => { (onForm ? body.current : tabs.current.get(open.card))?.focus({ preventScroll: true }); }, []);
  /* A form opened over the tab that was open (Appeal, from the visit's tab) takes the control that was pressed with it: focus goes to the form's body. */
  useLayoutEffect(() => { if (onForm) body.current?.focus({ preventScroll: true }); }, [onForm, open.card]);
  /* The strip of tabs is one row that scrolls, with the current tab kept in view, and a fade at the edge where more wait. */
  const tabRow = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState<TabFade>('none');
  /* The tabs do not all fit: the bar offers All, a grid of every kind. A form's one view draws no strip, so it never needs it. */
  const [overflows, setOverflows] = useState(false);
  const [grid, setGrid] = useState(false);
  const allButton = useRef<HTMLButtonElement>(null);
  const allOn = overflows && !onForm;
  const gridOn = grid && allOn;
  /* The Controls box stands where the card's tab has controls; when it goes while focus was in it, the browser drops focus to the page's body, so it goes to the panel instead. */
  const boxed = !onVisit && !onForm && !gridOn && view.controls.length > 0;
  const wasBoxed = useRef(false);
  /* The box says, as it unmounts and before its node leaves the page, whether focus was inside it; only then does focus move, so a box that goes while focus is elsewhere (on the page, on a tab, on All) leaves focus where it was. */
  const focusWasInBox = useRef(false);
  useLayoutEffect(() => {
    const was = wasBoxed.current;
    wasBoxed.current = boxed;
    if (was && !boxed && focusWasInBox.current) { focusWasInBox.current = false; body.current?.focus({ preventScroll: true }); }
  }, [boxed]);
  const stateSection = (
    <div className="kb-lens-section kb-lens-state">
      <p className="kb-lens-line">{view.state}</p>
      {view.ends && <p className="kb-lens-ends">{view.ends}</p>}
      {view.report && <p className="kb-lens-report">{view.report}</p>}
    </div>
  );
  const aboutLine = card === null ? null : lensAbout(ui.cards, card, here.plays, economy);
  /* All arriving on the bar narrows the row after the tab was centered, so the open tab is brought into view again when it does. */
  useLayoutEffect(() => { tabs.current.get(card ?? '')?.scrollIntoView?.({ block: 'nearest', inline: 'center' }); }, [card, allOn]);
  useEffect(() => {
    const el = tabRow.current;
    if (!el) return undefined;
    /* The row is read as it would stand with All gone: All, while it is drawn, has narrowed it, and holds itself on the bar if that is not given back (`showAll`). */
    const read = () => {
      setFade(fadeOf(el));
      const all = allButton.current;
      let freed = 0;
      if (all) {
        const bar = all.parentElement ? getComputedStyle(all.parentElement) : null;
        freed = all.offsetWidth + (parseFloat(getComputedStyle(all).marginLeft) || 0) + (parseFloat(bar?.columnGap ?? '') || 0);
      }
      setOverflows(showAll(el, freed));
    };
    read();
    el.addEventListener('scroll', read, { passive: true });
    const resized = typeof ResizeObserver === 'function' ? new ResizeObserver(read) : null;
    resized?.observe(el);
    return () => { el.removeEventListener('scroll', read); resized?.disconnect(); };
  }, [card, kinds.length]);
  /* The body scrolls inside the panel; its foot fades while more lies below it (the box's `data-kb-more`), and its top once it is scrolled off it (`data-kb-above`). */
  const [more, setMore] = useState(false);
  const [above, setAbove] = useState(false);
  const decidable = card !== null && !onVisit && !onForm && !gridOn && card !== VISIT_KIND;
  /* A card's tab, first shown in this Lens, opens Who while any play of its kind is up now and folds it when all have ended. It is recorded once, so a later arrival or end does not change it. */
  const firstUnfolded = decidable && billed.some((p) => p.card === card && isUpNow(p, now, then, keeping, again));
  const unfolded = card === null ? false : folds[card] ?? firstUnfolded;
  useLayoutEffect(() => {
    if (!decidable || folds[card] !== undefined) return;
    setFolds((f) => ({ ...f, [card]: firstUnfolded }));
  }, [card, decidable]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = body.current;
    if (!el) return undefined;
    const read = () => { setMore(moreBelow(el)); setAbove(scrolledPast(el)); };
    read();
    el.addEventListener('scroll', read, { passive: true });
    const resized = typeof ResizeObserver === 'function' ? new ResizeObserver(read) : null;
    resized?.observe(el);
    /* What the body holds changes while it is open (a live play adds a row, a section unfolds): each child is watched as it comes, and the fade is read again. */
    const watched = new Set<Element>();
    const watch = () => { for (const child of el.children) if (!watched.has(child)) { watched.add(child); resized?.observe(child); } };
    watch();
    const changed = typeof MutationObserver === 'function' ? new MutationObserver(() => { watch(); read(); }) : null;
    changed?.observe(el, { childList: true, subtree: true });
    return () => { el.removeEventListener('scroll', read); resized?.disconnect(); changed?.disconnect(); };
  }, [card, unfolded, narrow, grid]);
  /* A grid whose All button has left (the tabs fit again, a form opened) is closed with it. */
  useEffect(() => { if (grid && !allOn) setGrid(false); }, [grid, allOn]);
  if (card === null) return null;

  const rules = instance.cards.find((c) => c.key === card);
  const cardUi = ui.cards.find((c) => c.key === card);
  const name = onForm ? formName(form) : onVisit ? tabName(visitState(visit.visit)) : kindName(instance, card, here.plays);
  const ofKind = billed.filter((p) => p.card === card);
  const ink = onVisit || onForm ? 'var(--kb-visit-ink)' : inkOf(ui, ofKind[0]!, [...ofKind].sort(inPlayOrder), onInk) ?? cardUi?.art.color;
  /* A card whose rules stack lists its rows by layer, top first; any other in billing order. */
  const rowPlays = (rules?.stack ?? 1) > 1 ? [...ofKind].sort(inPlayOrder).reverse() : ofKind;
  /* A wall drawn from a rewind's picture lists the picture's tags, never today's. */
  const kept = rules?.surface === undefined || rowPlays[0] === undefined || !past.has(rowPlays[0].id) ? undefined : picture!.layers.find((l) => l.act.id === rowPlays[0]!.id)?.past;
  const wallThen = kept && 'acts' in kept ? kept : undefined;
  /*
   * Older plays: a kind pages by its card. Every back that sprang is one kind to the server (null), and its older plays are paged from the tab of the newest of them the post holds, as ended rows
   * that each name the card they became; another sprung back's tab pages nothing. The server's count is of the whole group, and `held` is how many of its plays the page billed.
   */
  const sprung = billed.filter((p) => p.card !== CARD_BACK && isBack(p.card));
  const newestSprung = sprung.reduce<CardPlay | null>((a, p) => (a === null || p.playedAt > a.playedAt || (p.playedAt === a.playedAt && p.id > a.id) ? p : a), null);
  const pageCard: string | null | undefined = isBack(card) ? (newestSprung !== null && card === newestSprung.card ? null : undefined) : card;
  const counted = pageCard === undefined ? undefined : here.counts.get(isBack(card) ? CARD_BACK : card);
  /* What the page billed is what it sent: the plays the store holds that no billing names were paged in, and are the Who's own while it shows them. */
  const heldIds = new Set(listed.map((p) => p.id));
  const count = counted === undefined ? undefined : { all: counted.all, held: here.plays.filter((p) => heldIds.has(p.id) && (isBack(card) ? p.card !== CARD_BACK && isBack(p.card) : p.card === card)).length };
  const tabId = (kind: string) => `${ids}-tab-${kind}`;
  const panelId = `${ids}-panel`;
  const allId = `${ids}-all`;
  const labelOf = (kind: string) => kind === VISIT_KIND && visit ? tabName(visitState(visit.visit)) : kindName(instance, kind, here.plays);
  /* Esc closes the grid and not the Lens (the float asks `onClose`), and the All button that opened it has focus again. */
  const closeGrid = () => { setGrid(false); allButton.current?.focus(); };
  /* A tab pressed in the row, by pointer or by the row's keys, opens that tab's panel: a grid open over the panel closes with the press, as a pick from it does, or it would hide the tab it opened (#2123). */
  const press = (kind: string) => {
    cue('btn.secondary');
    setGrid(false);
    void choose(kind);
  };
  const pick = (kind: string) => {
    cue('btn.secondary');
    setGrid(false);
    /* Once the select has landed: the tab is brought into view (it may be the one already open, which the tab-row effect would not move) and takes focus. */
    void choose(kind).then((took) => {
      /* A press that did not take (a read that failed, or a newer press) leaves the open tab open: focus goes back to it, never to the page. */
      if (!took) { (tabs.current.get(card) ?? allButton.current)?.focus(); return; }
      const el = tabs.current.get(kind);
      el?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
      el?.focus({ preventScroll: true });
    });
  };
  /* A discipline card's plays say what each did, in the engine's words: a play an admin ended, one that did not take and one a trap caught are said as any is (the view's notes win). */
  const effect = rules?.discipline;
  /* A duel card's say who is matched, until when and what losing costs (`duelNote`), from whichever of the two the Lens opened; nothing once the window has closed. */
  const duel = rules?.duel;
  const said = effect === undefined && duel === undefined ? null : Object.fromEntries(ofKind.filter((p) => !p.caught && !p.reversed && !p.opened && !p.cut && !p.untaken).flatMap((p): [Id, string][] => {
    const names = { target: p.targetName ?? (p.on ? nameOf(p.on) : 'this character'), caster: nameOf(p.caster) };
    const note = effect !== undefined ? disciplineNote(effect, p, { ...names, author: author === null ? 'the author' : nameOf(author) }, now) : duelNote(duel!, p, names, now);
    return note === null ? [] : [[p.id, note]];
  }));
  const shownView = said === null || Object.keys(said).length === 0 ? view : { ...view, notes: { ...said, ...view.notes } };
  /* A fall waiting on the post, for the visit's panel: its caster is who a filing lands on. */
  const fall = billed.find((p) => instance.cards.find((c) => c.key === p.card)?.discipline?.kind === 'fall' && !p.caught && !p.reversed && !p.opened && !p.cut && !p.gone && !p.untaken && !p.spent && p.caster !== null) ?? null;

  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = kinds.indexOf(card);
    const to_ = e.key === 'ArrowRight' ? (at + 1) % kinds.length : e.key === 'ArrowLeft' ? (at - 1 + kinds.length) % kinds.length : e.key === 'Home' ? 0 : e.key === 'End' ? kinds.length - 1 : -1;
    if (to_ < 0) return;
    e.preventDefault();
    const next = kinds[to_]!;
    press(next);
    tabs.current.get(next)?.focus();
  };

  /*
   * The Lens is drawn at the end of the body, so Tab would carry a reader out of the page from its last control, and Shift+Tab into
   * the page's last element from its first. Past its last control Tab goes to the element after the mark that opened it; before
   * its first, Shift+Tab goes back to the mark. The Lens stays open either way. (Keys typed in a picker opened from a row arrive
   * here too, through React's tree, and are the picker's.)
   */
  const leave = (e: KeyboardEvent<HTMLDivElement>) => {
    const box = e.currentTarget;
    if (e.key !== 'Tab' || e.defaultPrevented || !(e.target instanceof Node) || !box.contains(e.target)) return;
    const stops = tabbables(box);
    const mark = anchor.current;
    if (stops.length === 0 || !mark) return;
    const at = document.activeElement;
    if (e.shiftKey && at === stops[0]) {
      e.preventDefault();
      mark.focus();
    } else if (!e.shiftKey && at === stops[stops.length - 1]) {
      /* A control the page hides (a collapsed section) cannot take focus, so the first one after the mark that can be seen is the one. */
      const next = tabbables(document.body).find((el) => !box.contains(el) && !mark.contains(el) && (mark.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 && shown(el));
      if (next) {
        next.focus();
        if (document.activeElement === next) e.preventDefault();
      }
    }
  };

  const describeId = (kind: string) => `${ids}-desc-${kind}`;
  /*
   * A tab is its kind's mark: the icon, the count and the spent look come from mark-face.tsx and kindSpent, as the mark's do. The count is the mark's before a live rewind takes off the plays it hides (the Lens lists them).
   * A live back's tab is the same for every back and every reader, its setter too: it names no card, ink or alignment. The visit's tab draws the stopwatch with the face its mark has, in the visit's ink, and has no count
   * or description.
   */
  const tabFace = (kind: string): TabFace => {
    if (kind === VISIT_KIND && visit) {
      return { name: tabName(visitState(visit.visit)), described: undefined, count: 0, spent: false, alignment: undefined, down: false, style: { '--kb-mark-ink': 'var(--kb-visit-ink)' } as CSSProperties, cloud: null, icon: <Stopwatch icon={markIcon(visitState(visit.visit))} /> };
    }
    const ofTab = billed.filter((p) => p.card === kind);
    const face: Face = kindFace(instance, ui, kind, ofTab);
    const spent = kindSpent(ofTab, now, keeping, judged);
    const { n } = kindCount(isBack(kind) ? undefined : here.counts.get(kind), ofTab);
    const ink = inkOfKind(orders.current, kind, ui, ofTab, onInk, face.art);
    return {
      name: kindName(instance, kind, here.plays), described: `${playsPhrase(n)}${spent ? (n === 1 ? ', ended' : ', all ended') : ''}`, count: n, spent, alignment: face.rules?.alignment, down: face.down,
      style: faceStyle(face.art, ink, spent), cloud: <FaceCloud face={face} />, icon: <FaceIcon face={face} />,
    };
  };
  /* A tab's icon in the kinds grid is its card's art; the visit's and a face-down back show none, and a form (report, appeal) draws no tabs. */
  const tabArtOf = (kind: string) => { const key = tabCard(kind, here.plays); return key === undefined || kind === VISIT_KIND ? undefined : ui.cards.find((c) => c.key === key)?.art; };

  const faces = new Map(onForm ? [] : kinds.map((kind) => [kind, tabFace(kind)] as const));

  return (
    <Float
      label={onForm ? (form.kind === REPORT_KIND ? `Report this ${where}` : `Appeal on this ${where}`) : visit ? (cardKinds.length === 0 ? `Visit to this ${where}` : `Visit and cards on this ${where}`) : `Cards on this ${where}`} surface="effect" anchor={anchor} keep={keep} sheet={narrow} low={replaying} host={host}
      returnFocusTo={() => anchor.current} onClose={gridOn ? closeGrid : dismiss} onPlace={setPlaced} onKeyDown={leave} className="kb-lens"
      style={ink ? ({ '--kb-lens-ink': ink } as CSSProperties) : undefined}
      data={{ 'kb-lens': placed, 'kb-card': card, 'kb-alignment': rules?.alignment, 'kb-tinted': ink ? 'true' : undefined, 'kb-more': more ? 'true' : 'false', 'kb-above': above ? 'true' : 'false' }}
    >
      <DialogBar close={<CloseCross onClick={dismiss} />}>
        {onForm ? <>
          <h2 id={tabId(form.kind)} className="kb-lens-form-title kb-glass-display">{formName(form)}</h2>
        </> : <>
        <div className="kb-lens-tabstrip" data-kb-fade={fade}>
        <div ref={tabRow} className="kb-lens-tabs" role="tablist" aria-label={visit ? 'Visit and card kinds' : 'Card kinds'} onKeyDown={move}>
          {kinds.map((kind) => {
            const selected = kind === card;
            const face = faces.get(kind)!;
            return (
              <PreparedTab
                key={kind} ref={(el) => { if (el) tabs.current.set(kind, el); else tabs.current.delete(kind); }}
                id={tabId(kind)} kind={kind} selected={selected} controls={selected ? panelId : undefined} read={readOf(kind)} onChoose={() => { press(kind); }} onPress={() => { setGrid(false); }}
                describedBy={face.described === undefined ? undefined : describeId(kind)} face={face}
              />
            );
          })}
        </div>
        {/* The tabs' descriptions stand beside the tablist, which holds only tabs. */}
        {kinds.map((kind) => { const d = faces.get(kind)!.described; return d === undefined ? null : <span key={kind} id={describeId(kind)} hidden>{d}</span>; })}
        </div>
        {allOn && (
          <button ref={allButton} type="button" id={allId} className="kb-lens-all kb-glass-skew kb-glass-lit" aria-expanded={gridOn} aria-controls={panelId} onClick={() => { cue('btn.secondary'); if (gridOn) closeGrid(); else setGrid(true); }}>
            <span className="kb-glass-upright">All {kinds.length}</span>
          </button>
        )}
        </>}
      </DialogBar>
      {/* Before the body: the body is the dialog's last child, which the frame's own checks lay their probes in. */}
      <div className="kb-lens-fade" aria-hidden="true" />
      <div ref={body} className="kb-lens-body" {...{ [FRAME_SCROLLS]: '' }} tabIndex={-1} {...(onForm ? { role: 'region', ...waitAttrs(formP?.busy === true) } : { role: 'tabpanel' })} id={panelId} aria-labelledby={gridOn ? allId : tabId(card)}>
        {/* The fade at the body's top: it sticks to the scroll edge under the bar, and shows once the body is scrolled off its top. */}
        <div className="kb-lens-fade-top" aria-hidden="true" />
        {!gridOn && !onForm && <h2 className="kb-lens-title kb-glass-display">{name}</h2>}
        {!gridOn && !onVisit && !onForm && aboutLine !== null && <p className="kb-lens-about">{aboutLine}</p>}
        {/* The grid is the whole body while it shows: the Report foot link goes with the tab's sections, and is back with them. */}
        {gridOn ? <KindsGrid kinds={kinds} labelOf={labelOf} artOf={tabArtOf} billed={billed} counts={here.counts} now={now} keeping={keeping} onChoose={pick} /> : <>
        {/* refusal-line: the screen's own sentence, never server text */}
        {!onForm && visitP.data === null && visitP.failed && <p role="alert" className="kb-lens-line">{PREPARED_FAILED}</p>}
        {onForm && (
          <Reading what={form.kind === REPORT_KIND ? 'the report form' : 'the appeal'} busy={formP!.busy && formP!.data === null} failed={formP!.data === null && formP!.failed ? FORM_FAILED : null} onRetry={() => void formP!.open()} lines={16}>
            {form.kind === REPORT_KIND && reportP.data && <ReportForm post={form.post} seq={form.seq} ready={reportP.data} {...spinAnswer} />}
            {form.kind === APPEAL_KIND && appealP.data && <AppealForm infraction={form.infraction} visit={form.visit} nameOf={nameOf} modPronouns={modPronouns} facts={appealP.data} {...spinAnswer} />}
          </Reading>
        )}
        {onVisit && visitP.data && (
          <VisitPanel first={visitP.data}
            visit={visit.visit} thread={visit.thread} author={visit.author} nameOf={nameOf} modPronouns={modPronouns} tallies={tallies} mine={mine} onEnded={visit.onEnded} fall={fall === null ? null : { id: fall.id, caster: fall.caster! }} onFallSpent={(id) => { plays.setSpent([id]); }}
            onSpin={(act, label) => { lensCue('close'); store.close(); visit.onSpinAct?.(act, label, open.opener); }}
          />
        )}
        {boxed
          ? <ControlsBox inBox={focusWasInBox}>{stateSection}<div className="kb-lens-section kb-lens-act"><Kit card={name} controls={view.controls} ink={ink} /></div></ControlsBox>
          : !onVisit && !onForm && stateSection}
        {!onVisit && !onForm && <Who
          key={card} plays={rowPlays} post={post} stored={here.plays} held={heldIds} count={count} pageCard={pageCard} inkOfPlay={(p) => inkOf(ui, p, [...ofKind].sort(inPlayOrder), onInk)} unfolded={unfolded} onToggle={() => { cue('btn.secondary'); setFolds((f) => ({ ...f, [card]: !(f[card] ?? firstUnfolded) })); }} nameOf={nameOf} faceOf={faceOf} card={name} view={shownView} tallies={tallies} mine={mine} compare={compare} to={to} moments={moments} then={then} again={again} store={plays} admin={admin} now={now}
          onSpin={(play, spinName) => { lensCue('close'); store.close(); onSpin(play, spinName, open.opener); }}
        />}
        {reportTo && <p className="kb-report-foot"><ReportLink post={reportTo.post} version={reportTo.version} kicker={reportTo.kicker} className="kb-report-link" /></p>}
        {!onVisit && !onForm && rules?.surface !== undefined && rowPlays[0] !== undefined && (
          <SurfaceRows play={rowPlays[0].id} live={here.surfaces[rowPlays[0].id]?.live.join(',') ?? ''} then={wallThen} near={nearThen} nameOf={nameOf} faceOf={faceOf} card={card} />
        )}
        </>}
      </div>
    </Float>
  );
}
