/**
 * The engine's judging of a post's words against its covers, as drawn: `useJudgedWords`, for the words box (Effects.tsx) and for a card that redraws the post's words itself (Console Slog's terminal; issue #1951), so both
 * follow one judgment ("An obstacle blocks only what it sits on"; docs/plans/2026-11-29-obstacles-block-what-they-cover-design.md, and the owner's answers on #1936 and #1949): `covered` by `at` for a selection and a quote,
 * `unread` by `reading` for Tab and a screen reader, a press noted with its stamp while it is down, a selection's start judged again, and the pieces a selection lies on held.
 *
 * What a redrawer draws with the result is what the renderer draws: each piece in a span carrying its offset (`JudgeOptions.attr`), with `coverAttrs` (cover.tsx) at its offset, and cut at every one of `cuts`.
 */
import { flushSync } from 'react-dom';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CoveredRange } from '../bbcode/cover.tsx';
import { liftedOver, unturned } from './body.ts';
import { PICTURE, coverPictures, heldStretch, judgeWords, keepHeld, reachable, reselect, selectionTouches } from './judge.ts';
import { markOf } from './marks.ts';
import type { Covers } from './obscure.ts';
import type { Obscured } from './types.ts';

/** How `useJudgedWords` reads a box of words other than the post's own words box. Every field's default is the words box's. */
export interface JudgeOptions {
  /** The attribute each piece carries its offset in (`judgeWords`, `heldStretch`): `data-kb-at`, the renderer's. */
  readonly attr?: string;
  /** Where a press is noted as this post's own, and a cancelled press's selectstart is its press's: the box itself. A redrawer's words sit inside the post's words box, and a press anywhere there may start a selection over them. */
  readonly pressIn?: HTMLElement | null;
  /**
   * Whether this judging also keeps Tab and focus (`reachable`, and a link's selection side, `reselect`): true. A redrawer inside the words box leaves them to the words box's own judging, which reaches every link and
   * button inside it, its own among them, so each is written by one judging.
   */
  readonly tabs?: boolean;
  /**
   * A key for the words' layout as the redrawer draws it, which the hook judges again on whenever it changes, once the redraw is drawn: none. A redrawer that wraps its own lines (Console Slog's terminal) moves words with
   * no change of text and, at times, of size, which neither of the hook's observers hears (issue #2005). The words box needs none: the renderer's wrapping is the browser's, which a resize reports.
   */
  readonly layout?: unknown;
}

/**
 * What judging a post's words found, as drawn: whether a cover is registered at all, the stretches covered for a press and a selection (`Obscured.at`), those covered for Tab and a screen reader (`reading ?? at`; the same array while no
 * cover's `reading` is a judgment of its own: `splits`), and the edges of a stretch held for a selection (`cuts`, cover.tsx; empty while nothing is held).
 */
export interface Judged { readonly on: boolean; readonly covered: readonly CoveredRange[]; readonly unread: readonly CoveredRange[]; readonly cuts: readonly number[] }

const NO_RANGES: readonly CoveredRange[] = [];
const NO_CUTS: readonly number[] = [];

/** The two lists and the held edges, as drawn or about to be. */
interface Drawn { readonly covered: readonly CoveredRange[]; readonly unread: readonly CoveredRange[]; readonly cuts: readonly number[] }
const NOTHING_DRAWN: Drawn = { covered: NO_RANGES, unread: NO_RANGES, cuts: NO_CUTS };

/**
 * Which judge a selection asks a cover: its `at`, or its `reading` where that is only a faster `at` (`Obscured.readingIsFasterAt`, Whoops!'s: the same answer but at a rare point, at a fraction of the cost). Tab and a screen reader ask
 * `reading ?? at`; a cover for which the two differ (Hot Box's, whose `reading` is a judgment of its own) splits the post it is on (`splits`), which is then judged twice.
 */
const selectionJudge = (c: Obscured): NonNullable<Obscured['reading']> => (c.readingIsFasterAt && c.reading ? c.reading : c.at);
const splits = (c: Obscured): boolean => selectionJudge(c) !== (c.reading ?? c.at);
const selectionAt = (c: Obscured, x: number, y: number): boolean => selectionJudge(c).call(c, x, y);
const sameRanges = (a: readonly CoveredRange[], b: readonly CoveredRange[]): boolean => a === b || (a.length === b.length && a.every((r, i) => r[0] === b[i]![0] && r[1] === b[i]![1]));
const sameCuts = (a: readonly number[], b: readonly number[]): boolean => a === b || (a.length === b.length && a.every((c, i) => c === b[i]));

