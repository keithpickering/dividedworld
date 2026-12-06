/**
 * Present For You's flying lid (docs/plans/2026-12-05-present-renders-design.md, section 3, step 3): when the box opens its lid is thrown up and out of the post. It draws a frame of the tinted
 * `lid` sheet (sheets.ts `tintedSheet('lid', wrapping)`; a strip of LID_FRAMES square frames) at the place lid.ts's arc gives, and removes itself when the arc is done.
 *
 * Where it goes. The component draws one absolutely positioned element at the origin of whatever positioned element it is mounted in, so it is mounted in a layer that sits on the post's
 * content area (position: relative, no clip of its own, as the chairs' layer is), and everything here is in that area's px. `area` is the area's size, which the arc is judged against; `drawn`
 * is where the closed box is drawn in it (its left, its top and its drawn width). The lid's middle starts at the manifest's `lidFrom` (a point in the rest frame's pixels, 192 wide) scaled by
 * `drawn.width / 192`, and its frame is the lid sheet's own size (218) scaled by the same. It is `pointer-events: none`, `aria-hidden`, and free to leave the area: it is no obstacle, since it
 * takes no pointer and is gone within LID_SECONDS.
 *
 * Under reduced motion it never mounts (and never asks for the sheet). When the sheet will not tint (`tintedSheet` answers null) it draws nothing. Its generator is the play's own,
 * `rng(seedOfIds([play, 'present-lid']))`, so the same box flies the same for every reader. Each frame sets the element's style straight, with no React state per frame.
 */
import { useEffect, useRef, useState } from 'react';
import { useMotionReduced } from '../../../../engine/ui/appearance.ts';
import type { Wrapping } from '../../cards/present-wrapping.ts';
import { rng } from '../steel-chair/body.ts';
import { seedOfIds } from '../steel-chair/seed.ts';
import manifest from './art/manifest.json';
import { LID_FRAMES, presentLidArcOf, presentLidAt, type PresentLidArc, type PresentLidState } from './lid.ts';
import { decodedSheet, releaseSheet, tintedSheet } from './sheets.ts';

export interface LidProps {
  /** The box's colors: the sheet is tinted in them. */
  readonly wrapping: Wrapping;
  /** The box's play id (public): it seeds the arc. */
  readonly play: string;
  /** The content area's size, px. */
  readonly area: { readonly width: number; readonly height: number };
  /** Where the closed box is drawn in the content area: its left and top, px, and its drawn width, px (the rest frame is 192 wide). */
  readonly drawn: { readonly left: number; readonly top: number; readonly width: number };
  /** Called once when the lid is gone (its flight is over, or the sheet would not tint). Under reduced motion Lid renders nothing and never calls it: the caller does not mount it then. */
  readonly onDone?: () => void;
}

const place = (s: PresentLidState, half: number, size: number): { transform: string; backgroundPosition: string; opacity: string } => ({
  transform: `translate3d(${(s.position.x - half).toFixed(2)}px, ${(s.position.y - half).toFixed(2)}px, 0px)`,
  backgroundPosition: `${+(-s.frame * size).toFixed(2)}px 0px`,
  opacity: s.opacity.toFixed(3),
});

export function Lid({ wrapping, play, area, drawn, onDone }: LidProps) {
  const reduced = useMotionReduced();
  const [url, setUrl] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const el = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const { paper, ribbon } = wrapping;

  /* The flight is fixed at the first render: a resize of the area or the box mid-flight does not restart it. */
  const flight = useRef<{ arc: PresentLidArc; half: number; size: number } | null>(null);
  if (flight.current === null) {
    const scale = drawn.width / manifest.frame.w;
    const size = manifest.sheets.lid.frame.w * scale;
    const arc = presentLidArcOf(rng(seedOfIds([play, 'present-lid'])), { x: drawn.left + manifest.lidFrom.x * scale, y: drawn.top + manifest.lidFrom.y * scale }, area);
    flight.current = { arc, half: size / 2, size };
  }
  const { arc, half, size } = flight.current;
  /* Once the flight is over (or the sheet would not tint) nothing more is asked or said. */
  const finished = useRef(false);
  const finish = (): void => { if (finished.current) return; finished.current = true; setGone(true); done.current?.(); };

  useEffect(() => {
    if (reduced || finished.current) return;
    let cancelled = false, held = false;
    /* An answered sheet is held until this lid lets it go (sheets.ts), so the cache never revokes it mid-flight; one answered after the lid is gone is let go at once. */
    void tintedSheet('lid', { paper, ribbon }).then(async (u) => {
      if (u === null) { if (!cancelled) finish(); return; }
      /* Decoded before it is drawn (the effect warms it during the shake, so this is at once), so the lid's flight starts on a drawn lid. */
      await decodedSheet(u);
      if (cancelled) { releaseSheet('lid', { paper, ribbon }); return; }
      held = true;
      setUrl(u);
    });
    return () => { cancelled = true; if (held) releaseSheet('lid', { paper, ribbon }); };
  }, [reduced, paper, ribbon]);

  useEffect(() => {
    if (!url || gone) return;
    let raf = 0, t0 = -1;
    const frame = (now: number): void => {
      raf = 0;
      if (t0 < 0) t0 = now;
      const s = presentLidAt(arc, Math.max(0, (now - t0) / 1000));
      if (s.done) { finish(); return; }
      const node = el.current;
      if (node) { const p = place(s, half, size); node.style.transform = p.transform; node.style.backgroundPosition = p.backgroundPosition; node.style.opacity = p.opacity; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { if (raf) cancelAnimationFrame(raf); };
  }, [url, gone, arc, half, size]);

  if (reduced || gone || !url) return null;
  const start = place(presentLidAt(arc, 0), half, size);
  return (
    <div
      ref={el}
      className="dw-present-flying-lid"
      aria-hidden="true"
      style={{
        width: `${size}px`, height: `${size}px`, pointerEvents: 'none', backgroundImage: `url("${url}")`, backgroundSize: `${(LID_FRAMES * size).toFixed(2)}px ${size.toFixed(2)}px`,
        ...start,
      }}
    />
  );
}
