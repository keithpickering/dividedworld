/**
 * The glass band: the machinery under the event band and the move band (docs/plans/2026-12-14-event-band-design.md, sections 4, 6 and 8; docs/plans/2026-12-17-move-band-design.md, section 4).
 * It is an opaque ground, the instance's haze (mounted only while the band is within a screen of the view), a seam along its top and its foot, and a pane holding a face in a region of calm. What
 * differs between the two faces is given to it: the face (a node, drawn with Replay where the entrance can play), the selectors of the parts a beat moves, the timeline at a pace (and whether it is a
 * turnover), the cue a band at rest rings, the sound key of a cue, whether the air turns to a color and thickens (`air`: absent is the house's air, in every story), and the band's play key (`id`).
 *
 * The entrance. Once the band has been framed for 300ms (`watchFramed`, as the card effects use), the timeline plays: each beat is a glass move (moves.ts) on a part of the face, found by its
 * selector; the seams' `run` is a sweep of their hot spot, the air's `turn` sets the smoke's tint to the class and its `thicken` ends the thin air of the story that names none. The stings go
 * through `useSound`. The player's motion feel sets the pace (smooth 1, snappy 0.7). With the feel off, or with reduced motion, the band is drawn at rest from its first frame with the final air,
 * has no Replay, and sounds its rest cue once, when it is framed.
 *
 * What "once" holds. `seen` is a module-level set of play keys, kept for as long as the page is open (a single-page app's page-open is the document's life): a key is added when its entrance starts,
 * when a band waiting its turn leaves the view or is unmounted (a page change) and is given up, and when a rest sound is made. A band mounted again (a page change and back, strict mode's second
 * mount, a thread read again) finds its key there and is at rest with no sound, so nothing plays twice and nothing waits. A re-render of the same key (a Realtime update to its reactions) is not a
 * mount and changes nothing here: every effect depends on the key alone, and what it needs of the rest it reads from a ref. Replay is the one way to play it again.
 *
 * A key that changes while the band is mounted (a move's end arriving live) is a new entrance on the band as it stands: the old key's run is cancelled, the band stays drawn (it is not hidden to
 * wait, as a first sight is), and the new key is not seen, so it joins the line when it has been framed for 300ms and plays the timeline as a turnover, with no opening, where the reader was shown the pane at the key before (its entrance began, or it was revealed at rest, however it came to rest); where the band never showed its pane (it was still waiting for its first sight) it is a whole entrance, opening and all, from the pane's waiting look. A key that changes again
 * before then (an end, then a reversal) takes the first's place: the line holds the band once, and the one that plays is the last.
 *
 * One at a time. `waiting` and `running` are a module-level queue, one for every face: a band's turn comes when the one before it ends, a band that leaves the view while it waits leaves the line,
 * and an unmount leaves it too, so a reader who scrolls past a run of bands hears none of them, and a page of old bands costs a watch and a few moments of rest each.
 *
 * The haze and a transform. A card that jolts the page, or a Lens that moves the thread, puts a transform over the band. The smoke's layers are absolute inside the window (never fixed) and the loop's canvas is
 * the window's own size, so a transform moves them with the window and nothing is pulled to another box; only the clouds' alignment with the viewport lags by the offset until the next scroll or resize
 * measures it again, a still frame of a moving page. The band needs no glass host (frame/glass-host.ts), which is for a fixed bar. No move here transforms the element that holds the smoke: the window's own is a clip.
 *
 * Nothing the entrance does leaves the browser: it is a function of the reader's scrolling and settings, and the only requests are the sounds' warm fetches, public files named by the band's public state.
 */
