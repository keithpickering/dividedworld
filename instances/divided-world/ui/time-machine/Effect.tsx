/**
 * Time Machine's effect (docs/plans/2026-11-21-time-machine-design.md, section 4.6): the post is drawn as a tape of itself. The engine has already swapped
 * in the rewound words and hidden the plays the rewind hides (engine/ui/cards/Effects.tsx), so this wraps `children` and draws only the tape: scanlines
 * and a soft tracking line over the whole content area, a read-out (REW while the rewind runs, then PLAY and the point's date) at its top right, and, the first time a play is drawn on
 * a page, a 600 ms rewind of streaks running right to left.
 *
 * Where. A tape is one layer (`.dw-tm-layer`), clipped to the box it fills: nothing is drawn outside it. The body's fills the post's content area border to border, in a thread and in a spun thread's ORIGIN box
 * alike. A live rewind may bring back pieces that stand over the row or in place of it (`brought`; docs/plans/2026-12-23-rewind-tape-design.md): each gets a tape in its own `over`, filling it by CSS and
 * marked with its kind, and only what `brought` lists is drawn into, never anything found on the page. A tape is never drawn over a tape: beside a cover, a fill or a view the body has none. A bar leaves the
 * body's, since it stands over the row and not over the words. The body's tape is drawn in the area's `screen` band (engine/ui/cards/effect-bands.ts; docs/plans/2026-12-18-effect-bands-design.md), the top
 * band, so the tape lies over every other card's piece, the smoke included: the whole post is watched as a recording. Where there is no area the band is
 * in the effect's own box. Every part takes no pointer, so a link or a spoiler in the words stays pressable. A ResizeObserver
 * places the layer again when the area's size changes.
 *
 * The read-out is drawn once, on the outermost thing the reader sees: the view, else a shut bar, else a cover, else the body. Where it stands, and what `--dw-tm-top` means there:
 * - the body: at the area's top right. A piece that needs room above the words (a sign taped over the top border) grows the area's own top padding inline, and `--dw-tm-top` puts the read-out below that
 *   room, so it covers nothing the rewind brought back there. What is read is the area's padding and never whose it is: no card names another.
 * - a fill (its tape, where the body has none): exactly where it would stand with no such card, at the content area's top right and not the row's, clear of the sign too. The area is measured in the row, and
 *   `--dw-tm-top`, `--dw-tm-right` and `--dw-tm-max` place it there, so it still wraps inside the area.
 * - a cover (its tape): at the row's top left (time-machine.css). `--dw-tm-top` is not set, since a sign lies under the shut cover.
 * - a bar or a view (its `line`): in the line's flow, where `--dw-tm-top` means nothing.
 * The hidden line a screen reader is given goes with it, so it is never inside something shut: in the `line`, in a cover's `over`, else in the effect's own box.
 *
 * The date is the play's `rewindAt` (its payload's `rewind_at`, a time), written in the reader's own time zone. The read-out is a picture of the
 * status and is hidden from assistive technology, which is given the label instead. Reduced motion draws no streak and no tracking line
 * (the line is an ornament, so there is nothing to give back: the rewind hides nothing a reader needs to get through).
 *
 * A play's moment and a History version row draw the tape but never the streak: nothing in them arrives.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useMotionReduced } from '../../../../engine/ui/appearance.ts';
import { bodyBox, bodyOf, placeLayer } from '../../../../engine/ui/cards/body.ts';
import { useBand } from '../../../../engine/ui/cards/effect-bands.ts';
import { inPlayOrder, playOver, useAt } from '../../../../engine/ui/cards/plays.ts';
import type { BroughtPiece, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { osdOf, readOut } from './readout.ts';
import './time-machine.css';

/** How long the rewind's streaks run on a play's first draw, in ms. */
export const STREAK_MS = 600;
/** How many streaks it draws, each at its own height and length. */
const STREAKS = 7;
/** Where the read-out stands from the area's top, in px, with no room above the words to clear (time-machine.css says the same): the strip leaves as much over it. */
const READOUT_TOP = 6;
/** And from the area's side, in px (time-machine.css says the same). */
const READOUT_SIDE = 8;
/** The plays whose first draw has had its rewind on this page load: once per play, whatever draws it again (a re-render, a post scrolled back). */
const rewound = new Set<string>();

/**
 * The engine hands every Time Machine play it holds, over or not, and each effect judges its own end: the engine's clock and its own rule (`playOver`: time up, an admin's end,
 * a play that did not take), re-judged when the next end comes. A moment judges by its own time. Of the plays still up the latest played is the one the post is rewound with
 * (`rewoundOf`), so it is the one drawn; none up draws only the words.
 */
