Record, written 2026-12-13.

# Steel Chair's objects, rendered: the proofs

The proofs of the design session on how Steel Chair's thrown objects are drawn. Nothing in the product is changed. The
design is `docs/plans/2026-12-13-steel-chair-solids-design.md` and the plan
`docs/plans/2026-12-13-steel-chair-solids-plan.md`. Everything was made in the cloud, in a scratch venv with
`pip install bpy==5.3.0 pillow numpy` (Blender 5.3 as a Python module, CPU only), and every script runs with
`python -I`.

## What was tried, in order

1. **Pictures on today's flat pieces** (`bake.py`, `01-proof.png`). Each flat piece of
   `instances/divided-world/ui/steel-chair/chair.ts` wears a picture rendered in Blender, the page lights it as it
   turns and a shadow falls on the floor. The can and the extinguisher gain; the chair stays flat. The sheet's last row
   is `solid.py`'s reference of the chair as a true solid. The owner chose solid meshes. The pictures `bake.py` made are
   not kept; its scene and shape helpers are what `models.py` and `solid.py` import.
2. **Solid meshes drawn by WebGL** (`models.py`, the mock, `02-solid.png`). The mock runs the game's own bodies
   (`body.ts`) and draws one world twice: today's flat pieces on the left, the meshes on the right.
3. **Wear.** By a formula over every surface it read as speckle and was dropped (not kept). Authored for the chair
   (`wear.py`, `03-chair-wear.png`): the owner chose the method and a lighter amount than the picture shows.

## Files

- `models.py`: builds each object's parts as triangle meshes and lights one ball of each material.
  `python -I models.py -- mock/art` writes `meshes.json` (positions, normals and a material a vertex; the build's format
  is the plan's, Task 1) and `matcaps.webp`. About half a minute on 4 cores.
- `wear.py`: paints the chair's wear, a picture for each part side by side.
  `python -I wear.py mock/art/wear-chair.png` (and `wear-chair.json`, where each part's picture is).
- `bake.py`: proof 1's flat pictures, and the helpers the others import. `solid.py`: proof 1's reference renders.
- `mock/index.html`, `mock/mock.ts`, `mock/mock.js`: the mock. `mock.js` is `mock.ts` bundled with the game's modules:
  `npx esbuild docs/research/2026-12-13-steel-chair-renders/mock/mock.ts --bundle --format=iife --outfile=docs/research/2026-12-13-steel-chair-renders/mock/mock.js`.
  Serve the `mock` folder (`python3 -m http.server`) and open it. The buttons throw; the slider is the chair's wear.
  `?throw=chair,can&t=5000&seed=3` throws those, runs the world to 5 s and holds it, for a photograph; `&wear=0` is
  clean.

## What the proofs do not show

- The cost of a frame on a real GPU: the container's renderer is software, and took 25 to 36 ms for four objects.
- Wear on the can, the ladder and the extinguisher, the label's printing, and ambient occlusion: the build's.
- The shadow's edge is streaked by its eight samples; the build softens it by eye.
- The draft's chair feet stand 0.3 px outside the body's box, which the plan's fit test forbids.
