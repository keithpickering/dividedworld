Record, written 2026-12-13.

# Time Machine's tape: plan

Carries out `docs/plans/2026-12-13-time-machine-tape-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-13-time-machine-tape-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-13-time-machine-tape-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Every task is Divided World's content, under `instances/divided-world/ui/time-machine/` and its tests
in `instances/divided-world/ui/cards/time-machine/`. The engine is not changed.

**The look.** The board (`docs/plans/2026-10-29-two-worlds-design.md`). The reference is the session's mock,
`docs/research/2026-12-13-time-machine-tape/mock/index.html`, and its pictures `01-draft.jpg` (the noise) and
`02-readout.jpg` (the read-out). Where this plan differs from the mock, the plan stands.

## Task 1. What the read-out says

Model: inline

**Files:** `instances/divided-world/ui/time-machine/readout.ts`, its test (the builder's, new beside it).

Boundary: instances/divided-world/ui/time-machine/readout.ts

Spec:

```ts
/** A time as the read-out writes it, in the reader's own time zone: `NOV 14 9:02PM`. Empty for a time that is none. (As today.) */
export function readOut(iso: string): string;
/** The on-screen display: its arrow, its word, and the date beside it (none while rewinding). */
export interface Osd { readonly mark: 'rew' | 'play'; readonly word: 'REW' | 'PLAY'; readonly date: string | null }
/** What the read-out shows for a rewind to `iso`: null where there is no time to show. */
export function osdOf(iso: string | undefined, rewinding: boolean): Osd | null;
```

`readOut` is not changed.

`osdOf(iso, rewinding)`:

| `iso` | `rewinding` | result |
| --- | --- | --- |
| `undefined`, or a string `readOut` gives `''` for | either | `null` |
| a time | `true` | `{ mark: 'rew', word: 'REW', date: null }` |
| a time | `false` | `{ mark: 'play', word: 'PLAY', date: readOut(iso) }` |

Decided readings: a result holds exactly these three fields; whether two calls return the same object is not promised.

Acceptance: `instances/divided-world/ui/time-machine/readout.acceptance.test.ts`

## Task 2. The noise

Model: inline

**Files:** `docs/research/2026-12-13-time-machine-tape/tape.py` (its `README.md` gains a section, "The build");
`instances/divided-world/ui/time-machine/art/` (new: `noise-band.webp`, `noise-foot.webp`, `grain.webp`,
`licenses.json`); `instances/divided-world/ui/time-machine/art.test.ts` (new, the builder's).

Acceptance: by eye: in the PR, the three pictures over a light and a dark post beside the session's `01-draft.jpg`.
The owner checks that the band reads as torn tape and the snow is faint.

- Run `tape.py` as it stands into the art folder (`pip install numpy pillow` in a scratch venv, `python -I`): the band
  1024 by 56, the foot 1024 by 18, the grain 256 by 256, each drawn at half that size.
- The builder's test holds: every file in `licenses.json` and no other in the folder; each picture's size; every pixel
  of each is pure white or pure black (its strength is its alpha); the grain's alpha is at most 0.12 anywhere and its
  mean at most 0.02, so the words under it keep their contrast; the folder is at most 40 KB.
- `licenses.json` in the shape `instances/divided-world/ui/present-for-you/art/licenses.json` has.

## Task 3. The tape draws them

Model: sonnet

**Files:** `instances/divided-world/ui/time-machine/Effect.tsx` (`Taped`), `time-machine.css`,
`instances/divided-world/ui/cards/time-machine/ui.test.tsx` (the builder's: its two read-out cases become the new
words), `instances/divided-world/ui/time-machine/TimeMachine.board.stories.tsx` (new, under the next free `Boards/` number;
the card has no story and no browser test today: `Played`, `PlayedDark`, `Rewinding` (holds the rewind),
`LongFirstLine`, `Phone` (390 px), `Reduced`), `e2e/time-machine.spec.ts` (new: on `LongFirstLine` no word's box lies
under the read-out; on `Played` a link in the words under the tape takes a press).

Acceptance: by eye: the new stories. The owner checks
the band's drift and shiver, the bottom edge, the snow, the rewind with REW turning to PLAY and the date, the read-out
clear of the words, and `Reduced`.

- **The strip.** `.dw-tm` gains `padding-top: 26px`, so the words begin under the read-out's strip, and
  `padding-bottom: 6px` for the foot's noise. The layer is placed over the content area as today.
- **The read-out.** `osdOf(at, fresh && !reduced)` (the `fresh` state that draws the streaks today): nothing where it
  is null; else, at the layer's top right (6 px from the top, 8 px from the right), black boxes with white Silkscreen
  at 16 px: one box with the arrow (an inline SVG: two left triangles for `rew`, one right triangle for `play`) and
  the word, and for a date a second box 6 px to its right. `aria-hidden` as today; the visually hidden label is not
  changed. `time-machine.css` declares the face itself
  (`@font-face { font-family: 'DW Tape'; src: url(../fonts/Silkscreen-Regular.woff2) format('woff2'); font-display: block; }`),
  with `monospace` behind it, since only one theme loads Silkscreen.
- **The band.** `.dw-tm-track` becomes 28 px of `noise-band.webp` (512 by 28, repeated across), drifting top to bottom
  in 9 s as today, its `background-position-x` stepping (3 steps in 240 ms) for the shiver. Under reduced motion it is
  not rendered (today it is held still at a third).
- **The foot**: a 9 px strip of `noise-foot.webp` along the area's bottom, stepping sideways (4 steps in 200 ms).
- **The snow**: `grain.webp` tiled at 128 px over the area, its position stepping (4 steps in 500 ms).
- **The rewind**: the seven streaks keep their places, delays and durations (`STREAK_MS` is not changed) and become
  strips of `noise-band.webp`, 6 to 14 px tall.
- **Reduced motion** (`useMotionReduced`, and the stylesheet's own media query beside it as the cursor rules do
  elsewhere): no band, no rewind, the foot and the snow hold still.
- Nothing blends, every part takes no pointer, and no canvas is added.

## Review focus

- The strip makes a rewound post 26 px taller than the same post not rewound: the page's shift when a rewind lands or
  ends on a post already on screen.
- A post that wears Time Machine with another effect that fills the area (Console Slog's monitor, Feelin' Fab): the
  strip is inside this effect's host, so which effect is outermost decides where it sits.
- Three stepped background animations on every rewound post in view: that they cost no layout and stop off screen.
- The read-out's width on a phone or in an ORIGIN box: two boxes may be wider than a narrow area; they should wrap or
  the date should drop below, never overflow the clip.
- Silkscreen's `font-display: block`: the read-out must not flash in `monospace` and change width.
