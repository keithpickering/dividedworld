/**
 * Present For You's box (docs/plans/2026-12-05-present-renders-design.md, sections 1 and 3): the rendered present, tinted in the giver's wrapping, drawn as a sprite sheet by
 * `background-position` (the sheet is `frames` frames wide, so `background-size` is frames x 100%). `state` picks the sheet: `rest` is one frame; `shake` loops at the manifest's fps;
 * `open` plays once at OPEN_FPS (timing.ts: slower than the sheet's own rate, so the recoil is seen), stops on its last frame and calls `onOpened`. Frames step on the page's clock (`requestAnimationFrame`'s timestamp, as the steel chair's frame loop runs), so a
 * hidden tab does not run it. Under reduced motion the rest frame is drawn and `onOpened` is called at once.
 *
 * Until `tintedSheet` answers, and when it answers null, the old SVG box is drawn, filled in the same paper and ribbon colors, so a box is never blank.
 */
import { useEffect, useRef, useState } from 'react';
import { useMotionReduced } from '../../../../engine/ui/appearance.ts';
import { paperOf, ribbonOf, type Wrapping } from '../../cards/present-wrapping.ts';
import manifest from './art/manifest.json';
import { decodedSheet, releaseSheet, tintedSheet } from './sheets.ts';
import { OPEN_FPS } from './timing.ts';

export interface BoxProps {
  readonly wrapping: Wrapping;
  readonly state: 'rest' | 'shake' | 'open';
  readonly onOpened?: () => void;
}

/** The sheet each state draws, as the manifest names it. */
const SHEET = { rest: 'rest', shake: 'shake', open: 'open' } as const;
type Sheets = Readonly<Record<string, { readonly frames: number; readonly fps?: number }>>;
const sheets = manifest.sheets as Sheets;

/** The old box, small enough to sit under a line of words, in the wrapping's paper and ribbon colors: the stand-in while the sheet is tinted or if it will not tint. */
function Fallback({ wrapping }: { readonly wrapping: Wrapping }) {
  const paper = { fill: paperOf(wrapping.paper).hex };
  const ribbon = { fill: ribbonOf(wrapping.ribbon).hex };
  return (
    <svg className="dw-present-art" viewBox="0 0 96 72" aria-hidden="true" focusable="false">
      <rect className="dw-present-body" style={paper} x="10" y="32" width="76" height="36" rx="3" />
      <g className="dw-present-lid">
        <rect className="dw-present-top" style={paper} x="5" y="22" width="86" height="14" rx="3" />
        <rect className="dw-present-ribbon" style={ribbon} x="42" y="22" width="12" height="14" />
        <ellipse className="dw-present-bow" style={{ stroke: ribbon.fill }} cx="38" cy="16" rx="12" ry="7" transform="rotate(-20 38 16)" />
        <ellipse className="dw-present-bow" style={{ stroke: ribbon.fill }} cx="58" cy="16" rx="12" ry="7" transform="rotate(20 58 16)" />
        <circle className="dw-present-knot" style={ribbon} cx="48" cy="19" r="5" />
      </g>
      <rect className="dw-present-ribbon" style={ribbon} x="42" y="36" width="12" height="32" />
    </svg>
  );
}

export function Box({ wrapping, state, onOpened }: BoxProps) {
  const reduced = useMotionReduced();
  const name = reduced ? 'rest' : SHEET[state];
  const sheet = sheets[name]!;
  const key = `${name}|${wrapping.paper}|${wrapping.ribbon}`;
  /* The last answer: its sheet and url (null if it would not tint). It stays on screen while the next one is asked, so the box never flashes back to the SVG between states. */
  const [answer, setAnswer] = useState<{ readonly key: string; readonly name: string; readonly url: string | null } | null>(null);
  const [frame, setFrame] = useState(0);
  const opened = useRef(onOpened);
  opened.current = onOpened;

  /* The one sheet this box holds (the one whose url is drawn): released when the next answer replaces it and on unmount; an answer that comes after cleanup is released at once. */
  const held = useRef<{ readonly name: string; readonly wrapping: Wrapping } | null>(null);
  const let_go = (): void => { if (held.current !== null) releaseSheet(held.current.name, held.current.wrapping); held.current = null; };
  useEffect(() => {
    let live = true;
    void tintedSheet(name, wrapping).then(async (url) => {
      /* The new sheet is decoded before it replaces the one on screen, so the box never blinks blank between states. */
      if (url !== null) await decodedSheet(url);
      if (!live) { if (url !== null) releaseSheet(name, wrapping); return; }
      let_go();
      if (url !== null) held.current = { name, wrapping: { paper: wrapping.paper, ribbon: wrapping.ribbon } };
      setAnswer({ key, name, url });
    });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => let_go, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* The frames start when this state's sheet has answered (a tint that failed still answers, so an open finishes on time with the SVG showing). Shake loops; open stops on the last frame. */
  const ready = answer?.key === key;
  /* Reduced motion needs no sheet and no frames: an open is over at once. */
  useEffect(() => { if (reduced && state !== 'rest') opened.current?.(); }, [state, reduced]);
  useEffect(() => {
    setFrame(0);
    if (reduced || state === 'rest' || !ready) return;
    const fps = state === 'open' ? OPEN_FPS : sheet.fps ?? 24;
    let raf = 0;
    let start: number | null = null;
    let done = false;
    const tick = (t: number): void => {
      start ??= t;
      const at = Math.floor(((t - start) * fps) / 1000);
      if (state === 'shake') { setFrame(at % sheet.frames); raf = requestAnimationFrame(tick); return; }
      setFrame(Math.min(at, sheet.frames - 1));
      if (at >= sheet.frames) { if (!done) { done = true; opened.current?.(); } return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [state, reduced, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  /* One slot, the sprite's size, whatever is drawn in it: the SVG stand-in sits centered inside it. */
  if (answer === null || answer.url === null) {
    return <span className="dw-present-sprite" aria-hidden="true" style={{ width: '6rem' }}><Fallback wrapping={wrapping} /></span>;
  }
  const shown = sheets[answer.name]!;
  const x = shown.frames > 1 ? (Math.min(frame, shown.frames - 1) / (shown.frames - 1)) * 100 : 0;
  return (
    <span
      className="dw-present-sprite"
      aria-hidden="true"
      style={{ backgroundImage: `url(${answer.url})`, backgroundSize: `${shown.frames * 100}% 100%`, backgroundPosition: `${x}% 0%`, width: '6rem' }}
    />
  );
}
