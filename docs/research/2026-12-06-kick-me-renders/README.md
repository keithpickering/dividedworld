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

## The build (Task 3): `kick-me.py`

Written later the same day, in the same scratch venv. `python -I kick-me.py -- <out-dir> [--samples 64] [--only rest|kick1|kick2|kick3] [--check] [--exposure 2]`
grows from `sign.py` and paints the flat sheet and the sprites with Pillow, so it needs nothing from `paint.py` (which stays as the
prototype of the page's painter). Its output is `instances/divided-world/ui/kick-me/art/`. A full run at 64 samples takes about 8 minutes on 4 cores.

- **Frames.** 432 x 304 px at 160 px per unit (the sign is 320 px wide, twice the 160 css px the page draws at most), the same for every sheet.
  The border line is row 112. The frame holds the tape past the sign's sides, the hanging stage and the shadow, which the low sun throws up and to
  the right. `rest` has 4 frames (stages 0 to 3); `kick1` and `kick2` 8 frames at 24 fps, `kick3` 14. In a kick the crumple field is mixed from stage
  k-1 to k (frames 1.5 to 5), and a press at the middle peaks at frame 2 (the impact, `impact` in the manifest) and springs back past rest. Kick 3
  tears the left strip at frame 3 and swings the sign on its right strip: 1.5, 3, 8, 14.5, 17, 15, 12, 10.8, 11.2, 12.2, 12.8, 13 degrees. Its last
  frame is stage 3 at rest, as each kick's last frame is its stage.
- **Layers** (every sheet is a horizontal strip, files `{sheet}-{shade,uv,tape,shadow}.webp`):
  - `shade`: white board, lit, exposure -1, lossy WebP (quality 72) with lossless alpha. The tape is hidden from this pass, so its tint and shadow
    are counted once, in the tape layer.
  - `uv`: lossless, opaque. R = u >> 4, G = v >> 4, B = (u & 15) * 16 + (v & 15), each 12 bits, u = n / 4095 of the sheet's last texel, v up.
    (0, 0, 0) is no sign; u and v are held at 1 or more, so a covered pixel is never (0, 0, 0). The rim fill (3 passes of a 4-neighbor fill, for pixels
    the shade covers and the one-sample uv missed) is done at packing.
  - `tape`: the tape alone, the sign held out, lossy with lossless alpha. Each strip is a mesh textured with a painted RGBA (ragged torn ends,
    a bright rim, long fibers, creases, a gloss streak); its outer end curls up by an angle that grows with the stage (0.10 + 0.22 stage rad on the
    right, 0.14 + 0.26 stage on the left). At stage 3 the left strip is two pieces with matching torn edges: the outer piece stays on the post, curled at its
    torn end, and the inner piece goes with the sign and flaps free.
  - `shadow`: black; the alpha is the catcher's times 0.55, baked in, and zeroed under the opaque sign. The page uses it as it is.
- **Page arithmetic** (what `--check` composites; Task 4's `wrapPixels`): each pixel samples the sheet at (u x (w - 1), (1 - v) x (h - 1)), bilinear,
  in linear light, times shade (linear) x 2, with the shadow under and the tape over, straight alpha in sRGB.
- **Sheet and sprites** (lossless): `sheet.webp` 800 x 360, kraft board and the lettering; `soles.webp` three 120 x 280 cells (a lugged work boot, a
  sneaker's wavy tread, a cleat's studs; the soles are 270 px long); `splotches.webp` six 96 x 96 cells; `grain.webp` 256 x 256, tiling, 32 gray levels.
  Soles and splotches are masks kept in the alpha channel (RGB white); the grain is gray. `manifest.json` says so.
- **Manifest** (`manifest.json`, field by field; pixels are frame pixels, origin top left):
  - `frame` `{w, h}`: one frame, 432 x 304, the same for every sheet. A sheet is `frames` x `frame.w` wide.
  - `ppu`: 160 pixels per world unit. `signWidth` 320 and `signHeight` 144 are the flat sign's size in pixels.
  - `border`: the row of the border line (112). The flat sign's middle is on it. `center`: the column of the sign's middle (216).
  - `stages[k].box` `{x, y, w, h}`: the bounding box of the shade layer's coverage (alpha above zero) in `rest` frame k, so the sign without its
    tape or shadow, as rotated and crumpled at that stage.
  - `sheets.{rest,kick1,kick2,kick3}`: `frames`, `layers` (shade, uv, tape, shadow); the kicks also `fps` (24) and `impact`, the 0-based frame index
    of the hit (2), at which the page shows the new print.
  - `below` and `above`: how far the lowest and highest sign or tape pixel of any frame of any sheet reaches below and above row `border`, as a
    share of `signWidth` (0.45 and 0.231). The content area's top padding grows by `below`.
  - `exposure`: 2, the factor the page multiplies the shade by. `uv`, `shadow`: how they are packed and used (as above).
  - `sheet` `{file, w, h}`: the flat sheet, 800 x 360.
  - `sprites.soles` and `sprites.splotches` `{file, cell {w, h}, count, mask}`: strips of `count` cells of that size, 3 of 120 x 280 and 6 of 96 x 96;
    `mask: "alpha"` means the mask is the alpha channel (RGB white). `soles` also has `length` (270, the sole's length in the cell) and `names`.
    `sprites.grain` `{file, w, h, mask: "gray", tiles}`: a 256 x 256 gray image that tiles.
  - `reach`: each sheet's top and bottom pixel rows, kept so `--only` can recompute `below` and `above`.

### The self-check

`--check` renders rest stage 1 twice: as the four layers, packed, encoded and decoded as the page gets them, and directly, with the board textured by
`sheet.webp` (a linear float image on UV, remapped to the page's texel mapping), the tape on it, and the post's shadow beneath at 0.55. It prints the
mean difference over the opaque sign pixels and exits 1 above 6/255.

| Run | Mean | p99 | Exit |
|---|---|---|---|
| `--check` | 2.19/255 | 17.1 | 0 |
| `--check --exposure 1` (the red run: the wrong factor) | 34.75/255 | 53.6 | 1 |

### Size

The art folder is 882,266 bytes, over the plan's 600 KB; `art.test.ts` holds it to 921,600 bytes (900 KiB), as the owner approved. The `uv` layer is lossless and 12 bits, and a rotated sign's coordinates are close to noise in their low bits
(about 3 bits per covered pixel): `rest` 60 KB, `kick1` 49, `kick2` 94, `kick3` 264 for uv (467 KB); shade, tape and shadow add about 330 KB, and the static files
130 KB (KB here is 1,000 bytes, the layer figures are approximate). `art.test.ts` holds 900 KB. Ways to get under 600 KB, none taken: draw the sign at 240 px wide (1.5x, about 45% less), quantize u and v to 11
bits (about 20% less uv), or fewer frames.

### Repeatability

The script sets Cycles' seed to 0 and turns the animated seed off. Re-running `--only rest --samples 64` into a scratch folder (with the committed
`manifest.json` copied in) on the same machine and bpy 5.3 gave `rest-{shade,uv,tape,shadow}.webp`, `sheet.webp`, `soles.webp`, `splotches.webp` and
`grain.webp` byte-identical to the committed files. Another CPU or bpy build may differ in the denoised layers.