export function TimeMachineEffect(props: EffectProps) {
  const ends = useMemo(() => props.plays.flatMap((p) => (p.ends !== undefined ? [Date.parse(p.ends)] : [])), [props.plays]);
  const clock = useAt(props.moment ? [] : ends);
  const now = props.moment ? props.moment.at : clock;
  const none = useMemo(() => new Set<string>(), []);
  const latest = props.plays.filter((p) => !playOver(p, now, none)).reduce<(typeof props.plays)[number] | undefined>((best, p) => (best === undefined || inPlayOrder(best, p) < 0 ? p : best), undefined);
  return latest ? <Taped key={latest.id} {...props} id={latest.id} playedAt={latest.playedAt} at={latest.rewindAt}>{props.children}</Taped> : <>{props.children}</>;
}

function Taped({ id, playedAt, at, moment, still, brought, children }: EffectProps & { id: string; playedAt: string; at: string | undefined }) {
  const host = useRef<HTMLDivElement>(null);
  /* The tape is the medium the post is seen through: the top band, over the smoke (effect bands design, section 2). */
  const slot = useBand(host, 'screen', useMemo(() => ({ play: id, at: playedAt }), [id, playedAt]));
  const reduced = useMotionReduced();
  const date = at === undefined ? '' : readOut(at);

  /* The streak: a play's first draw on this page, never in a moment or a History row. One for every tape, so they run together. */
  const [fresh, setFresh] = useState(() => moment === null && !still && !rewound.has(id));
  useEffect(() => {
    if (!fresh) return;
    rewound.add(id);
    const t = setTimeout(() => setFresh(false), STREAK_MS);
    return () => clearTimeout(t);
  }, [fresh, id]);

  /* The read-out: REW while the rewind runs (never under reduced motion, which has no rewind), PLAY with the date otherwise. */
  const osd = osdOf(at, fresh && !reduced);

  /* The front: the outermost thing the reader sees, undefined where that is the body. */
  const pieces = brought ?? [];
  const of = (kind: BroughtPiece['kind']) => pieces.find((p) => p.kind === kind);
  const view = of('view'), bar = of('bar'), cover = of('cover'), fill = of('fill');
  const front = view ?? (bar?.shut ? bar : undefined) ?? cover;
  const line = front?.kind === 'cover' ? null : front?.line ?? null;
  const bodyTaped = !cover && !fill && !view;
  /* The tape that holds the read-out, where no line does. */
  const holder = line ? null : front ?? (bodyTaped ? 'body' : fill);

  /* The read-out's element where it stands over the words (the body's tape or a fill's): the strip is measured from it. */
  const [over, setOver] = useState<HTMLElement | null>(null);
  const readout = (ref?: (el: HTMLElement | null) => void) => osd && (
    <div ref={ref} className="dw-tm-readout" aria-hidden="true">
      <span className="dw-tm-osd"><Arrow mark={osd.mark} />{osd.word}</span>
      {osd.date !== null && <span className="dw-tm-osd">{osd.date}</span>}
    </div>
  );
  const hidden = date !== '' && <span className="kb-visually-hidden">Showing this post as it was on {date}</span>;

  /* The strip holds the read-out: where its boxes wrap (a narrow area), or the face arrives, the strip grows by their height, so no word lies under them. The read-out's
     width does not depend on the strip, so the padding it sets cannot change what it measures. A view stands in place of the words' row, so they keep no strip there. */
  const osdKey = osd === null ? '' : `${osd.word}${osd.date ?? ''}`;
  useLayoutEffect(() => {
    const el = host.current!;
    if (view) { el.style.setProperty('--dw-tm-strip', '0px'); return; }
    stripOf(el, over);
    if (!over || typeof ResizeObserver !== 'function') return;
    const seen = new ResizeObserver(() => stripOf(el, over));
    seen.observe(over);
    return () => seen.disconnect();
  }, [view, over, osdKey]);

  const streaks = fresh && !reduced;
  return (
    <div ref={host} className="dw-tm">
      {children as ReactNode}
      {!line && front?.kind !== 'cover' && hidden}
      {/* No tape before the slot has come, a commit after the first: a tape measures from the effect's own box, which is not yet held on the first. */}
      {slot && bodyTaped && createPortal(
        <Tape host={host} slot={slot} streaks={streaks} reduced={reduced}>{holder === 'body' && readout(setOver)}</Tape>,
        slot,
      )}
      {slot && pieces.map((p) => createPortal(
        <>
          <Tape host={host} slot={slot} piece={p} placed={p === holder && p.kind === 'fill'} streaks={streaks} reduced={reduced}>{p === holder && readout(p.kind === 'fill' ? setOver : undefined)}</Tape>
          {p === front && p.kind === 'cover' && hidden}
        </>,
        p.over,
        p.kind,
      ))}
      {line && createPortal(<>{hidden}{readout()}</>, line)}
    </div>
  );
}

