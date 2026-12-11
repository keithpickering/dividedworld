/**
 * Where a smoke's loop is drawn (the haze in motion plan, Tasks 7 and 8). Smoke.tsx draws this in place of its still masks once the loop plays
 * (glass/haze-motion.ts says `ready`), as a sibling of the smoke's ground, layers and calm rects: it stands over the ground, under the calm and the
 * text (the composite order is ground, layers, calm, content), fades in over the still masks beneath it (base.css, `kb-motion-in`), and says which surface
 * it belongs to (`data-kb-motion-canvas`).
 *
 * The canvas is as large as the smoke it is in, and draws one region over all of it (motion-regions.ts keeps the book; motion-gl.ts draws it): the video
 * frame's field window, in this smoke's own place in the viewport, in the surface's recipe colors. Windows line up because each is given the same
 * window, offset by its own place, as the still masks are. Each frame the controller announces it draws the video's frame; between frames it draws again only while a
 * region's colors fade (`animating`), never on a frame loop of its own. A window over glass (Float, the Overlay's panel, the HUD's tab and drawer) draws one of its own.
 * What is held (2.6, amended by #1528): the page's canvas (`layer` `PAGE_LAYER`) under a modal hold, every canvas under a full one. A held canvas is told so (`HELD_MARK` on
 * its window, which base.css hides) and draws nothing; let go, it is told the frame the video stands at and its window fades in over the screen duration. The canvas says the frame it last drew on its element (`data-kb-motion-frame`), after every draw that went through, the announced frame or else the video's own at its time,, which e2e/haze-motion.spec.ts reads to say two
 * canvases are in step and a held one drew nothing new.
 *
 * The canvas element is made here, in the effect, and not by React: a context that is let go is lost for good on its canvas (a canvas gives the same lost
 * context back), and an effect that runs again (StrictMode's second run, a change of the modal layer) must not find the canvas the last run let go. Each run, and
 * each time the window gets a size, makes a canvas and a context of its own, and each time the window loses its size (a drawer that is hidden) or the effect ends,
 * the canvas and its context are let go. No context is made for a window that has no size. A window that cannot draw (no context, a lost one that is not back,
 * a draw that throws) says so (`onLive(false)`) and the smoke draws its still masks; a lost context that is restored is painted at once and says it is back.
 */
import { useEffect, useRef } from 'react';
import type { FieldLayer, GlassSurface, LayerColor } from '../types.ts';
import { frameAt } from './haze-motion.ts';
import { useHazeMotion } from './haze-motion-react.tsx';
import { createMotionGl, type MotionGl, type TopLight } from './motion-gl.ts';
import { createRegionBook } from './motion-regions.ts';
import { CHROME_LAYER } from './smoke-hold.ts';

/** The window's mark while its canvas is held (base.css hides it, and its fade-in restarts when the mark goes). */
export const HELD_MARK = 'data-kb-held';

export interface MotionCanvasProps {
  readonly surface: GlassSurface;
  /** The recipe's color and opacity for each layer, in the field's order, the opacity already scaled by the player's Smoke level. */
  readonly colors: readonly LayerColor[];
  /** The layers drawn (the field's, or its narrow ones), for each one's cap. */
  readonly layers: readonly Pick<FieldLayer, 'max' | 'lit'>[];
  /** The smoke's place in the viewport, in its own pixels, and its zoom (Smoke.tsx `usePlacement`). */
  readonly at: { readonly x: number; readonly y: number; readonly zoom: number };
  readonly view: { readonly width: number; readonly height: number };
  /** The top light's envelope; none below 600px. */
  readonly top?: TopLight | undefined;
  /** The layer this canvas holds under (smoke-hold.ts): the page's own canvas says `PAGE_LAYER`, which a modal hold holds; any other, the default, is held by a full hold alone. */
  readonly layer?: string;
  /** False while the canvas cannot draw (no context, or a lost one), true when it can again: the smoke draws its still masks meanwhile. */
  readonly onLive?: (live: boolean) => void;
}

