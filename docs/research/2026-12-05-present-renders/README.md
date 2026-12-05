Record, written 2026-12-05.

# Present For You's box, pre-rendered in 3D: the design session's proofs

The owner modeled a gift box in Blender and asked whether it could replace Present For You's drawn box with
pre-rendered frames, as the sponge's sheet replaced the sponge's vector drawing
(`docs/research/2026-11-30-sponge-renders/README.md`). These are the proofs made while designing it. Nothing here is
shipped. The design is `docs/plans/2026-12-05-present-renders-design.md` and the plan
`docs/plans/2026-12-05-present-renders-plan.md`.

## What is here

| File | What it is |
| --- | --- |
| `present.blend` | The owner's model, as supplied. It contains a box body (`Cube`), a lid (`Cube.004`), two ribbon bands (`Cube.002`, `Cube.003`) that run through lid and body as one piece each, and the bow (`Circle`, `Circle.002`, `Plane`, `Plane.001`). Two hidden helpers (`Cube.001`, `Circle.001`) are left as made. `Material` is the paper (blue) and `Material.001` the ribbon (red). It uses Eevee, the AgX view, one point light (1000 W) and a perspective camera. |
| `01-study-colorways-angles.png` | Six paper and ribbon pairs at three yaws (-20, 0, +20 degrees), with today's drawn box for comparison. The owner chose one angle (the model's own camera direction) so the unwrap's frames are not multiplied. |
| `02-unwrap-strip.png` | Eight frames: rest, squash, hop, settle, then the lid flying off with the bow. The ribbon is cut at the lid's seam (z = 0.35) by `bisect_plane`, so the top half leaves with the lid and the side strips stay on the body. It reads as a ribbon that was cut, and nothing has to swap from one frame to the next. |
| `03-tinted-layers.png` | The separate-color proof. Each pair is a direct render (left) beside the same colors tinted from white layers (right), then three pairs tinted only. The closed box differs from the direct render by 5/255 on average and the open one by 8/255, most of it edges, denoise noise and the inside's color bleed. |
| `04-wrap-form-mock.png` | The wrap form's Wrapping row with its preview, and the ten proposed papers on a light and a dark board. |
| `prototype/render_layers.py` | Renders frames 0 and 4 as the direct reference and as the three layers. |
| `prototype/composite.py` | Combines the layers and prints the difference from the reference. |

## What the proofs settled

- **The model renders headless in the cloud.** `pip install bpy` gives Blender 5.3 as a Python module. Run every
  script with `python -I` so a scratch file named like a standard module (`inspect.py`) is not imported in its place.
- **The view transform is Standard, as the sponge's.** AgX, the model's own, is not linear, so layers each passed
  through it do not add back up. The first tint proof used it and washed out every dark.
- **Three layers, tinted in linear light.**
  - **Paper:** the whole box, both materials white, specular 0, exposure -1 so no lit face clips (the factor of 2 is
    multiplied back).
  - **Ribbon:** the ribbon alone, the paper objects set to holdout, both materials white, specular 0, exposure -1.
  - **Shine:** both materials black, specular 0.5, exposure 0. This is the light the surfaces reflect, added untinted.

  The result is `out = paper_color x 2 x paper + (ribbon over it, alike) + shine`, in linear light and with
  premultiplied alpha.
- **The paper layer is the whole box, not the box with the ribbon cut out.** A cut-out leaves both layers partly
  transparent along the ribbon's edges, and the background shows through as a light fringe. That was the second
  defect the owner saw.
- **The inside of an opened box cannot be tinted truly.** Light that bounces around inside a green box is darkened by
  green at each bounce, which a white layer does not reproduce. The design gives the inside a cardboard material of its
  own, never tinted.
- **CSS cannot do this.** A CSS blend works in screen color, and `tools/check-effect-blend.mjs` forbids every blend in
  the interface. The page combines the layers in a canvas.
- **A Python script's empties must be followed by `view_layer.update()`** before children are parented to them with
  `matrix_world`, or the children are placed against an identity matrix. The first unwrap strip had a gap at the seam
  for that reason, and it was the script's fault, not the model's.

## The pipeline

Added by the art task (2026-12-05). `present.py` renders the shipped art from `present.blend`; the art is in
`instances/divided-world/ui/present-for-you/art/`, and the model is copied to `instances/divided-world/ui/present-for-you/model.blend`.

Run it (`pip install bpy pillow` in a venv, Blender 5.3; every script with `-I`):

    python -I present.py -- present.blend <out-dir> --samples 64 --size 192

