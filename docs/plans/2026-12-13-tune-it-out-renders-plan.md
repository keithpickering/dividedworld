Record, written 2026-12-13.

# Tune It Out, rendered: plan

Carries out `docs/plans/2026-12-13-tune-it-out-renders-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-13-tune-it-out-renders-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-13-tune-it-out-renders-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Every task is Divided World's content, under `instances/divided-world/ui/tune-it-out/`. The engine is
not touched.

**The look.** The board (`docs/plans/2026-10-29-two-worlds-design.md`): the set is one of the game's own pieces, in its
own look and not the theme's. The reference is the session's mock,
`docs/research/2026-12-13-tune-it-out-renders/mock/index.html`, and its picture, `03-whole-set.png`. Where this plan's
numbers differ from the mock's (the names' size, the plates' sizes, the focus ring, the phone's coin, 3 px a unit),
the plan stands.

**The art is made in a scratch venv**, as the proofs were: `pip install bpy==5.3.0 pillow fonttools brotli` (Blender
5.3 as a Python module, CPU only), every script run with `python -I`. The lettering's font is
`instances/divided-world/ui/fonts/BarlowCondensed-SemiBold.woff2`, turned into a TTF in the scratch folder with
fontTools; neither the TTF nor the venv is committed.

## Task 1. The art

Model: sonnet

**Files:** `docs/research/2026-12-13-tune-it-out-renders/tune-set.py` and `pack.py` (grown from the drafts; the
folder's `README.md` gains a section, "The build", saying what changed and how to run them, as
`docs/research/2026-12-06-kick-me-renders/README.md` has one); `instances/divided-world/ui/tune-it-out/art/` (new:
the pictures, `manifest.json`, `licenses.json`); `instances/divided-world/ui/tune-it-out/art.test.ts` (new).

Acceptance: by eye: a contact sheet in the PR (each picture on a mid gray, and the mock rebuilt on the final art at
19rem, on a 30rem post and on a phone, with a dial focused and the lamp lit). The owner checks that the knobs, plate,
grille, coin, bezel and shine read as one object under one light, that the names are sharp at 10px, and that the
coin reads as the card back's coin.

What the scripts make, all at 3 px a unit (`--px 3`), 160 samples or more:

| file | what | box, in units |
| --- | --- | --- |
| `wood-v.webp`, `wood-h.webp` | the veneer, repeating along y; `-h` is `-v` on its side | 128 by 256 |
| `plate-v.webp` | the control plate beside the screen, lamp unlit, over its shadow | frame 112 by 232, plate 104 by 224 |
| `plate-h.webp` | the phone's plate, with the coin | frame 320 by 108, plate 304 by 100 |
| `lamp-v.webp`, `lamp-h.webp` | the lamp lit, feathered | 56 by 56, centered on the lamp |
| `knob.webp` | 15 frames of the knob's body across one of its 12 flutes, left to right, turning clockwise | 64 by 64 a frame |
| `pointer.webp` | the pointer's paint alone, toward 12 o'clock | 64 by 64 |
| `grille.webp` | the grille: a cap with the coin, 5 rows of slots, a foot | frame 112 by 76: cap 26, rows 8 each, foot 10 |
| `bezel.webp` | the screen's bezel, with its shadow on the glass | 120 by 120: border 14, inner radius 14 |
| `glass.webp` | the glass's shine, white in plain alpha | 160 by 120, stretched over any screen |

Where things stand, in units from each plate's middle, y up (the page reads them from the manifest):

- `plate-v`: knobs at (0, 66) and (0, -54); their names centered at (0, 22) and (0, -98); the lamp at (0, 6) and its
  name at (0, -9); screws at (±45, ±105).
- `plate-h`: knobs at (-96, 8) and (96, 8); their names at (-96, -38) and (96, -38); the lamp at (0, 30), its name at
  (0, 15); the coin, radius 9, at (0, -14); screws at (±145, ±43).
- Names: 10-unit Barlow Condensed SemiBold capitals, tracked as in the draft. Ticks: 36 round each knob from radius
  26.6 to 28.9, every third to 30.6. The knob is 46 across and 15 tall.
- The coin on the grille's cap has radius 8 and is centered on the cap.

What changes from the drafts:

- **`glass.webp` is new.** Render a slightly domed, black, glossy sheet the screen's shape under the same light, then
  in `pack.py` write white with the render's luminance as alpha, scaled so its brightest point is alpha 0.2. The mock's
  two CSS gradients are the look to match: a broad soft window up and to the left, a faint one down and to the right.
- **The coin's two metals must read apart at 16 units across**: if the gold half and the gold rim merge, darken the
  bronze or lighten the board half until the seam is plain.
- **`manifest.json`** holds `px`, `knob: { flutes, frames, box }`, `lamp: { box }`,
  `plates: { v, h }` (each `frame`, `knobs`, `lamp`, and for `h` nothing more the page needs),
  `grille: { frame, cap, row, foot }`, `bezel: { box, border, radius }`. It is written by `tune-set.py` from the one
  table the renders are laid out from, so the page and the pictures cannot disagree.
- **`licenses.json`** lists every picture, maker `Divided World`, terms CC0 1.0, `source`
  `docs/research/2026-12-13-tune-it-out-renders/tune-set.py`, and a note that the lettering is Barlow Condensed (SIL
  OFL 1.1) and the font is not shipped, in the shape of `instances/divided-world/ui/kick-me/art/licenses.json`.
- **The whole folder is at most 400 KB.**

Tests first (`art.test.ts`, node's runner): every file the stylesheet names under `art/` exists; the manifest's
`knob.flutes` and `knob.frames` are whole numbers above zero; the folder's pictures total at most 400 KB. Red run:
before the art is committed.

## Task 2. Which frame a dial shows

Model: inline

**Files:** `instances/divided-world/ui/tune-it-out/tuning.ts` (beside `knobDegrees`), `tuning.test.ts`.

Boundary: instances/divided-world/ui/tune-it-out/tuning.ts

Spec:

```ts
// instances/divided-world/ui/tune-it-out/tuning.ts
/**
 * Which picture of the knob's strip shows a knob turned `degrees` clockwise. The knob looks the same every 360 / flutes degrees, and the
 * strip holds `frames` pictures across one such span, the first at 0 degrees and each 360 / flutes / frames further round.
 */
