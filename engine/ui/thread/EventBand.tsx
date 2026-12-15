/**
 * The event band in a thread (docs/plans/2026-12-14-event-band-design.md, sections 4, 6 and 8): an Act that is a reveal or an announced Turn, drawn as a window of the glass set in the board. It is
 * an opaque ground, the instance's haze (mounted only while the band is within a screen of the view), a seam along its top and its foot, and a pane holding `EventFace` in a region of calm.
 *
 * The entrance. Once the band has been framed for 300ms (`watchFramed`, as the card effects use), `eventTimeline` plays: each beat is a glass move (moves.ts) on a part of the face, found by its
 * class; the seams' `run` is a sweep of their hot spot, the air's `turn` sets the smoke's tint to the class and its `thicken` ends the thin air of the story that names none. The stings go through
 * `useSound`, to the keys the instance gives (`UiInstance.eventBand`). The player's motion feel sets the pace (smooth 1, snappy 0.7). With the feel off, or with reduced motion, the band is drawn at rest from
 * its first frame with the class's air, has no Replay, and sounds `restCue` once, when it is framed.
 *
 * What "once" holds. `seen` is a module-level set of Act ids, kept for as long as the page is open (a single-page app's page-open is the document's life): an id is added when its entrance starts, when a
 * band waiting its turn leaves the view or is unmounted (a page change) and is given up, and when a rest sound is made. A band mounted again (a page change and back, strict mode's second mount, a thread read again) finds its id there and
 * is at rest with no sound, so nothing plays twice and nothing waits. A re-render of the same Act (a Realtime update to its reactions) is not a mount and changes nothing here: every
 * effect depends on the Act's id alone, and what it needs of the rest it reads from a ref. Replay is the one way to play it again.
 *
 * One at a time. `waiting` and `running` are a module-level queue: a band's turn comes when the one before it ends, a band that leaves the view while it waits leaves the line, and an unmount leaves it too,
 * so a reader who scrolls past a run of bands hears none of them, and a page of old Turn announcements (a Roster Report) costs a watch and a few moments of rest each.
 *
 * The haze and a transform. A card that jolts the page, or a Lens that moves the thread, puts a transform over the band. The smoke's layers are absolute inside the window (never fixed) and the loop's canvas is
 * the window's own size, so a transform moves them with the window and nothing is pulled to another box; only the clouds' alignment with the viewport lags by the offset until the next scroll or resize
 * measures it again, a still frame of a moving page. The band needs no glass host (frame/glass-host.ts), which is for a fixed bar. No move here transforms the element that holds the smoke: the window's own is a clip.
 *
 * Nothing the entrance does leaves the browser: it is a function of the reader's scrolling and settings, and the only requests are the sounds' warm fetches, public files named by the Act's public class.
 */
import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { useSmokeLevel, useMotionReduced } from '../appearance.ts';
import { useSound, useWarmSounds } from '../audio/sound.ts';
import { watchFramed } from '../cards/framed.ts';
import { useKayfa } from '../context.tsx';
import { GlassButton } from '../glass/Button.tsx';
import { CalmRegion } from '../glass/Calm.tsx';
import { light as pageLight, type Light, type LightWrite } from '../glass/light.ts';
import { useFeel } from '../glass/motion.ts';
import { play, type MoveName } from '../glass/moves.ts';
import { Pane } from '../glass/Pane.tsx';
import { Seam } from '../glass/Seam.tsx';
import { Smoke } from '../glass/Smoke.tsx';
import { watchInView } from '../shine/inView.ts';
import type { EventBandCue, InstanceUi } from '../types.ts';
import { EventFace } from './EventFace.tsx';
import type { EventCard } from './event.ts';
import { eventTimeline, restCue, type EventCue, type EventPart } from './event-timeline.ts';
import './event-band.css';

/** How long a band must stay framed before its entrance is asked for. */
export const FRAMED_MS = 300;
/** How long a band that is only drawn at rest holds the line while its sound rings, so two of them are heard in turn. */
const REST_MS = 1500;

