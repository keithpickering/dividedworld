# The "I Really Wish I Weren't Here" Button: its model

Record, written 2026-12-17, for `instances/divided-world/ui/gear/button/`, which replaced the drawn placeholder with a
render.

- The owner supplied the font, Some Time Later by Fredrick R Brennan (SIL Open Font License 1.1), and a reference
  picture of the button: lavender-pink, with purple lettering reading "I REALLY WISH I WEREN'T HERE RIGHT NOW!". The
  font is not committed. Only the face it was used to draw is, packed into the model.
- `face.py` draws that face as a 2048-pixel PNG with Pillow: five centered lines, with "HERE" the largest, letters
  spaced 0.09 of their size apart (at the owner's request), and purple ink with a darker purple edge.
  `python3 face.py <Some Time Later.otf> face.png`
- `model.py` builds `model.blend` in Blender 4.5: a pin-back button of radius 1 facing +X, with a flat back, a rolled
  edge and a shallow dome. The face is mapped straight onto it from the front, with its printable circle meeting the
  rolled edge, so the paper wraps round the rim the way a real button's does. The face is a glossy coated print. Its
  `pivot` is the button's center. `blender -b -P model.py -- face.png model.blend`
- The rig rendered `front`, `three-quarter-right` and `three-quarter-left`, with `front` as the default. In profile a
  button is a line, so it ships no side views.
