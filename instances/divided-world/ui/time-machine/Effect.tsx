/**
 * Time Machine's effect (docs/plans/2026-11-21-time-machine-design.md, section 4.6): the post is drawn as a tape of itself. The engine has already swapped
 * in the rewound words and hidden the plays the rewind hides (engine/ui/cards/Effects.tsx), so this wraps `children` and draws only the tape: scanlines
 * and a soft tracking line over the whole content area, a read-out (REW while the rewind runs, then PLAY and the point's date) at its top right, and, the first time a play is drawn on
 * a page, a 600 ms rewind of streaks running right to left.
 *
 * Where. One layer fills the post's content area border to border, in a thread and in a spun thread's ORIGIN box alike, and clipped to it: nothing is
 * drawn outside the area. It is drawn in the area's `screen` band (engine/ui/cards/effect-bands.ts; docs/plans/2026-12-18-effect-bands-design.md), the top
 * band, so the tape lies over every other card's piece, the smoke included: the whole post is watched as a recording. Where there is no area the band is
 * in the effect's own box. Every part takes no pointer, so a link or a spoiler in the words stays pressable. A ResizeObserver
 * places the layer again when the area's size changes.
 *
 * The read-out stands at the area's top right. A piece that needs room above the words (a sign taped over the top border) grows the area's own top padding inline, and the read-out stands below that room, so
 * it covers nothing the rewind brought back there. What is read is the area's padding and never whose it is: no card names another.
 *
 * The date is the play's `rewindAt` (its payload's `rewind_at`, a time), written in the reader's own time zone. The read-out is a picture of the
 * status and is hidden from assistive technology, which is given the label instead. Reduced motion draws no streak and holds the tracking line still
 * (the line is an ornament, so there is nothing to give back: the rewind hides nothing a reader needs to get through).
 *
 * A play's moment and a History version row draw the tape but never the streak: nothing in them arrives.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useMotionReduced } from '../../../../engine/ui/appearance.ts';
import { bodyBox, bodyOf, placeLayer } from '../../../../engine/ui/cards/body.ts';
import { useBand } from '../../../../engine/ui/cards/effect-bands.ts';
import { inPlayOrder, playOver, useAt } from '../../../../engine/ui/cards/plays.ts';
import type { EffectProps } from '../../../../engine/ui/cards/types.ts';
import { osdOf, readOut } from './readout.ts';
import './time-machine.css';

/** How long the rewind's streaks run on a play's first draw, in ms. */
export const STREAK_MS = 600;
/** How many streaks it draws, each at its own height and length. */
const STREAKS = 7;
/** Where the read-out stands from the area's top, in px, with no room above the words to clear (time-machine.css says the same): the strip leaves as much over it. */
const READOUT_TOP = 6;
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

