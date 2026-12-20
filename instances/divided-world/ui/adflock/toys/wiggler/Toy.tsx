/**
 * The Wiggler toy (docs/plans/2026-12-19-adflock-toys-plan.md, Task 7; design section 5.1): a stage, its floor, and the owner's Wiggler walking it, drawn from the sprite sheet by background position at
 * 2x. The model (model.ts) says what he looks like at a time and where his body stands on his folded path; this file draws it, runs the clock, plays the sounds and, at the end, hands his flight to the effect.
 *
 * The clock. One `requestAnimationFrame` loop per toy, which stops when the toy unmounts, when he is launched, and never starts in a version's still. Each frame (and each press or release) calls `tick`, which reads the model
 * at `performance.now()`, advances his walk (`WALK` px/s, `CHARGE` while charging), and plays the sound of each phase he has entered: the growl at the turn, the stomping loop through the charge (stopped at the launch and
 * on unmount), the whoosh at the launch and, `LANDING_MS` later, the can-settle take that is his landing out of sight (a timer the toy clears if it goes first).
 *
 * The stage. The floor is the stage's width less the head's; the body is `bodyAt(s, floor)`. Each segment is a button (`aria-label` "Wiggler segment k of 4", `aria-pressed` its toggle), pressed by a pointer down or Space or
 * Enter down and released by the pointer up or the key up; a pointer cancel, a lost pointer capture and a blur cancel the press (the press captures its pointer, so a segment that walks out from under a still cursor stays held), so nothing leaves a segment held. While charging the stage shakes by a 2 px jitter.
 * At the launch he leaves through `props.launch` (the effect's air layer, which flies what he is handed), and his flower, the calm head's top ten rows, falls to the floor and stays.
 *
 * Reduced motion. He stands on one frame at the floor's middle and does not walk, shake or pulse; his colors still change as the model says; when he is launched he is removed with no flight (`launch` is not called); the
 * sounds are the same. A version's still draws him at the middle and runs no clock.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useSound } from '../../../../../../engine/ui/audio/sound.ts';
import sheet from '../../../front-door/wiggler-sheet.gif?url';
import type { Toy } from '../../ads.ts';
import { squeakRate } from '../../sounds.ts';
import { seeded } from '../../../seeded.ts';
import type { ToyProps } from '../types.ts';
import { ANNOYED_MS, CHARGE, CHARGE_MS, SEGMENTS, TURNING_MS, TURN_STEP_MS, WALK, bodyAt, look, press, release, wiggler, type Color, type Look, type Wiggler } from './model.ts';
import './wiggler.css';

/** A box of the sheet: x, y, width, height, in the sheet's px (the design's section 5.1). */
type Box = readonly [number, number, number, number];
const CALM_HEADS: readonly Box[] = [[28, 190, 22, 24], [52, 190, 23, 24]];
const ANNOYED_HEAD: Box = [29, 220, 22, 24];
const MAD_HEAD: Box = [56, 221, 22, 24];
const LIT_HEAD: Box = [84, 221, 23, 24];
const SEGMENT_BOX: Readonly<Record<Color, Box>> = { yellow: [78, 202, 12, 12], pink: [93, 202, 12, 12], red: [108, 202, 12, 12] };
const FEET_Y = [45, 63, 79, 95, 111, 128, 146] as const;
const FEET_X = 107;
const FEET_W = 40;
/** The flower the Wiggler leaves: the calm head's top ten rows. */
const FLOWER: Box = [28, 190, 22, 10];
/** The sheet is drawn at 2x. */
const Z = 2;
/** The widest head, px at 2x: the floor is the stage's width less this, so every part stays on the stage. */
const HEAD_W = 23 * Z;
/** The floor's height, and where the body's bottom stands over it (the feet's top overlaps the body's bottom by a little), px. */
const FLOOR_H = 12;
const BODY_BOTTOM = FLOOR_H + 20;
/** The jitter of the stage while he charges, px, and how far his walk goes for each frame of his feet, px. */
const SHAKE = 2;
const FOOT_PX = 6;
/** How often the calm head's two frames change, ms. */
const HEAD_FRAME_MS = 250;

