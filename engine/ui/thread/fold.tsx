/**
 * The state of a post's row for this reader, and the press that changes it, given to a card that folds the row
 * (`CardUi.foldsRow`; `EffectProps.fold`). Null where a post is drawn with no row of its own.
 */
import { animate, motionValue, type MotionValue } from 'motion/react';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { BroughtCtx, createBroughtStore } from '../cards/brought.ts';
import { livePlays, type Plays } from '../cards/plays.ts';
import { useStanding } from '../cards/standing.ts';
import { drawnNow, usePostLanding } from '../cards/useLanding.ts';
import { createSettling, markAreaIn } from '../cards/settling.ts';
import type { CardPlay, CardUi } from '../cards/types.ts';
import { useFeel } from '../glass/motion.ts';
import type { PostbitPerson } from '../postbit/Postbit.tsx';
import { CoveredCtx, LIVE_STATE, RowCoverCtx, ShutCardsCtx, type RowCovering } from './cover.tsx';
import { RowFillCtx, type RowFilling } from './fill.tsx';
import { FoldBar } from './FoldBar.tsx';
import { EagerPicturesCtx } from '../pictures.ts';

/**
 * `moves` is whether a change of `open` runs the row's motion (the feel is not Off and the browser can animate), so an effect that times something to the
 * motion reads it at the press.
 */
export interface RowFold { readonly open: boolean; readonly toggle: () => void; readonly moves: boolean }

export const RowFoldCtx = createContext<RowFold | null>(null);

export const useRowFold = (): RowFold | null => useContext(RowFoldCtx);

/** The grid's rotateX when the row is shut, in degrees. */
const SHUT = -88;

/** Whether this browser can run the motion (jsdom, and a browser with no Web Animations, take the reduced path). */
const canAnimate = (): boolean => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function';

interface Run { readonly height: MotionValue<number>; readonly turn: MotionValue<number>; readonly shade: MotionValue<number>; readonly stop: () => void }

/**
 * The newspaper unfold: a folded post's row (`grid`) swings open from under its bar, and swings shut again. There is no wrapper (one that came and went
 * with the fold would change the grid's parent and remount every cell), so the motion runs on the elements that are always there: the article
 * (`data-kb-fold-perspective` while it runs, which gives it a perspective) and the grid (its height, rotateX and the shade `--kb-fold-shade` its `::after` reads).
 * While it runs the post says it is settling like any effect (cards/settling.ts): the content area the grid holds is marked `data-kb-settling`, and the mark is taken away wherever the motion
 * ends (its end, a reduced path, the fold going away, the post unmounting). The perspective stays the fold's private attribute, not a class: the perspective belongs on the article, which
 * is not the content area, and React owns the article's `className`, so a class added by hand would be lost the next time it changes mid-motion, where an attribute React never renders is not.
 * The open aims at the row's height at the press, and again whenever a picture in the row lands during it (issue #1893).
 * A press during a motion reverses it from the values it has reached. At the end every inline value and the mark are removed, so nothing is left on at rest
 * (a transform would make the grid the containing block of a fixed Lens or popover inside it). Where the feel is Off or the browser cannot animate, the
 * grid is shown or hidden at the press. `open` is the state at once; the motion never delays it.
 *
 * `active` is whether the post wears a fold at all; the effect runs only on a change of `open` while it does, so a bar appearing or going away
 * (a play landing or being ended) moves nothing. Re-renders do not touch `hidden`, which React sets from `open`: the motion keeps the grid shown until
 * a fold ends, and sets `hidden` itself then.
 */
