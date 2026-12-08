# ONTOPIC 5.0 and QC-1000: the staff cores' pictures

Record, written 2026-12-04, for the pictures in `instances/divided-world/ui/avatars/` (`ontopic-*.webp`,
`quality-control-*.webp`).

- The model is the owner's own core (Blender 4.5): two metal shells, an eye socket facing -Y, and a flat LCD disc in
  it. It is not committed, since the repository keeps no Blender files; the owner holds it.
- `render_core.py`: the script that rendered both cores from that model, with Blender's Python module (`bpy` 5.3) in
  Cycles, given the model's path, the persona, an output folder, the samples, the scale and which shots:
  `python -I render_core.py -- <model> <ontopic|quality-control> <outdir> 192 100 both`. It textures the shells
  (brushing, grime, fine scratches), draws the LCD as a pixel grid with scanlines behind glass, and draws each
  persona's iris on it in the color of its rim light.

The two differ the way the owner asked: a different camera, a different colored light, and a different iris.
ONTOPIC 5.0, the five-star reviewer, is star-gold, warmer than FanGaME's yellow, with a solid disc, seen from a
little below. QC-1000, the submissions desk, is cyan-green, with a thin ring around a black center, seen from a
little above and to the side. The renders (1024 square, 768 by 1152 portrait) were scaled to 512 by 512 and 512 by 768
and saved as WebP at quality 86, from 9 to 13 KB each.
