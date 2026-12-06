/**
 * Kick Me's effect (docs/plans/2026-12-06-kick-me-renders-plan.md, Task 6; docs/plans/2026-12-06-kick-me-renders-design.md, sections 1, 3 and 5; first built in
 * docs/plans/2026-11-20-refund-outcome-plan.md, task 8): a cardboard sign taped across the top border of the post's content area, about a third of the way in from the right,
 * rendered in Blender and painted on the page (sheets.ts). At rest it is one frame of the `rest` strip, drawn by `background-position` as the present's box is: the frame is the
 * stage, `min(handedOut, 3)`, and each kick (a card handed back) has stamped a boot print and crumpled the sign one stage further. A splotch is drawn for each boo since the sign
 * went up (`boosOf`, over the kinds in the Gimmick's quadrants, `isBooOf`), repainted at most once per 500 ms while the tally grows. A fresh sign is pristine: no prints.
 *
 * Until the painter answers, and if it answers null, the old drawing is shown without its prints (the stand-in, so the sign is never blank); the strip it answered stays on screen
 * while the next is painted, and a strip is released when the next replaces it, on unmount, and at once if its answer comes after the sign has gone.
 *
 * Where. It fills nothing, on purpose (CLAUDE.md, "An effect fills the post, border to border"): the joke is a sign someone slapped on the post's back when it was not looking, and it
 * reads as slapped on because it breaks the frame. It is drawn in a layer placed over the content area the way Feelin' Fab's foil is (engine/ui/cards/body.ts: `bodyOf`, `bodyBox`,
 * `placeLayer`, the bare `data-kb-effect-ink` mark the thread's CSS lifts above the words): in a thread that is the post's body, and in a spun thread's ORIGIN box it is the box's area
 * under its band, so the sign is taped across that box's top border the same way. The frame is larger than the sign (the tape, the shadow and the hanging stage), so it is placed so
 * the sign's box stands where the drawing's sign stood: the sign's width is at most 40% of the area's and at most 160 px, the frame is scaled by that width over the manifest's
 * `signWidth`, and its `border` row sits on the layer's top edge, its `center` column on the sign's middle (kick-me.css says the same). While the sign is up the area's top padding
 * grows by `below` of the sign's width, what the lowest stage reaches under the border, the same at every stage so no word sits under it and none moves when a kick lands (the area's
 * own padding and the inline growth, put back when the sign goes).
 *
 * The sign assumes it is the only effect writing the area's inline paddingTop while it is up: it puts back what the area had when it goes.
 *
 * Nothing in it is pressable and it covers nothing pressable: the layer takes no press (kick-me.css) and holds no control. The sign is a picture with a label that says how many kicks
 * are left; the prints and dirt are decoration. The count of kicks and the tally are public (what a cast's flavor and caster already show, and the reader's own Reactions row), so the
 * effect reads nothing about who is looking. A moment draws its plays' stage with no tally, so no splotches.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { bodyBox, bodyOf, placeLayer } from '../../../../engine/ui/cards/body.ts';
import { alignmentTag } from '../../../../engine/ui/cards/faces.ts';
import { useAt } from '../../../../engine/ui/cards/plays.ts';
import type { CardPlay, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { kickMe } from '../../cards/kick-me.ts';
import manifest from './art/manifest.json';
import { boosOf, isBooOf } from './paint.ts';
import { releaseFrames, signFrames } from './sheets.ts';
import './kick-me.css';

/** The sign's viewBox, 200 by 90: its height is 9 twentieths of its width. */
const W = 200;
const H = 90;
/** The widest the sign is drawn, in px, and the share of the area's width it may take at most (kick-me.css says the same). */
const MOST_PX = 160;
const MOST_SHARE = 0.4;

/** How far the lowest stage reaches below the border, as a share of the sign's width, from the manifest. */
const BELOW = manifest.below;
/** The stage the rest strip draws, 0 to 3: one frame each. */
const LAST_STAGE = manifest.sheets.rest.frames - 1;
/** At most one repaint this often while the tally grows. */
const REPAINT_MS = 500;

/** How far the sign reaches below the border for a content area `width` px wide, in px to the hundredth: its width (at most 40% of the area's, at most 160 px) times `below`. The padding grows by this. */
export function signHeight(width: number): number {
  const w = Math.min(MOST_PX, MOST_SHARE * Math.max(0, width));
  return Math.round(w * BELOW * 100) / 100;
}

