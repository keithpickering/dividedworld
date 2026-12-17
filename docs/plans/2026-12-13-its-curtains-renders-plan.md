Record, written 2026-12-13.

# It's Curtains' cloth, rendered: plan

Carries out `docs/plans/2026-12-13-its-curtains-renders-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-13-its-curtains-renders-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-13-its-curtains-renders-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Every task is Divided World's content, under `instances/divided-world/ui/its-curtains/`. The engine is
not changed.

**The look.** The board (`docs/plans/2026-10-29-two-worlds-design.md`): the curtain is a game piece in its fabric, not
the theme's. The reference is the session's mock, `docs/research/2026-12-13-its-curtains-renders/mock/index.html`
(open it with `trim=fringe`), and its pictures: `04-trim.jpg` and `05-trim-close.jpg` (the fringe and tassels, their
lower rows) and `06-strength.jpg` (the folds' strength, its top row). Where this plan differs from the mock, the plan
stands.

**The art is made in a scratch venv**, as the proofs were: `pip install bpy==5.3.0 pillow numpy` (Blender 5.3 as a
Python module, CPU only), the script run with `python -I`.

**What stays as it is.** `confetti.ts`, `fabric.ts`, `tuning.ts`, `Cover.tsx`, `Effect.tsx`, `ConfigForm.tsx`, the
card's rules, every sound and caption, and in `drawing.ts` the fabric's lag (`fabricFrames`, `lagOvershoot`), the
spotlights (`spotPose`) and the nap (`NOISE_URI`).

## Task 1. The drawing's numbers

Model: sonnet

**Files:** `instances/divided-world/ui/its-curtains/drawing.ts`, `drawing.test.ts` (the builder's: its bead tests
become the tassels').

Boundary: instances/divided-world/ui/its-curtains/drawing.ts, instances/divided-world/ui/its-curtains/tuning.ts

Spec:

`drawing.ts` stays pure: no DOM, no React. `swagArt` loses the swags' fill and the beads, which are pictures now, and
gains the tassels; two new functions say how the halves' pictures are laid.

```ts
export interface Bead { readonly x: number; readonly y: number; readonly r: number }
/** A tassel's box in the swags' art, px: its left, its top, its width and its height. */
export interface Tassel { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export interface SwagArt {
  readonly width: number;
  /** The art's height: the swags', with room under them for the fringe. */
  readonly height: number;
  /** The braid along every swag's lower edge, one path: what the spotlights' glint is drawn along. */
  readonly trim: string;
  /** A tassel where two swags meet and at each end: `n + 1` of them, left to right. */
  readonly tassels: readonly Tassel[];
  /** A bright speck on each tassel's head, in the same order. */
  readonly specks: readonly Bead[];
  readonly trimWidth: number;
  /** How the swag's size scales the braid and the tassels: 1 at the default height, within 0.75 and 1.35. */
  readonly k: number;
  readonly railHeight: number;
}
export function swagArt(width: number, n: number, h: number): SwagArt;

/** The halves' pictures: how many pleats they hold, and the heading's and the hem's heights, px, with the most of a curtain's height each may take. */
export const DRAPE: { readonly pleats: 12; readonly top: 168; readonly hem: 136; readonly topShare: 0.44; readonly hemShare: 0.34 };
/** The heading's and the hem's heights on a curtain `height` px tall, whole px. */
export function drapeSections(height: number): { readonly top: number; readonly hem: number };
/** Where pleat `i` of a half (0 the leftmost of that half as drawn) finds its part of the pictures: a `background-position-x` in percent. */
export function pleatSlice(i: number, right: boolean, perHalf: number): number;
```

`swagArt(width, n, h)`, with `sw = width / n`, `k = min(1.35, max(0.75, h / 64))` and `r2` rounding to two places:

- `width` is `width`; `height` is `h + 14`; `k` is `k`; `trimWidth` is `r2(4.8 k)`; `railHeight` is `r2(4.5 k)`.
- `trim` is as today: for each swag, one `M` and two `C` segments along its lower edge, the two cubics of the 100 by 60
  box scaled to the swag (`(0,12) (1,34) (18,58) (50,58)` and `(50,58) (82,58) (99,34) (100,12)`, x by `sw / 100` from
  the swag's left, y by `h / 60`), numbers rounded to two places. It holds exactly `n` `M` commands, and its first is
  `M0,<r2(h * 12 / 60)>`.
- `tassels` holds `n + 1`: tassel `i` has `w = r2(16 k)`, `h = r2(32 k)`, `x = r2(i * sw - 8 k)` (centered on the join;
  the first and the last hang half off the art and the curtain's face cuts them) and `y = r2(h * 12 / 60 - k)`.
- `specks` holds `n + 1`: speck `i` is `{ x: r2(i * sw - 0.9 k), y: r2(h * 12 / 60 + 3 k), r: r2(1.3 k) }`.
- The result has no `shape` and no `beads` property.

What this leaves to be read, decided: `trim` is the text today's `swagArt` writes, character for character (each swag
`M<p0>C<p1> <p2> <p3>C<p5> <p6> <p7>`, the second cubic's start not written again, nothing between swags). `swagArt`
is asked only for a width above 0 and a whole `n` of 1 or more (`Curtain.tsx` draws no swags until it has a width),
and `pleatSlice` only for a whole `perHalf` of 1 or more and a whole `i` from 0 to `perHalf - 1`; nothing is promised
outside those. `drapeSections` rounds a fractional height's sections the same way.

`drapeSections(height)`: `top = round(min(DRAPE.top, DRAPE.topShare * height))` and
`hem = round(min(DRAPE.hem, DRAPE.hemShare * height))`, each 0 for a height of 0 or less or one that is not finite.
So both are whole numbers, `top + hem <= height` for every whole height of 0 or more, and at 400 px and taller they are
168 and 136.

`pleatSlice(i, right, perHalf)`: with `g = (right ? perHalf : 0) + i`, it is `(g / (2 * perHalf - 1)) * 100`: 0 for
the left half's first pleat and 100 for the right half's last. With `perHalf` 6 the twelve values are the twelfths the
pictures hold (`DRAPE.pleats` is `2 * TUNING.shape.pleatsPerHalf`).

Acceptance: `instances/divided-world/ui/its-curtains/drawing.acceptance.test.ts`

## Task 2. The art

Model: sonnet

**Files:** `docs/research/2026-12-13-its-curtains-renders/drape.py` (grown from the draft; the folder's `README.md`
gains a section, "The build", saying what changed and how to run it);
`instances/divided-world/ui/its-curtains/art/` (new: `drape-top-shade.webp`, `drape-top-light.webp`,
`drape-run-shade.webp`, `drape-run-light.webp`, `drape-hem-shade.webp`, `drape-hem-light.webp`, `swag-shape.webp`,
`swag-shade.webp`, `swag-light.webp`, `swag-trim.webp`, `tassel.webp`, `licenses.json`);
`instances/divided-world/ui/its-curtains/art.test.ts` (new, the builder's).

Acceptance: by eye: in the PR, a contact sheet of the pictures over red and over black, beside the session's
`06-strength.jpg` top row. The owner checks that the folds are the soft strength chosen, that the fringe and the
tassels read as gold cord, and that the hem's stitch line and the floor's lip are there.

- **The script.** Its defaults become the owner's choices: `--shade 0.6 --light 0.5`. The braid, the fringe and the
  rail are rendered together into `swag-trim.webp` (the draft wrote the fringe apart). The bead is dropped. The gray
  render is not written to the art folder.
- **Sizes**, at twice the density they are drawn for: the halves 2400 px wide (twelve pleats of 100 px); the heading
  336 px tall, the hem 272 px (`DRAPE.top` and `DRAPE.hem`, doubled: the script cuts at exactly these rows, where the
  draft cut at the camera's tilt); the run 4 rows; the swags 2400 by 156; the tassel 48 by 96.
- **The joins.** The heading's last rows and the hem's first rows ramp into the run's own profile, as the draft does,
  so the three meet with no step.
- **The builder's test** holds: every file in `licenses.json` and no other in the folder; each picture's size as
  above; the shade and light pictures carry no color (every pixel's RGB is black in a shade, white in a light);
  the run's rows are alike; the heading's last row and the hem's first equal the run's within 2 of 255; the folder is
  at most 500 KB.
- `licenses.json` in the shape `instances/divided-world/ui/present-for-you/art/licenses.json` has, so
  `tools/check-licenses.mjs` passes.

## Task 3. The curtain draws from the pictures

Model: sonnet

**Files:** `instances/divided-world/ui/its-curtains/Curtain.tsx` (`Swags`, `Drawing`, `styleOf`, the `measure` in
`Curtain`), `curtains.css`, `Curtain.test.tsx` (the builder's), `ItsCurtains.board.stories.tsx` (a `Fabrics` story:
six posts, one in each fabric; a `Short` story: a one-line post; a `Phone` story at 390 px), `e2e/its-curtains.spec.ts`
(holds as it is; one new case: with the pictures' requests blocked, the curtain still hides the words and opens).

Acceptance: by eye: the `Boards/28 It's Curtains` stories, light and dark: `OneShut`, `Three` (the next fabric shows
under the first as it opens), `Fabrics`, `Short`, `Phone`, `InTheOriginBox`, `Reduced` and `ForcedColors`. The owner
checks the folds, the fringe and tassels, the hem and floor, the open with its lag, and the glint following a
spotlight along the braid.