/** The parts of the face that a beat moves, by the class that finds them; the window, the pane, the seams and the air are the band's own. A part the face does not draw for the story (the blade where nothing is left, say) is not found and its beats are skipped. */
const PART: Readonly<Partial<Record<EventPart, string>>> = {
  star: '.kb-event-star', eyebrow: '.kb-event-eyebrow', name: '.kb-event-name', ghost: '.kb-event-ghost', from: '.kb-event-from', chevron: '.kb-event-chevron',
  plate: '.kb-event-plate', mount: '.kb-event-mount', blade: '.kb-event-blade', shutters: '.kb-event-shutters', scan: '.kb-event-scan', bloom: '.kb-event-bloom',
  glint: '.kb-event-glint', line: '.kb-event-line', foot: '.kb-event-effect',
};

/**
 * A move that is played on a part's pieces, never on the part: the class a Turn leaves is a plate drawn as two halves, which rest slipped apart along the cut (event-band.css). The drain's first frame is a
 * half that is filled and has not slipped, held from the entrance's start, so the plate stands whole until the blade has crossed; played on the plate itself it would leave the halves torn from the first frame.
 */
const piecesOf = (move: MoveName): string | null => (move === 'drain' ? '.kb-event-half' : null);

/* ------------------------------------------------------------------------------ what has played, and the line ---- */
const seen = new Set<string>();
interface Turn { go(): void }
const waiting: Turn[] = [];
let running: Turn | null = null;

/**
 * Gives the next band its turn when none runs, a moment later (a microtask): a page that unmounts every band in one commit then takes each from the line before any is given its turn,
 * so none starts an entrance only to be cancelled.
 */
let pumping = false;
function pump(): void {
  if (running !== null || pumping) return;
  pumping = true;
  queueMicrotask(() => {
    pumping = false;
    if (running !== null) return;
    const next = waiting.shift();
    if (next === undefined) return;
    running = next;
    next.go();
  });
}
/** Joins the line; the band's turn comes at once where nothing runs. */
function enter(turn: Turn): void {
  if (running === turn || waiting.includes(turn)) return;
  waiting.push(turn);
  pump();
}
/** Leaves the line, or ends its turn, and gives the next band its turn. */
function leave(turn: Turn): void {
  const at = waiting.indexOf(turn);
  if (at >= 0) waiting.splice(at, 1);
  if (running === turn) { running = null; pump(); }
}
/** What this page has played, and the line, forgotten: for a test, which starts a page of its own. */
export function resetEventBands(): void {
  seen.clear();
  waiting.length = 0;
  running = null;
  pumping = false;
}

/* ------------------------------------------------------------------------------------------ the seams ---- */
/**
 * The two seams' light: the page's own, so a seam's hot spot follows the pointer, except while `run` sweeps it from one end to the other over `ms`, and then lets the pointer's place (or its rest)
 * come back. Its writes are the seam's own attributes and no render.
 */
function seamLight(): { readonly source: Light; run(ms: number): () => void } {
  const receivers = new Set<{ readonly el: Element; readonly write: LightWrite }>();
  let sweeping = false;
  const source: Light = {
    register(el, write) {
      const mine = { el, write };
      receivers.add(mine);
      const off = pageLight.register(el, (x, y) => { if (!sweeping) write(x, y); });
      return () => { off(); receivers.delete(mine); };
    },
  };
  return {
    source,
    run(ms) {
      let frame: number | null = null;
      let from: number | null = null;
      sweeping = true;
      const done = (): void => { sweeping = false; frame = null; for (const r of receivers) r.write(null); };
      const step = (now: number): void => {
        from ??= now;
        const p = Math.min(1, (now - from) / ms);
        for (const r of receivers) r.write(p * r.el.getBoundingClientRect().width, 3);
        if (p < 1) frame = requestAnimationFrame(step); else done();
      };
      frame = requestAnimationFrame(step);
      return () => { if (frame !== null) cancelAnimationFrame(frame); if (sweeping) done(); };
    },
  };
}

/* ------------------------------------------------------------------------------------------ the sounds ---- */
/* The instance's cue names (types.ts) and the timeline's are one list: this does not compile if either gains or loses one. */
const SAME_CUES: [EventCue] extends [EventBandCue] ? ([EventBandCue] extends [EventCue] ? true : never) : never = true;
void SAME_CUES;

/** The sound key an instance gives a cue for a class: the class's own hit, else the hit it gives all, else the cue's. */
function keyOf(band: InstanceUi['eventBand'], cue: EventCue, to: string | null): string | undefined {
  if (band === undefined) return undefined;
  return cue === 'hit' && to !== null ? band.hits?.[to] ?? band.cues.hit : band.cues[cue];
}