/** `found` as one of `kept` where it is the same ranges, so a list that did not change keeps its identity, which is what says nothing is owed. */
const reuse = (found: readonly CoveredRange[], ...kept: readonly (readonly CoveredRange[])[]): readonly CoveredRange[] => kept.find((k) => sameRanges(k, found)) ?? found;

/**
 * How many judgments the observers may make in `WINDOW_MS` before the rest wait for the window to pass. The judging cannot feed itself (the covered spans add no padding or border and change no text, and a
 * judgment that finds the same ranges sets nothing), so this is a floor under the argument, not a part of it: whatever a browser does, a post's words are never measured faster than this.
 */
const WINDOW_MS = 100;
const WINDOW_MOST = 4;

/**
 * The covered words of a post, judged (judge.ts) against the covers its cards have said (obscure.ts), for the BBCode renderer inside `box` (cover.tsx), and Tab and focus kept in step ("An obstacle blocks only what it sits on"). The same for words a card redraws in place of the post's (Console Slog's terminal, issue #1951), with `JudgeOptions`.
 *
 * Two judgments are made where a cover's `reading` is a judgment of its own (Hot Box's: the post is split, `splits`): `unread`, by `reading ?? at`, is what Tab and a screen reader follow (`aria-hidden`, `reachable`), and `covered`, by `at`, is what a
 * selection follows (`user-select: none`); a cover beside it whose `reading` is only a faster `at` (`Obscured.readingIsFasterAt`, Whoops!'s) is asked its `reading` for both, which is the same answer at a fraction of the cost.
 * Where no cover's `reading` is a judgment of its own they are one judgment, by `reading ?? at`, made once and given as one array. A link's words, which the renderer does not tag, are judged the same two ways by `reachable` on a split post (unread by `reading ?? at`, selectable as `covered` is), and once otherwise.
 *
 * It judges when the covers' version changes (a card says a new cover, or none), when `box` changes size (ResizeObserver), when the words are drawn again (MutationObserver, which only listens for a change of the box's *text*:
 * the renderer cutting its own spans changes none, so its own redrawing never wakes it) when a picture in the words loads or fails to (a capture listener: a secret emoji's picture is judged covered until it has a box), and when a spoiler in them opens or shuts. Each judging hides the covered posted pictures from a screen reader too (`coverPictures`). Never on a pointer move, and only the post whose covers changed: each post has its own store and its own observers, none while it holds no cover.
 * Every primary press is noted on a post with a cover on (not one with Shift, one on something lifted over the words, or another button's; a post that is not split pays nothing more), and while it is down every judgment of the selection side is made with its stamp, as the press leaves the cover: on a post
 * split from the start and on one that becomes split under it (Hot Box's first touch opening a clearing), whatever judges it (a version, a picture, a resize), and its `selectstart` is its own.
 * Two other times, only while the post is split, judge `covered` (and the selection side of a link's words) again, and draw it at once (`flushSync`, inside the listener):
 * - A press (`pointerdown`, not one with Shift, which extends a selection), with the press's `timeStamp`, so a selection the press starts is judged against the cover as it stood just before the press, as the press gate judges the press
 *   (press-gate.ts). It is drawn before the press's `mousedown` starts the selection.
 * - A selection starting anywhere in the document (`selectstart`), by `selectionAt` with no press's stamp (`at`, or the `reading` of a cover whose `reading` is only a faster `at`), or with a cancelled press's kept stamp; see that listener for the starts it leaves alone and the caret it holds.
 *
 * Only the words a selection lies on wait (issue #1949): drawing the ranges again replaces the text nodes of the pieces it re-cuts (design 2026-11-29, section 2.3), and a selection whose node is replaced is lost. So on a split post each
 * judgment is kept as the latest (`latest`), and what is drawn is the latest everywhere but the stretch of pieces the document's selection lies on in `box` (`heldStretch`): a selection that is not collapsed, or a caret while the press
 * the re-judge ran for is down or a keyboard start extends from it. Inside that stretch the pieces keep their edges, words and marks, so React keeps their text nodes; a link the selection lies on keeps its selection side. Tab and focus
 * never wait. The cost, stated plainly: while a selection lies on some words, a change a card makes to those words (a line Hot Box's sweep newly clears, say) is not read out of or into a screen reader's view, nor in or out of a selection,
 * until the selection moves off them or is let go; a select-all lies on the whole post, so it holds the whole post. The listeners on `selectstart` and on the selection's changes (`settle`) say how each case is drawn.
 * A post that was never split holds nothing and draws each judgment at once. When the covers stop being split, the stretch the selection lies on keeps waiting until the selection leaves it, and then the post settles to its one judgment
 * (`lingering`; the owner's answer on #1949); when the last cover goes nothing stays held, so a cover that goes is never left drawn.
 *
 * A judgment sets the ranges only when they differ, which is what ends the render it causes. Then, once the renderer has drawn them (a layout effect on the ranges), `reachable` takes the links and buttons the cover leaves no way to out of the
 * Tab order, and focus that was on one goes to the mark of the card that covered it, with no scroll, so the way back to the post's state is the next thing Tab finds.
 */
