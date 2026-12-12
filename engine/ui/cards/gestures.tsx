/**
 * The seven cue gestures (the effect-cues plan, Task 4): inline SVG drawings on a 24 by 24 view box, stroked in `currentColor` (the
 * accent) at 2px with round caps and joins, chosen by the owner on the bench (docs/research/2026-12-11-cue-gestures/01-bench.html).
 * Each is decorative: the parent svg is `aria-hidden` and carries no title. A part's own style (cue.css) is its last frame and its
 * animation plays up to it, so the still frame reduced motion and Motion Off leave is the finished gesture.
 */
import type { CSSProperties, JSX } from 'react';
import type { CueGesture } from './cue-gestures.ts';

const WAVE = 'M2.5 13.5q2.125-7 4.25 0t4.25 0 4.25 0 4.25 0';
const FLY = 'M3.5 5C8 4 12.5 7 14 13';
/** A part placed along a path: the path the stroke draws, so a dot and its line cannot drift apart. */
const along = (d: string): CSSProperties => ({ offsetPath: `path('${d}')` });
const about = (x: number, y: number): CSSProperties => ({ transformOrigin: `${x}px ${y}px` });

const PEEL_STARTS = [13, 15.1, 17.2, 19.3, 21.4] as const;

/** Five nested segments, each turned about its own start, so the strip's end lifts and curls back. */
function Curl(): JSX.Element {
  let inner: JSX.Element | null = null;
  for (let i = PEEL_STARTS.length - 1; i >= 0; i--) {
    const x = PEEL_STARTS[i]!;
    inner = (
      <g className="kb-g-pa-r" style={about(x, 18)}>
        <path d={`M${x} 18h2.1`} />
        {inner}
      </g>
    );
  }
  return <><path d="M2.5 18H13" />{inner}</>;
}

const DRAWINGS: Record<CueGesture, () => JSX.Element> = {
  scrub: () => (
    <>
      <path className="kb-g-d kb-g-sa-p" pathLength={1} d={WAVE} />
      <circle className="kb-g-f kb-g-al kb-g-sa-dot" r={2} style={along(WAVE)} />
    </>
  ),
  peel: () => <Curl />,
  tap: () => (
    <>
      <circle className="kb-g-pc kb-g-tb-r2" cx={12} cy={12} r={10} />
      <circle className="kb-g-pc kb-g-tb-r1" cx={12} cy={12} r={6} />
      <circle className="kb-g-f kb-g-pc kb-g-t-dot" cx={12} cy={12} r={2.6} />
    </>
  ),
  sweep: () => (
    <>
      <path className="kb-g-d kb-g-wc-1" pathLength={1} d="M3 7.5c4-2 7 2 11 0" />
      <path className="kb-g-d kb-g-wc-2" pathLength={1} d="M6 12.5c4-2 8 2 15-.5" />
      <path className="kb-g-d kb-g-wc-3" pathLength={1} d="M3 17.5c4-2 7 2 12 0" />
    </>
  ),
  turn: () => (
    <>
      <circle cx={12} cy={14.5} r={5.5} />
      <path className="kb-g-uc-n" d="M12 14.5v-3.6" />
      <circle className="kb-g-f kb-g-uc-1" cx={4.4} cy={9.2} r={1.3} />
      <circle className="kb-g-f kb-g-uc-2" cx={12} cy={4.8} r={1.3} />
      <circle className="kb-g-f kb-g-uc-3" cx={19.6} cy={9.2} r={1.3} />
    </>
  ),
  type: () => (
    <>
      <rect className="kb-g-ya-k kb-g-ya-1" x={1.5} y={9.5} width={5} height={5} rx={1} />
      <rect className="kb-g-ya-k kb-g-ya-2" x={9.5} y={9.5} width={5} height={5} rx={1} />
      <rect className="kb-g-ya-k kb-g-ya-3" x={17.5} y={9.5} width={5} height={5} rx={1} />
    </>
  ),
  catch: () => (
    <>
      <circle className="kb-g-f kb-g-c-t1" cx={6.2} cy={4.9} r={0.8} />
      <circle className="kb-g-f kb-g-c-t2" cx={9.3} cy={6} r={1} />
      <circle className="kb-g-f kb-g-c-t3" cx={11.9} cy={8.4} r={1.2} />
      <circle className="kb-g-pc kb-g-ca-ring" cx={14} cy={13} r={5.8} />
      <circle className="kb-g-f kb-g-al kb-g-c-dot" r={2.2} style={along(FLY)} />
    </>
  ),
};

/** The drawing of one gesture: hidden from a reader, named for the build's and a story's eye by `data-kb-gesture`. */
export function Gesture({ gesture }: { readonly gesture: CueGesture }): JSX.Element {
  const Drawing = DRAWINGS[gesture];
  return (
    <svg className="kb-g" viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-kb-gesture={gesture}>
      <Drawing />
    </svg>
  );
}