/** Strokes for each letter of the sign, in a 30 by 38 cell, drawn with a round marker: K, I, C, M, E, as a hand would. */
const STROKES = {
  K: 'M2 0V38M24 0L4 20L25 38',
  I: 'M10 0V38M2 1H18M2 37H18',
  C: 'M26 6Q14 -3 5 8Q-2 20 5 31Q14 41 26 33',
  M: 'M2 38V0L15 23L28 0V38',
  E: 'M25 1H3V37H25M3 19H20',
} as const;
/**
 * "KICK ME" as [letter, x of its cell, tilt in degrees]: the letters are not quite level, as a marker's are not. Each cell is drawn at LETTER_SCALE
 * from (x, LETTER_Y), so the lettering stands inside the cardboard with room on every side and a clear space between KICK and ME (a unit test pins both).
 */
export const LETTERS = [['K', 24.4, -2], ['I', 47.4, 1], ['C', 66, -1], ['K', 89.4, 2], ['M', 129.4, -1], ['E', 153.6, 2]] as const;
export const LETTER_SCALE = 0.8;
export const LETTER_Y = 13;
/** The marker's width in the sign's own units (it is drawn at 7.5 before the scale, so 6 here). */
export const MARKER = 7.5 * LETTER_SCALE;
export { STROKES, W as SIGN_W, H as SIGN_H };

/** The old drawing, without prints: the stand-in until the strip is painted, and if it will not be. */
function Fallback() {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      {/* The cardboard, a little out of square, with its corrugation showing faintly. */}
      <polygon points="3,5 197,2 199,85 1,88" fill="#c9a06b" stroke="#7d5a2f" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M8 14H192M7 22H193M7 30H193M7 38H193M7 46H193M7 54H193M7 62H193M7 70H193M7 78H193" stroke="#7d5a2f" strokeWidth="0.8" opacity="0.18" fill="none" />
      {/* The lettering. */}
      <g fill="none" stroke="#2a0f0a" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round">
        {LETTERS.map(([letter, x, tilt], i) => (
          <path key={i} d={STROKES[letter]} transform={`translate(${x} ${LETTER_Y}) scale(${LETTER_SCALE}) rotate(${tilt} 15 19)`} />
        ))}
      </g>
      {/* The tape across the border: a strip over each side edge, at the sign's middle, where the border runs. */}
      <rect x="-7" y="35" width="26" height="20" fill="#efe3b0" opacity="0.82" transform="rotate(-5 6 45)" />
      <rect x="181" y="35" width="26" height="20" fill="#efe3b0" opacity="0.82" transform="rotate(4 194 45)" />
    </svg>
  );
}

/** `value`, but a change comes through no sooner than `ms` after the last one that did (the first is at once; the latest wins). */
function useThrottled<T>(value: T, ms: number): T {
  const [shown, setShown] = useState(value);
  const at = useRef(Date.now());
  useEffect(() => {
    if (Object.is(value, shown)) return;
    const wait = Math.max(0, at.current + ms - Date.now());
    const timer = setTimeout(() => { at.current = Date.now(); setShown(value); }, wait);
    return () => clearTimeout(timer);
  }, [value, shown, ms]);
  return shown;
}