export function useFoldMotion(open: boolean, active: boolean, grid: RefObject<HTMLElement | null>, article: RefObject<HTMLElement | null>): void {
  const feel = useFeel();
  const feelRef = useRef(feel);
  feelRef.current = feel;
  const prev = useRef<boolean | null>(null);
  const run = useRef<Run | null>(null);
  /* The fold's answer to "is this post still moving?": one busy key, shown on the content area while the motion runs. */
  const settles = useRef<{ readonly store: ReturnType<typeof createSettling>; stop: (() => void) | null } | null>(null);
  settles.current ??= { store: createSettling(), stop: null };
  const unmark = () => {
    const mark = settles.current!;
    mark.store.set('fold', false);
    mark.stop?.();
    mark.stop = null;
  };
  /* Stops the motion that is running and clears everything it wrote. */
  const settle = () => {
    run.current?.stop();
    run.current = null;
    unmark();
    const g = grid.current;
    if (g) { g.style.removeProperty('height'); g.style.removeProperty('transform'); g.style.removeProperty('--kb-fold-shade'); }
    article.current?.removeAttribute('data-kb-fold-perspective');
  };
  useLayoutEffect(() => {
    const g = grid.current;
    const a = article.current;
    const was = prev.current;
    prev.current = active ? open : null;
    if (!g || !a) return;
    if (!active) { settle(); if (was !== null) g.hidden = false; return; }
    if (was === null || was === open) return;
    if (!feelRef.current || !canAnimate()) { settle(); g.hidden = !open; return; }
    const before = run.current;
    const from = before ? { h: before.height.get(), r: before.turn.get(), s: before.shade.get() } : null;
    before?.stop();
    g.hidden = false;
    const natural = (): number => {
      const kept = g.style.height;
      g.style.height = '';
      const h = g.offsetHeight;
      g.style.height = kept;
      return h;
    };
    const start = from ?? (open ? { h: 0, r: SHUT, s: 1 } : { h: natural(), r: 0, s: 0 });
    const height = motionValue(start.h);
    const turn = motionValue(start.r);
    const shade = motionValue(start.s);
    const write = () => {
      g.style.height = `${height.get()}px`;
      g.style.transform = `rotateX(${turn.get()}deg)`;
      g.style.setProperty('--kb-fold-shade', String(shade.get()));
    };
    const offs = [height, turn, shade].map((v) => v.on('change', write));
    write();
    a.setAttribute('data-kb-fold-perspective', '');
    const mark = settles.current!;
    mark.stop ??= markAreaIn(g, mark.store);
    mark.store.set('fold', true);
    let target = open ? natural() : 0;
    const ease = open ? ([0.2, 0.8, 0.2, 1] as const) : ([0.55, 0, 0.75, 0.2] as const);
    const duration = open ? 0.56 : 0.38;
    const began = performance.now();
    /* Each aim of the height has its own promise, which settles when that run finishes or is replaced (`retarget`); `finished` says which. */
    const aim = (to: number, seconds: number) => {
      let replaced!: () => void;
      const r = animate(height, to, { duration: seconds, ease: [...ease] });
      const aimed = { run: r, finished: false, done: new Promise<void>((settled) => { replaced = settled; }), replaced: () => replaced() };
      const finish = () => { aimed.finished = true; replaced(); };
      r.then(finish, finish);
      return aimed;
    };
    let heightRun = aim(target, duration);
    const others = [
      open ? animate(turn, 0, { type: 'spring', stiffness: 170, damping: 18 }) : animate(turn, SHUT, { duration, ease: [...ease] }),
      animate(shade, open ? 0 : 1, { duration, ease: [...ease] }),
    ];
    let stopped = false;
    /*
     * The open's target is the row's height at the press, but a picture with no size of its own may land during the swing (a slow connection; issue #1893):
     * the row then rests taller than the swing reaches, and jumps when the motion ends. A picture's `load` or `error` (which does not bubble, so it is caught
     * on the way down) measures the row again and aims the height at it for what is left of the swing. A picture that lands after the swing grows the row as
     * it would any post's.
     */
    const retarget = () => {
      const to = natural();
      if (Math.abs(to - target) < 0.5) return;
      target = to;
      const left = Math.max(duration - (performance.now() - began) / 1000, 0.2);
      const was = heightRun;
      heightRun = aim(to, left);
      was.run.stop();
      was.replaced();
    };
    if (open) { g.addEventListener('load', retarget, true); g.addEventListener('error', retarget, true); }
    const me: Run = {
      height, turn, shade,
      stop: () => {
        stopped = true;
        g.removeEventListener('load', retarget, true);
        g.removeEventListener('error', retarget, true);
        offs.forEach((off) => off());
        heightRun.run.stop();
        others.forEach((r) => r.stop());
      },
    };
    run.current = me;
    const end = () => {
      if (stopped) return;
      me.stop();
      run.current = null;
      settle();
      if (!open) g.hidden = true;
    };
    /*
     * The motion ends once the turn and the shade have and the height last aimed at is reached. The turn's spring settles a little after the height, so a
     * picture can land between the two and aim the height again; the end waits for that run too.
     */
    const ending = () => {
      if (!heightRun.finished) { heightRun.done.then(ending, ending); return; }
      end();
    };
    Promise.all([heightRun.done, ...others]).then(ending, ending);
  }, [open, active]);
  /* The post going away mid-motion stops it. */
  useEffect(() => () => { run.current?.stop(); run.current = null; unmark(); }, []);
}


/** What a row with no covers gives its children as the shut cards. */
const NO_SHUT: readonly string[] = Object.freeze([]);