- **The halves.** Each pleat keeps its element, its flex and its transforms. Its background becomes the three shade
  pictures over `var(--dw-mid)`: the heading at the top (`var(--dw-drape-top)` tall), the hem at the bottom
  (`var(--dw-drape-hem)`), the run between, each `1200%` wide at `background-position-x: var(--dw-slice)`. A
  `::before` in the light color is cut by the three light pictures the same way (`mask-image`, with the `-webkit-`
  form beside it). The nap stays as the `::after`. `--dw-slice` is each pleat's `pleatSlice(i, right, n)`, set inline
  by `Drawing`; `--dw-drape-top` and `--dw-drape-hem` are `drapeSections(el.clientHeight)` in px, set on the root by
  the `measure` that already sets the width (so they follow a resize). The light color is the mock's:
  `color-mix(in srgb, var(--dw-light) 82%, #fff)`. Today's gradient, the pleat's inset line and the right half's
  inner shadow go; the half's top and bottom shading (`.dw-curtain-half::after`) stays.
- **Before the pictures load** a pleat is `var(--dw-mid)` with its nap: the background color is in the same
  declaration as the pictures, so the face is never see-through.
- **The swags.** `Swags` draws: a cloth element (`swag-shade` over `var(--dw-mid)`, cut by `swag-shape`, with a
  `::before` in the light color cut by `swag-light`), the trim picture over it, and an `<img>` for each of
  `art.tassels` (empty `alt`, `draggable={false}`, `decoding="async"`). All are `100% 100%` of the swags' box, whose
  height is `art.height`. `.dw-curtain-swags-main`'s drop shadow moves to the swags' box.