/** The sign: a slot the frame of the rest strip is drawn in, or the old drawing while there is no strip. One label either way. */
function Sign({ left, count, play, stage, boos }: { left: number; count: number; play: string; stage: number; boos: number }) {
  const label = `Kick Me sign: ${left} of ${count} ${alignmentTag(kickMe.refunds!.flavors[0]!)} Moves still go back to their players`;
  const repaint = useThrottled(boos, REPAINT_MS);
  /* The last strip answered, which stays while the next is asked; null if the first would not paint. */
  const [url, setUrl] = useState<string | null>(null);
  /* The one strip this sign holds (the one whose url is drawn): released when the next replaces it and on unmount; an answer after cleanup is released at once. */
  const held = useRef<{ readonly play: string; readonly boos: number } | null>(null);
  const let_go = (): void => { if (held.current !== null) releaseFrames(held.current.play, 0, held.current.boos, 'rest'); held.current = null; };
  useEffect(() => {
    let live = true;
    void signFrames(play, 0, repaint, 'rest').then((answer) => {
      if (!live) { if (answer !== null) releaseFrames(play, 0, repaint, 'rest'); return; }
      if (answer === null) return; // the strip already drawn (or the old drawing) stays
      let_go();
      held.current = { play, boos: repaint };
      setUrl(answer);
    });
    return () => { live = false; };
  }, [play, repaint]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => let_go, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (url === null) return <span className="dw-kick-sign" role="img" aria-label={label}><Fallback /></span>;
  /* The frame of the strip: the stage's, its position a share of the strip over (frames - 1). */
  const x = (stage / LAST_STAGE) * 100;
  return (
    <span
      className="dw-kick-frame"
      role="img"
      aria-label={label}
      style={{ backgroundImage: `url(${url})`, backgroundSize: `${(LAST_STAGE + 1) * 100}% 100%`, backgroundPosition: `${x}% 0%` }}
    />
  );
}

export function KickMeEffect(props: EffectProps) {
  const { plays, children } = props;
  const inMoment = props.moment !== null;
  const ends = useMemo(() => plays.flatMap((p) => (p.ends !== undefined ? [Date.parse(p.ends)] : [])), [plays]);
  const clock = useAt(inMoment ? [] : ends);
  const now = props.moment ? props.moment.at : clock;
  /* A moment draws every play it is handed, as they stood; a live post drops the plays whose end has passed (the engine goes on handing them over). */
  const live = useMemo(() => (inMoment ? plays : plays.filter((p) => p.ends === undefined || Date.parse(p.ends) > now)), [plays, inMoment, now]);
  /* One sign a post; if there are more, the latest is the one that pays and hands cards back. */
  const latest = live.at(-1);
  return latest ? <Taped {...props} play={latest} handedOut={latest.handedOut ?? 0}>{children}</Taped> : <>{children}</>;
}

function Taped({ play, handedOut, met, moment, tally, localKinds, children }: EffectProps & { play: CardPlay; handedOut: number }) {
  const { instance } = useKayfa();
  const host = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const count = kickMe.refunds!.count;
  const left = Math.max(0, count - handedOut);
  /* A splotch for each boo since the sign went up: the tally's growth over the kinds in the Gimmick's quadrants (a moment has no tally, so none). */
  const boos = useMemo(
    () => boosOf(moment === null ? tally : null, play.tallyAt, isBooOf(instance.reactions, localKinds ?? [], (kickMe.gimmick?.kind === 'earn' ? (kickMe.gimmick.quadrants ?? []) : []))),
    [tally, play, instance, moment, localKinds],
  );
  /* The reader has met the card when the sign is first taped up (a moment meets nothing). */
  const met1 = useRef(false);
  useEffect(() => {
    if (moment !== null || met1.current) return;
    met1.current = true;
    met();
  }, [met, moment]);

  /* The area the sign is taped to, its padding made room, and the layer placed over it; again whenever the area's size changes. */
  useLayoutEffect(() => {
    const el = host.current!, lay = layer.current!;
    let area: HTMLElement = bodyOf(el) ?? el;
    /* Each area's own inline paddingTop, taken the first time the sign meets it (never again: it would then be the sign's own growth), and put back when the sign leaves it. */
    const own = new Map<HTMLElement, string>();
    const meet = (a: HTMLElement): void => { if (!own.has(a)) own.set(a, a.style.paddingTop); };
    meet(area);
    const fit = (): void => {
      const next = bodyOf(el) ?? el;
      if (next !== area) { area.style.paddingTop = own.get(area) ?? ''; area = next; meet(area); }
      /* Put the area's own padding back first (an inline one it had, else the sheet's), so what is read is that and not the sign's growth, which a narrower screen would otherwise stack. */
      area.style.paddingTop = own.get(area) ?? '';
      const base = Number.parseFloat(getComputedStyle(area).paddingTop) || 0;
      area.style.paddingTop = `${Math.round((base + signHeight(area.clientWidth)) * 100) / 100}px`;
      placeLayer(lay, bodyBox(el, area === el ? null : area));
    };
    fit();
    const size = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    size?.observe(area);
    if (area !== el) size?.observe(el);
    return () => { size?.disconnect(); for (const [a, was] of own) a.style.paddingTop = was; };
  }, []);

  return (
    <div ref={host} className="dw-kick">
      {children as ReactNode}
      <div ref={layer} className="dw-kick-layer" data-kb-effect-ink="">
        <Sign left={left} count={count} play={play.id} stage={Math.min(handedOut, LAST_STAGE)} boos={boos} />
      </div>
    </div>
  );
}