function Taped({ id, playedAt, at, moment, still, children }: EffectProps & { id: string; playedAt: string; at: string | undefined }) {
  const host = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  /* The tape is the medium the post is seen through: the top band, over the smoke (effect bands design, section 2). */
  const slot = useBand(host, 'screen', useMemo(() => ({ play: id, at: playedAt }), [id, playedAt]));
  const reduced = useMotionReduced();
  const date = at === undefined ? '' : readOut(at);

  /* The streak: a play's first draw on this page, never in a moment or a History row. */
  const [fresh, setFresh] = useState(() => moment === null && !still && !rewound.has(id));
  useEffect(() => {
    if (!fresh) return;
    rewound.add(id);
    const t = setTimeout(() => setFresh(false), STREAK_MS);
    return () => clearTimeout(t);
  }, [fresh, id]);

  /* The read-out: REW while the rewind runs (never under reduced motion, which has no rewind), PLAY with the date otherwise. */
  const osd = osdOf(at, fresh && !reduced);

  /* The layer fills its slot, which is the content area's padding box (or the effect's own box where there is no area): placed from the slot's corner at the
     area's size, again whenever the area's size changes. It is drawn once the slot has come, a commit after the first. */
  useLayoutEffect(() => {
    const el = host.current!, found = layer.current;
    /* No slot yet (or none any more): no layer, so no strip to hold. */
    if (!found) { el.style.removeProperty('--dw-tm-strip'); return; }
    const lay = found;
    /* The area is found afresh each time (a takeover may move it), and watched while it is the one found. */
    let watched: HTMLElement | null = null;
    const size = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fit()) : null;
    function fit(): void {
      const area = bodyOf(el);
      if (area !== watched) {
        if (watched) size?.unobserve(watched);
        if (area) size?.observe(area);
        watched = area;
      }
      const box = bodyBox(el, area);
      placeLayer(lay, { left: 0, top: 0, w: box.w, h: box.h });
      /* The streaks travel the area's whole width (time-machine.css). */
      lay.style.setProperty('--dw-tm-w', `${box.w}px`);
      /* The band drifts the area's whole height, by transform (time-machine.css), so the drift costs no layout. */
      lay.style.setProperty('--dw-tm-h', `${box.h}px`);
      /* The room another piece holds above the words: the area's top padding where it is set inline. */
      if (area && area.style.paddingTop !== '') lay.style.setProperty('--dw-tm-top', `${Math.max(READOUT_TOP, Number.parseFloat(getComputedStyle(area).paddingTop) || 0)}px`);
      else lay.style.removeProperty('--dw-tm-top');
      stripOf(el, lay);
    }
    size?.observe(el);
    /* The slot is as large as the area's padding box, so a padding that grows is seen here where the area's content box keeps its size. */
    if (slot) size?.observe(slot);
    fit();
    return () => size?.disconnect();
  }, [slot]);

  /* The strip holds the read-out: where its boxes wrap (a narrow area), or the face arrives, the strip grows by their height, so no word lies under them. The read-out's
     width does not depend on the strip, so the padding it sets cannot change what it measures. */
  const osdKey = osd === null ? '' : `${osd.word}${osd.date ?? ''}`;
  useLayoutEffect(() => {
    const el = host.current!, lay = layer.current;
    if (!lay) return;
    stripOf(el, lay);
    const out = lay.querySelector('.dw-tm-readout');
    if (!out || typeof ResizeObserver !== 'function') return;
    const seen = new ResizeObserver(() => stripOf(el, lay));
    seen.observe(out);
    return () => seen.disconnect();
  }, [osdKey, slot]);

  return (
    <div ref={host} className="dw-tm">
      {children as ReactNode}
      {date !== '' && <span className="kb-visually-hidden">Showing this post as it was on {date}</span>}
      {slot && createPortal(
        <div ref={layer} className="dw-tm-layer" aria-hidden="true">
          <div className="dw-tm-scan" />
          {!reduced && <div className="dw-tm-track" />}
          <div className="dw-tm-foot" />
          <div className="dw-tm-snow" />
          {fresh && !reduced && (
            <div className="dw-tm-streaks">
              {Array.from({ length: STREAKS }, (_, i) => (
                <div key={i} className="dw-tm-streak" data-tm-streak="" style={{ top: `${6 + i * 13}%`, width: `${35 + ((i * 37) % 50)}%`, animationDelay: `${(i * 23) % 120}ms`, animationDuration: `${STREAK_MS - ((i * 23) % 120)}ms` }} />
              ))}
            </div>
          )}
          {osd && (
            <div className="dw-tm-readout" aria-hidden="true">
              <span className="dw-tm-osd"><Arrow mark={osd.mark} />{osd.word}</span>
              {osd.date !== null && <span className="dw-tm-osd">{osd.date}</span>}
            </div>
          )}
        </div>,
        slot,
      )}
    </div>
  );
}

/**
 * The strip above the words, in px: the read-out's height and the gap over it (26 where its boxes sit in one row), or the stylesheet's own 26 where there
 * is none. The area's own padding above the host stays as gap, as it did under the fixed 26, and so does the room another piece holds there, which the read-out stands below.
 */
function stripOf(el: HTMLElement, lay: HTMLElement): void {
  const out = lay.querySelector<HTMLElement>('.dw-tm-readout');
  if (out && out.offsetHeight > 0) el.style.setProperty('--dw-tm-strip', `${READOUT_TOP + out.offsetHeight}px`);
  else el.style.removeProperty('--dw-tm-strip');
}

/** The read-out's arrow: two left triangles for a rewind, one right triangle for a play. Drawn, so it is the same on any face. */
function Arrow({ mark }: { mark: 'rew' | 'play' }) {
  return mark === 'rew'
    ? <svg className="dw-tm-arrow" viewBox="0 0 16 10" width="16" height="10" aria-hidden="true" focusable="false"><polygon points="7,0 7,10 0,5" /><polygon points="16,0 16,10 9,5" /></svg>
    : <svg className="dw-tm-arrow" viewBox="0 0 8 10" width="8" height="10" aria-hidden="true" focusable="false"><polygon points="0,0 0,10 8,5" /></svg>;
}