/**
 * One tape: the scanlines, the drifting band (not where motion is reduced), the foot, the snow, the streaks while the play is new, then the read-out where this tape holds it. With no `piece` it is the body's,
 * placed over the content area from its slot's corner; with one it fills the piece's `over` by CSS and says its kind. `placed` puts its read-out where the body's would stand (a fill's). It measures itself,
 * again whenever a box it reads changes size.
 */
function Tape({ host, slot, piece, placed = false, streaks, reduced, children }: {
  readonly host: RefObject<HTMLDivElement | null>;
  readonly slot: HTMLElement | null;
  readonly piece?: BroughtPiece;
  readonly placed?: boolean;
  readonly streaks: boolean;
  readonly reduced: boolean;
  readonly children: ReactNode;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const over = piece?.over;
  useLayoutEffect(() => {
    const el = host.current!, lay = layer.current!;
    /* The area is found afresh each time (a takeover may move it), and watched while it is the one found. */
    let watched: HTMLElement | null = null;
    const size = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fit()) : null;
    const set = (name: string, value: number | null) => (value === null ? lay.style.removeProperty(name) : lay.style.setProperty(name, `${value}px`));
    function fit(): void {
      const area = !over || placed ? bodyOf(el) : null;
      if (area !== watched) {
        if (watched) size?.unobserve(watched);
        if (area) size?.observe(area);
        watched = area;
      }
      const box = over ? { w: over.clientWidth, h: over.clientHeight } : bodyBox(el, area);
      if (!over) placeLayer(lay, { left: 0, top: 0, w: box.w, h: box.h });
      /* The streaks travel the whole width (time-machine.css). */
      set('--dw-tm-w', box.w);
      /* The band drifts the whole height, by transform (time-machine.css), so the drift costs no layout. */
      set('--dw-tm-h', box.h);
      if (!over) set('--dw-tm-top', clearance(area));
      else if (placed) {
        const seat = area ? bodyBox(over, area) : null;
        set('--dw-tm-top', seat && seat.top + (clearance(area) ?? READOUT_TOP));
        set('--dw-tm-right', seat && box.w - seat.left - seat.w + READOUT_SIDE);
        set('--dw-tm-max', seat && seat.w - 2 * READOUT_SIDE);
      } else for (const name of ['--dw-tm-top', '--dw-tm-right', '--dw-tm-max']) set(name, null);
    }
    size?.observe(over ?? el);
    if (over && placed) size?.observe(el);
    /* The slot is as large as the area's padding box, so a padding that grows is seen here where the area's content box keeps its size. */
    if (slot && (!over || placed)) size?.observe(slot);
    fit();
    return () => size?.disconnect();
  }, [host, slot, over, placed]);
  return (
    <div ref={layer} className="dw-tm-layer" data-tm-piece={piece?.kind} aria-hidden="true">
      <div className="dw-tm-scan" />
      {!reduced && <div className="dw-tm-track" />}
      <div className="dw-tm-foot" />
      <div className="dw-tm-snow" />
      {streaks && (
        <div className="dw-tm-streaks">
          {Array.from({ length: STREAKS }, (_, i) => (
            <div key={i} className="dw-tm-streak" data-tm-streak="" style={{ top: `${6 + i * 13}%`, width: `${35 + ((i * 37) % 50)}%`, animationDelay: `${(i * 23) % 120}ms`, animationDuration: `${STREAK_MS - ((i * 23) % 120)}ms` }} />
          ))}
        </div>
      )}
      {children}
    </div>
  );
}

/** The room another piece holds above the words, as the read-out's distance from the area's top: the area's top padding where it is set inline, else null. */
function clearance(area: HTMLElement | null): number | null {
  return area && area.style.paddingTop !== '' ? Math.max(READOUT_TOP, Number.parseFloat(getComputedStyle(area).paddingTop) || 0) : null;
}

/**
 * The strip above the words, in px: the read-out's height and the gap over it (26 where its boxes sit in one row), or the stylesheet's own 26 where there
 * is none. The area's own padding above the host stays as gap, as it did under the fixed 26, and so does the room another piece holds there, which the read-out stands below.
 */
function stripOf(el: HTMLElement, out: HTMLElement | null): void {
  if (out && out.offsetHeight > 0) el.style.setProperty('--dw-tm-strip', `${READOUT_TOP + out.offsetHeight}px`);
  else el.style.removeProperty('--dw-tm-strip');
}

/** The read-out's arrow: two left triangles for a rewind, one right triangle for a play. Drawn, so it is the same on any face. */
function Arrow({ mark }: { mark: 'rew' | 'play' }) {
  return mark === 'rew'
    ? <svg className="dw-tm-arrow" viewBox="0 0 16 10" width="16" height="10" aria-hidden="true" focusable="false"><polygon points="7,0 7,10 0,5" /><polygon points="16,0 16,10 9,5" /></svg>
    : <svg className="dw-tm-arrow" viewBox="0 0 8 10" width="8" height="10" aria-hidden="true" focusable="false"><polygon points="0,0 0,10 8,5" /></svg>;
}
