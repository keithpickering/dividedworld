Record, written 2026-12-13.

# Tune It Out, rendered: a first draft of the set's panel

The owner, opening it: "Trying to think about post effects that are still lacking in skeuomorphism. Tune it Out has
brown-ish knobs but they are pretty webby other than that. Maybe with blender we can prerender some knobs and a
background for the knobs, almost more like an old VST guitar pedal or something. Thoughts? You can install and do a
first draft if you'd like."

These are the proofs of the design session that followed: renders and a mock. Nothing in the product is changed. The
design is `docs/plans/2026-12-13-tune-it-out-renders-design.md` and the plan
`docs/plans/2026-12-13-tune-it-out-renders-plan.md`. It follows the pipeline of
the present's and the Kick Me sign's renders (`docs/research/2026-12-06-kick-me-renders/README.md`): everything was made
in the cloud, in a scratch venv with `pip install bpy==5.3.0 pillow fonttools brotli` (Blender 5.3 as a Python module,
CPU only), and every script runs with `python -I`.

## Files

- `tune-set.py`: builds the panel's pieces from nothing and renders them as PNG layers. One unit is one CSS pixel, the
  camera is orthographic and looks straight at the panel, and the light comes from the upper left. All of it at 160
  samples and 2 px a unit takes about a minute and a half on 4 cores.
  `python -I tune-set.py -- <layers> --samples 160 --font <BarlowCondensed-SemiBold as a ttf>`
- `pack.py`: packs the layers into the WebP files under `mock/art/` (137 KB in all).
- `mock/index.html`: the set's box, screen and panel laid out as `instances/divided-world/ui/tune-it-out/tune-it-out.css`
  lays them, with the panel as it is today and as the draft, beside the screen and under it (a phone). The dials turn as
  `Dial.tsx` turns them: drag, wheel, arrows, Page Up and Down, Home and End. Serve the folder
  (`python3 -m http.server`) and open it; the lamp lights when both dials are near the middle.
- `01-mock.png`: the mock, whole. `02-lit-and-focused.png`: the draft with the lamp lit and a dial focused.
- `03-whole-set.png`: the second draft, made after the owner asked for the whole set, a grille and the coin as a
  badge: the screen's bezel (cut in nine) and a shine on its glass (two CSS gradients, which the build renders), and
  under the plate a grille (cut in three, its rows repeating) with the instance's coin in gold and bronze on its cap.
  The mock is this draft. The owner chose the bezel as drafted, a set at least 19rem tall so the grille always has
  room, and on a phone the coin on the plate with no grille.

## What is in the draft

- **The cabinet's side is walnut veneer** (`wood-v.webp`, and `wood-h.webp` on its side for a phone). Its noise is
  sampled round a circle, so the picture repeats along the panel's length and a post of any height is covered.
- **A brushed, champagne-gold plate** of one fixed size, middled on the veneer, over its own shadow: 104 by 212 beside
  the screen (`plate-v.webp`), 264 by 100 under it (`plate-h.webp`; the draft's was 304 by 98, narrowed in the build). The lettering (Barlow Condensed SemiBold, from
  `instances/divided-world/ui/fonts/`, under the SIL Open Font License), a ring of ticks round each dial, four screws and
  the unlit lamp are in the picture.
- **A knob is two pictures.** A turned picture turns its light with it, which is what makes a knob look pasted on. So:
  - `knob.webp` is a strip of 15 frames of the knob's body (fluted Bakelite, a skirt, a spun brass cap) across one
    flute, 30 degrees, with its shadow on the plate. The page shows the frame for the dial's angle, so the highlights
    stay where the light is while the flutes go by. This is how a plug-in's knob is drawn, cut down from a full turn to
    one flute.
  - `pointer.webp` is the pointer's paint alone (a black line on the cap, a cream tooth on the skirt), rendered with
    the body held out. Paint is flat, so the page turns it with the slider's own element, as it turns the knob today.
