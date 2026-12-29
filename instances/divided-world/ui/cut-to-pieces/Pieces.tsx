/**
 * The pieces of Cut to Pieces as they are drawn (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 4): for each, its outline under and over the copy of the post (a filled shadow and two strokes, never a filter), the hole the
 * copy stands in (picture.ts puts it there, so React never touches what is in it) and the box that takes the press, all cut by one path. A piece is memoized on what it shows, so a drop draws the one it moved; a drag writes
 * the element's `transform` and `data-held` itself (drag.ts), so what React says of a piece held by words is `data-carried`, and `z-index` is only ever written there.
 */
import { memo, type CSSProperties } from 'react';
import { outline, padOf, sidesOf, type Kept, type Size } from './puzzle.ts';

/** The last of the cut's starts, ms: each piece's is by its place from the top left (the bench's). */
const STAGGER_MS = 450;

/** Where a piece's element stands: its cell's top left, at these shares of the picture, less the pad. */
export function transformOf(at: readonly [number, number], size: Size, kept: Kept): string {
  const pad = padOf({ w: size.w / kept.cols, h: size.h / kept.rows });
  return `translate(${at[0] * size.w - pad}px, ${at[1] * size.h - pad}px)`;
}

interface Drawn {
  readonly n: number; readonly d: string; readonly w: number; readonly h: number; readonly transform: string; readonly delay: number;
  readonly done: boolean; readonly on: boolean; readonly held: boolean;
}

const Piece = memo(function Piece({ n, d, w, h, transform, delay, done, on, held }: Drawn) {
  const clip = `path('${d}')`;
  return (
    <div className="dw-cut-piece" data-dw-piece={n} data-in={done ? 'true' : 'false'} data-at={on ? '' : undefined} data-carried={held ? '' : undefined} style={{ width: w, height: h, transform, '--cut': delay } as CSSProperties}>
      <svg className="dw-cut-shadow"><path d={d} /></svg>
      <div className="dw-cut-hole" style={{ clipPath: clip }} />
      <svg className="dw-cut-edge"><path className="dw-cut-hi" d={d} /><path className="dw-cut-lo" pathLength={100} d={d} /></svg>
      <div className="dw-cut-hit" data-dw-hit="" style={{ clipPath: clip }} />
    </div>
  );
});

/**
 * `home`: every piece stands at its cell, so the picture is whole. `at`: the piece the reader is on by words. `held`: the piece carried by words and the spot it is over, where it is drawn a little up and to the
 * right (the bench's), so the spot's outline shows beside it.
 */
export function Pieces({ kept, size, home, at, held }: { readonly kept: Kept; readonly size: Size; readonly home: boolean; readonly at: number | null; readonly held: { readonly piece: number; readonly spot: number } | null }) {
  const { cols, rows } = kept;
  const cell = { w: size.w / cols, h: size.h / rows };
  const pad = padOf(cell);
  const cellAt = (n: number): [number, number] => [(n % cols) / cols, Math.floor(n / cols) / rows];
  return (
    <>
      {kept.at.map((lies, n) => {
        const carried = held?.piece === n;
        const [x, y] = cellAt(carried ? held.spot : n);
        const place: [number, number] = carried ? [x + 0.08 / cols, y - 0.08 / rows] : home || !lies ? [x, y] : [lies[0], lies[1]];
        const delay = Math.round(((n % cols) + Math.floor(n / cols) * 0.6) / (cols + rows * 0.6) * STAGGER_MS);
        return (
          <Piece key={n} n={n} d={outline(cell, sidesOf(kept, n), pad)} w={cell.w + 2 * pad} h={cell.h + 2 * pad} transform={transformOf(place, size, kept)} delay={delay}
            done={!lies} on={at === n && lies !== null} held={carried} />
        );
      })}
    </>
  );
}