- **The glint** stays an SVG over the swags: for each spotlight, the `trim` path stroked with its gradient and the
  `specks` filled with it. The bead circles and the `shape` paths are gone. `makeSpots` is not changed.
- **The next curtain of a stack** (`.dw-curtain-under`) is drawn by the same `Drawing` in its own fabric, with no glint.
- **Forced colors** and **reduced motion**: as today; `.dw-curtain-art` is not displayed in forced colors, so no
  picture is asked for there.
- Nothing blends (`tools/check-effect-blend.mjs`), and no canvas is added.

## Review focus

- Twenty-four pleat strips, each with a masked layer, moving at once on the open (forty-eight with a curtain under
  it): the frame cost on a phone, which the design session could not measure. If it is too much, the light layer is
  the one to drop to a single masked layer per half.
- A thread that holds many curtains: the pictures are shared by the browser's cache, but each curtain decodes and
  paints its own strips; `EffectBudget`'s story does not hold a curtain today.
- `mask-image` with several layers in Safari: the `-webkit-` form and the unprefixed one must agree.
- The seam where the run meets the heading and the hem at fractional device pixel ratios (1.25, 1.5): whole CSS px may
  still land on a fraction of a device pixel.
- A curtain in the ORIGIN box, which is short and narrow: the sections at their shares, the tassels at `k` 0.75.
- The pictures arriving after the curtain is first seen: flat color becomes folds; whether that change is seen, and
  whether the art should be asked for when a thread that holds a curtain loads.
