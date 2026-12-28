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

## coolguy2003 (added 2026-12-22)

The owner sent the core model again and asked for the fourth core "with some ridiculous attempt to seem human, like it's
just a core wearing a baseball cap and sunglasses" (#2253, #2267). On the first render the owner asked for a better
disguise, after "Bob the Ball": the cap facing forward and smaller, clear of the shell, and the sunglasses up at eye
height, with only a bit of the pupil showing and the LED's light spilling out from behind them.

He wears the owner's own Baseball Cap (`instances/divided-world/ui/gear/baseball-cap/model.blend`), its red turned to
the gear's blue, with a white front panel, and a pair of round sunglasses the script builds. The script measures the cap
against the shell and stops if the shell shows through. His iris is ONTOPIC's solid disc in hot pink, the one color no
other core has. The glow round the frames is a light behind the bridge and a faint one behind each lens.

The script takes the cap's path last: `python -I render_core.py -- <model> coolguy <outdir> 128 100 both <cap model>`.
The two pictures (`coolguy-*.webp`) were scaled and saved as the others were. ONTOPIC 5.0 was rendered small with the
script before and after these changes, and the two pictures are identical.