export const knobFrame: (degrees: number, flutes: number, frames: number) => number;
```

With `per = 360 / flutes / frames`, the answer is `Math.round(degrees / per)` taken modulo `frames` into 0 to
`frames - 1`: a whole number, never negative and never `-0`, for any finite `degrees`, negative ones too. `flutes` and
`frames` are whole numbers above zero; anything else is not this function's to answer.

| degrees | flutes | frames | `knobFrame` |
| --- | --- | --- | --- |
| 0 | 12 | 15 | 0 |
| 0.9 | 12 | 15 | 0 |
| 1 | 12 | 15 | 1 |
| 2 | 12 | 15 | 1 |
| 3.1 | 12 | 15 | 2 |
| 28.9 | 12 | 15 | 14 |
| 29 | 12 | 15 | 0 |
| 30 | 12 | 15 | 0 |
| 194.4 | 12 | 15 | 7 |
| 540 | 12 | 15 | 0 |
| -2 | 12 | 15 | 14 |
| -30 | 12 | 15 | 0 |
| 10 | 18 | 12 | 6 |
| 20 | 18 | 12 | 0 |
| 123 | 1 | 1 | 0 |

Invariants: for `d` in 0, 0.4, 7.3, 13, 26.2 and `n` in -3, -1, 1, 2, 18, `knobFrame(d + 30 * n, 12, 15)` equals
`knobFrame(d, 12, 15)`; over `degrees` from 0 to 30 in steps of 0.25 the answer never falls except from 14 to 0, and
every frame from 0 to 14 is given.

`[holds]`: `knobDegrees(0.5, 1.5)` is 270 and `knobDegrees(1, 1.5)` is 540, as today.

Acceptance: `instances/divided-world/ui/tune-it-out/tuning.knob-frame.acceptance.test.ts`

## Task 3. A dial is a body and a slider

Model: sonnet

**Files:** `instances/divided-world/ui/tune-it-out/Dial.tsx`, `Dial.test.tsx` (new; the dial's tests are in
`Cover.test.tsx` today and stay there).

Boundary: instances/divided-world/ui/tune-it-out/Dial.tsx

Spec:

```ts
// instances/divided-world/ui/tune-it-out/Dial.tsx
export interface DialProps {
  // ...every prop it has today, unchanged...
  /** The knob's strip, where the set has one: how many flutes the knob has and how many pictures the strip holds across one. Without it the dial names no frame. */
  readonly strip?: { readonly flutes: number; readonly frames: number };
}
```

What `Dial` renders, in this order, inside its one root `div.dw-tune-dial`:

1. `span.dw-tune-body` with `aria-hidden="true"`: the knob's body, a picture. It has no role, no `tabindex` and no
   text.
2. The slider, the element it is today: `div.dw-tune-knob` with `role="slider"`, `tabindex="0"`, `aria-label` the
   label, `aria-describedby`, `aria-valuemin` 0, `aria-valuemax` 1000, `aria-valuenow` `Math.round(value * 1000)`,
   `aria-valuetext` the text, and the inline `transform: rotate(<knobDegrees(value, turns)>deg)` to one decimal
   place.
3. `span.dw-tune-name` with `aria-hidden="true"`, holding the label.

The root's inline style carries the custom property `--dw-knob-frame`, the string of
`knobFrame(knobDegrees(value, turns), strip.flutes, strip.frames)`, when `strip` is given. Without `strip` the root
has no `--dw-knob-frame`.

| value | turns | strip | `--dw-knob-frame` | slider's `transform` |
| --- | --- | --- | --- | --- |
| 0 | 1.5 | 12, 15 | `0` | `rotate(0.0deg)` |
| 0.008 | 1.5 | 12, 15 | `2` | `rotate(4.3deg)` |
| 0.36 | 1.5 | 12, 15 | `7` | `rotate(194.4deg)` |
| 1 | 1.5 | 12, 15 | `0` | `rotate(540.0deg)` |
| 0.36 | 1.5 | none | not set | `rotate(194.4deg)` |

`[holds]`, each as today: the slider's role, label and values at `value` 0.36; ArrowRight and ArrowUp call `onTurn`
with `step`, ArrowLeft and ArrowDown with `-step`, PageUp with `5 * step`, PageDown with `-5 * step`, Home with
`-value` and End with `1 - value`; while `locked` no key calls `onTurn`.

New, and failing before the build, since each also asks for the body: with `strip` given and the body the root's
first child, a key pressed with the focus on the slider still calls `onTurn` (the body takes nothing from the slider),
and a locked dial still takes none; the root holds exactly one `.dw-tune-body` and exactly one element with a
`tabindex`, the slider. The body is there without `strip` too.

Acceptance: `instances/divided-world/ui/tune-it-out/Dial.strip.acceptance.test.tsx`

## Task 4. The set, drawn with the art

Model: sonnet

**Files:** `instances/divided-world/ui/tune-it-out/tune-it-out.css` (all of it; its header comment is rewritten to say
what the set is now), `Cover.tsx` (`TvSet`'s markup, from `<div className="dw-tune-screen"` to the caption),
`Cover.test.tsx`, `style.test.ts`, `e2e/origin-effects.spec.ts` (case 26 and its comment, which still names 14rem)
and `e2e/season-two-cards.spec.ts` where a case measures the set.

Acceptance: by eye: the `TuneItOut` board story (`instances/divided-world/ui/OriginEffects.board.stories.tsx`) and a
thread's set, on a desktop page and at 360px wide, in the PR as pictures: at rest, a dial focused, the lamp lit, mid
reveal, and with forced colors emulated. The owner checks them against `03-whole-set.png` and section 6 of the design.

The markup `TvSet` gains, all `aria-hidden="true"` and taking no press (`pointer-events: none`):

- in `.dw-tune-screen`, after `.dw-tune-vignette`: `.dw-tune-glass`, then `.dw-tune-bezel`;
- in `.dw-tune-panel`: a `.dw-tune-plate` that holds the two dials and the lamp, and after it `.dw-tune-grille`.

`Dial` is given `strip={manifest.knob}` from `./art/manifest.json`. The lamp keeps `[data-dw-lamp]`, `data-on` and its
`Tuned` name as an element in the page. Each dial and the lamp are placed on the plate from the manifest's `plates`,
`v` beside the screen and `h` under it, as custom properties the stylesheet reads, so the 600px query swaps them
without a script reading the window.

The stylesheet:

- **The row** is at least `19rem` while the set is up; `22rem` at 600px and under, as now.
- **The panel**: `wood-v.webp` repeating down it (`wood-h.webp` along it on a phone) over today's `#23180d`, with a
  dark inner edge toward the screen. The plate is its frame's size, at the panel's top and centered across it (centered
  both ways on a phone). The grille starts 4px above the plate's frame's foot and runs to 2px above the panel's
  bottom, cut in three (`border-image`, the cap and foot their own size, the rows `round`); none on a phone.