import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { useSmokeLevel, useMotionReduced } from '../appearance.ts';
import { useSound, useWarmSounds } from '../audio/sound.ts';
import { watchFramed } from '../cards/framed.ts';
import { useKayfa } from '../context.tsx';
import { GlassButton } from '../glass/Button.tsx';
import { CalmRegion } from '../glass/Calm.tsx';
import { floatOnScroll } from '../glass/float.ts';
import { light as pageLight, type Light, type LightWrite } from '../glass/light.ts';
import { useFeel } from '../glass/motion.ts';
import { play, type MoveName } from '../glass/moves.ts';
import { Pane } from '../glass/Pane.tsx';
import { Seam } from '../glass/Seam.tsx';
import { Smoke } from '../glass/Smoke.tsx';
import { watchInView } from '../shine/inView.ts';
import './event-band.css';


/** How long a band must stay framed before its entrance is asked for. */
export const FRAMED_MS = 300;
/** How long a band that is only drawn at rest holds the line while its sound rings, so two of them are heard in turn. */
const REST_MS = 1500;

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
export function resetGlassBands(): void {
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
/* ------------------------------------------------------------------------------------------ the band ---- */
/** A beat of a timeline: a glass move on a part found by its selector (`window` and `pane` are the band's own), or a stage move. */
export interface GlassBeat<Part extends string> { readonly at: number; readonly ms: number; readonly part: Part; readonly move: MoveName | 'run' | 'turn' | 'thicken' }
export interface GlassTimeline<Part extends string, Cue extends string> {
  readonly beats: readonly GlassBeat<Part>[];
  readonly stings: readonly { readonly at: number; readonly cue: Cue }[];
  readonly endsAt: number;
}

export interface GlassBandProps<Part extends string, Cue extends string> {
  /** The band's play key: what "this page has played it" is kept by. A change while mounted is a new entrance, played as a turnover. */
  readonly id: string;
  /** The air's story: the color it turns to (null: none) and whether it begins thin. Absent: the house's air, which never turns and never thickens. */
  readonly air?: { readonly to: string | null; readonly thin: boolean };
  /** The face the pane holds, given Replay where the entrance can play. */
  readonly face: (controls: ReactNode | undefined) => ReactElement;
  /** The selector of each part a beat moves, within the band; a part with none here is skipped. */
  readonly parts: Readonly<Partial<Record<Part, string>>>;
  /** The entrance at a pace; a turnover leaves the opening out. */
  readonly timeline: (pace: number, turnover: boolean) => GlassTimeline<Part, Cue>;
  /** What a band drawn at rest sounds once. */
  readonly restCue: Cue;
  /** The sound key the instance gives a cue, if any. */
  readonly soundKey: (cue: Cue) => string | undefined;
  /** What the face's cues and timeline depend on (its story, its class): the sounds to fetch ahead are worked out again only when this or the instance's sounds change. */
  readonly cueKey: string;
  /** Told a key's entrance has begun, or that the band is at rest at that key without playing it (given up, reduced motion, seen): a face that held the band's last look for a turnover shows the key's now. */
  readonly onReveal?: (id: string) => void;
}

/** What the air is: whether it has turned to the class's color, and whether it is thin (the story that names no class thickens). */
interface Air { readonly turned: boolean; readonly thin: boolean }
const RESTING: Air = { turned: true, thin: false };

export function GlassBand<Part extends string, Cue extends string>({ id, air: story, face, parts, timeline, restCue, soundKey, cueKey, onReveal }: GlassBandProps<Part, Cue>): ReactElement {
  const { ui } = useKayfa();
  const feel = useFeel(ui.glass.motion);
  const reduced = useMotionReduced();
  const entrance = feel !== null && !reduced;
  const sound = useSound();
  const player = useSmokeLevel();
  const root = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  /* The key the band was mounted at. A later key is a turnover. */
  const [first] = useState(id);
  /* Where the band starts, decided once: at rest where it cannot play or has played, else waiting for its first sight. A constant, so a render never writes over what the entrance set on the element. */
  const [played] = useState(() => seen.has(id));
  /* Where the browser has no observer nothing says when the band is framed: it is drawn at rest and rings once (`watchFramed` answers "framed" at once). */
  const watched = typeof IntersectionObserver !== 'undefined';
  const [start] = useState<'rest' | 'waiting'>(() => (!entrance || played || !watched ? 'rest' : 'waiting'));
  const [air, setAir] = useState<Air>(() => (start === 'rest' ? RESTING : { turned: false, thin: story?.thin ?? false }));
  const [near, setNear] = useState(false);
  const [inView, setInView] = useState(false);
  const latest = useRef({ story, feel, entrance, sound, timeline, restCue, soundKey, onReveal });
  latest.current = { story, feel, entrance, sound, timeline, restCue, soundKey, onReveal };
  const control = useRef<{ replay(): void; settle(): void } | null>(null);
  const lights = useMemo(seamLight, []);
  const mountedAt = useRef<string | null>(null);
  /* Whether the reader has been shown this band's pane, in its entrance or at rest: what a new key's entrance is judged against. */
  const landed = useRef(false);

  /* The sounds this band will make, fetched ahead (a public file named by the band's public state). A band that has played at mount makes none, unless it is the rest sound's. */
  const keys = useMemo(() => {
    if (played && id === first) return [];
    const { timeline: tl, soundKey: key, restCue: rest } = latest.current;
    /* A key after the first may play as a turnover, or whole where the band never showed its pane: both timelines' cues are warmed. */
    const cues = entrance ? [...tl(1, false).stings, ...(id !== first ? tl(1, true).stings : [])].map((x) => x.cue) : [rest];
    return [...new Set(cues.map(key))].filter((k): k is string => k !== undefined);
    /* The cues are a function of the key, the face's `cueKey` and the instance's sounds; the functions are read from the latest render. */
  }, [entrance, played, id, first, cueKey, ui.eventBand]);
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
    /* A key that is not the one this band was last set up at: a new entrance on a band that is already drawn. Its first run is a turnover where the reader was shown the pane, else a whole entrance. */
    const changed = mountedAt.current !== null && mountedAt.current !== id;
    mountedAt.current = id;
    /* A key that follows one the reader was shown (its pane was revealed: its entrance began, or it was drawn at rest) is a turnover; one that follows a key never shown is a whole entrance, opening and all. */
    let shown = seen.has(id) || (changed && landed.current);
    let turnover = changed && landed.current;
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
    const say = (cue: Cue): void => {
      const { soundKey: keyOf, sound: s } = latest.current;
      const key = keyOf(cue);
      if (key !== undefined) void s.play(key);
    };
    /* The pane is shown to the reader from here, whether its entrance plays or the band rests: a later key's entrance is judged against it. */
    const reveal = (): void => { shown = true; latest.current.onReveal?.(id); };
    const settle = (): void => {
      const waited = inLine;
      reveal();
      halt();
      phase('rest');
      setAir(RESTING);
      leave(self);
      inLine = false;
      /* It waited its turn and cannot play now: it rings its rest cue in turn, once. */
      if (waited && !seen.has(id)) { inLine = true; enter(self); }
    };
    if (changed) {
      /* A key that will not be played (seen, no observer, or motion off) is shown at rest at once; otherwise the face holds its last look until the entrance begins. */
      const plays = !seen.has(id) && watched && latest.current.entrance;
      if (plays && !landed.current) {
        /* The band never showed its pane: it waits unrevealed, as a first sight does. */
        phase('waiting');
        setAir({ turned: false, thin: latest.current.story?.thin ?? false });
      } else {
        phase('rest');
        setAir(RESTING);
      }
      if (!plays) reveal();
    }

    /* The entrance: a beat is a move on a part, a stage move, or a sting, all from this moment. */
    const enterNow = (): void => {
      const { story: s, feel: f, timeline: tl } = latest.current;
      if (f === null) { settle(); return; }
      halt();
      seen.add(id);
      shown = true;
      inLine = false;
      phase('play');
      reveal();
      /* A turnover is the first run after the key changed; a Replay after it is a whole entrance. */
      const over = turnover;
      turnover = false;
      if (!over) setAir({ turned: false, thin: s?.thin ?? false });
      const run = tl(f.name === 'snappy' ? 0.7 : 1, over);
      for (const beat of run.beats) {
        if (beat.move === 'turn') later(() => setAir((a) => ({ ...a, turned: true })), beat.at);
        else if (beat.move === 'thicken') later(() => setAir((a) => ({ ...a, thin: false })), beat.at);
        else if (beat.move === 'run') later(() => { stopSeams?.(); stopSeams = lights.run(beat.ms); }, beat.at);
        else {
          const selector = (parts as Readonly<Partial<Record<string, string>>>)[beat.part];
          const target = beat.part === 'window' ? el : beat.part === 'pane' ? box : selector === undefined ? null : el.querySelector(selector);
          /* The scan light runs the width of the mount it is in, which only the browser knows. */
          if (target && beat.part === 'scan') (target as HTMLElement).style.setProperty('--kb-move-span', `${(target.parentElement?.getBoundingClientRect().width ?? 0) - 3}px`);
          /*
           * A drain is played on the part's pieces, never on the part: the class a Turn leaves is a plate drawn as two halves, which rest slipped apart along the cut (event-band.css). The drain's first frame is a
           * half that is filled and has not slipped, held from the entrance's start, so the plate stands whole until the blade has crossed; played on the plate itself it would leave the halves torn from the first frame.
           */
          for (const piece of target === null ? [] : beat.move === 'drain' ? target.querySelectorAll('.kb-event-half') : [target]) animations.push(play(piece, beat.move, beat.ms, beat.at, f));
        }
      }
      for (const sting of run.stings) later(() => say(sting.cue), sting.at);
      later(settle, run.endsAt);
    };
    /* A band drawn at rest rings its one sound when its turn comes, and holds the line a moment so two ring in turn. */
    const ring = (): void => {
      seen.add(id);
      shown = true;
      inLine = false;
      reveal();
      say(latest.current.restCue);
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
        if (inLine && running !== self) { leave(self); inLine = false; seen.add(id); phase('rest'); setAir(RESTING); reveal(); }
      });
    }
    return () => {
      stopFramed?.();
      if (waitFor !== null) clearTimeout(waitFor);
      /* Unmounted while it waited its turn (a page change), or its key changed: given up, as if it had left the view. */
      if (inLine && running !== self) seen.add(id);
      landed.current = shown;
      halt();
      leave(self);
      control.current = null;
    };
  }, [id, lights, watched]);

  /* The float (prototype, glass/float.ts): the band trails the page's scroll by a moment, so it reads as glass over the board's window. Only where its entrance may play: not with the feel off or motion reduced. */
  const pace = feel?.pace ?? 0;
  useEffect(() => {
    const el = root.current;
    if (!el || !entrance) return;
    return floatOnScroll(el, pace);
  }, [entrance, pace]);

  /* The feel goes off, or motion is reduced, while the band waits or plays: it is at rest at once. */
  useEffect(() => { if (!entrance) control.current?.settle(); }, [entrance]);

  const controls = entrance ? <GlassButton kind="quiet" size="s" onClick={() => control.current?.replay()}>Replay</GlassButton> : undefined;
  const level = !near ? 'off' : air.thin ? (player === 'off' ? 'off' : 'low') : undefined;
  const tint = air.turned && story?.to != null ? story.to : undefined;
  return (
    <div ref={root} className="kb-glass kb-event-window" data-kb-phase={start}>
      <Smoke surface="event" {...(tint === undefined ? {} : { tint })} {...(level === undefined ? {} : { level })} loop={near && inView}>
        <div className="kb-event-seam" data-kb-edge="top"><Seam points="0,3 10000,3" hot={0.5} source={lights.source} /></div>
        <Pane ref={pane} cut="dialog" className="kb-event-pane">
          <CalmRegion className="kb-event-calm">{face(controls)}</CalmRegion>
        </Pane>
        <div className="kb-event-seam" data-kb-edge="foot"><Seam points="0,3 10000,3" hot={0.5} source={lights.source} /></div>
      </Smoke>
    </div>
  );
}