export interface EventBandProps {
  /** The Act's id: what "this page has played it" is kept by. */
  readonly id: string;
  readonly card: EventCard;
  readonly name: string;
  /** The character's avatar. */
  readonly star: ReactNode;
  /** The Act's date and permalink. */
  readonly meta: ReactNode;
  readonly className: (key: string) => string;
  readonly pattern?: (key: string) => string | undefined;
  /** A date in words, for when a Turn took effect. */
  readonly date: (iso: string) => string;
}

/** What the air is: whether it has turned to the class's color, and whether it is thin (the story that names no class thickens). */
interface Air { readonly turned: boolean; readonly thin: boolean }
const RESTING: Air = { turned: true, thin: false };

export function EventBand({ id, card, name, star, meta, className, pattern, date }: EventBandProps): ReactElement {
  const { ui } = useKayfa();
  const feel = useFeel(ui.glass.motion);
  const reduced = useMotionReduced();
  const entrance = feel !== null && !reduced;
  const sound = useSound();
  const player = useSmokeLevel();
  const root = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  /* Where the band starts, decided once: at rest where it cannot play or has played, else waiting for its first sight. A constant, so a render never writes over what the entrance set on the element. */
  const [played] = useState(() => seen.has(id));
  /* Where the browser has no observer nothing says when the band is framed: it is drawn at rest and rings once (`watchFramed` answers "framed" at once). */
  const watched = typeof IntersectionObserver !== 'undefined';
  const [start] = useState<'rest' | 'waiting'>(() => (!entrance || played || !watched ? 'rest' : 'waiting'));
  const [air, setAir] = useState<Air>(() => (start === 'rest' ? RESTING : { turned: false, thin: card.story === 'scan' }));
  const [near, setNear] = useState(false);
  const [inView, setInView] = useState(false);
  const latest = useRef({ card, feel, ui, entrance, sound });
  latest.current = { card, feel, ui, entrance, sound };
  const control = useRef<{ replay(): void; settle(): void } | null>(null);
  const lights = useMemo(seamLight, []);

  /* The sounds this band will make, fetched ahead (a public file named by the Act's public class). A band that has played at mount makes none, unless it is the rest sound's. */
  const keys = useMemo(() => {
    if (played) return [];
    const cues = entrance ? eventTimeline(card.story).stings.map((s) => s.cue) : [restCue(card.story)];
    return [...new Set(cues.map((c) => keyOf(ui.eventBand, c, card.to)))].filter((k): k is string => k !== undefined);
  }, [entrance, played, card.story, card.to, ui.eventBand]);
  useWarmSounds(keys);

  /* The haze: within a screen of the view it is mounted, and while the band is in view it plays its loop. */
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const stopNear = watchInView(el, setNear, { rootMargin: `${window.innerHeight}px 0px` });
    const stopView = watchInView(el, setInView);
    return () => { stopNear(); stopView(); };
  }, []);

  useEffect(() => {
    const el = root.current;
    const box = pane.current;
    if (!el || !box) return;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const animations: Animation[] = [];
    let stopSeams: (() => void) | null = null;
    let waitFor: ReturnType<typeof setTimeout> | null = null;
    let inLine = false;
    const later = (fn: () => void, ms: number): void => {
      const t = setTimeout(() => { timers.delete(t); fn(); }, ms);
      timers.add(t);
    };
    const halt = (): void => {
      for (const t of timers) clearTimeout(t);
      timers.clear();
      for (const a of animations) a.cancel();
      animations.length = 0;
      stopSeams?.();
      stopSeams = null;
    };
    const phase = (p: 'waiting' | 'play' | 'rest'): void => { el.setAttribute('data-kb-phase', p); };
    const say = (cue: EventCue): void => {
      const { card: c, ui: u, sound: s } = latest.current;
      const key = keyOf(u.eventBand, cue, c.to);
      if (key !== undefined) void s.play(key);
    };
    const settle = (): void => {
      const waited = inLine;
      halt();
      phase('rest');
      setAir(RESTING);
      leave(self);
      inLine = false;
      /* It waited its turn and cannot play now: it rings its rest cue in turn, once. */
      if (waited && !seen.has(id)) { inLine = true; enter(self); }
    };

    /* The entrance: a beat is a move on a part, a stage move, or a sting, all from this moment. */
    const enterNow = (): void => {
      const { card: c, feel: f } = latest.current;
      if (f === null) { settle(); return; }
      halt();
      seen.add(id);
      inLine = false;
      phase('play');
      setAir({ turned: false, thin: c.story === 'scan' });
      const timeline = eventTimeline(c.story, f.name === 'snappy' ? 0.7 : 1);
      for (const beat of timeline.beats) {
        if (beat.move === 'turn') later(() => setAir((a) => ({ ...a, turned: true })), beat.at);
        else if (beat.move === 'thicken') later(() => setAir((a) => ({ ...a, thin: false })), beat.at);
        else if (beat.move === 'run') later(() => { stopSeams?.(); stopSeams = lights.run(beat.ms); }, beat.at);
        else {
          const selector = PART[beat.part];
          const target = beat.part === 'window' ? el : beat.part === 'pane' ? box : selector === undefined ? null : el.querySelector(selector);
          /* The scan light runs the width of the mount it is in, which only the browser knows. */
          if (target && beat.part === 'scan') (target as HTMLElement).style.setProperty('--kb-move-span', `${(target.parentElement?.getBoundingClientRect().width ?? 0) - 3}px`);
          const pieces = piecesOf(beat.move);
          for (const piece of target === null ? [] : pieces === null ? [target] : target.querySelectorAll(pieces)) animations.push(play(piece, beat.move, beat.ms, beat.at, f));
        }
      }
      for (const sting of timeline.stings) later(() => say(sting.cue), sting.at);
      later(settle, timeline.endsAt);
    };
    /* A band drawn at rest rings its one sound when its turn comes, and holds the line a moment so two ring in turn. */
    const ring = (): void => {
      seen.add(id);
      inLine = false;
      say(restCue(latest.current.card.story));
      later(() => leave(self), REST_MS);
    };
    const self: Turn = { go: () => (latest.current.entrance && watched ? enterNow() : ring()) };

    control.current = {
      replay: () => { leave(self); halt(); inLine = true; enter(self); },
      settle,
    };

    let stopFramed: (() => void) | undefined;
    if (!seen.has(id)) {
      stopFramed = watchFramed(box, (framed) => {
        if (framed) {
          if (waitFor === null && !inLine && !seen.has(id)) {
            waitFor = setTimeout(() => { waitFor = null; inLine = true; enter(self); }, FRAMED_MS);
          }
          return;
        }
        if (waitFor !== null) { clearTimeout(waitFor); waitFor = null; }
        /* Left the view while it waited its turn: out of the line, at rest, and not played later. */
        if (inLine && running !== self) { leave(self); inLine = false; seen.add(id); phase('rest'); setAir(RESTING); }
      });
    }
    return () => {
      stopFramed?.();
      if (waitFor !== null) clearTimeout(waitFor);
      /* Unmounted while it waited its turn (a page change): given up, as if it had left the view. */
      if (inLine && running !== self) seen.add(id);
      halt();
      leave(self);
      control.current = null;
    };
  }, [id, lights, watched]);

  /* The feel goes off, or motion is reduced, while the band waits or plays: it is at rest at once. */
  useEffect(() => { if (!entrance) control.current?.settle(); }, [entrance]);

  const controls = entrance ? <GlassButton kind="quiet" size="s" onClick={() => control.current?.replay()}>Replay</GlassButton> : undefined;
  const level = !near ? 'off' : air.thin ? (player === 'off' ? 'off' : 'low') : undefined;
  const tint = air.turned && card.to !== null ? card.to : undefined;
  return (
    <div ref={root} className="kb-glass kb-event-window" data-kb-phase={start}>
      <Smoke surface="event" {...(tint === undefined ? {} : { tint })} {...(level === undefined ? {} : { level })} loop={near && inView}>
        <div className="kb-event-seam" data-kb-edge="top"><Seam points="0,3 10000,3" hot={0.5} source={lights.source} /></div>
        <Pane ref={pane} cut="dialog" className="kb-event-pane">
          <CalmRegion className="kb-event-calm">
            <EventFace card={card} name={name} className={className} {...(pattern === undefined ? {} : { pattern })} star={star} meta={meta} date={date} {...(controls === undefined ? {} : { controls })} />
          </CalmRegion>
        </Pane>
        <div className="kb-event-seam" data-kb-edge="foot"><Seam points="0,3 10000,3" hot={0.5} source={lights.source} /></div>
      </Smoke>
    </div>
  );
}
