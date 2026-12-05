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
