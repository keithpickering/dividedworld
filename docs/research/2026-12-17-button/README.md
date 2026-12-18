# The "I Really Wish I Weren't Here Right Now!" Button: its model

Record, written 2026-12-17, for `instances/divided-world/ui/gear/button/`, which replaced the drawn placeholder with a
render.

- The owner supplied the font, Some Time Later by Fredrick R Brennan (SIL Open Font License 1.1), and a reference
  picture of the button: lavender-pink, with purple lettering reading "I REALLY WISH I WEREN'T HERE RIGHT NOW!". The
  font is not committed. Only the face it was used to draw is, packed into the model.
- `face.py` draws that face as a 2048-pixel PNG with Pillow: five centered lines, with "HERE" the largest, and purple
  ink with a darker purple edge. At the owner's request, its letters are spaced 0.09 of their size apart, and its lines
  are spaced evenly: each line is measured by its own ink, so a big line like "HERE" gets the same gap above and below
  it as every other line. The face is brighter and more saturated than the reference because the rig's AgX view mutes
  color.
  `python3 face.py <Some Time Later.otf> face.png`
- `model.py` builds `model.blend` in Blender 4.5: a pin-back button of radius 1 facing +X, with a flat back, a rolled
  edge and a shallow dome. The face is mapped straight onto it from the front, with its printable circle meeting the
  rolled edge, so the paper wraps round the rim the way a real button's does. The face is a print under a full, hard
  clear coat, like a pin's film. The button leans back 15 degrees, the way a pin leans on a chest, because the rig's one
  light is high and an upright face caught little of it. The tilt also sets where the light's glint lands: at 19 and
  23 degrees it sat on or beside the "I" and washed it out, and at 15 it lands on the rim. Its `pivot` is the button's center.
  `blender -b -P model.py -- face.png model.blend`
- The rig rendered `front`, `three-quarter-right` and `three-quarter-left`, with `front` as the default. In profile a
  button is a line, so it ships no side views.
- Even then, the clear coat looked dull, because the rig's flat gray world gave it nothing to mirror. At the owner's
  request, the rig gained a studio for glossy items to reflect (`"reflections"` in an item's `rig.json`; see the gear
  README), and the button uses it at strength 1. The first placement of the softboxes swept bands of light across the
  lettering in every view. They were moved further round, until each view's flat face mirrors none of them and the
  highlights fall on the rolled rim.