export function useJudgedWords(box: HTMLElement | null, covers: Covers, { attr = 'data-kb-at', pressIn = box, tabs = true, layout }: JudgeOptions = {}): Judged {
  const now = useSyncExternalStore(covers.subscribe, covers.snapshot, covers.snapshot);
  const on = now.covers.length > 0;
  const split = now.covers.some(splits);
  const [drawn, setDrawn] = useState<Drawn>(NOTHING_DRAWN);
  /* What is drawn now, or set to be: a listener compares with it without a new listener for each judgment. */
  const shown = useRef(drawn);
  shown.current = drawn;
  /* The newest judgment, drawn everywhere a selection does not hold it back. */
  const latest = useRef<Pick<Drawn, 'covered' | 'unread'>>(NOTHING_DRAWN);
  /* The words as they were when last judged: a mutation that leaves the text alone is the renderer's own cutting (or a card's drawing around the words), and is not a reason to measure. */
  const judgedText = useRef<string | null>(null);
  /* Whether `reachable` has been run with a cover on and not yet given everything back: only then is there anything for it to undo. */
  const touched = useRef(false);
  /* True once a cover has been on, and until the pictures are given back: a post no cover has been on has none to search. */
  const pictured = useRef(false);
  const isCovered = useCallback((x: number, y: number) => covers.all().some((c) => (c.reading ?? c.at)(x, y)), [covers]);
  /* Whether a primary press on the box is still down, and its stamp: noted on every post with a cover on (the press listener below), so every judgment while it is down, split from the start or split under it, is made as the press leaves the cover (`selecting`). Its caret is a drag's anchor, and holds its piece. */
  const pressed = useRef(false);
  const pressedAt = useRef<number | null>(null);
  /* Ends a press noted on this box, or drops the stamp a cancelled one kept (the press listener's `end`). */
  const endPress = useRef<(() => void) | null>(null);
  /*
   * What a selection follows (a link's words are judged by it, as the pieces are, in `reachable`): on a split post, `at`, or a cover's `reading` where that is only a faster `at`; otherwise the one judgment. While a primary press
   * noted on this box is down, `at` with that press's stamp: "a press is judged against the cover as it stood just before the press", so every judgment made while it is down (a version, a picture loading, a resize, the post
   * becoming split under it) leaves out what the press itself opened, for the selection it starts. The stamp removes only that, so it costs nothing to keep for the whole press; the first judgment after it is up has none. A press that
   * is cancelled keeps its stamp until its own selectstart, one inside this box (`end`), so `pressedAt` is that press's stamp then too.
   */
  const selecting = useCallback((x: number, y: number) => {
    const stamp = pressedAt.current;
    return covers.all().some((c) => (stamp === null ? selectionAt(c, x, y) : c.at(x, y, stamp)));
  }, [covers]);
  /*
   * Whether the post still holds the stretch a selection lies on though no cover splits it now (the owner's answer on #1949): a post that stops being split keeps that stretch, as a split post does, until the selection
   * leaves it, and then settles to its one judgment. `lingering` is the same as state, which arms the listeners that hear the selection leave; `splitDrawn` is whether the last drawing was made split.
   */
  const lingers = useRef(false);
  const splitDrawn = useRef(false);
  const [lingering, setLingering] = useState(false);
  /* The caret a keyboard start in this box extends from (`selectstart`): it holds its piece while the selection is still that caret. */
  const keyCaret = useRef<{ readonly node: Node; readonly offset: number } | null>(null);
  /* Whether a caret in the box holds its piece now. */
  const caretHolds = useCallback(() => pressed.current || keyCaret.current !== null, []);
  /* The links whose selection side `reachable` last left as it was, and a count bumped when the selection leaves one or a picture in the words may have changed its box, which runs `reachable` again. */
  const heldLinks = useRef<readonly HTMLElement[]>([]);
  const [released, setReleased] = useState(0);
  /* Whether the selection lies on `el` and holds it: only on a split post, or one that still holds the stretch it was split in (`lingers`). */
  const holds = useCallback((el: HTMLElement): boolean => !!box && (covers.all().some(splits) || lingers.current) && selectionTouches(el, box.ownerDocument.getSelection(), caretHolds()), [box, covers, caretHolds]);

  /*
   * Draws the latest judgment, but for the stretch the selection lies on (none with `free`: a primary press replaces the selection; a caret counts as `caretHolds` says). `sync` draws it before the listener returns. Sets nothing where
   * nothing changes. A piece edge inside a held stretch never moves while it is held: the drawn ranges are kept there (`keepHeld`), and so is every cut already drawn there, beside the stretch's own edges, so a stretch that grows over
   * an edge only a cut made keeps it.
   */
  const draw = useCallback((sync: boolean, free = false) => {
    if (!box) return;
    const was = shown.current;
    const newest = latest.current;
    const all = covers.all(), splitNow = all.some(splits);
    /* A post that stops being split keeps holding (`lingers`) while some cover is still on it; once the last goes, nothing it covered is left drawn. */
    const held = free || all.length === 0 || !(splitNow || splitDrawn.current || lingers.current) ? null : heldStretch(box, box.ownerDocument.getSelection(), caretHolds(), attr);
    splitDrawn.current = splitNow;
    lingers.current = !splitNow && held !== null;
    setLingering(lingers.current);
    const edges = held === null ? NO_CUTS : [...new Set([...was.cuts.filter((c) => c > held[0] && c < held[1]), ...held.filter((c) => c > 0 && Number.isFinite(c))])].sort((p, q) => p - q);
    const next: Drawn = held === null ? { ...newest, cuts: NO_CUTS } : {
      covered: reuse(keepHeld(was.covered, newest.covered, held), newest.covered, was.covered),
      unread: reuse(keepHeld(was.unread, newest.unread, held), newest.unread, was.unread),
      cuts: sameCuts(was.cuts, edges) ? was.cuts : edges,
    };
    if (next.covered === was.covered && next.unread === was.unread && next.cuts === was.cuts) return;
    shown.current = next;
    if (sync) flushSync(() => setDrawn(next)); else setDrawn(next);
  }, [box, covers, caretHolds, attr]);

  /* The posted pictures, by what a screen reader follows (`reading ?? at`): on every judging, and at once where one is drawn or given a new address under a cover. */
  const judgePictures = useCallback(() => {
    if (!box) return;
    const covered = covers.all().length > 0;
    if (!covered && !pictured.current) return;
    pictured.current = covered;
    coverPictures(box, covered ? isCovered : null);
  }, [box, covers, isCovered]);

  const judge = useCallback(() => {
    if (!box) return;
    judgedText.current = box.textContent;
    const all = covers.all();
    const was = shown.current;
    const old = latest.current;
    const read = reuse(all.length > 0 ? judgeWords(box, attr, isCovered) : NO_RANGES, was.unread, old.unread);
    /* A judgment while a primary press noted on this box is down is made as the press leaves the cover (`selecting`), the post split from the start or split under it (Hot Box's first touch opening a clearing). */
    const split = all.some(splits);
    /* With no cover whose `reading` is a different judgment the two are one: not measured twice, and the same array. */
    const selectable = split ? reuse(judgeWords(box, attr, selecting), was.covered, old.covered) : read;
    latest.current = { covered: selectable, unread: read };
    draw(false);
    judgePictures();
  }, [box, covers, isCovered, selecting, draw, attr, judgePictures]);

  /* On the covers' version (and when a cover first comes or the last goes), and on a redrawer's new layout. */
  useLayoutEffect(() => { judge(); }, [judge, on, now.version, layout]);

  /*
   * On a primary press on a post with a cover on (not one with Shift or on something lifted over the words): noted (`pressed`, `pressedAt`), with its end heard while it is down, its pointerup or cancel, or for one whose pointerup is lost (let go outside the window) the next move with no
   * button down or the next press elsewhere. That is all a post that is not split pays. While the post is split, the `at` judgment again, as the cover stands just before the press (see above); a post that only holds a
   * stretch it was split in (`lingering`) lets a primary press draw it free, since the press replaces the selection.
   */
  const settleHeld = useRef<(() => void) | null>(null);
  useEffect(() => {
    const area = pressIn ?? box;
    if (!box || !area || !on) return undefined;
    const doc = box.ownerDocument;
    const lost = (event: Event) => {
      const e = event as PointerEvent;
      if (e.type === 'pointermove' ? e.buttons === 0 : !(e.target instanceof Node && area.contains(e.target))) end();
    };
    const unwatch = () => {
      doc.removeEventListener('pointermove', lost, true); doc.removeEventListener('pointerdown', lost, true);
      doc.removeEventListener('pointerup', end, true); doc.removeEventListener('pointercancel', end, true);
    };
    /*
     * A cancel ends the press (it holds nothing) but keeps its stamp for the selection side: on Android a long-press gets its pointercancel as the browser's selection takes the gesture over, before that selection's selectstart,
     * and the press's own clearing must stay out of the selection it starts. That selectstart, inside this box, is the press's own and drops the stamp (`endPress`), as does the next press elsewhere or move with no button down (`lost`, still heard).
     * A cancel that was a scroll has no selectstart: the kept stamp then only errs toward covered, and only on that press's own clearing, which closes by itself (Hot Box's `touchHold`), until the next press or buttonless move.
     */
    function end(event?: Event): void {
      pressed.current = false;
      if (event?.type === 'pointercancel') {
        doc.removeEventListener('pointerup', end, true); doc.removeEventListener('pointercancel', end, true);
      } else {
        unwatch();
        pressedAt.current = null;
      }
      settleHeld.current?.();
    }
    endPress.current = () => end();
    const onDown = (event: Event) => {
      const down = event as PointerEvent;
      if (liftedOver(down.target, area)) return;
      /* A press with Shift extends a selection that is already there, and the words it lies on are not replaced. */
      if (down.shiftKey) return;
      /* Only a primary press starts a selection and replaces the one there is; another button (a right click for the menu's Copy, a middle click) keeps it, and its stretch stays held. */
      const primary = down.button === 0;
      keyCaret.current = null;
      if (primary) {
        pressed.current = true; pressedAt.current = down.timeStamp;
        doc.addEventListener('pointermove', lost, { capture: true, passive: true }); doc.addEventListener('pointerdown', lost, { capture: true, passive: true });
        doc.addEventListener('pointerup', end, { capture: true, passive: true }); doc.addEventListener('pointercancel', end, { capture: true, passive: true });
      }
      if (!covers.all().some(splits)) {
        if (primary && lingers.current) draw(true, true);
        return;
      }
      const at = (x: number, y: number) => covers.all().some((c) => c.at(x, y, down.timeStamp));
      latest.current = { ...latest.current, covered: reuse(judgeWords(box, attr, at), shown.current.covered, latest.current.covered) };
      /* Synchronously: the press's `mousedown` follows this event at once and starts the selection, so the words must already be drawn as this press leaves them. A render left to React would come after it. */
      draw(true, primary);
      /* A link's words are not in the pieces: they are judged by the same stamp, with the pieces drawn as this press leaves them. */
      if (tabs) reselect(box, at, primary ? undefined : holds);
    };
    area.addEventListener('pointerdown', onDown, { capture: true, passive: true });
    return () => {
      area.removeEventListener('pointerdown', onDown, true); unwatch();
      pressed.current = false; pressedAt.current = null; keyCaret.current = null; endPress.current = null;
    };
  }, [box, pressIn, on, covers, draw, holds, attr, tabs]);

  /*
   * On a selection starting anywhere in the document (`selectstart`: a drag begun in another post or outside this one, a select-all, a keyboard start), while the post is split: `covered` (and the selection side of a link's words)
   * is judged again as the cover stands now, by `selecting`: `selectionAt` with no press's stamp (`at`, or the `reading` of a cover whose `reading` is only a faster `at`), or `at` with the stamp a cancelled press keeps, so a clearing that closed since this post's last press or version leaves its
   * words out of the selection that forms. It is drawn at once (`flushSync`), before the selection forms, but for the words a selection still lies on as it starts, which wait as they would for any judgment (see above). Not for the
   * selectstart of a press noted on this box that is still down, or of one cancelled as the browser's selection took it over (a start inside this box while its stamp is kept): that press's judgments are made against the cover as it stood before it (`selecting`), and a re-cut now would replace the node its anchor
   * was just placed in. Nor for one inside a form control or an editable (an input, a textarea, a select, `contenteditable`), since a selection there cannot reach a post's words: every split post on the page hears each start, and
   * this keeps typing in the reply box from judging them. A selection started from a caret inside this box and aimed inside it (a keyboard start from there, Shift with an arrow) extends from that caret, so the caret's own piece is
   * held, as a press's caret is, and keeps its node; every other piece is drawn from the new judgment. The caret holds (`keyCaret`) while the selection is still that caret, and a link it lies in keeps its selection side the same
   * way. A select-all is aimed at the document's root, not inside the box, and replaces the selection whole, so a caret left in the box holds nothing then. A post that only lingers has its one judgment already: it is drawn, not judged.
   */
  const holding = split || lingering;
  useEffect(() => {
    if (!box || !holding) return undefined;
    const doc = box.ownerDocument;
    const onStart = (event: Event) => {
      if (pressed.current) return;
      const target = event.target instanceof Node ? event.target : null;
      /*
       * A selectstart inside this box while a cancelled press's stamp is kept is that press's own (the browser's selection taking it over), as a live press's is: not judged again, and the stamp it kept goes. One from
       * anywhere else (a select-all, a drag begun outside) is judged as any is, with the kept stamp (`selecting`), which errs toward covered, and the stamp stays until its usual drops.
       */
      if (pressedAt.current !== null && target !== null && (pressIn ?? box).contains(target)) { endPress.current?.(); return; }
      const from = target instanceof Element ? target : target?.parentElement;
      if (from?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
      const sel = doc.getSelection();
      const caret = !!sel && sel.rangeCount > 0 && sel.isCollapsed && box.contains(sel.anchorNode) && target !== null && box.contains(target);
      keyCaret.current = caret ? { node: sel!.anchorNode!, offset: sel!.anchorOffset } : null;
      if (!covers.all().some(splits)) { draw(true); return; }
      latest.current = { ...latest.current, covered: reuse(judgeWords(box, attr, selecting), shown.current.covered, latest.current.covered) };
      draw(true);
      if (tabs) reselect(box, selecting, holds);
    };
    doc.addEventListener('selectstart', onStart, { capture: true, passive: true });
    return () => doc.removeEventListener('selectstart', onStart, true);
  }, [box, pressIn, holding, covers, draw, holds, selecting, attr, tabs]);

  /*
   * While the post is split, or holds a stretch it was split in: the selection's changes and the end of a press redraw what a selection held, from the latest judgment, and return at once when nothing is owed. That is range arithmetic
   * and a walk of the pieces with `intersectsNode` (`heldStretch`), with no layout measured, so a drag's stream of selection changes stays cheap. A keyboard start's caret stops holding once the selection is no longer that caret, and a
   * link the selection has left is judged again (`released`). The end of a press noted on this box is heard by the press's own listener (`end`), which settles here: a pointerup changes no selection, and only the end of this box's press changes
   * what a caret holds, so nothing else here listens for one. When the covers stop being split, the stretch the selection lies on
   * waits as before, and once the selection leaves it the post settles to its one judgment and these listeners go.
   */
  useEffect(() => {
    if (!box || !holding) return undefined;
    const doc = box.ownerDocument;
    const settle = () => {
      const key = keyCaret.current;
      if (key) {
        const sel = doc.getSelection();
        if (!sel || !sel.isCollapsed || sel.anchorNode !== key.node || sel.anchorOffset !== key.offset) keyCaret.current = null;
      }
      const was = shown.current;
      /* A post that lingers owes a drawing even where its ranges already equal the judgment: the drawing is what finds the selection gone and ends the hold (a select-all holds the whole post with no cut). */
      if (was.covered !== latest.current.covered || was.unread !== latest.current.unread || was.cuts.length > 0 || lingers.current) draw(false);
      if (heldLinks.current.some((el) => !holds(el))) setReleased((n) => n + 1);
    };
    settleHeld.current = settle;
    doc.addEventListener('selectionchange', settle);
    return () => {
      doc.removeEventListener('selectionchange', settle);
      settleHeld.current = null; keyCaret.current = null;
    };
  }, [box, holding, draw, holds]);

  /* On the box's size, on the words drawn again and on a picture loading: only while a cover is registered, and never faster than WINDOW_MOST per WINDOW_MS (the rest wait, and are made once the window has passed). */
  useLayoutEffect(() => {
    if (!box || !on) return undefined;
    let stamps: number[] = [];
    let timer: ReturnType<typeof setTimeout> | null = null;
    /* A link around a picture is judged by the picture (`reachable`), which the covers' version and the ranges say nothing of: it is judged again too. */
    const links = () => { if (tabs && box.querySelector(PICTURE)) setReleased((n) => n + 1); };
    const again = () => { judge(); links(); };
    const observed = () => {
      const t = performance.now();
      stamps = stamps.filter((s) => t - s < WINDOW_MS);
      if (stamps.length >= WINDOW_MOST) {
        timer ??= setTimeout(() => { timer = null; stamps = []; again(); }, WINDOW_MS);
        return;
      }
      stamps.push(t);
      again();
    };
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(observed);
    resize?.observe(box);
    const posted = (n: Node) => n instanceof Element && (n.matches(PICTURE) || n.querySelector(PICTURE) !== null);
    const mutate = new MutationObserver((records) => {
      /* A picture drawn here, or given a new address, is judged at once and not throttled: its alternative text is there to be read before it loads. */
      if (records.some((r) => r.type === 'attributes' || Array.from(r.addedNodes).some(posted))) { judgePictures(); links(); }
      if (box.textContent !== judgedText.current) observed();
    });
    mutate.observe(box, { childList: true, characterData: true, subtree: true, attributeFilter: ['src'] });
    /* A picture in the words loading (or failing to) changes no text and need not change the box's size, but a unit judged by it (judge.ts's `unsized`) is covered only until then. A load does not bubble, so it is heard in capture. */
    box.addEventListener('load', observed, true);
    box.addEventListener('error', observed, true);
    /* A spoiler opened gives the pictures in it their boxes. Neither does it bubble. */
    box.addEventListener('toggle', observed, true);
    return () => { resize?.disconnect(); mutate.disconnect(); box.removeEventListener('load', observed, true); box.removeEventListener('error', observed, true); box.removeEventListener('toggle', observed, true); if (timer) clearTimeout(timer); };
  }, [box, on, judge, judgePictures, tabs]);

  /* After the renderer has drawn the ranges: Tab, then focus. The covers' version is a dependency too, since a control with no words is judged at its center whatever the ranges did. */
  useLayoutEffect(() => {
    if (!box || !tabs) return;
    /* A post no cover has been on has nothing to take out or give back: it is not searched, on mount or on any later version. */
    if (!on && !touched.current) return;
    /* Only the selection side of a link the selection lies on waits (`data-kb-covered`, `data-kb-quotable`: `released` runs this again once the selection leaves it). A link's own Tab side and focus (`tabindex`, `aria-hidden`, and focus moving to the card's mark) never wait: they replace no text node. */
    const waiting: HTMLElement[] = [];
    touched.current = on;
    const hid = reachable(box, on ? isCovered : null, on ? (split ? selecting : isCovered) : null, (el) => { const h = holds(el); if (h) waiting.push(el); return h; });
    heldLinks.current = waiting;
    const active = document.activeElement;
    if (!on || !(active instanceof HTMLElement) || !hid.includes(active)) return;
    const keyed = covers.keyed();
    const card = unturned(box, () => {
      const at = active.getBoundingClientRect();
      return (keyed.find(([, c]) => (c.reading ?? c.at)(at.left + at.width / 2, at.top + at.height / 2)) ?? keyed[0])?.[0];
    });
    if (card !== undefined) markOf(box, card)?.focus({ preventScroll: true });
  }, [box, covers, isCovered, selecting, split, lingering, on, drawn, now.version, released, holds, tabs]);

  return { on, covered: drawn.covered, unread: drawn.unread, cuts: drawn.cuts };
}
