/**
 * Kick Me's effect (docs/plans/2026-12-06-kick-me-renders-plan.md, Task 6; docs/plans/2026-12-06-kick-me-renders-design.md, sections 1, 3 and 5; first built in
 * docs/plans/2026-11-20-refund-outcome-plan.md, task 8): a cardboard sign taped across the top border of the post's content area, about a third of the way in from the right and always clear of the post's marks (kick-me.css),
 * rendered in Blender and painted on the page (sheets.ts). At rest it is one frame of the `rest` strip, drawn by `background-position` as the present's box is: the frame is the
 * stage, `min(handedOut, 3)`, and each kick (a card handed back) has stamped a boot print and crumpled the sign one stage further. A splotch is drawn for each boo since the sign
 * went up (`boosOf`, over the kinds in the Gimmick's quadrants, `isBooOf`), repainted at most once per 500 ms while the tally grows. A fresh sign is pristine: no prints.
 *
 * Until the painter answers, and if it answers null, the old drawing is shown without its prints (the stand-in, so the sign is never blank); the strip it answered stays on screen
 * while the next is painted, and a strip is released when the next replaces it, on unmount, and at once if its answer comes after the sign has gone.
 *
 * Where. It fills nothing, on purpose (CLAUDE.md, "An effect fills the post, border to border"): the joke is a sign someone slapped on the post's back when it was not looking, and it
 * reads as slapped on because it breaks the frame. It is a piece in the `surface` band (engine/ui/cards/effect-bands.ts, `useBand`; docs/plans/2026-12-18-effect-bands-design.md): its layer is in a slot of its own that fills the
 * content area's padding box (engine/ui/cards/body.ts: `bodyOf`), so a later splat covers it and a sign taped after a splat lies on it. In a thread that area is the post's body, and in a spun thread's ORIGIN box it is the box's area
 * under its band, so the sign is taped across that box's top border the same way. The frame is larger than the sign (the tape, the shadow and the hanging stage), so it is placed so
 * the sign's box stands where the drawing's sign stood: the sign's width is at most 40% of the area's and at most 160 px, the frame is scaled by that width over the manifest's
 * `signWidth`, and its `border` row sits on the layer's top edge, its `center` column on the sign's middle (kick-me.css says the same). While the sign is up the area's top padding
 * grows by `below` of the sign's width, what the lowest stage reaches under the border, the same at every stage so no word sits under it and none moves when a kick lands (the area's
 * own padding and the inline growth, put back when the sign goes).
 *
 * The sign assumes it is the only effect writing the area's inline paddingTop while it is up: it puts back what the area had when it goes.
 *
 * Nothing in it is pressable and it covers nothing pressable: the layer takes no press (kick-me.css) and holds no control. The sign is a picture with a label that says how many kicks
 * are left; the prints and dirt are decoration. A sign a moment or a rewind shows that has ended since hands nothing back, so its label says it ended and how many had gone back by the time shown (`useEndedSince`); one still up says how many were left then, since more may have gone back by now. The count of kicks and the tally are public (what a cast's flavor and caster already show, and the reader's own Reactions row), so the
 * effect reads nothing about who is looking. A moment draws its plays' stage with no tally, so no splotches.
 *
 * The kick (Task 7; design section 4). A sign that is on screen when `handedOut` grows past the stage it drew plays that kick, once the post's landing is over: the card that kicked it is thrown at the post,
 * and a cover floods the row, so a kick played then is under the card (#2514, K2). While a landing is on the post and while a kick is owed or plays, the sign holds the post's next landing (`holdLandings`), so a second kick close on the first is
 * thrown after it and plays its own. The previous rest frame stays while the kick sheet (`kick<k>`, k the new stage,
 * so a jump from 1 to 3 plays kick3 alone) is painted, then its frames are drawn on requestAnimationFrame at the manifest's fps and the sign ends on the rest stage; a sheet that answers null goes straight to
 * the new stage. At the impact frame (the manifest's) the sounds are asked for (`kick-me.thud` for every kick, `kick-me.rip` for the third) and a puff of grit in the new print's mud flies from the print's center as
 * the frame draws it (sheets.ts `impactPoint`, the sign's middle if none is found); its pieces take no pointer and are gone by 550 ms. A sign that mounts already kicked with none before it on the page, a moment and reduced motion draw the new
 * stage at once, with no frames and no puff. The sounds follow Present For You's house rule: motion does not decide them, the game's sound settings do (issue #1463 asks the owner), so reduced motion still asks
 * for them, as the kick arrives.
 *
 * The sign is drawn afresh in the middle of this. A card whose effect wraps the post from outside puts the sign in another place in the tree, so React mounts a new sign as that card lands, and a second as the
 * effect's code loads. The new one is drawn while the old is still on the page, so it takes over the stage the old one showed and its painted strip (`onPage`) and plays the kick from there. A sign with none before it, on a page
 * opened later, starts at the stage the sign is at.
 */
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useMotionReduced } from '../../../../engine/ui/appearance.ts';
import { useSound } from '../../../../engine/ui/audio/sound.ts';
import { createPortal } from 'react-dom';
import { bodyOf } from '../../../../engine/ui/cards/body.ts';
import { useBand } from '../../../../engine/ui/cards/effect-bands.ts';
import { alignmentTag } from '../../../../engine/ui/cards/faces.ts';
import { createPlays, playOver, useAt, usePlays, type Plays } from '../../../../engine/ui/cards/plays.ts';
import type { CardPlay, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { usePostLanding } from '../../../../engine/ui/cards/useLanding.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { ThreadCtx } from '../../../../engine/ui/thread/context.ts';
import { kickMe } from '../../cards/kick-me.ts';
import manifest from './art/manifest.json';
import { boosOf, isBooOf, printsOf } from './paint.ts';
import { impactPoint, releaseFrames, signFrames, type SheetName } from './sheets.ts';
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
/** The kick sheets' frame rate and impact frame come from the manifest, per sheet; the puff's pieces, how long they last (they are gone by 550 ms) and how far they fly, in px. */
const PUFF_PIECES = 7;
const PUFF_MS = 500;
const PUFF_REACH = 22;
/** The longest a kick waits for its sheet before the sign goes straight to its new stage: it holds the post's next landing meanwhile. */
const SHEET_CAP_MS = 4000;
const SHEETS = manifest.sheets as Readonly<Record<string, { readonly frames: number; readonly fps?: number; readonly impact?: number }>>;
/** The impact point when none is found: the sign's middle, on the border, as a share of the frame. */
const MIDDLE = { x: manifest.center / manifest.frame.w, y: manifest.border / manifest.frame.h };

/** One piece of grit's flight, a pure function of its index: spread around the circle, with its own distance. */
const flight = (i: number): { dx: number; dy: number } => {
  const angle = (i / PUFF_PIECES) * 2 * Math.PI + (i % 2) * 0.3;
  const far = PUFF_REACH * (0.6 + 0.4 * ((i * 37) % 10) / 10);
  return { dx: Math.round(Math.cos(angle) * far * 10) / 10, dy: Math.round(Math.sin(angle) * far * 10) / 10 };
};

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

/** What a kick in flight draws: its strip and its frame now, and how far the post's marks reached as it started, which it holds: a mark that lands meanwhile moves the sign once the kick is done. */
interface Kick { readonly url: string; readonly frames: number; readonly frame: number; readonly reach: string }
/** The grit a kick threw: where (a share of the frame) and in what color. It lives apart from the kick, so it outlasts the kick's last frame and fades over the rest frame. */
interface Puff { readonly id: number; readonly at: { readonly x: number; readonly y: number }; readonly mud: string }

/** The stage a live sign shows and the rest strip it is drawn from (null until one is painted), by where it stands and its play, while it is on the page: what the sign that replaces it starts from. */
interface Drawn { stage: number; url: string | null }
const onPage = new Map<string, Drawn>();

/** The sign's `Drawn`, one for each sign taped: it starts at the stage the sign it replaces shows, or at `stage` where there is none. A sign shown as it stood (`still`) is no part of this. */
function useDrawn(key: string, stage: number, still: boolean): Drawn {
  /* Read as this one is first drawn, when the one it replaces has not gone yet. */
  const drawn = useMemo<Drawn>(() => {
    const before = still ? undefined : onPage.get(key);
    return { stage: Math.min(stage, before?.stage ?? stage), url: before?.url ?? null };
  }, [key, still]); // eslint-disable-line react-hooks/exhaustive-deps
  /* The sign this one replaces takes its entry away before this one's is put there: React runs every layout effect's cleanup first. */
  useLayoutEffect(() => {
    if (still) return;
    onPage.set(key, drawn);
    return () => { onPage.delete(key); };
  }, [key, still, drawn]);
  return drawn;
}

/** The sign: a slot the frame of the rest strip (or, in a kick, of the kick's strip) is drawn in, or the old drawing while there is no strip. One label either way. */
function Sign({ handedOut, count, play, stage: target, boos, still, ended, page, landing, holdLandings }: { handedOut: number; count: number; play: string; stage: number; boos: number; still: boolean; ended: boolean; page: Drawn; /** A landing is on the post: a kick waits for it to end. */ landing: boolean; holdLandings: (held: boolean) => void }) {
  const moves = `${alignmentTag(kickMe.refunds!.flavors[0]!)} Moves`;
  const label = ended
    ? `Kick Me sign, ended: ${Math.min(count, handedOut)} of ${count} ${moves} had gone back to their players by then`
    : `Kick Me sign: ${Math.max(0, count - handedOut)} of ${count} ${moves} ${still ? 'were still to go back to their players then' : 'still go back to their players'}`;
  const repaint = useThrottled(boos, REPAINT_MS);
  const reduced = useMotionReduced();
  const sound = useSound();
  /* The last strip answered, which stays while the next is asked; null if the first would not paint. */
  const [url, setUrl] = useState(page.url);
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
      page.url = answer;
      setUrl(answer);
    });
    return () => { live = false; };
  }, [play, repaint]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => let_go, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* The stage the rest strip shows, which trails `stage` while a kick is asked for and played: the sign mounts on its stage, and a rise it is on screen for is played, once no landing is on the post (`stage`, the last stage the sign was free to go to). The latest boos and sounds are read from refs so a repaint or a render mid-kick does not restart it. */
  const [shown, setShown] = useState(page.stage);
  const [stage, setStage] = useState(page.stage);
  if (!landing && stage !== target) setStage(target);
  /* The stage the sign that replaces this one starts from. A kick whose boot has landed is not played again. */
  useLayoutEffect(() => { page.stage = shown; }, [page, shown]);
  /* Held from the moment a landing is on the post, before its cast is counted: a press ends a landing at once, and the next would start with it.
   * As an effect and not a layout effect: the sign this one replaces lets its own hold go in one, and all of those run first. */
  const owed = !still && (landing || target !== shown);
  useEffect(() => {
    if (!owed) return;
    holdLandings(true);
    /* Let go as the kick is over, and as the sign goes with one owed: its time can run out, and the engine goes on drawing the effect around where it hung. */
    return () => holdLandings(false);
  }, [holdLandings, owed]);
  const [kick, setKick] = useState<Kick | null>(null);
  const [puff, setPuff] = useState<Puff | null>(null);
  const puffs = useRef(0); // each puff's own id, so its pieces are new elements and their CSS animation restarts
  /* The puff is cleared by its own timer, which a kick's end does not stop; it is stopped when the puff is replaced and on unmount. */
  useEffect(() => {
    if (puff === null) return;
    const timer = setTimeout(() => setPuff(null), PUFF_MS + 50);
    return () => clearTimeout(timer);
  }, [puff]);
  const latest = useRef({ boos: repaint, sound, reduced });
  latest.current = { boos: repaint, sound, reduced };
  const drawn = useRef<HTMLSpanElement>(null);
  const thud = (k: number): void => { void latest.current.sound.play('kick-me.thud'); if (k === LAST_STAGE) void latest.current.sound.play('kick-me.rip'); };
  useEffect(() => {
    if (stage === shown) return;
    if (still || stage < shown) { setShown(stage); return; }
    /* Reduced motion is read when a kick starts: toggling it mid-kick neither restarts the kick nor asks for its sounds again. */
    if (latest.current.reduced) { thud(stage); setShown(stage); return; }
    const sheet = `kick${stage}` as SheetName;
    const spec = SHEETS[sheet];
    const asked = latest.current.boos;
    let live = true, got = false, raf = 0;
    const cap = setTimeout(() => setShown(stage), SHEET_CAP_MS);
    /* The impact point is asked with the sheet and the frames start when both have answered, so the puff is ready at the impact frame; a point not found (or that would not load) is the sign's middle and never holds the kick, and a sheet that would not load is no sheet: the new stage at once. */
    const print = printsOf(play, stage)[stage - 1]!;
    void Promise.all([signFrames(play, stage, asked, sheet).catch(() => null), impactPoint(sheet, print.x, print.y).catch(() => null)]).then(([answer, point]) => {
      if (!live) { if (answer !== null) releaseFrames(play, stage, asked, sheet); return; }
      clearTimeout(cap);
      if (answer === null || !spec) { if (answer !== null) releaseFrames(play, stage, asked, sheet); setShown(stage); return; }
      got = true;
      const step = 1000 / (spec.fps ?? 24);
      let start = -1, at = -1, landed = false;
      setKick({ url: answer, frames: spec.frames, frame: 0, reach: getComputedStyle(drawn.current!).getPropertyValue('--dw-kick-reach') });
      const tick = (now: number): void => {
        if (start < 0) start = now;
        const f = Math.floor((now - start) / step);
        if (f >= spec.frames) { setKick(null); setShown(stage); return; }
        if (f !== at) {
          at = f;
          if (!landed && f >= (spec.impact ?? 0)) {
            landed = true;
            page.stage = stage;
            thud(stage);
            setPuff({ id: ++puffs.current, at: point ?? MIDDLE, mud: print.mud });
          }
          setKick((was) => (was === null ? was : { ...was, frame: f }));
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    return () => {
      live = false;
      clearTimeout(cap);
      cancelAnimationFrame(raf);
      if (got) { releaseFrames(play, stage, asked, sheet); setKick(null); }
    };
  /* A kick that supersedes one in flight shows the sign's rest stage in between (`shown`, the last stage it came to rest on) until its own sheet answers: the old strip is released at once and the drawn stage is never one that was not reached. */
  }, [stage, shown, still, play]); // eslint-disable-line react-hooks/exhaustive-deps

  if (url === null && kick === null) return <span ref={drawn} className="dw-kick-sign" role="img" aria-label={label}><Fallback /></span>;
  /* The frame of the strip: the stage's, its position a share of the strip over (frames - 1). */
  const frames = kick?.frames ?? LAST_STAGE + 1;
  const x = ((kick?.frame ?? Math.min(shown, LAST_STAGE)) / (frames - 1)) * 100;
  return (
    <span
      ref={drawn}
      className="dw-kick-frame"
      role="img"
      aria-label={label}
      style={{ backgroundImage: `url(${kick?.url ?? url})`, backgroundSize: `${frames * 100}% 100%`, backgroundPosition: `${x}% 0%`, ...(kick?.reach ? { '--dw-kick-reach': kick.reach } : {}) } as CSSProperties}
    >
      {puff && Array.from({ length: PUFF_PIECES }, (_, i) => {
        const { dx, dy } = flight(i);
        const style = { left: `${puff.at.x * 100}%`, top: `${puff.at.y * 100}%`, backgroundColor: puff.mud, pointerEvents: 'none', '--dx': `${dx}px`, '--dy': `${dy}px` } as CSSProperties;
        return <i key={`${puff.id}-${i}`} className="dw-kick-grit" style={style} />;
      })}
    </span>
  );
}

/** A thread with no plays of its own to ask, and no card that keeps. */
const NO_PLAYS = createPlays();
const NO_KEEPS: ReadonlySet<string> = new Set();

/**
 * Whether a sign drawn as it stood (a moment, or a rewind) is over by now. The effect is handed the play without what has happened to it since, so the page's own plays are asked: they hold a cut and an
 * admin's end. One they do not hold is judged by its own time.
 */
function useEndedSince(play: CardPlay, moment: EffectProps['moment'], store: Plays): boolean {
  const held = usePlays(store, play.post).plays.find((p) => p.id === play.id) ?? play;
  const ends = useMemo(() => (play.ends === undefined ? [] : [Date.parse(play.ends)]), [play.ends]);
  const now = useAt(ends);
  return moment !== null && playOver(held, now, NO_KEEPS);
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

function Taped({ post, play, handedOut, moment, place, tally, localKinds, holdLandings, children }: EffectProps & { play: CardPlay; handedOut: number }) {
  const { instance } = useKayfa();
  const host = useRef<HTMLDivElement>(null);
  /* The sign is a piece in the `surface` band: a slot of its own in the layer of the content area the host stands in, which fills the area's padding box. */
  const slot = useBand(host, 'surface', { play: play.id, at: play.playedAt });
  const count = kickMe.refunds!.count;
  const thread = useContext(ThreadCtx);
  const store = (place === 'origin' ? thread?.originPlays : thread?.plays) ?? NO_PLAYS;
  const ended = useEndedSince(play, moment, store);
  const { run } = usePostLanding(store, post.id);
  const still = moment !== null;
  const stage = Math.min(handedOut, LAST_STAGE);
  const drawn = useDrawn(`${place} ${play.id}`, stage, still);
  /* A splotch for each boo since the sign went up: the tally's growth over the kinds in the Gimmick's quadrants (a moment has no tally, so none). */
  const boos = useMemo(
    () => boosOf(moment === null ? tally : null, play.tallyAt, isBooOf(instance.reactions, localKinds ?? [], (kickMe.gimmick?.kind === 'earn' ? (kickMe.gimmick.quadrants ?? []) : []))),
    [tally, play, instance, moment, localKinds],
  );
  /* The area the sign is taped to, its padding made room; again whenever the area's size changes. */
  useLayoutEffect(() => {
    const el = host.current!;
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
      {slot && createPortal(
        <div className="dw-kick-layer">
          <Sign key={play.id} handedOut={handedOut} count={count} ended={ended} play={play.id} stage={stage} boos={boos} still={still} page={drawn} landing={!still && run !== null && run.phase !== 'opened'} holdLandings={holdLandings} />
        </div>,
        slot,
      )}
    </div>
  );
}
