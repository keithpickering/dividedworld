# Scripted gear: a prototype

Record, written 2026-12-19.

The owner, 2026-12-19: "We also just need a lot more gear, and an automated pipeline for modeling it. I have made a few
models and it's just too slow to get a good amount of variety doing them all by hand. We already have the rendering
automated." The design this fed is `docs/plans/2026-12-19-scripted-gear-design.md`.

## What was made

Three items built by Blender Python from parameters, each saved as a `model.blend` with its front toward +X and an empty
named `pivot`, then rendered by a copy of `instances/divided-world/ui/gear/rig.py`. They were rendered next to the owner's
Baseball Cap and Plumber's Cap. `contact-sheet.webp` shows them. Nothing here was committed to `ui/gear/`.

- `families.py` builds the three:
  - `beanie`: radius, height, cuff depth, slouch, pom radius (0 for none), rib count, colors, and a woven label on the
    cuff's front so the item has a front.
  - `bucket`: radius, height, brim width, droop, colors, and two metal eyelets on each side.
  - `round-glasses`: lens radius, bridge gap, wire thickness, temple length, metal, tint and tint alpha.
  Shapes are lathed edge profiles with live Screw, Solidify and Subsurf modifiers, so the saved file stays editable by
  hand. Materials are procedural only (Noise, Gradient, math-built ribs, Bump), and each base color is a Color Ramp,
  which the rig's `recolor` turns. A variant, `beanie-blue` (`{ "model": "beanie", "hue": 215, "recolor": ["crown",
  "cuff"] }`), proved the hue turn works on these materials.
- `run_rig.py` runs the rig under Blender's Python module: it sets `sys.argv` and executes `rig.py`'s source. A
  preview replaced `RENDER_PX` in memory only.
- `contact.py` composed the contact sheet with Pillow.

## What it found

- **The rig runs unchanged under `pip install bpy==5.3.0`** (Python 3.13, `python -I`). Its re-render of the Baseball
  Cap matched the committed files: the same sizes, a mean difference of 0.6/255, at most 40 on a few edge pixels.
- **Headless Eevee needs Mesa's EGL**: `apt-get install libegl1 libegl-mesa0 libgl1-mesa-dri libgbm1`. Without it, bpy
  stops at "Couldn't open libEGL.so.1". After it, three harmless `EGL_BAD_MATCH` lines print on every run.
- **Time**: about 57 s a view at 2048 px on the container's CPU, so about 5 minutes for a five-view item. A 768 px
  preview takes about 10 s a view.
- **A gap in the rig**: `item_size` measures `MESH` objects only, though `append_model` appends `CURVE` and `FONT`
  objects too. The glasses' temples, built as curves, reached past the measured size, and the side view stopped with
  "the item touches the edge of the frame". The prototype converted its curves to meshes.
- `World.use_nodes` is deprecated, to be removed in Blender 6.0 (`rig.py`, `build_scene`).

## What the owner said of it

- The texture is right: "Yeah these are cool. You may want to just re-texture my hats since your materials are better
  in general."
- "Glasses lenses might need a knockout since it doesn't make sense for the arms to be visible through the parts that
  would be obscured by a head/face if worn."
- "Rivets on the bucket hat are straight up-and-down instead of hugging the angled hat edge (this kind of thing,
  positioning small objects, seems to be the main challenge of this method of modeling and it may be worthwhile to
  solve it in a repeatable way)."
- The session's own read: the bucket hat's crown has too many seam rings and reads as stripes; the lenses catch no
  highlight and read as flat gray; the glasses' side view is two long lines; a lathed item's front and side views
  differ only by their details.
