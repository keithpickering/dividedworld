Record, written 2026-12-13.

# Console Slog's terminal in a monitor: plan

Carries out `docs/plans/2026-12-13-console-slog-monitor-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-13-console-slog-monitor-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-13-console-slog-monitor-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Every task is Divided World's content, under `instances/divided-world/ui/console-slog/`. The engine's
`bodyOf`, `bodyBox` and `placeLayer` (`engine/ui/cards/body.ts`) are used as they are; the engine is not changed.

**The look.** The board (`docs/plans/2026-10-29-two-worlds-design.md`): the terminal is a game piece in its own colors,
not the theme's. The reference is the session's mock, `docs/research/2026-12-13-console-slog-renders/mock/index.html`,
and its pictures `01-draft.jpg` and `02-case.jpg` (its upper, beige case). Where this plan differs from the mock, the
plan stands.

**The art is made in a scratch venv**, as the proofs were: `pip install bpy==5.3.0 pillow fonttools brotli` (Blender
5.3 as a Python module, CPU only), the script run with `python -I`. The badge's font is
`instances/divided-world/ui/fonts/BarlowCondensed-SemiBold.woff2`, turned into a TTF in the scratch folder with
fontTools; neither the TTF nor the venv is committed.

**What stays as it is.** `slog.ts`, `forms.ts`, the card's rules and settings, and in `Effect.tsx` the mash, the
forms, the covers, the reader's memory, the Lens and the release.

## Task 1. The monitor's numbers

Model: inline

**Files:** `instances/divided-world/ui/console-slog/monitor.ts` (new), `monitor.test.ts` (new, the builder's).

Boundary: instances/divided-world/ui/console-slog/monitor.ts

Spec:

`monitor.ts` is pure: no DOM, no React, no import.

```ts
/** The case, CSS px: the bezel's widths; where its picture is cut in nine (each corner piece holds its curve, and the foot's hold the badge and the
 *  button); the room the words keep from the bezel; the screen's corner radius; and the drive lamp's middle, from the area's right and bottom borders,
 *  with its width. */
export const MONITOR: {
  readonly edge: { readonly top: 16; readonly side: 16; readonly foot: 30 };
  readonly cut: { readonly top: 40; readonly side: 72; readonly foot: 56 };
  readonly inset: { readonly top: 6; readonly side: 10; readonly foot: 8 };
  readonly radius: 9;
  readonly drive: { readonly right: 58; readonly bottom: 13; readonly size: 5 };
};
/** How long the drive lamp stays lit after a press, ms: a flicker, and the hold under reduced motion. */
export const DRIVE_MS: { readonly flicker: 90; readonly hold: 400 };

export interface Box { readonly left: number; readonly top: number; readonly w: number; readonly h: number }
export interface Pads { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number }
/** The padding the terminal needs so its words clear the case: `area` is the content area's box measured from the terminal's own top-left corner
 *  (`bodyBox`'s), `host` the terminal's own size. */
export function screenPads(area: Box, host: { readonly w: number; readonly h: number }): Pads;
/** Whether the drive lamp is lit at `now`: `pressAt` is when the last press was (null: none yet), both in ms on one clock. */
export function driveLit(pressAt: number | null, now: number, reduced: boolean): boolean;
```

`screenPads(area, host)`: the terminal already sits inside the area by a gap on each side: `gapLeft = -area.left`,
`gapTop = -area.top`, `gapRight = area.left + area.w - host.w`, `gapBottom = area.top + area.h - host.h`. Each pad is
what is still needed to reach the bezel's width plus the inset, never less than 0:

| pad | value |
| --- | --- |
| `top` | `max(0, 16 + 6 - gapTop)` |
| `left` | `max(0, 16 + 10 - gapLeft)` |
| `right` | `max(0, 16 + 10 - gapRight)` |
| `bottom` | `max(0, 30 + 8 - gapBottom)` |

So where the area is the terminal's own box (`{ left: 0, top: 0, w: host.w, h: host.h }`, a moment) the pads are 22,
26, 38 and 26 (top, right, bottom, left), and where the area's own padding is already wider than the bezel and the
inset on a side, that side's pad is 0. A gap below 0 (the terminal reaching past the area) adds to the pad. The four
are rounded to two places. Both functions are asked only for finite numbers and a host of no negative size; nothing is
promised outside those, nor about how an exact half rounds.

`driveLit(pressAt, now, reduced)`: false when `pressAt` is null. Otherwise with `age = now - pressAt`: true when
`0 <= age < 90`, or under `reduced` when `0 <= age < 400`; false for any other age, a negative one included.

Acceptance: `instances/divided-world/ui/console-slog/monitor.acceptance.test.ts`

## Task 2. The art

Model: sonnet

**Files:** `docs/research/2026-12-13-console-slog-renders/monitor.py` (grown from the draft; the folder's `README.md`
gains a section, "The build", saying what changed and how to run it);
`instances/divided-world/ui/console-slog/art/` (new: `bezel.webp`, `glass.webp`, `drive-on.webp`, `licenses.json`);
`instances/divided-world/ui/console-slog/art.test.ts` (new, the builder's).

Acceptance: by eye: in the PR, the bezel over the terminal's black at a thread's width and a phone's, beside the
session's `01-draft.jpg`. The owner checks that the case reads as molded beige plastic under one light, that DW-286 is
sharp at its size, that the power lamp is lit and the drive lamp is dark, and that the lit drive lamp sits exactly
over the dark one.

- **The bezel**: 240 by 180 px at twice that density (480 by 360), cut at `MONITOR.cut`; the draft's shape. Its
  middle (the glass) is transparent but for the case's shadow on it. The script reads the numbers it shares with the
  page from a `layout.json` it writes beside the art, and the builder's test holds that file equal to `MONITOR`.
- **The fittings**: the badge's letters in Barlow Condensed SemiBold (the draft used Blender's own face), the power
  button, the green power lamp lit, and a third well for the drive lamp, dark amber, at `MONITOR.drive`.
- **`drive-on.webp`**: the drive lamp lit, with its glow, 24 by 24 px at twice the density, rendered from the same
  scene with the lamp's material lit and everything else held out, so it lies exactly over the dark lamp.
- **`glass.webp`**: the draft's shine, white in plain alpha, 160 by 120 px at twice the density. Its alpha is at most
  0.08 anywhere, so the phosphor on the ground under it stays above 10:1 (the builder's test works the ratio out from
  `#33ff66`, `#050805` and the picture's largest alpha).
