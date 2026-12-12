Record, written 2026-12-12.

# The suds as lather, not particles: plan

Carries out `docs/plans/2026-12-12-suds-mass-design.md`. One PR from `main`. The look it builds toward is the bench,
`docs/research/2026-12-12-whoops-suds-bench/01-bench.html`, at its opening settings with drop size 1.0× and the lens off;
the bench is a reference for look and numbers, not code to copy (its ink, its stages and its page are not the game's).
Its acceptance pack is `docs/plans/2026-12-12-suds-mass-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-12-suds-mass-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run that task's
acceptance test and the builder's tests for the files it touches. Run `npm run typecheck`, `npm run build` and
`npm run mutate` once after the last task, with the tails in the PR. The pixel arithmetic will leave equivalent mutants
(a constant nudged where no pixel changes); each is answered in the PR under `## Equivalent mutants` or killed. No
database, bucket or connector is touched.

**Release order.** Client code only. One release.

**The layers.** Instance only: every file is under `instances/divided-world/cards/whoops/`. The engine is not changed and
no interface is added. `cards/whoops/Effect.tsx` and `cards/graffiti/Effect.tsx` are not changed: they call `register`,
`unregister`, `wash` and `puff` as they do.

**The masks.** Nothing is sent, saved or read. Lather and water are placed by the `rnd` a caller hands over; the mass
pass's timing is `performance.now()` around the page's own work and goes nowhere.

**Ways out, screens, copy.** None: no state is added, no screen, and no words.

**Units, everywhere below.** Positions and sizes are CSS px in the host's box, origin at its top left. `now` and `born`
are milliseconds (`performance.now()`); `life`, `lasts` and `dt` are seconds. `brush` is the brush's diameter
(`BRUSH_PX`, 30); "a brush radius" is half of it. `rnd` returns numbers from 0 up to 1, and no function here reads
`Math.random`.

## Task 1. The bubble tile

Model: sonnet

**Files:** `instances/divided-world/cards/whoops/bubbles.ts` (new), `bubbles.test.ts` (new, the builder's).

One tile of packed bubbles, made once per density and kept: seeds laid on a jittered lattice that wraps at the tile's
edges, some lattice points left empty so bubbles differ in size, each texel given to its nearest seed. The bench's
`makeTexture` shows the numbers (a lattice of about `TILE_PX / BUBBLE_PX` points a side, 82% of them holding a seed, a
wall about a CSS px wide).

Boundary: instances/divided-world/cards/whoops/bubbles.ts

Spec:

```ts
/** The tile covers this many CSS px a side, and a bubble is about this many across. */
export const TILE_PX = 160;
export const BUBBLE_PX = 7;
/** `size` texels a side; each array holds size * size values, row by row. */
export interface BubbleTile {
  readonly size: number;
  /** How near the texel is to the wall between two bubbles: 1 on the wall, 0 well inside a bubble. */
  readonly wall: Float32Array;
  /** The texel's bubble's own number, the same for every texel of one bubble. */
  readonly own: Float32Array;
  /** Which way the bubble's dome leans at the texel: away from the bubble's middle, 0 there, at most 1 long. */
  readonly nx: Float32Array;
  readonly ny: Float32Array;
}
/** The tile for a canvas at `density` canvas px a CSS px. */
export function bubbleTile(density: number): BubbleTile;
```

- `size` is `Math.round(TILE_PX * density)`, and each array's length is `size * size`.
- Every `wall` is from 0 to 1, every `own` from 0 up to 1, and `nx² + ny²` is never over 1.0001.
- The same density gives the same object again. After another density is asked for, the first density's tile holds the
  same values as before.
- At density 1 and at density 2: two texels side by side or one above the other, counting the tile's last column as
  beside its first and its last row as above its first, that both have `wall` under 0.02 have the same `own`.
- At density 1: the texels with `wall` under 0.02 hold between 300 and 560 different `own` values.
- At density 1: between 10% and 60% of texels have `wall` over 0.5.
- At density 1: the mean of `sqrt(nx² + ny²)` over the texels with `wall` over 0.9 is greater than over the texels with
  `wall` under 0.02.
- `Math.random` is never read.

Acceptance: instances/divided-world/cards/whoops/bubbles.acceptance.test.ts

## Task 2. The lather: cells, the push, the amounts and the shading

Model: sonnet

**Files:** `instances/divided-world/cards/whoops/lather.ts` (new), `lather.test.ts` (new, the builder's).

Pure functions, no canvas. The bench's `washMass` (the laying and the push), `stepStage` (a cell's move and look) and
`massPass` (the amounts and the shading) show the arithmetic; the numbers below are the contract. `shadeMass` is the
bench's shading loop: foam where the amount passes `FOAM_AT`, with a soft edge from 0.43 to 0.57; the slope of the
amount, times `relief` and divided by `(1 + amount)²`, as the surface's lean, with the tile's dome added at 0.42; the
light `(-0.5, -0.6, 0.62)` normalized, as the ink's; shade `0.97 + 0.5 × (N·L − L.z)` held between 0.7 and 1.04; a
specular glint; shadowed foam mixed toward `(150, 172, 200)`; a wall 7% darker; the edge line; alpha
`cover × (0.74 + 0.26 × thick)` where `thick` is `(amount − 0.5) / 0.8` held from 0 to 1; and a bubble opened (its cover
multiplied by `0.05 + 0.95 × wall²`) when `thick` is under its `own × lace`.

Boundary: instances/divided-world/cards/whoops/lather.ts, instances/divided-world/cards/whoops/bubbles.ts

Spec:

```ts
import type { BubbleTile } from './bubbles.ts';

export interface Pt { readonly x: number; readonly y: number }
/** One cell of lather. `born` is ms, `life` seconds. */
export interface Cell { x: number; y: number; vx: number; vy: number; readonly r: number; born: number; readonly life: number; readonly ink: boolean }

/** A cell's lather reaches this many of its radii; lather slides down at SAG px a second; a full cell's amount at its middle; foam is where the amount passes FOAM_AT; one call lays for at most MAX_TRAVEL px. */
export const REACH = 2.9;
export const SAG = 3;
export const FULL = 0.9;
export const FOAM_AT = 0.5;
export const MAX_TRAVEL = 400;

/** The cells a wash from `from` to `to` lays. `lasts` is how long lather lasts, in seconds. */
export function layCells(from: Pt, to: Pt, brush: number, overInk: boolean, now: number, lasts: number, rnd: () => number): Cell[];
/** A stroke from `from` to `to` pushes the cells lying under it out to the brush's edge. Changes the cells in place. */
export function pushCells(cells: readonly Cell[], from: Pt, to: Pt, brush: number, rnd: () => number): void;
/** `dt` seconds pass: each cell moves by its velocity and slides down, and its velocity dies away. Changes the cells in place. */
export function moveCells(cells: readonly Cell[], dt: number): void;
/** A cell's amount at its middle and how far its lather reaches at `now`, or null before it is born and once its life is over. */
export function cellLook(cell: Cell, now: number): { amount: number; reach: number } | null;

export interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
/** The lather over a box of whole CSS px: `all[j * w + i]` is the amount at the middle of px (x + i, y + j), `ink` the part of it from cells laid over ink. The arrays may be longer than w * h and are used again by the next call. */
export interface Amounts extends Box { readonly all: Float32Array; readonly ink: Float32Array }
export function amountsOf(cells: readonly Cell[], now: number, clip: Box): Amounts | null;

/** `relief` and `lace` as the bench's sliders; `tint` is the color of lather laid over ink. */
export interface MassLook { readonly relief: number; readonly lace: number; readonly tint: readonly [number, number, number] }
export const RELIEF = 8;
export const LACE = 0.7;
/** RGBA, not premultiplied, row by row, for the canvas px box (x, y, width, height). `data` is used again by the next call. */
export interface Picture { readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly data: Uint8ClampedArray }
export function shadeMass(amounts: Amounts, density: number, tile: BubbleTile | null, look: MassLook): Picture | null;
```

`layCells`, with `r` the brush radius and `d` the travel, `min(MAX_TRAVEL, |to − from|)`, or 4 when there is none:

- It lays `floor(d / 8 + rnd())` clusters of 3 to 7 cells. So 160px of travel lays 60 to 147 cells, 2,000px lays no
  more than 400px does (150 to 357), and no travel lays 0 to 7.
- Each cell: `born` is `now`; `ink` is `overInk`; `vx` and `vy` are 0; `r` is from 1.4 to 4.8; `life` is from
  `0.385 × lasts` to `1.885 × lasts`.
- No cell is farther than `1.1 × r + 6` from the segment.
- Over 200 washes of 160px with a seeded `rnd` and `brush` 30: at least 65% of the cells are more than half a brush
  radius from the path's line, at most 20% are within 0.3 of a brush radius of it, and at least 25% lie on each side of it.
- Over 200 washes with no travel: at least 60% of the cells are more than half a brush radius from the point.
- The same `rnd` sequence gives the same cells.

`pushCells`, with `r` the brush radius as above (never the cell's own), on cells at rest, then `moveCells` for one second
in steps of 1/60 (`brush` 30, a horizontal stroke 100px long, the cell's `x` inside the stroke's span):

| cell's distance from the path's line before | after the second |
| --- | --- |
| under `0.8 × r`, on either side | between `0.8 × r − 4` and `1.25 × r + 4` from the line, on the side it was on |
| 0 (on the line) | between `0.8 × r − 4` and `1.25 × r + 4` from the line; over 200 such cells, both sides are taken |
| `0.8 × r` or more | where `moveCells` alone would have put it: `vx`, `vy` and `born` were not changed |

- A cell pushed moves along with the stroke by no more than 0.2 of the stroke's length.
- Pushed ten times in a row by the same stroke before it moves, a cell ends no farther from the line than
  `1.25 × r + 4`.
- A push never makes `born` later. Over 1,000 cells within `0.8 × r` of the line, pushed once, between 4% and 25% have `born` made earlier, each by
  `0.35 × life` seconds.
- A stroke with no travel pushes the cells within `0.8 × r` of its point away from the point, and leaves the rest as they were.

`moveCells`: a cell with no velocity moves down by `SAG × dt` and not sideways. A cell whose `vy` is 0 or more never
moves up. After one second in steps of 1/60, a cell's velocity is under 1% of what it was.

`cellLook`, with `age = (now − born) / 1000` and `k = age / life`:

| when | amount | reach |
| --- | --- | --- |
| `age < 0`, or `k ≥ 1` | null | null |
| `age = 0` | 0 | `REACH × r` |
| `age = 1/16` (and `k ≤ 0.6`) | `FULL / 2` | `REACH × r` |
| `age ≥ 1/8` and `k ≤ 0.6` | `FULL` | `REACH × r` |
| `k = 0.8` | `FULL / 2` | `REACH × r × 1.175` |
| `k` just under 1 | just over 0 | just under `REACH × r × 1.35` |

From `age = 1/8` on, the amount never rises and the reach never falls.

`amountsOf`:

- A cell adds `amount × (1 − dist² / reach²)³` at each point nearer its middle than its reach, and nothing beyond.
  `all` is the sum over the live cells, `ink` the sum over those with `ink` true. Two cells' amounts add.
- The box is whole px, holds every point any live cell reaches (with at most 3px to spare on a side), and never leaves
  `clip`. Points outside `clip` are left out.
- Null when no cell is live at `now`, when no live cell reaches into `clip`, or when the box would be under 2px on a
  side.
- A full cell (`r` 4, aged a second of a ten second life) at `(50.5, 50.5)`, `clip` `(0, 0, 200, 200)`: the amount at
  px `(50, 50)` is `FULL` within 0.001; at px `(54, 50)`, 4px away, `0.9 × (1 − 16 / 134.56)³` within 0.001; and every px
  of the box whose middle is more than 11.6 from the cell's middle holds 0.

`shadeMass`:

- The picture's box is `x = round(amounts.x × density)`, `y = round(amounts.y × density)`,
  `width = floor(amounts.w × density)`, `height = floor(amounts.h × density)`; null when either is under 1. The amount at
  a picture px is read between the amounts' px middles (bilinear).
- Alpha is 0 wherever that amount is 0.43 or less.
- With no tile, or with `lace` 0: alpha is at least 185 wherever the amount is 0.57 or more.
- With any tile and `lace` up to 1: alpha is at least 250 wherever the amount is 1.3 or more.
- Lace. Amounts of 0.6 everywhere over a 160 by 160 box, density 1, `bubbleTile(1)`, `lace` `LACE`: between 25% and 80%
  of the picture's px have alpha under 40. With `lace` 0, none has.
- The bubbles stay where they are. With that tile and those amounts, the picture for a box at `(0, 0)` and for one at
  `(160, 0)` hold the same bytes, and the one at `(37, 0)` does not.
- One body. Two full cells (`r` 4) whose middles are one reach apart, no tile: every picture px on the line between the
  middles has alpha over 0. Three reaches apart: the px midway has alpha 0.
- Lit from the upper left. One full cell (`r` 4), no tile, density 1: among the px with alpha over 200, the mean of
  red + green + blue is higher over those up and to the left of the cell's middle than over those down and to the right.
- Tint. Nine full cells at one point, no tile, `tint` `(236, 200, 205)`: the px at the point is within 12 a channel of
  the tint when every cell has `ink` true, and within 12 of `(255, 255, 255)` when none has.
- Density. The same amounts at density 2 give a picture twice as wide and as tall (within 1px), with between 3.4 and
  4.6 times as many px of alpha over 128.
- The same arguments give the same bytes.

Acceptance: instances/divided-world/cards/whoops/lather.acceptance.test.ts

## Task 3. The water: drips and beads

Model: sonnet

**Files:** `instances/divided-world/cards/whoops/water.ts` (new), `water.test.ts` (new, the builder's).

Pure functions. The bench's `washMass` (the water it lays) and `stepStage` (the drips' and beads' loop) show the
arithmetic. A drip's pace at `age` seconds is `0.2 + 0.55 × (sin(2.3 × age + ph) + sin(5.1 × age + 1.7 × ph) + 1.1)`
held between 0.06 and 1.7: it multiplies how fast the drip speeds up, how far it falls and how far it wanders
(`sin(3.1 × age + ph2) × 7` px a second).

Boundary: instances/divided-world/cards/whoops/water.ts

Spec:

```ts
/** A drop of dirty water running down the post. `born` is ms; `life` seconds; `v` px a second; `acc` px a second a second. */
export interface Drip { x: number; y: number; v: number; readonly acc: number; r: number; readonly born: number; life: number; readonly ph: number; readonly ph2: number }
/** A drop sitting where it was left. */
export interface Bead { readonly x: number; readonly y: number; readonly r: number; readonly born: number; readonly life: number }
/** Every drop's size is times DROP (the owner's 1.0); a bead over HEAVY × DROP in radius runs; a drip grows to at most MOST × DROP. */
export const DROP = 1;
export const HEAVY = 3.4;
export const MOST = 7.5;

/** The water a wash from `from` to `to` leaves. `rate` is the drips' rate (the instance's 2). */
export function layWater(
  from: { readonly x: number; readonly y: number }, to: { readonly x: number; readonly y: number },
  brush: number, overInk: boolean, now: number, rate: number, rnd: () => number,
): { drips: Drip[]; beads: Bead[] };

/** Where a drip ran in one step: a line `width` wide to add to the wet sheen. */
export interface Trail { readonly from: { readonly x: number; readonly y: number }; readonly to: { readonly x: number; readonly y: number }; readonly width: number }
/** `dt` seconds pass, ending at `now`. Changes both lists in place. `floor` is the height of the host's box. */
export function stepWater(drips: Drip[], beads: Bead[], now: number, dt: number, floor: number, rnd: () => number): Trail[];
```

`layWater`, with `r` the brush radius and `d` the travel as in Task 2 (at most 400, or 4 when there is none):

- At most one drip a call, with chance `rate × d / 150` over ink and 0.35 of that off it. It starts within half a brush
  radius to either side of `to.x`, at `to.y + 0.35 × r`, with `r` from `1.8 × DROP` to `3.4 × DROP`, `v` from 10 to 28,
  `acc` from 8 to 30, `life` from 1.8 to 4, and `born` `now`.
- At most one bead a call, with chance `rate × d / 110`, over ink or off it. It lies within `0.75 × r` across and down
  from a point of the segment, with `r` from `1 × DROP` to `4.2 × DROP`, `life` from 2.2 to 4.8, and `born` `now`.
- Over 2,000 calls of 30px of travel at `rate` 2 with a seeded `rnd`: 700 to 900 drips over ink, 220 to 340 off it, and
  990 to 1,190 beads either way. At `rate` 0: none of either.
- The same `rnd` sequence gives the same water.

`stepWater`, in steps of 1/60 unless said:

- A drip never moves up, and moves sideways by no more than `12 × dt` a step.
- With no bead near, a drip's `r` falls by `0.22 × dt` a step.
- A drip is taken out of the list when its age reaches its `life`, when its `r` falls under 0.7, and when its `y`
  passes `floor + 10`.
- Stalls. Of 50 drips from `layWater` with a seeded `rnd`, each given a `life` of 4 and followed for 3 seconds with no
  beads kept, at least 30 have a quarter second in which they fall less than a third as far as in their fastest quarter
  second.
- Taking up a bead. A drip at `(100, 100)` with `r` 2 and a bead at `(100, 102.5)` with `r` 1.5: after one step the bead
  is gone, the drip's `r` is `sqrt(2² + 1.5²)` within 0.01, its `v` is at least 10 more and its `life` 0.4 more. The
  same bead at `(100, 97.5)`, above the drip, stays, and so does one below it that it does not touch.
- A drip's `r` never passes `MOST × DROP`, however many beads it takes up.
- A bead with `r` over `HEAVY × DROP` that is over half a second old leaves `beads` and joins `drips` at its own `x`,
  `y` and `r`. One of `r` 3.3 stays, and so does a heavy one under half a second old.
- A bead whose age reaches its `life` is taken out. A bead that stays never moves or changes size.
- Leaving beads. Over the 50 drips of the stall case, with the beads kept, at least 5 beads are left. Each new bead's
  `r` is at most 0.75 of its drip's `r` at that step, and it lies no lower than its drip.
- Trails. One for each drip still in the list after the step: `from` is where the drip was before the step and `to`
  where it is after, both raised by half its `r`, and `width` is `max(1, 1.1 × r)`.
- The same `rnd` sequence gives the same result.

Acceptance: instances/divided-world/cards/whoops/water.acceptance.test.ts

## Task 4. The suds module draws the mass and the water

Model: sonnet

**Files:** `instances/divided-world/cards/whoops/suds.ts` (the pool, `wash`, `step`, `drawHost`, the sprites, `probe`,
the header comment), `suds.test.ts` (the builder's: its cases on `latherLook`, `latherRect`, `BLUR_STEPS` and the
blurred copies go with what they test; the rest are kept or moved to the new behavior),
`tools/check-effect-canvas.mjs` only if the count of places `suds.ts` makes a canvas changes (it need not: the mass
picture's canvas comes from the module's one `make`), in which case its `why` says what the canvases are.

What changes in `suds.ts`:

- **The pool.** Lather is cells (`lather.ts`'s `Cell`), each its own, held to `MAX_LATHER` across the page with the
  oldest dropped first. Bubbles, rings, spray, drips and beads are `MAX_PARTS` together, as today's pool held its
  runs, the oldest dropped first. Drips and beads are `water.ts`'s.
  `kind: 'foam'` and `kind: 'run'` go.
- **`wash`.** Bubbles as today. `pushCells` on the host's cells, then `layCells` (with `LATHER_S`). `layWater` (with
  `DRIPS`). The wet sheen's stroke as today. `puff` stays a short wash over ink.
- **`step`.** `moveCells` and `stepWater` for each host; cells past their life leave the pool; each `Trail` is stroked
  into the host's sheen in the dirty water's color and keeps the sheen wet for 2.5s more.
- **The mass.** For a host with live lather: `amountsOf` (clipped to the canvas's span and `SPAN_PAD` around it),
  `shadeMass` at the mass's density with `bubbleTile` of that density, `RELIEF`, `LACE` and the ink's tint (white with
  18% of the ink), put on a picture canvas the host holds, which is drawn onto the host's canvas every frame, under the
  drops and the bubbles. The pass runs on the first frame a host has lather and then every other frame. The picture
  canvas grows to the largest box asked for and is let go when the host's lather is gone and when the host
  unregisters.
- **The mass's density** is the host's `density`, at most `MASS_DENSITY`. The module reads `performance.now()` before
  and after each pass. When the first `MASS_SAMPLES` passes since the page loaded (or `probe.reset()`) average over
  `MASS_BUDGET_MS`, every pass from then on is at density 1; otherwise nothing is timed after them.
- **The water's look.** A drop sprite per ink (clear in the middle, darker at its edge, a glint up and to the left and
  gathered light down and to the right; the bench's `waterSprite`), drawn round for a bead and longer than wide for a
  drip by its speed. A bead grows in over 120ms and shrinks and fades over the last 40% of its life. The sheen is drawn
  at 20% with a lit edge up and to the left and a shaded edge down and to the right (the bench's `drawStage`: the film
  less itself moved a px and a half, worked only over the box the wet marks take), held at half a canvas px a CSS px.
- **What goes.** `foamSprite`, `dropSprite`, `blurSteps`, `BLUR_STEPS`, `BLUR_REACH`, `latherLook`, `latherRect`,
  `LatherLook`, `LatherRect`, the module's `Cell` and its `Pt` (now `lather.ts`'s). No canvas the module makes has a
  `filter`.

Boundary: instances/divided-world/cards/whoops/suds.ts

Spec:

```ts
// Unchanged: register, unregister, wash, puff, and what they mean (a host's canvas, box, density, ink and top).
export function register(host: object, canvas: HTMLCanvasElement, box: { w: number; h: number }, density: number, ink?: string, top?: number): void;
export function unregister(host: object): void;
export function wash(host: object, from: { x: number; y: number }, to: { x: number; y: number }, overInk: boolean, rnd: () => number): void;
export function puff(host: object, at: { x: number; y: number }, rnd: () => number): void;

/** The most lather cells and the most other particles (bubbles, rings, spray, drips and beads together) the page holds. */
export const MAX_LATHER = 2400;
export const MAX_PARTS = 900;
/** The mass is drawn at the host's density, at most MASS_DENSITY; at 1 once the first MASS_SAMPLES passes average over MASS_BUDGET_MS. */
export const MASS_DENSITY = 2;
export const MASS_BUDGET_MS = 6;
export const MASS_SAMPLES = 30;

export type Kind = 'bubble' | 'lather' | 'drip' | 'bead' | 'ring' | 'spray';
export const probe: {
  /** Everything the page holds: lather cells, drips, beads, bubbles, rings and spray. */
  size(): number;
  count(kind: Kind): number;
  running(): boolean;
  sheens(): number;
  tints(): number;
  /** How many hosts hold a mass picture. */
  masses(): number;
  /** Whether the page has dropped the mass to density 1. */
  slow(): boolean;
  reset(): void;
};
```

The tests stand the module on a fake page, as the builder's `suds.test.ts` does: a `document` whose `createElement`
returns recording canvases and whose `documentElement.getAttribute('data-kb-motion')` answers the motion setting, a
`requestAnimationFrame` stepped by hand, and a `performance.now` the test sets. The picture is put with
`putImageData`, of `new ImageData(data, width, height)` where the global exists and of `ctx.createImageData(width,
height)` with the bytes copied in where it does not. "A pass" below is one `putImageData` on a canvas the module made.

- A wash of 160px over ink puts lather cells, bubbles and, over enough washes, drips and beads in the pool
  (`probe.count`).
- Lather never passes `MAX_LATHER`, and bubbles, rings, spray, drips and beads together never pass `MAX_PARTS`; at the
  cap a new wash's cells replace the oldest.
- On the frame after a host's first wash there is one pass. Over the next ten frames, with a wash before each, there
  are five passes (four to six), and on every one of the ten the picture canvas is drawn onto the host's canvas once.
- The picture lands where the wash was: for a host registered with `top` 1000 and a wash at `y` 1100, the picture is
  drawn on the host's canvas within 60 CSS px of `y` 100.
- A wash far outside the canvas's span (more than 200px) makes no pass.
- `probe.masses()` is 1 while a host has lather, 0 once its lather has all died, and 0 after it unregisters; an
  unregistered host's canvas is never drawn on again.
- The mass's density. With a host at density 2 and a `performance.now` that does not move within a frame,
  `probe.slow()` stays false through 40 passes, and a pass's picture for a 160px wash is over 250px wide. With one that
  moves 7ms each time it is read, `probe.slow()` is false after 29 passes and true after 30, stays true, and a pass's
  picture for the same wash is under 250px wide. With 30 fast passes first and slow ones after, it stays false.
- No canvas the module makes is given a `filter`.
- [holds] A wash draws only from the `rnd` it is handed: the same generator gives the same pool counts, and
  `Math.random` is never read.
- [holds] Under reduced motion nothing is spawned and no loop starts.
- [holds] A wash for a host that never registered does nothing.
- [holds] The loop stops when the pool and every sheen are empty, and starts again on the next wash.
- [holds] A very long move spawns no more than a 400px one does (`probe.size()` after each, with the same generator).

Acceptance: instances/divided-world/ui/whoops/suds.acceptance.test.ts

## Task 5. The look, against the bench

Model: inline

**Files:** none new. Any constant the comparison moves (`RELIEF`, `LACE`, `BUBBLE_PX`, `LATHER_S`, `DRIPS`, `DROP`, the
sprite's stops) is changed where it lives, with the acceptance tests still green; a number the owner asks to change that
a frozen test holds is an amendment.

The builder runs the Whoops! stories (`instances/divided-world/ui/whoops/Layers.board.stories.tsx`) and a Graffiti story
in a browser, scrubs each, and puts in the PR: a still mid-scrub and one two seconds after, of each card, beside the
same from the bench's right-hand post at its opening settings with drop size 1.0× and the lens off; and the script time
of the mass pass on that machine (the time `suds.ts` already takes around it), at density 2 and at 1.

Acceptance: by eye: in the PR's preview or the Whoops! Layers story and a Graffiti story, scrub ink and compare with the bench's right-hand post (drop size 1.0×, lens off): lather joins into one lit mass of bubbles; a swipe leaves foam along its edges and moves foam out of its way; foam thins into lace before it goes; drips wander, stall, leave beads and take them up; the wet path has a lit edge. Bubbles, pops, the wash and the sounds are as before, and reduced motion shows no suds.

## Review focus

- The mass pass's cost on a real phone: the bench's numbers are from a machine with no GPU, and the drop to density 1
  has only been reasoned about, not seen on a slow device.
- Memory on a page of many splatted posts: each host with live lather holds a picture canvas up to its span; that it is
  let go when the lather dies, on every path (unregister, a re-register with a new span, the post leaving the viewport).
- A re-register mid-wash (a new span, a new ink, a new density): the cells in the air survive it, and the picture is not
  drawn at the old offset or the old tint for a frame.
- Graffiti: its span is its whole box and it registers with no ink; the tint and the sheen's color there.
- The timing reads `performance.now()`: under the end-to-end build's fixed clock
  (`docs/plans/2026-12-06-deterministic-e2e-design.md`) and the hype camera's stepped clock (`tools/hype/camera.mjs`),
  that the page neither drops to density 1 by accident nor divides by a zero-length pass.
- `suds.acceptance.test.ts` is laid under `instances/divided-world/ui/whoops/`, beside the Whoops! stories, because it
  reaches the DOM's types through `suds.ts` and that folder is checked with them; its subject is still `cards/whoops/suds.ts`.
- The picture is `putImageData` onto a picture canvas and then drawn: that nothing reads a canvas back
  (`getImageData`), which is what made the bench's first pass slow.
- The every-other-frame turn with several hosts: each host keeps its own turn, so two posts with lather do not starve
  one another.
