/**
 * What a post shows when a card's code cannot be drawn (issue #2772): its file is gone, since a release took it away while the tab was open, or the connection dropped. Nothing but that card's part of the post is
 * lost, and the page never reloads by itself.
 *
 * - An effect that covers the post's words (`hidesWords`) leaves the post covered: the words are never shown bare, which would be a way around an obstacle card. The cover fills the content area border to border and
 *   goes through the engine's cover contract (`Obscured`, obscure.ts) at every point, so the words under it are out of reach of a press, Tab, a screen reader, a selection, a copy and a quote. Its Reload is the way out.
 * - An effect that covers none of them is not drawn, and the post is as it is without the card: a card that draws the reactions gives the row its tiles back (undrawn.ts), and no cue asks for a gesture on it.
 * - A card's `Compose` (it is played on the post itself) leaves the post as it was, with a line that says the card cannot be played yet.
 * - A card's `Cover` (`CardUi.coversRow`) leaves the row under the engine's plain cover (thread/cover.tsx), with the same message and Reload.
 */
import { Component, createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { BoardButton } from '../button/BoardButton.tsx';
import { codeFileFailed, reloadPage } from '../release.ts';
import { areaOfRow, bodyOf, rowOf, unturned, wordsBoxOf } from './body.ts';
import { useHideCue } from './Cue.tsx';
import { useBand } from './effect-bands.ts';
import { UNLOADED_SLOT, type Covers } from './obscure.ts';
import type { CardPlay, CardUi, CardView, CoverProps, EffectProps, Obscured } from './types.ts';
import './unloaded.css';

/** Whether what a guard draws its `instead` for is code that arrived and then threw, and not code that did not load: the words say which, since a reload may not mend it. */
const BrokeCtx = createContext(false);

/** Draws `instead` once anything inside has thrown while it was drawn, which is how React tells of a lazy component whose load failed. Any other error is held to the one card the same way. React still reports the error. */
export class LoadGuard extends Component<{ readonly instead: ReactNode; readonly children: ReactNode }, { readonly failed: 'not loaded' | 'broke' | null }> {
  override state: { readonly failed: 'not loaded' | 'broke' | null } = { failed: null };
  static getDerivedStateFromError(error: unknown): { failed: 'not loaded' | 'broke' } { return { failed: codeFileFailed(error) ? 'not loaded' : 'broke' }; }
  override render(): ReactNode { return this.state.failed === null ? this.props.children : <BrokeCtx.Provider value={this.state.failed === 'broke'}>{this.props.instead}</BrokeCtx.Provider>; }
}

/**
 * Whether a card's `Effect` hides some of the post's words. A card that takes the post over, fills its row or redraws its words says so by that; one that covers words inside the post says `coversWords`. A card that
 * covers the row has a `Cover` for it, and one that folds the row has the engine's bar: their effects only draw the words.
 */
export const hidesWords = (card: Pick<CardUi, 'coversWords' | 'fillsRow' | 'takeover' | 'redraws'> | undefined): boolean =>
  card !== undefined && (card.coversWords === true || card.fillsRow === true || card.takeover === true || card.redraws === true);

/** The way out: the page again, at the address it is at. A reply being written is kept on the device, and work only the page holds is asked about by the browser, as with any reload. */
const Reload = () => <BoardButton size="small" glyph="refresh" onClick={() => reloadPage(window)}>Reload</BoardButton>;

/** The message and its way out. It is the glass speaking, so it is plain and true. Of code that did not load it does not know which it was: a file that is gone or a line that dropped. */
function Message() {
  const broke = useContext(BrokeCtx);
  return (
    <div className="kb-unloaded-message">
      <p>{broke ? 'A card on this post stopped working. Reloading the page may fix it.' : "A card on this post didn't load. Reload the page to see the post."}</p>
      <Reload />
    </div>
  );
}

/** In place of a card's `Compose` that cannot be drawn: the post as it was, and under it that the card cannot be played until the page is loaded again. Nothing was played yet, so nothing is covered. It takes focus as the card's own drawing would: the player pressed the post to be here. */
export function ComposeUnloaded({ cancel, children }: { readonly cancel: () => void; readonly children: ReactNode }) {
  const broke = useContext(BrokeCtx);
  const says = useId();
  const at = useRef<HTMLDivElement>(null);
  useEffect(() => { at.current?.focus(); }, []);
  return (
    <>
      {children}
      <div ref={at} className="kb-unloaded-compose" role="group" aria-labelledby={says} tabIndex={-1}>
        <p id={says} className="kb-notice">{broke ? 'This card stopped working. Reloading the page may fix it.' : "This card didn't load. Reload the page to play it."}</p>
        <Reload /> <BoardButton size="small" glyph="cancel" press="quiet" onClick={cancel}>Cancel</BoardButton>
      </div>
    </>
  );
}

const VIEW: CardView = { progress: null, state: "Didn't load", ends: 'Reload the page to see the post.', yours: false, controls: [], notes: {} };
const BROKE_VIEW: CardView = { ...VIEW, state: 'Stopped working', ends: 'Reloading the page may fix it.' };

/* The covers this file has said, so that two cards that did not load on one post say it once. */
const said = new WeakSet<Obscured>();

/** What of an area is under the cover and is no part of the words box, which the cover contract judges: all but the bands and what is lifted over a cover. */
const buried = (area: HTMLElement): readonly Element[] =>
  [...area.children].filter((el) => !el.hasAttribute('data-kb-band') && !el.matches('[data-kb-over-ink], [data-kb-words-box]') && el.querySelector('[data-kb-over-ink], [data-kb-words-box]') === null);

/** Keeps the area's other children (a signature, "Last edited") `inert` while they are under the cover, one that comes later too. */
function bury(area: HTMLElement): () => void {
  const marked = new Set<Element>();
  const mark = () => { for (const el of buried(area)) if (!el.hasAttribute('inert')) { el.setAttribute('inert', ''); marked.add(el); } };
  mark();
  const watch = new MutationObserver(mark);
  watch.observe(area, { childList: true });
  return () => { watch.disconnect(); for (const el of marked) el.removeAttribute('inert'); };
}

/** Keeps `el` over the words box of `area`, given room there for the message, so the message stands clear of what is lifted over the cover (the reactions, a spun thread's ORIGIN box). */
function overWords(area: HTMLElement, el: HTMLElement): () => void {
  let words: HTMLElement | null = null;
  /* The row may be mid-turn as a fold opens, and the turn's end changes no size (`unturned`). */
  const place = () => {
    if (!words) return;
    const box = words;
    const [a, w] = unturned(area, () => [area.getBoundingClientRect(), box.getBoundingClientRect()]);
    el.style.top = `${w.top - a.top - area.clientTop}px`;
    el.style.height = `${w.height}px`;
  };
  const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
  /* A card inside that lands late can draw the words box anew. */
  const seat = () => {
    const now = wordsBoxOf(area);
    if (now === words) return;
    if (words) { words.removeAttribute('data-kb-unloaded'); watch?.unobserve(words); }
    words = now;
    if (words) { words.setAttribute('data-kb-unloaded', ''); watch?.observe(words); }
    place();
  };
  seat();
  watch?.observe(area);
  const drawn = new MutationObserver(seat);
  drawn.observe(area, { childList: true, subtree: true });
  return () => { drawn.disconnect(); watch?.disconnect(); words?.removeAttribute('data-kb-unloaded'); };
}

/** The cover over a post's content area, for an effect that hides words. `children` are the post's words as they stand without the card, or nothing where the effect is drawn in the row's layer (`CardUi.fillsRow`). */
function PostCover({ play, card, covers, slot: of, show, children }: Pick<EffectProps, 'show'> & { readonly play: CardPlay; readonly card: string; readonly covers: Covers; /** The key the card's own covers go under. */ readonly slot: string; readonly children?: ReactNode }) {
  const cover = useMemo<Obscured>(() => { const c: Obscured = { at: () => true, version: 0 }; said.add(c); return c; }, []);
  /* Said as the card's drawing leaves the page, and under a key of its own (`UNLOADED_SLOT`): a card that worked and then broke takes its own cover back after this, and the words are never bare between the two. */
  useLayoutEffect(() => { const key = `${UNLOADED_SLOT}${of}`; covers.set(key, cover); return () => covers.set(key, null); }, [covers, of, cover]);
  const broke = useContext(BrokeCtx);
  useEffect(() => { show(broke ? BROKE_VIEW : VIEW); }, [show, broke]);
  /* The card's cue asks for a gesture there is nothing to make on. */
  const hideCue = useHideCue();
  useEffect(() => hideCue(card), [hideCue, card]);
  const speaks = useSyncExternalStore(covers.subscribe, () => covers.all().find((c) => said.has(c)) === cover);
  /* The area the words are in: this element's own, or, from a layer over the row, the row's. */
  const at = useRef<HTMLElement | null>(null);
  const seat = useCallback((el: HTMLElement | null) => { const row = el && rowOf(el); at.current = (row && areaOfRow(row)) ?? el; }, []);
  const slot = useBand(at, 'surface', { play: play.id, at: play.playedAt, piece: 'unloaded' });
  const [box, setBox] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const area = at.current && bodyOf(at.current);
    if (!box || !area) return undefined;
    const back = [bury(area), overWords(area, box)];
    return () => { for (const undo of back) undo(); };
  }, [box]);
  return (
    <div ref={seat} className="kb-unloaded-post">
      {children}
      {slot && speaks && createPortal(<div className="kb-unloaded"><div ref={setBox} className="kb-unloaded-words"><Message /></div></div>, slot)}
    </div>
  );
}