/** What a post draws with its fold: whether it folds, the reader's state, the press, what the effect is given, and the ref of the grid the fold hides. */
export interface RowFolding {
  readonly folding: boolean;
  readonly folded: boolean;
  /** The fold drawn is the rewind's picture's (`Standing.past`): every play that folds the row is one of its cards. */
  readonly past: boolean;
  readonly toggle: () => void;
  readonly rowFold: RowFold | null;
  readonly grid: RefObject<HTMLDivElement | null>;
}

/**
 * Whether a post folds its row and the reader's state of it, for every place that draws a post with a row (a thread's post, the front door's). The row folds
 * while the post wears a live play, on its own reach, of a card that folds the row (`CardUi.foldsRow`); an admin's ending of it unfolds the row when the post next
 * renders. A play withheld until its landing shuts folds nothing, unless its card also draws its own entrance (`CardUi.entrance`): that row is held open through the landing, so its bar shows early and nothing folds early. `eligible` is whether the Act is a post at all, `now` the instant the plays are live at, and `article` the post's element, which the motion marks.
 * The state is the reader's own, in the page's memory.
 */
export function useRowFolding({ plays, actId, eligible, now, cards, article, stateKey }: {
  readonly plays: Plays; readonly actId: string; readonly eligible: boolean; readonly now: number; readonly cards: readonly CardUi[]; readonly article: RefObject<HTMLElement | null>;
  /** Whose state this is: the live row's, or a moment's and its run (`useMomentRow`). Each key keeps the reader's own open or shut, so showing a moment and coming back leaves the live row as it was, and a Reset shuts the moment's. Where none is given it is the live row's, or, under a rewind with a picture, that rewind's. */
  readonly stateKey?: string;
}): RowFolding {
  /* A play that has not landed yet folds nothing (`useLanding.ts`). */
  const { withheld, run } = usePostLanding(plays, actId);
  const { rewound, picture, past: pictured, plays: all } = useStanding(plays, actId);
  const key = stateKey ?? (picture ? `rewind:${rewound!.rewind.play}` : LIVE_STATE);
  const own = drawnNow(all, withheld);
  /* A withheld play of a card that folds the row and draws its own entrance counts too: that row is held open through its landing, so its bar is drawn early, open, and nothing folds. Without it a moment's row, whose play is withheld for its first frames, would draw no bar and then one, and the bar's marks unmounting closes the Lens and the moment with it. */
  const folds = (p: CardPlay) => !p.reach && cards.find((c) => c.key === p.card)?.foldsRow === true;
  const early = (p: CardPlay) => folds(p) && withheld.has(p.id) && cards.find((c) => c.key === p.card)?.entrance === true;
  const wearing = eligible ? livePlays(all, now).filter((p) => (folds(p) && !withheld.has(p.id)) || early(p)) : [];
  const folding = wearing.length > 0;
  /* A card played since the rewind that folds the row lies on the same bar, so the bar is then no piece of the past. */
  const past = folding && wearing.every((p) => pictured.has(p.id));
  const [openKeys, setOpenKeys] = useState<ReadonlySet<string>>(() => new Set());
  /* A card that draws its own arrival (`CardUi.entrance`) and folds the row has the row open through its landing, so what it draws is seen: its play is drawn at `shut` with the row open, which moves nothing, and at `opened` the row shuts by the fold's own close motion. */
  const entering = all.some(early) || (run !== null && run.phase !== 'opened' && own.some((p) => p.id === run.play && !p.reach && cards.find((c) => c.key === p.card)?.foldsRow === true && cards.find((c) => c.key === p.card)?.entrance === true));
  const folded = entering || openKeys.has(key);
  const toggle = useCallback(() => setOpenKeys((was) => { const next = new Set(was); if (!next.delete(key)) next.add(key); return next; }), [key]);
  const grid = useRef<HTMLDivElement>(null);
  useFoldMotion(folded, folding, grid, article);
  const moves = useFeel() !== null && canAnimate();
  const rowFold = useMemo(() => (folding ? { open: folded, toggle, moves } : null), [folding, folded, toggle, moves]);
  return { folding, folded, past, toggle, rowFold, grid };
}

/** The node a row's marks are drawn into once (`FoldedRow`), for the date row's `RowMarks` to put where it stands; null where the row has no marks to draw. */
const RowMarksCtx = createContext<HTMLElement | null>(null);

/** A place the marks' one node is put in: a span of no box of its own (`display: contents`, fold.css), so the strip lays out in the date row or the bar as their own child would. */
function MarksPlace({ held }: { readonly held: HTMLElement }) {
  const place = useCallback((el: HTMLSpanElement | null) => { if (el !== null && held.parentNode !== el) el.appendChild(held); }, [held]);
  return <span ref={place} className="kb-marks-place" />;
}

