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
  the screen (`plate-v.webp`), 304 by 98 under it (`plate-h.webp`). The lettering (Barlow Condensed SemiBold, from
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