/** What an effect wraps, in place of one that is not drawn and covers nothing. `undrawn` names the card as not drawn while this stands. */
function Bare({ card, undrawn, children }: { readonly card: string; readonly undrawn: () => () => void; readonly children: ReactNode }) {
  const hideCue = useHideCue();
  useLayoutEffect(() => undrawn(), [undrawn]);
  useEffect(() => hideCue(card), [hideCue, card]);
  return children;
}

/** Beside a card's `Effect` inside its guard: the card's cover is cleared once the effect is gone, with its post or by breaking, so a cover never outlives the effect that drew it. */
function Uncovers({ obscure }: Pick<EffectProps, 'obscure'>) {
  useEffect(() => () => obscure(null), [obscure]);
  return null;
}

/** Around a card's `Effect` on a post, in a moment and on a History version: what the post draws if the effect cannot be. `words` is what the effect wraps. */
export function EffectGuard({ ui, plays, released, reach, words, undrawn, obscure, children, ...say }: Pick<EffectProps, 'plays' | 'released' | 'reach' | 'obscure' | 'show'> & {
  /** The card whose effect this is. */
  readonly ui: CardUi | undefined; readonly covers: Covers; /** The key the card's `obscure` says its covers under. */ readonly slot: string; readonly words: ReactNode; readonly children: ReactNode;
  /** Names the card as not drawn on its post, and answers what takes that back: for a live effect on the post's own reach alone. */
  readonly undrawn?: (() => () => void) | undefined;
}) {
  /* A play beyond the post covers none of its words, and a reader released from every play has nothing left to go around. A play an admin ended, a trap caught or another card cut is not among `plays`; a post play's own `ends` is the effect's to read. */
  const play = reach === 'post' && hidesWords(ui) ? plays.find((p) => !released.has(p.id)) : undefined;
  const bare = ui && undrawn ? <Bare card={ui.key} undrawn={undrawn}>{words}</Bare> : words;
  return <LoadGuard instead={ui && play ? <PostCover {...say} card={ui.key} play={play}>{words}</PostCover> : bare}><Uncovers obscure={obscure} />{children}</LoadGuard>;
}

/** In place of a card's `Cover` that cannot be drawn: the engine's plain cover over the row, with the message. A reader released from the play is let through, as the card's own cover would. */
export function RowUnloaded({ plays, cover, released }: Pick<CoverProps, 'plays' | 'cover' | 'released'>) {
  const free = plays[0] !== undefined && released?.has(plays[0].id) === true;
  const { open } = cover;
  useEffect(() => { if (free) open(); }, [free, open]);
  return <div className="kb-row-cover-wait kb-unloaded">{!free && <Message />}</div>;
}