- **The lamp** is a faceted red jewel in a chromed bezel. `lamp-{v,h}.webp` is the same spot rendered lit, with the red
  it throws on the plate, feathered at its edge; the page fades it in over the unlit lamp.

## What the first draft showed, and left open

Each of these is settled in the design.

- **The slider is untouched.** It is still one focusable element that turns, 48 px on both layouts (today 44 beside the
  screen and 48 under it), so every way of turning it costs what it does now.
- **The focus ring lands on the ticks.** At its 3 px offset the ring covers the tick ring. It reads, but the build
  should choose: a wider offset, or ticks further out.
- **The names are in the picture, so they are no longer text.** The slider's `aria-label` carries each name as it does
  today. Under forced colors the plate's picture is not a thing to rely on, so the live names would come back there, as
  the knob, its notch and the lamp are redrawn there now. The names in the picture are small (7.6 px capitals); a
  design should decide whether that is large enough or whether the plate grows.
- **The ticks promise nothing.** A dial is a turn and a half over its range, so a scale with ends would lie about where
  the ends are. The ring is a full circle of even ticks.
- **The plate is one size.** On a post taller than the smallest set the veneer shows above and below it, which is bare.
  A speaker grille, a maker's badge or a second plate could fill it; so could a plate that stretches by nine slices.
- **Only the panel is drawn.** The screen is as it is: a flat black box with a CSS vignette. A rendered bezel and a
  glass highlight are the other half of the set, and need a design of their own, since the screen grows to the whole
  row at the reveal and a bezel must leave with the panel.
- **2 px a unit.** A phone at 3 px a CSS pixel upscales it. The build would render at 3.

## The build (Task 1): `tune-set.py` and `pack.py`

Written later the same day, in the same scratch venv (`pip install bpy==5.3.0 pillow fonttools brotli`; `numpy` comes with `bpy`), every script run with
`python -I`. Their output is `instances/divided-world/ui/tune-it-out/art/`, 347 KB in all (the folder is held to 400 KB by `art.test.ts` beside it).

```
python -I -c "from fontTools.ttLib import TTFont; f = TTFont('instances/divided-world/ui/fonts/BarlowCondensed-SemiBold.woff2'); f.flavor = None; f.save('<scratch>/barlow.ttf')"
python -I tune-set.py -- <layers> --font <scratch>/barlow.ttf          # 160 samples and 3 px a unit by default; a few minutes on 4 cores
python -I pack.py <layers> instances/divided-world/ui/tune-it-out/art
```

Neither the venv nor the TTF is committed. `tune-set.py` takes `--only plate-v,plate-h,knob,wood,bezel,grille,glass` to redo a piece; `pack.py` wants every
layer and `manifest.json` in the layers folder, so redo a piece into the same folder and pack again. Pass the same `--px` (and `--samples`) on a partial run as on the full one: `pack.py` checks every layer's size against its frame
times the manifest's `px` and stops at a layer of another size. A rerun gives the same pictures, not the same bytes (the renderer's sampling and the
encoder's choices are not held still), so a repacked folder shows as changed in git whatever changed in the look.

What changed from the drafts:

- **3 px a unit and 160 samples**, where the drafts were 2 px and 96. The pixel filter is 1.0 wide (Blender's default is 1.5), which keeps the lettering's
  edges crisp at 10 px.
- **The plates are the plan's.** `plate-v` is a 112 by 232 frame holding a 104 by 224 plate: knobs at (0, 66) and (0, -54), names at (0, 22) and
  (0, -98), the lamp at (0, 6) and its name at (0, -9), screws at (+-45, +-105). `plate-h` is 280 by 108 holding 264 by 100 (it was 320 by 108, wider than the
  narrowest panel, 285 px at a 320 px viewport, so its edges were cut: issue #1701): knobs at (-84, 8) and
  (84, 8), names at (+-84, -38), the lamp at (0, 30), its name at (0, 15), screws at (+-125, +-43), and **the coin** (radius 9) at (0, -14). Positions are
  in units from the plate's middle, y up.
- **The names are 10 units** (the drafts' 7.6 and 6.4): Barlow Condensed SemiBold capitals, tracked as before.
- **The grille is 112 by 76**: a cap of 26 with the coin (radius 8, centered on the cap's face), 5 rows of 8, a foot of 10. The page cuts it in three
  (`border-image` slice 78 0 30 0 at 3 px a unit) and repeats the rows.
- **The coin is one function** (`coin()` in `tune-set.py`), used on the grille's cap and on the phone's plate. It is the card back's coin
  (`instances/divided-world/ui/card-back/coin.py`) struck in metal: a dark bronze rim where the card's is near black, the board half above in saturated gold
  where the card's is white, the glass half below in deep bronze where the card's is violet, a pale gold seam where the card's is cyan, and a dot in each
  (dark on the gold, pale on the bronze). The draft's gold rim merged with the gold half; the dark rim and a gold that is darker than the plate's champagne
  keep the two metals apart at 16 units across (48 px at 3 px a unit).
- **`glass.webp` is new.** `tune-set.py` renders a black, glossy sheet 160 by 120 units, domed 30 units over a seventh wider than the view (so the dome's
  rim is never in the picture), under the same room: the broad soft box shows in it up and to the left, the thin one, dimmed, down and to the right. The sun
  is put out and the room's ambient floor taken to zero, so the picture holds the windows alone. `pack.py` softens that render, takes its linear
  luminance, subtracts its floor and writes white with that luminance as alpha, scaled so the brightest point is alpha 0.2 (51 of 255), as a lossless WebP.
  The mock's two CSS gradients were the look to match.
- **`manifest.json`** is written by `tune-set.py` from the same table the renders are laid out from (`LAYOUT`, `GRILLE`, `BEZEL` and the knob's constants),
  where the draft wrote `layout.json`: `px`, `knob { flutes, frames, box }`, `lamp { box }`, `plates { v, h }` (each `frame`, `knobs`, `lamp`),
  `grille { frame, cap, row, foot }`, `bezel { box, border, radius }`. `pack.py` copies it into `art/`.
- **`licenses.json`** is written by `pack.py`: every picture, Divided World, CC0 1.0, the source `tune-set.py`, and a note that the lettering is Barlow
  Condensed (SIL OFL 1.1) and the font is not shipped.
- **WebP quality** is chosen to fit the budget with room to spare: 90 for the knob's strip, 92 for the plates, bezel and grille, 90 for the lamps, 82 for the
  veneer, lossless for the glass, 92 for the pointer. Alpha is lossless throughout.

The look was checked on a contact sheet (not committed): each picture on a mid gray, and `mock/index.html`, pointed at the final art, at 19rem and 30rem
beside the screen and at 360px wide, with a dial focused and the lamp lit. The mock itself is a proof of the drafts and is left as it was.

## The build's pictures, for the owner's eye

Taken in the build (PR #1696) for the plan's two by-eye checks, with Playwright at twice the pixels.

- `04-build-contact.jpg` (Task 1): each picture of `instances/divided-world/ui/tune-it-out/art/` on a mid gray, then the
  mock rebuilt on the final art: the set at 19rem, on a 30rem post and on a phone, a dial focused and the lamp lit.
- `05-build-desktop.jpg` (Task 4): a thread's set at 1440px wide at rest, a dial focused, the lamp lit and mid reveal,
  then the `TuneItOut` board story at rest and focused.
- `06-build-phone.jpg` (Task 4): the same four states at 360px wide, then the story at 360px and a thread and the story at
  320px, where the phone's plate (280 units wide since issue #1701; it was 320, wider than the panel, and its edges were cut) is whole.
- `07-build-forced-colors.jpg` (Task 4): forced colors emulated, a thread and the story, at 1440px and 360px.
