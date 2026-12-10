/**
 * Where a smoke's loop is drawn (the haze in motion plan, Tasks 7 and 8). Smoke.tsx draws this in place of its still masks once the loop plays
 * (glass/haze-motion.ts says `ready`), as a sibling of the smoke's ground, layers and calm rects: it stands over the ground, under the calm and the
 * text (the composite order is ground, layers, calm, content), fades in over the still masks beneath it (base.css, `kb-motion-in`), and says which surface
 * it belongs to (`data-kb-motion-canvas`).
 *
 * The canvas is as large as the smoke it is in, and draws one region over all of it (motion-regions.ts keeps the book; motion-gl.ts draws it): the video
 * frame's field window, in this smoke's own place in the viewport, in the surface's recipe colors. Windows line up because each is given the same
 * window, offset by its own place, as the still masks are. Each frame the controller announces (as `PAGE_LAYER`, so a modal's hold freezes it, 2.6) it draws
 * the video's frame; between frames it draws again only while a region's colors fade (`animating`), never on a frame loop of its own. Its GL context is
 * made when it mounts and let go when it unmounts. A window over glass (Float, the Overlay's panel, the HUD's tab and drawer) draws one of its own, subscribed with the
 * modal layer it is inside, if any, so a modal's panel keeps drawing while the page behind it holds. The canvas says the frame it last drew on its element
 * (`data-kb-motion-frame`), which e2e/haze-motion.spec.ts reads to say two canvases are in step and a held one drew nothing new.
 */
import { useEffect, useRef } from 'react';
import type { FieldLayer, GlassSurface, LayerColor } from '../types.ts';
import { useHazeMotion } from './haze-motion-react.tsx';
import { createMotionGl, type MotionGl, type TopLight } from './motion-gl.ts';
import { createRegionBook } from './motion-regions.ts';
import { PAGE_LAYER } from './smoke-hold.ts';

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
  /** The modal layer this canvas is inside, if any; the page's otherwise. */
  readonly layer?: string;
}

export function MotionCanvas({ surface, colors, layers, at, view, top, layer = PAGE_LAYER }: MotionCanvasProps) {
  const controller = useHazeMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const book = useRef(createRegionBook());
  /* What the draw reads, kept current without remaking the context. */
  const props = useRef({ layers, colors, at, view, top });
  props.current = { layers, colors, at, view, top };
  const place = useRef<() => void>(() => {});
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const gl: MotionGl | null = createMotionGl(el);
    if (!gl) return;
    let live = true;
    let fade: number | null = null;
    const paint = (frame?: number) => {
      fade = null;
      const video = controller.video();
      const motion = controller.motion();
      if (!live || !video || !motion || el.width === 0 || el.height === 0) return;
      if (typeof frame === 'number') el.setAttribute('data-kb-motion-frame', String(frame));
      const { animating } = gl.draw(video as unknown as TexImageSource, motion, props.current.layers, book.current.list());
      if (animating) fade = requestAnimationFrame(() => paint());
    };
    const size = () => {
      const w = Math.max(0, Math.round(el.clientWidth));
      const h = Math.max(0, Math.round(el.clientHeight));
      if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
      place.current();
    };
    place.current = () => {
      const p = props.current;
      book.current.set({
        id: 'self',
        rect: { x: 0, y: 0, width: el.width, height: el.height },
        window: { x: -p.at.x, y: -p.at.y, width: p.view.width / p.at.zoom, height: p.view.height / p.at.zoom },
        colors: p.colors,
        ...(p.top ? { top: p.top } : {}),
      });
    };
    size();
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { size(); paint(); }) : null;
    watch?.observe(el);
    const stopFrames = controller.subscribe(layer, (frame) => paint(frame));
    const stopBook = book.current.subscribe(() => paint());
    paint();
    return () => {
      live = false;
      if (fade !== null) cancelAnimationFrame(fade);
      stopFrames();
      stopBook();
      place.current = () => {};
      watch?.disconnect();
      gl.dispose();
    };
  }, [controller, layer]);
  /* This smoke's one region: all of the canvas, showing the field's window as this smoke stands in the viewport. */
  useEffect(() => { place.current(); }, [colors, at.x, at.y, at.zoom, view.width, view.height, top]);
  return (
    <div className="kb-smoke-motion" data-kb-motion-canvas={surface}>
      <canvas ref={canvas} className="kb-smoke-motion-canvas" />
    </div>
  );
}