export function MotionCanvas({ surface, colors, layers, at, view, top, layer = CHROME_LAYER, onLive }: MotionCanvasProps) {
  const controller = useHazeMotion();
  const holder = useRef<HTMLDivElement>(null);
  const book = useRef(createRegionBook());
  /* What the draw reads, kept current without remaking the context. */
  const props = useRef({ layers, colors, at, view, top, onLive });
  props.current = { layers, colors, at, view, top, onLive };
  /* What the last draw was given of the layers and the loop, so a change of either (and of nothing else) paints again. */
  const drawn = useRef<{ layers: unknown; motion: unknown }>({ layers: null, motion: null });
  const place = useRef<() => void>(() => {});
  const repaint = useRef<() => void>(() => {});
  useEffect(() => {
    const box = holder.current;
    if (!box) return;
    let el: HTMLCanvasElement | null = null;
    let gl: MotionGl | null = null;
    let stopFrames: (() => void) | null = null;
    let stopBook: (() => void) | null = null;
    let fade: number | null = null;
    /* A canvas that could not be made or drew with an error stays unmade until this effect runs again: a new try at each resize would make a context for each. */
    let broken = false;
    let told: boolean | null = null;
    const say = (live: boolean) => { if (told !== live) { told = live; props.current.onLive?.(live); } };
    const stopFade = () => { if (fade !== null) { cancelAnimationFrame(fade); fade = null; } };
    /* Set by a draw, so a resize that has moved the region (which draws) is not drawn again by the observer. */
    let painted = false;
    /*
     * The video's picture as this canvas has been told it: a new token for each frame announced, which is the only time the video presents another. The paints between
     * two (a mount's, a resize's, a move's, each step of a fade) draw the picture the texture already holds and do not write it again (#1556). The frame's index is
     * not this: the index of the video's time can stand still while the picture changes (a seek, a frame presented before its time moves on).
     */
    let shown: object = {};
    const paint = (frame?: number) => {
      fade = null;
      painted = true;
      const video = controller.video();
      const motion = controller.motion();
      if (!el || !gl || !video || !motion || el.width === 0 || el.height === 0) return;
      try {
        drawn.current = { layers: props.current.layers, motion };
        const { animating } = gl.draw(video as unknown as TexImageSource, motion, props.current.layers, book.current.list(), undefined, shown);
        /* Said after a draw that went through, for every paint (a mount, a resize, a fade, a restore draw the video's frame as it stands): the announced frame, else the one its time is at. */
        el.setAttribute('data-kb-motion-frame', String(typeof frame === 'number' ? frame : frameAt(video.currentTime, motion)));
        if (animating) fade = requestAnimationFrame(() => paint());
      } catch {
        unmount();
        broken = true;
        say(false);
      }
    };
    const placeRegion = () => {
      const p = props.current;
      if (!el) return;
      book.current.set({
        id: 'self',
        rect: { x: 0, y: 0, width: el.width, height: el.height },
        window: { x: -p.at.x, y: -p.at.y, width: p.view.width / p.at.zoom, height: p.view.height / p.at.zoom },
        colors: p.colors,
        ...(p.top ? { top: p.top } : {}),
      });
    };
    const mount = (): HTMLCanvasElement | null => {
      const made = document.createElement('canvas');
      made.className = 'kb-smoke-motion-canvas';
      box.append(made);
      el = made;
      gl = createMotionGl(made, {
        onLost: () => { stopFade(); say(false); },
        onRestored: () => { paint(); say(true); },
      });
      if (!gl) { unmount(); broken = true; say(false); return null; }
      say(true);
      return made;
    };
    const unmount = () => {
      stopFade();
      stopFrames?.(); stopFrames = null;
      box.removeAttribute(HELD_MARK);
      stopBook?.(); stopBook = null;
      gl?.dispose(); gl = null;
      el?.remove(); el = null;
    };
    /* The window's size decides whether there is a canvas; the canvas's pixels are its size. */
    const size = () => {
      const w = Math.max(0, Math.round(box.clientWidth));
      const h = Math.max(0, Math.round(box.clientHeight));
      if (w === 0 || h === 0) { if (el) unmount(); return; }
      if (broken) return;
      if (!el) {
        const made = mount();
        if (!made) return;
        made.width = w; made.height = h;
        placeRegion();
        stopBook = book.current.subscribe(() => paint());
        /* Told the frame the video stands at, if it is ready and not held, which draws the first. */
        stopFrames = controller.subscribe(layer, (frame) => { shown = {}; paint(frame); }, (held) => box.toggleAttribute(HELD_MARK, held));
        paint();
        return;
      }
      if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
      placeRegion();
    };
    place.current = placeRegion;
    repaint.current = () => paint();
    size();
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { painted = false; size(); if (!painted) paint(); }) : null;
    watch?.observe(box);
    return () => {
      place.current = () => {};
      repaint.current = () => {};
      watch?.disconnect();
      unmount();
    };
  }, [controller, layer]);
  /* This smoke's one region: all of the canvas, showing the field's window as this smoke stands in the viewport. */
  useEffect(() => { place.current(); }, [colors, at.x, at.y, at.zoom, view.width, view.height, top]);
  /* The layers (each one's cap and light) and the loop are not in the region: a change of either is a draw. */
  useEffect(() => {
    if (drawn.current.layers !== null && (drawn.current.layers !== layers || drawn.current.motion !== controller.motion())) repaint.current();
  });
  return (
    <div ref={holder} className="kb-smoke-motion" data-kb-motion-canvas={surface} />
  );
}