Options: `--only rest|shake|open|lid` (one sheet; the manifest keeps the rest), `--check`, `--exposure N` (for `--check` only).
It takes about 2 minutes on 4 CPU cores at 64 samples (`rest` 5 s, `shake` 24 s, `open` 23 s, `lid` 58 s, and the rest in
encoding and the preview), and a minute at 16 samples, which is enough while developing. It writes the sheets, `manifest.json` and a
`preview.png` (each sheet's frames in three color pairs on a light and a dark board; never committed).

What it makes: a 192 x 240 px frame (the camera is the model's own direction, orthographic, fitted to the box with its squash
and wobble, at 4 px of margin), and these sheets, each a horizontal strip, each in separate `<sheet>-<layer>.webp` files by layer:

| Sheet | Frames | Layers |
| --- | --- | --- |
| `rest` | 1, the box closed | paper, ribbon, shine |
| `shake` | a loop of 6: two squash and stretch beats and one sideways wobble of 4 degrees about the bottom's middle; the lid stays seated | paper, ribbon, shine |
| `open` | 5: the lid gone, the body squashed to 0.86 by the pop, then 1.07, 0.96, 1.02 and rest | paper, ribbon, shine, inside |
| `lid` | a loop of 12, the lid alone (frame 218 x 218 at the same pixels per unit), 360 degrees about an axis 30 degrees above its horizontal | paper, ribbon, shine, inside |

`manifest.json` also gives `lidFrom` (the lid's middle in the rest frame's pixels), `mouth` (the open top's rim, as its middle and
size in the open frames' pixels) and `cardboard` (the inside's base color; the page does not read it).

### How the layers differ from the proofs

- **The inside is a fourth layer, not an exact color.** The plan's first idea, drawing the cardboard in the paper layer at one exact
  sRGB value for the page to recognize, was built first and was fragile: the antialiased pixels along every rim were a mix of
  cardboard and paper, not the exact value, so the page would tint them, a dotted colored fringe along the box's lip. It was also
  flat (no light on the walls). `inside` is the cardboard (`#b88a5a`, roughness 0.8) wherever a back face shows, with its
  coverage in its alpha, lit and in exposure -1 like the paper (the page multiplies it by the same 2, and never tints it). The
  camera sees front faces as a holdout in this pass, and the ribbon as one, so the ribbon occludes it; light bouncing around
  the box still meets cardboard, so the walls are shaded as in a direct render. The paper layer draws those back faces as paper,
  so the box is whole under it, as before. The page's arithmetic: `paper tint x paper`, `inside` over it (premultiplied, its
  alpha the coverage), the ribbon over that, plus shine.
- **Storage.** Lossless 8-bit layers of these 24 frames came to about 1 MB against the plan's 400 KB. Every layer is lossy WebP with a
  lossless alpha (quality 96 paper, 92 ribbon, 90 shine, 92 inside), 311 KB in all. The layers are neutral gray except
  `inside`, so there is little chroma to smear, and every edge is in the alpha. `--check` composites the decoded files.

### The self-check

`present.py -- <model> <out> --check` renders `rest` and `open` frame 0 directly in Forest (`#1f8a3c`) paper and Gold
(`#ffd23f`) ribbon, composites the same frames' layers (through the WebP encode and decode) with the arithmetic above, and prints the
mean and 99th-percentile difference over opaque pixels. It exits 1 above a mean of 6/255. `--exposure 1` composites with the wrong
factor, the check's red run.

Green (exposure 2, 64 samples):

    rest frame 0: mean 4.88/255, p99 41.3, over 26639 opaque pixels (composited with exposure 2)
    open frame 0: mean 1.58/255, p99 11.8, over 17534 opaque pixels (composited with exposure 2)
    CHECK OK: both means at or below 6/255        (exit 0)

Red (`--exposure 1`):

    rest frame 0: mean 17.92/255, p99 53.9, over 26639 opaque pixels (composited with exposure 1)
    open frame 0: mean 19.13/255, p99 43.2, over 17534 opaque pixels (composited with exposure 1)
    CHECK FAILED: a mean above 6/255              (exit 1)

The rest frame's mean is mostly the ribbon's specular edges and the denoiser's noise between two separate renders, which the p99
shows. `instances/divided-world/ui/present-for-you/art.test.ts` holds the sheets' shapes (frames times frame width, alpha, still,
400 KB) and drives itself red with a manifest that claims 7 shake frames; its red run on the real manifest edited to 7 shake
frames failed on `shake-paper.webp: is 1152 px wide, not 7 frames of 192 (1344)` and the two other shake layers, and it is green on
the manifest as committed.