/** The element a strip's anchor (`.kb-marks-anchor`) is laid out in: its parent, past the node and the place `FoldedRow` draws a row's marks through, which have no box. */
export function rowOfStrip(anchor: Element | null): HTMLElement | null {
  let row = anchor?.parentElement ?? null;
  while (row !== null && (row.classList.contains('kb-marks-held') || row.classList.contains('kb-marks-place'))) row = row.parentElement;
  return row;
}

/** The row's marks where the date row draws them, while the row does not fold (the bar draws them while it does); nothing where the row has no marks. */
export function RowMarks() {
  const held = useContext(RowMarksCtx);
  return held === null ? null : <MarksPlace held={held} />;
}

/**
 * A post's row under the fold's context: the bar while it folds, then the grid, hidden until the reader opens it. `id` names the row for the bar's press;
 * `before` is drawn ahead of the bar and is not part of the row.
 *
 * The marks (`bar.marks`) are drawn once, into a node of the row's own, and that node is put in the bar while the row folds and in the date row's `RowMarks` while it does
 * not. A moment draws the row as it stood (`useMomentRow`), so showing one can fold a row that does not fold now, or unfold one that does: the strip moves, and is the same
 * strip. Drawn afresh in each place, the strip that held the Lens went as the row changed, closing the Lens and the moment with it (#2130). The node is drawn last, so the
 * place it goes to is in the page before the strip's own effects run. It stands outside the grid, so it is given the row's shut cards itself: a mark's tip waits while what it is for is under one.
 */
export function FoldedRow({ fold, cover, fill, id, bar, before, className = 'kb-act-grid', children }: {
  readonly fold: RowFolding;
  /** The post's covers (thread/cover.tsx), where it has them: their host is drawn over the grid and the grid's context carries them. The fold's bar stays outside the grid, so it is outermost. */
  readonly cover?: RowCovering;
  /** The post's fills (thread/fill.tsx), where it has them: their layers are drawn in the grid, stacked with the cover's host by rank (`rowZ`), and the grid's context carries them to the post's effects. */
  readonly fill?: RowFilling;
  /** The row's element id, which the bar's press controls: unique on the page. */
  readonly id: string;
  readonly bar: { readonly person: PostbitPerson | undefined; readonly name: string; readonly spoken: string; readonly seq: number; readonly marks: ReactNode | null };
  readonly before?: ReactNode;
  /** The row element's class: a thread's post is `kb-act-grid`; another place that draws a post with a row (the ORIGIN box) names its own. The element is marked `data-kb-post-row` whatever it is (thread/fold.css, `rowOf`). */
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const [held] = useState(() => { const node = document.createElement('span'); node.className = 'kb-marks-held'; return node; });
  const marks = bar.marks != null;
  /* What a rewind brought back, held for this row alone: the bar, the covers and the fills put their elements in, and the effects in the grid read them (cards/brought.ts). */
  const [brought] = useState(createBroughtStore);
  return (
    <BroughtCtx.Provider value={brought}>
    <RowFoldCtx.Provider value={fold.rowFold}>
      <RowMarksCtx.Provider value={marks ? held : null}>
      {before}
      {fold.folding && <FoldBar {...bar} marks={marks ? <MarksPlace held={held} /> : null} open={fold.folded} past={fold.past} toggle={fold.toggle} controls={id} />}
      <RowCoverCtx.Provider value={cover?.rowCover ?? null}>
        <CoveredCtx.Provider value={(cover?.shut ?? 0) > 0}>
          <ShutCardsCtx.Provider value={cover?.shutCards ?? NO_SHUT}>
            <RowFillCtx.Provider value={fill?.value ?? null}>
              {/* The pictures in a folding row load while it is shut, so the open measures the row at its real height (../pictures.ts). */}
              <EagerPicturesCtx.Provider value={fold.folding}>
                <div ref={fold.grid} className={className} data-kb-post-row="" style={fill?.layers ? ({ '--kb-over-z': fill.overZ } as CSSProperties) : undefined} {...(fold.folding ? { id, hidden: !fold.folded } : {})}>{cover?.host}{fill?.layers}{children}</div>
              </EagerPicturesCtx.Provider>
            </RowFillCtx.Provider>
          </ShutCardsCtx.Provider>
        </CoveredCtx.Provider>
      </RowCoverCtx.Provider>
      {marks && createPortal(<ShutCardsCtx.Provider value={cover?.shutCards ?? NO_SHUT}>{bar.marks}</ShutCardsCtx.Provider>, held)}
      </RowMarksCtx.Provider>
    </RowFoldCtx.Provider>
    </BroughtCtx.Provider>
  );
}
