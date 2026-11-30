/**
 * The sponge's sounds for an Effect (docs/plans/2026-11-30-whoops-graffiti-sounds-design.md, sections 2.5 and 2.7): a Voice (voice.ts)
 * driven by the moves the Effect hands it, its takes played and its loops held through useSound. The Effect says what the hand did
 * (`move`, `pen`, `end`, `hover`) and knows nothing of the sounds; the rules of what plays are the Voice's.
 *
 * - A move that turns plays one take, `sponge.scrub-<kind>-<n>`, in the `sponge.scrub` group (two voices, so a take fades under the
 *   next), at the take's own rate.
 * - The loops (drag, swipe, suds, drips, and the goop when the Effect has ink) follow the Voice's levels, one animation frame at a
 *   time. A loop is started only once its level has been above 0, so a card that never makes a sound never holds a source, and is
 *   keyed by this hook's own id, so two Effects for one post keep theirs apart.
 * - The frame loop runs only while there is something to follow. Once every level has been 0 and the sponge has not shown for IDLE_MS
 *   it stops each held loop, forgets it and stops itself; the next move or hover wakes it and starts the loops again. An unmount stops
 *   every held loop at once, so a post that leaves the page mid-scrub leaves nothing sounding.
 *
 * - The sponge's one caption ("Sponge scrubs", the slot of the slow take, which every sponge slot shares) is held by this hook, under its own
 *   id, while the sponge makes any sound: from a take about to play, and while any loop's level (the drips of a hover included, the goop
 *   not, which is Whoops!'s own caption) is above 0. It is released once the voice has been quiet for CAPTION_TAIL_MS, at the idle stop
 *   and on unmount. The line is held once per change (a flag), not on every frame, and never after unmount (`live`). The takes' says and
 *   the loops' holds fold into it, so the caption stack shows one line.
 *
 * The returned object is stable, so an Effect's callbacks need not depend on it.
 */
import { useEffect, useId, useMemo, useRef } from 'react';
import { useSound, type SoundPlay } from '../../../../engine/ui/audio/sound.ts';
import { PITCH_CENTS, SLOW_TAKE_MS, Voice } from './voice.ts';

/** How long every level must sit at 0, with the sponge not shown, before the loops are stopped and the frame loop rests, ms. */
export const IDLE_MS = 1000;

/** The slot whose caption is the sponge's (all of its slots share it). */
const CAPTION_KEY = 'sponge.scrub-slow-1';

/** How long the voice must be quiet before the sponge's caption is released, ms: the longest a take sounds, a slow take at the lowest pitch it is played at. */
export const CAPTION_TAIL_MS = SLOW_TAKE_MS / 2 ** (-PITCH_CENTS / 1200);

/** The longest frame the Voice is told of, ms: a tab that was hidden must not be read as one long frame of a hand at rest. */
const MAX_FRAME_MS = 100;

export interface Sponge {
  /** The sponge moved from `a` to `b`, px of the post's box; `overInk` when ink lay under it (only the goop asks). */
  move(a: { readonly x: number; readonly y: number }, b: { readonly x: number; readonly y: number }, overInk: boolean): void;
  /** The author's pen moved `px`. */
  pen(px: number): void;
  /** A stroke, or a sweep's line, ended. */
  end(): void;
  /** Whether the drawn sponge cursor is over this post now. */
  hover(on: boolean): void;
}

type LoopName = 'drag' | 'swipe' | 'pops' | 'drips' | 'goop';
type Held = ReturnType<SoundPlay['loop']>;

/** The slot each loop plays; the goop is Whoops!'s ink's slot, not the sponge's. */
const LOOP_KEY: Record<LoopName, string> = {
  drag: 'sponge.drag',
  swipe: 'sponge.swipe',
  pops: 'sponge.pops',
  drips: 'sponge.drips',
  goop: 'whoops.goop',
};

export function useSponge(o: { readonly goop: boolean }): Sponge {
  const sound = useRef<SoundPlay | null>(null);
  sound.current = useSound();
  const goop = useRef(o.goop);
  goop.current = o.goop;
  const id = useId();
  const idRef = useRef(id);
  idRef.current = id;
  const voice = useRef<Voice | null>(null);
  const held = useRef(new Map<LoopName, Held>());
  const cleanup = useRef<() => void>(() => undefined);
  /** Set by the mount effect, cleared by its cleanup (StrictMode runs the pair twice); a late call after unmount does nothing. */
  const live = useRef(false);
  const frame = useRef({ raf: 0, last: null as number | null, quiet: 0, captionHeld: false, captionQuiet: 0 });

  const sponge = useMemo<Sponge>(() => {
    const v = (voice.current ??= new Voice());
    const f = frame.current;

    const captionId = () => `${idRef.current}:caption`;
    const holdCaption = () => {
      f.captionQuiet = 0;
      if (f.captionHeld || !live.current) return;
      f.captionHeld = true;
      sound.current!.holdCaption(CAPTION_KEY, captionId());
    };
    const releaseCaption = () => {
      f.captionQuiet = 0;
      if (!f.captionHeld) return;
      f.captionHeld = false;
      sound.current!.releaseCaption(captionId());
    };

    const release = (fadeMs: number) => {
      for (const h of held.current.values()) h.stop(fadeMs);
      held.current.clear();
      releaseCaption();
    };

    const tick = (now: number) => {
      f.raf = 0;
      if (!live.current) return;
      const ms = Math.min(f.last === null ? 16 : now - f.last, MAX_FRAME_MS);
      f.last = now;
      if (ms <= 0) { f.raf = requestAnimationFrame(tick); return; }
      const busy = v.frame(ms);
      const levels: [LoopName, number][] = [['drag', v.drag], ['swipe', v.swipe], ['pops', v.pops], ['drips', v.drips]];
      if (goop.current) levels.push(['goop', v.goop]);
      if (v.drag > 0 || v.swipe > 0 || v.pops > 0 || v.drips > 0) holdCaption();
      else if (f.captionHeld && (f.captionQuiet += ms) >= CAPTION_TAIL_MS) releaseCaption();
      for (const [name, level] of levels) {
        let h = held.current.get(name);
        if (!h) {
          if (!(level > 0)) continue;
          h = sound.current!.loop(LOOP_KEY[name], { id: `${idRef.current}:${name}` });
          held.current.set(name, h);
        }
        h.setGain(level);
      }
      f.quiet = busy ? 0 : f.quiet + ms;
      if (f.quiet >= IDLE_MS) { release(120); f.last = null; f.quiet = 0; return; }
      f.raf = requestAnimationFrame(tick);
    };

    const wake = () => {
      if (!live.current) return;
      f.quiet = 0;
      if (!f.raf && typeof requestAnimationFrame === 'function') f.raf = requestAnimationFrame(tick);
    };

    const stop = () => {
      if (f.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(f.raf);
      f.raf = 0;
      f.last = null;
      release(0);
    };
    cleanup.current = stop;

    return {
      move(a, b, overInk) {
        if (!live.current) return;
        const take = v.wash(b.x - a.x, b.y - a.y, performance.now(), overInk);
        if (take) holdCaption();
        if (take) void sound.current!.play(`sponge.scrub-${take.kind}-${take.n}`, { group: 'sponge.scrub', voices: 2, fadeMs: 40, rate: take.rate });
        wake();
      },
      pen(px) { if (live.current) { v.pen(px); wake(); } },
      end() { v.end(); },
      hover(on) { if (!live.current) return; v.hover(on); if (on) wake(); },
    };
  }, []);

  useEffect(() => {
    live.current = true;
    return () => { live.current = false; cleanup.current(); };
  }, []);
  return sponge;
}
