Record, written 2026-12-06.

# Kick Me, rendered: the design session's proofs

The design is `docs/plans/2026-12-06-kick-me-renders-design.md` and the plan `docs/plans/2026-12-06-kick-me-renders-plan.md`.
Everything here was made in the cloud, in a scratch venv with `pip install bpy pillow` (Blender 5.3 as a Python module),
and every script runs with `python -I`.

## Files

- `01-fonts.png`: six free handwriting fonts lettering KICK ME on a flat mock. The owner chose E, Gloria Hallelujah
  ("I like E").
- `fonts/GloriaHallelujah.ttf` and `fonts/OFL.txt`: the chosen font, by Kimberly Geswein, under the SIL Open Font
  License 1.1, from the Google Fonts repository (`ofl/gloriahallelujah`). It is used only to paint the sign's flat
  sheet when the art is made. No page loads it, and text rendered into an image is not the Font Software under the
  license.
- `sign.py`: the prototype render script. It builds the sign procedurally (no `.blend`): a 2 x 0.9 unit sheet, 0.022
  thick, under a solidify modifier, with a crumple field per stage (a bow, fine wrinkles, creases, dents and from
  stage 2 a dog-eared corner), two tape strips across the side edges, and a shadow catcher for the post. Each stage
  renders four layers: `shade` (white matte board, lit, exposure -1), `uv` (where each pixel lies on the flat sheet,
  Raw, one sample with a 0.01 px filter), `tape` (the sign held out) and `shadow` (the shadow catcher alone).
  `python -I sign.py -- <out> --samples 32` takes about a minute on 4 cores.
- `paint.py`: the page's side, in numpy. It paints the flat sheet (kraft color, mottling, flute lines, specks, the
  lettering written three times a hair apart), stamps a boot print per kick (a tread mask times an uneven pressure,
  a dragged copy, a pale scrape, grit) and a dirt splotch per boo, then wraps the sheet over a render: the uv layer
  says where to sample, the shade layer multiplies in linear light, the shadow goes under and the tape over.
- `02-proof-stages.png`: two signs, seeds 1 and 4, on a light and a dark board, at stages 0 to 3. The owner judged
  the wear "About right" and approved the method.

## What the proofs settled

- **The deferred texture works.** A print painted on the flat sheet lands on the crumpled sign bent over its folds
  and lit by Blender's light, at any spot and angle, so the randomness costs no renders.
- **A sign that sinks behind the post goes black.** The first run's dents pushed parts of the sheet below the post's
  plane, into the shadow catcher's shade. Each stage is lifted so its lowest point rests on the post (`lift`).
- **The uv layer needs no antialiasing, the shade layer does.** One uv sample per pixel; pixels on the sign's rim
  that the shade covers and the uv sample missed take a neighbor's uv (three passes of a 4-neighbor fill).
- **A hanging sign turns about its right strip by a positive angle about z** (the left end drops). 13 degrees at
  stage 3 drops the left end by about the sign's own height, which the layout must leave room for.
- **Placeholders.** The tape is a flat translucent rectangle and the treads are two drawn patterns (chevrons and
  blocks). The build replaces both: tape with torn ends and a gloss, and soles drawn to read as boots.