- **A dial**: a 64px box at its place; `.dw-tune-body` fills it with `knob.webp`, its `background-position-x`
  `calc(var(--dw-knob-frame, 0) * -64px)`; the slider is 48px, in the box's middle, with no ground, border or shadow of
  its own; its `::after` is the box's size and draws `pointer.webp`, so it turns with the slider. `.dw-tune-name` is
  hidden as `.dw-tune-how` is, on the dials and the lamp alike.
- **The lamp**: `lamp-v.webp` (`lamp-h.webp` on a phone) in a 56px box centered on the plate's lamp, at opacity 0, and
  1 where `data-on='true'`, over 0.12 s; under reduced motion (`[data-dw-still='true']`) with no transition.
- **The focus ring**: on `.dw-tune-knob:focus-visible`, a 2px `#120b05` ring from 31 to 33px from the dial's middle
  (a pseudo-element or a second shadow, the builder's choice) and the 3px `#19e3ff` outline at `outline-offset: 9px`
  round it.
- **The screen**: `.dw-tune-bezel` fills it, `border-image: url(art/bezel.webp)` cut at the border plus the radius
  (28px, 84 of the picture's pixels) with nothing drawn in its middle; `.dw-tune-glass` fills it with `glass.webp` at
  `100% 100%`; the vignette's inset shadow is `0 0 50px 14px rgba(0, 0, 0, 0.6)` and its scan lines are as now.
  `.dw-tune-cap` stands 24px from the screen's bottom (it was 10) and `.dw-tune-sub` 14px higher than it does now.
- **The reveal**: where `data-phase='fade'`, the bezel and the glass go to opacity 0 over the 0.6 s the vignette
  takes. Under the crossfade (`data-dw-crossfade='true'`) they stay as they are, with the rest of the set.
- **Forced colors**: in the block there today, `.dw-tune-body`, `.dw-tune-plate`'s picture, `.dw-tune-grille`,
  `.dw-tune-bezel`, `.dw-tune-glass` and the lamp's and the pointer's pictures are dropped (`display: none` or
  `background-image: none`, as each needs), the panel's `background-image` is `none`, `.dw-tune-name` is shown again,
  and the knob, its notch, the lamp, the lit lamp, the panel and the focus ring are drawn as the block draws them
  today. The dials and the lamp stay where the plate puts them.
- **Nothing blends**: no `mix-blend-mode` (`tools/check-effect-blend.mjs`).

Tests first:

- `style.test.ts`: its one test keeps passing; add that the forced-colors block drops each picture named above and
  shows `.dw-tune-name`; that the row's `min-height` is `19rem` outside the 600px query and `22rem` inside it; that
  `.dw-tune-knob:focus-visible` sets `outline-offset: 9px`; that the stylesheet names every picture in the manifest's
  folder (the other half of Task 1's test).
- `Cover.test.tsx`: the bezel, the glass, the plate's grille are in the set, each `aria-hidden`; each dial's root
  carries `--dw-knob-frame` and a turn of the dial changes it; the lamp's `data-on` and the `Tuned` element are as
  they were; nothing new is in the tab order (two sliders and no more).
- `e2e/origin-effects.spec.ts`, case 26: the set fills the ORIGIN box's row at 19rem, border to border, as it did at
  14rem; with its poison (`season-two`) it still fails there. Add to the same case: no part of the plate or the grille
  stands past the panel, on the desktop page and at 360px wide.
- The axe pass that covers the story (`e2e/axe.spec.ts`) stays clean.

## Review focus

- The pictures are the stylesheet's, so a set far from the view fetches them when it is drawn, where its clip and its
  frames wait until it is near (`Cover.tsx`, `drawn`): check that this is one fetch a page and nothing per set.
- A set's row now shrinks from 19rem, not 14rem, when it opens: check that the page's scroll does not jump for a
  reader whose set opens above the fold, on a thread and in the ORIGIN box.
- The bezel stretches while the screen grows in the reveal: check the corners keep their size through it and that the
  picture is where the post is at the end, with no step.
- The focus ring's dark ring is what holds 3 to 1 on the plate: check it against the plate's lightest and darkest
  brushing, and on the phone's plate.
- At 320px wide the phone's plate is the panel's whole width: check that nothing of it is cut and that both sliders
  are whole and pressable.
- Forced colors and reduced motion are each a path a test cannot fully see in jsdom: check both in a browser.