- **The builder's test** also holds: every file in `licenses.json` and no other in the folder; each picture's size; the
  bezel's corners outside the case's own rounded outline and its middle are transparent or shadow (no case color
  inside the opening less 2 px); the folder is at most 80 KB.
- `licenses.json` in the shape `instances/divided-world/ui/kick-me/art/licenses.json` has, with the font's notice
  (SIL OFL 1.1; the font is not shipped), so `tools/check-licenses.mjs` passes.

## Task 3. The terminal sits in the monitor

Model: sonnet

**Files:** `instances/divided-world/ui/console-slog/Effect.tsx` (the layers' `measure`, `press`, the JSX), `slog.css`,
`Effect.test.tsx` (the builder's), `instances/divided-world/ui/console-slog/ConsoleSlog.board.stories.tsx` (new, under
the next free `Boards/` number: `Empty`, `Typing` (part-way through a long post), `Done`, `WithImage`, `Phone` (390 px),
`Reduced`, `ForcedColors`), `e2e/season-two-cards.spec.ts` and `e2e/origin-effects.spec.ts` (hold as they are; one new
case: no typed character's box lies under the bezel, at a thread's width and at 390 px).

Acceptance: by eye: the new stories, light and dark, and `ConsoleSlog` in `OriginEffects.board.stories.tsx`. The
owner checks the case at each size, the words clear of it, the glass's corners and shine, the drive lamp flickering
with the mash and holding under `Reduced`, an image loading in bands inside the screen, and that `ForcedColors` is
today's terminal.

- **The layers**, all `aria-hidden`, taking no pointer, placed over the area by the `measure` that places the ground
  and the scanlines today (`placeLayer`): the ground (as today, the area whole); on it, inset by the bezel, the dark
  corners (a radial gradient and an inset shadow, plain alpha black) and the glow (a radial gradient of the phosphor
  at under 8%), both under the words; the scanlines (as today); the glass (`glass.webp` stretched over the screen,
  inset by the bezel less 2 px, corners rounded at `MONITOR.radius + 2`); the bezel (`border-image: url(art/bezel.webp)`
  cut at `MONITOR.cut` in the picture's pixels, drawn at `MONITOR.cut` px, its middle not filled); the drive lamp
  (`drive-on.webp` at `MONITOR.drive`, shown only while lit). The bezel and the lamp lie over the scanlines and under
  what the engine lifts over a post's ink, as the scanlines do.
- **The padding.** `measure` sets the terminal's four paddings from `screenPads(box, host's size)`, added to today's
  (`0.4em 0.5em 0.6em`), as custom properties on the host. The columns are measured after it, as today on a resize.
- **The drive lamp.** `press` records its time; the lamp's element is shown while `driveLit(pressAt, now, reduced)`,
  by one timer set on a press for `DRIVE_MS.flicker` (or `DRIVE_MS.hold` under reduced motion, read from the engine's
  `useFeel` as the cursor's stillness is today) and cleared on unmount. A press that the gate judged covered, or that
  typed nothing because the post is done, lights nothing. No frame loop.
- **Forced colors**: `@media (forced-colors: active)`: the corners, glow, glass, bezel and lamp are `display: none`,
  and the pads' custom properties are not applied.
- **Before the pictures load** the terminal is today's with wider padding: the ground and the words never wait on a
  picture.
- Nothing blends (`tools/check-effect-blend.mjs`), and no canvas is added.

## Review focus

- The terminal's padding now depends on a measure: the first paint before `measure` runs, and whether the words jump.
  The pads should be in place in the same layout effect that places the layers.
- Columns change with the padding: a reader's kept place is a count of units, so it holds, but the forms' wrap and a
  cover's judgment of the words are measured again; check a cover laid before a resize.
- `border-image` with a transparent middle over a tall post: one stretched picture per post, and the sides' pieces
  stretched to thousands of px; that no browser draws a seam where a side meets a corner at fractional densities.
- The ORIGIN box and a moment are narrow: 72 px corner pieces on a box under 160 px wide would overlap; what the
  bezel does there (the stories' `Phone` and the ORIGIN story show the narrowest real cases).
- The drive lamp's timer under a held streak of presses: one timer, restarted, never one per press.
- A press on the case's button or badge lands on the terminal under it; check with a finger at a phone's width that
  the foot is not a dead strip.