const clock = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** One part of the picture: its sheet box, where it stands on the stage (left, and bottom over the stage's floor), and which way it faces. */
interface Part { readonly key: string; readonly box: Box; readonly left: number; readonly bottom: number; readonly facing: 1 | -1; readonly pulse: boolean; readonly z: number }

function headBoxOf(l: Look, now: number, reduced: boolean): Box {
  if (l.head === 'annoyed') return ANNOYED_HEAD;
  if (l.head === 'mad') return l.pulsing.includes(0) ? LIT_HEAD : MAD_HEAD;
  return CALM_HEADS[reduced ? 0 : Math.floor(now / HEAD_FRAME_MS) % 2]!;
}

/** The body's parts, from the head's box and look and where `bodyAt` puts the five: the segments, the head, the feet under them. */
function partsOf(body: ReturnType<typeof bodyAt>, l: Look, head: Box, foot: number, reduced: boolean): readonly Part[] {
  const pulse = (p: number): boolean => !reduced && l.pulsing.includes(p);
  const parts: Part[] = [];
  /* In the order a keyboard meets them (segment 1 to 4); each is drawn over the one behind it by its level: the head over the first segment, that over the second, and the feet under all. */
  for (let k = 1; k <= SEGMENTS; k++) parts.push({ key: `s${k}`, box: SEGMENT_BOX[l.segments[k - 1]!], left: body[k]!.x, bottom: BODY_BOTTOM, facing: body[k]!.facing, pulse: pulse(k), z: SEGMENTS + 1 - k });
  const feetY = FEET_Y[foot]!;
  const feetH = foot === FEET_Y.length - 1 ? 9 : 12;
  const mid = (body[0]!.x + head[2] * Z + body[SEGMENTS]!.x) / 2;
  parts.unshift({ key: 'feet', box: [FEET_X, feetY, FEET_W, feetH], left: mid - (FEET_W * Z) / 2, bottom: FLOOR_H, facing: body[0]!.facing, pulse: false, z: 0 });
  parts.push({ key: 'head', box: head, left: body[0]!.x, bottom: BODY_BOTTOM, facing: body[0]!.facing, pulse: pulse(0), z: SEGMENTS + 1 });
  return parts;
}

const sprite = (p: Part, dx = 0, dy = 0): CSSProperties => ({
  left: p.left - dx, bottom: p.bottom - dy, width: p.box[2] * Z, height: p.box[3] * Z, backgroundPosition: `${-p.box[0] * Z}px ${-p.box[1] * Z}px`,
  zIndex: p.z, ['--dw-wig-flip' as string]: p.facing,
} as CSSProperties);

const SHEET = `url(${sheet})`;

/** What he is handed to the effect to fly at the launch: the box his body fills on the page, and the body drawn as it stands, in a box of that size. */
function flightOf(el: HTMLElement, parts: readonly Part[]): [DOMRect, ReactNode] {
  const left = Math.min(...parts.map((p) => p.left)), bottom = Math.min(...parts.map((p) => p.bottom));
  const right = Math.max(...parts.map((p) => p.left + p.box[2] * Z)), top = Math.max(...parts.map((p) => p.bottom + p.box[3] * Z));
  const width = right - left, height = top - bottom;
  const r = el.getBoundingClientRect();
  /* The parts stand in the stage's padding box: inside its border. */
  const x = r.left + el.clientLeft + left, y = r.bottom - (r.height - el.clientHeight - el.clientTop) - top;
  const from = { x, y, left: x, top: y, right: x + width, bottom: y + height, width, height, toJSON: () => ({}) } as DOMRect;
  const draw = (
    <div className="dw-wig-flight" style={{ position: 'relative', width, height, ['--dw-wig-sheet' as string]: SHEET } as CSSProperties}>
      {parts.map((p) => <div key={p.key} className="dw-wig-part" aria-hidden="true" style={sprite(p, left, bottom)} />)}
    </div>
  );
  return [from, draw];
}

/** What a frame shows. */
interface Snap {
  readonly look: Look;
  readonly on: readonly boolean[];
  readonly parts: readonly Part[];
  readonly shake: { readonly x: number; readonly y: number };
  /** Set once he is launched: where his flower stands, and how far it falls. */
  readonly flower: { readonly x: number; readonly fall: number } | null;
}

export default function WigglerToy({ reduced, random, still, launch }: ToyProps<Extract<Toy, { kind: 'wiggler' }>>) {
  const sound = useSound();
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const stage = useRef<HTMLDivElement>(null);
  const w = useRef<Wiggler>(wiggler());
  const along = useRef(0);
  const last = useRef<number | null>(null);
  const rank = useRef(0);
  const stomp = useRef<{ stop(ms?: number): void } | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const shaker = useRef<(() => number) | null>(null);
  const refocus = useRef(false);
  const gone = useRef(false);
  const unmounted = useRef(false);
  const id = useId();
  const latest = useRef({ reduced, random, still, launch });
  latest.current = { reduced, random, still, launch };
  const [snap, setSnap] = useState<Snap>(() => ({ look: look(w.current, 0), on: [false, false, false, false], parts: [], shake: { x: 0, y: 0 }, flower: null }));

  /** Reads him at `now` after `dt` seconds, plays the sound of a phase he has entered, and draws the frame. */
  const tick = useCallback((now: number, dt: number): void => {
    if (gone.current || unmounted.current) return;
    const { reduced, still: held, random: rand, launch: fly } = latest.current;
    /* The shake has a generator of its own, seeded from one draw of the screen's random when it first shakes, so no later draw of anyone's moves with the frame rate. */
    const shakeOf = (r: () => number): { x: number; y: number } => {
      const own = (shaker.current ??= seeded(String(r())));
      return { x: (own() * 2 - 1) * SHAKE, y: (own() * 2 - 1) * SHAKE };
    };
    /* A version's still stands as reduced motion does: one frame at the middle of the floor. */
    const calmed = reduced || held;
    const el = stage.current;
    const floor = Math.max(0, (el?.clientWidth ?? 0) - HEAD_W);
    const model = w.current;
    const l = look(model, now);
    if (!calmed && l.phase !== 'launched') along.current += dt * (l.phase === 'charging' ? CHARGE : WALK);
    const s = calmed ? floor / 2 : along.current;
    const body = bodyAt(s, floor);
    const head = headBoxOf(l, now, calmed);
    const foot = calmed ? 0 : Math.floor(Math.abs(s) / FOOT_PX) % FEET_Y.length;
    const parts = partsOf(body, l, head, foot, calmed);
    const now1 = ({ calm: 0, turning: 1, charging: 2, launched: 3 } as const)[l.phase];
    const before = rank.current;
    rank.current = Math.max(before, now1);
    if (before < 1 && now1 >= 1) void soundRef.current.play('adflock.growl');
    if (before < 2 && now1 === 2) { const loop = soundRef.current.loop('adflock.stomp', { id: `adflock-wiggler-stomp-${id}` }); loop.setGain(1); stomp.current = loop; }
    let flower: Snap['flower'] = null;
    if (before < 3 && now1 === 3) {
      gone.current = true;
      stomp.current?.stop(60);
      stomp.current = null;
      void soundRef.current.play('adflock.whoosh');
      refocus.current = el !== null && el.contains(document.activeElement);
      flower = { x: body[0]!.x, fall: BODY_BOTTOM + CALM_HEADS[0]![3] * Z - FLOWER[3] * Z - FLOOR_H };
      /* The effect owns what follows the launch (the flight, and the landing out of sight, which it plays whatever becomes of this window); under reduced motion it is told there is no flight. */
      if (fly && el) { const [from, draw] = flightOf(el, parts); fly(from, calmed ? null : draw); }
    }
    setSnap({ look: l, on: model.rest.map((c) => c === 'pink'), parts: flower ? [] : parts, shake: l.phase === 'charging' && !calmed ? shakeOf(rand) : { x: 0, y: 0 }, flower });
  }, [id]);

  /* Measure once drawn, so the first picture stands on the real floor. */
  useLayoutEffect(() => { tick(clock(), 0); }, [tick]);

  /* Whether the stage is on screen (an IntersectionObserver on it; off screen until it first reports, and a page without one counts it in view, as the music windows do). */
  const animated = !reduced && !still;
  const [inView, setInView] = useState(() => typeof IntersectionObserver !== 'function');
  useEffect(() => {
    const el = stage.current;
    if (!animated || !el || typeof IntersectionObserver !== 'function') return;
    const watch = new IntersectionObserver((seen) => { const r = seen[seen.length - 1]; if (r) setInView(r.isIntersecting); });
    watch.observe(el);
    return () => watch.disconnect();
  }, [animated]);

  /* The clock: one frame loop for this toy, only while he walks (motion allowed, not a still) and the stage is in view; it ends with the toy and when he is launched. Under reduced motion, in a still and out of view
     nothing is drawn each frame: the changes of time (the turn's parts, the charge, the launch, the head's calm) are timers keyed off the model's times (`later`). */
  useEffect(() => {
    if (!animated || !inView) return;
    let raf = 0;
    last.current = clock();
    const frame = (): void => {
      const now = clock();
      const dt = Math.max(0, (now - (last.current ?? now)) / 1000);
      last.current = now;
      tick(now, dt);
      if (!gone.current && !unmounted.current) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [animated, inView, tick]);

  /** A tick at `at` (the model's time), for the changes that happen with no frame to see them. */
  const later = useCallback((at: number): void => {
    const t = setTimeout(() => { timers.current.delete(t); tick(clock(), 0); }, Math.max(0, at - clock()));
    timers.current.add(t);
  }, [tick]);

  /* The toy goes: the stomping stops and every timer is cleared (the landing is the effect's, and plays on). */
  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
      stomp.current?.stop(60);
      stomp.current = null;
      for (const t of timers.current) clearTimeout(t);
      timers.current.clear();
    };
  }, []);

  /* Focus that was on a segment when he launched (the buttons go with him) moves to the stage, so a keyboard reader is not dropped to the page's top. */
  useLayoutEffect(() => {
    if (snap.flower && refocus.current) { refocus.current = false; stage.current?.focus({ preventScroll: true }); }
  }, [snap.flower]);

  const input = (k: number, to: 'down' | 'up' | 'cancel'): void => {
    if (still || gone.current || unmounted.current) return;
    const now = clock();
    const was = w.current;
    if (to === 'down') {
      const pink = was.rest.filter((c) => c === 'pink').length;
      const next = press(was, k, now);
      if (next === was) return;
      w.current = next;
      void soundRef.current.play('adflock.squeak', { rate: squeakRate(pink) });
    } else {
      /* An event of a segment that is not the one held is not its press to end: another's blur, key up or pointer leaving does nothing. */
      if (was.held !== k) return;
      const next = release(was, to === 'up' ? k : -1, now);
      if (next === was) return;
      w.current = next;
      later(now + ANNOYED_MS);
      if (next.madAt !== null) for (const t of [...Array.from({ length: SEGMENTS }, (_, p) => (p + 1) * TURN_STEP_MS), TURNING_MS, TURNING_MS + CHARGE_MS]) later(next.madAt + t);
    }
    tick(now, 0);
  };
  /* A held segment walks out from under a still cursor: the press captures its pointer, so leaving the segment does not end it; where capture is missing or failed, leaving the segment ends the press as it did. jsdom and old engines lack the call, or throw on a pointer that is gone. */
  const capture = (e: ReactPointerEvent<HTMLElement>): void => { try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* the press is still a press */ } };
  const key = (e: ReactKeyboardEvent): boolean => e.key === ' ' || e.key === 'Enter';

  const shaken = snap.shake.x !== 0 || snap.shake.y !== 0;
  return (
    <div ref={stage} className="dw-ad-stage dw-wig-stage" role="group" aria-label="Wiggler" tabIndex={-1} style={{ ['--dw-wig-sheet' as string]: SHEET, ...(shaken ? { transform: `translate(${snap.shake.x}px, ${snap.shake.y}px)` } : {}) } as CSSProperties}>
      <div className="dw-wig-floor" aria-hidden="true" />
      {snap.parts.map((p) => {
        const k = /^s(\d)$/.exec(p.key)?.[1];
        const className = `dw-wig-part${p.pulse ? ' dw-wig-pulse' : ''}`;
        if (k === undefined) return <div key={p.key} className={className} aria-hidden="true" style={sprite(p)} />;
        const i = Number(k) - 1;
        return (
          <button key={p.key} type="button" className={className} aria-label={`Wiggler segment ${k} of ${SEGMENTS}`} aria-pressed={snap.on[i] === true} disabled={still}
            style={sprite(p)}
            onPointerDown={(e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; capture(e); input(i, 'down'); }}
            onPointerUp={() => input(i, 'up')} onPointerLeave={(e) => { if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) input(i, 'cancel'); }} onPointerCancel={() => input(i, 'cancel')} onLostPointerCapture={() => input(i, 'cancel')} onBlur={() => input(i, 'cancel')}
            onKeyDown={(e) => { if (!key(e)) return; e.preventDefault(); /* Space would scroll the page; a held key repeats and presses once. */ if (!e.repeat) input(i, 'down'); }} onKeyUp={(e) => { if (key(e)) input(i, 'up'); }} />
        );
      })}
      {snap.flower
        ? <div className={`dw-wig-part${reduced ? '' : ' dw-wig-flower'}`} aria-hidden="true" data-wig-flower="" style={{ ...sprite({ key: 'flower', box: FLOWER, left: snap.flower.x, bottom: FLOOR_H, facing: 1, pulse: false, z: 0 }), ['--dw-wig-fall' as string]: `${snap.flower.fall}px` } as CSSProperties} />
        : null}
    </div>
  );
}
