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

## The build

Written 2026-12-13, in the build (Task 2 of the plan). `models.py` and `wear.py` are the drafts grown into the scripts that make
`instances/divided-world/ui/steel-chair/art/`. The mock above is a record of the proofs: it reads the drafts' own format
from `mock/art`, which the scripts no longer write, and it is not changed.

**What changed in `models.py`.**

- It writes Task 1's format: `meshes.bin` (a vertex is 12 bytes, int16 position in 1/256 px, int8 normal, uint8 material, uint8 shade)
  and `meshes.json` (the index: the materials, `under`, and each part's `first`, `count`, `wrap`, `box` and `map`). A vertex that
  triangles share is written once, which is why the file is 190 KB and not 580.
- Every vertex's `shade` is its ambient occlusion, baked: 48 cosine-weighted rays from the vertex, a hit within 14 px shading it more the
  nearer it is, and the shade is 255 where the sky is open down to 64 where it is shut. The can's inside is dark by its material and by this.
- The parts pass Task 1's fit (`mesh.fits.acceptance.test.ts`): the chair's rubber feet stand in line with the tube they end (they stood
  0.3 px outside the box), the ladder's shoes are as wide as its rails, the can's side handles stand 1.2 px off the wall (they stood 4.7), and
  the extinguisher's nozzle ends 0.9 px sooner.
- 14,182 triangles in all parts (the plan's most is 16,000; the drafts' 19,300 would not have fit): the can's barrel is 72 sides by rows
  four px apart, its inside 48 sides and dented only, its lid 40; the ladder's ribs are cut with one bevel segment. The can's three dents
  and the flutes stay.
- The enamel has less mirror (albedo 0.22, 0.24, 0.29, roughness 0.5, metallic 0.3; the draft's was 0.5, 0.53, 0.6, 0.36, 0.6): in this room the
  first one clipped to white wherever a sheet faced the light and hid the marks. The ball reads (154, 162, 178) head on and (202, 212, 232) at
  the light. The room's light is unchanged.
- Fourteen materials: `ink`, `ink-red` and `rust` are gone. The extinguisher's label is a plain band now; its printing is in the wear picture.
  `under`: bare aluminum under enamel, dull steel under chrome, galvanizing, red paint, brass and aluminum, red paint under the label, primer
  under the ladder's yellow, nothing (0) under rubber and plastic.
- It reads `wear.json` (which `wear.py` writes) for each part's `wrap`, `box` and `map`, and stops naming a part that has none, a vertex out
  of int16's reach, or more than 16,000 triangles. It warns when a part reaches past its picture.

**What changed in `wear.py`.** It paints four objects, one WebP each at 6 px a unit, and the parts in them: the chair's back, seat and rear;
the can's body (its lid has no picture); the ladder's front, tread, rear and spreader; the extinguisher's body. Every mark is put by hand where
that object takes it, and the amounts are light: on the chair, five thin scratches across the seat and five across the backrest, one ragged
scuffed patch on each, the tubes dulled in streaks only within about 20 px of their feet; on the ladder, scrapes at the rails' ends and the
tread ribs polished through toward the middle; on the can, a dull rim, and a scrape by each dent; on the extinguisher, chips at the foot and
two scratches. The label's printing (the red head with FIRE EXTINGUISHER, three squares, lines) and the gauge's face are in the picture's
color: it multiplies the cream paper and the cream face. How a picture is laid on a part is in the header of `wear.py` (flat on x and y, or
round about the y axis), and is the renderer's to follow. The color matters where the alpha is 0 (the finish is whole), so the files are saved
with their color under clear pixels kept (`exact`), and a page must read them without premultiplying.

**How to run them** (a scratch venv with `pip install bpy==5.3.0 pillow numpy`; every script with `python -I`; `wear.py` first; `wear.py` draws text in DejaVu Sans Bold, read from `/usr/share/fonts/truetype/dejavu/`, which the Debian package `fonts-dejavu-core` gives; `wear.py` needs `--json`; `models.py` takes `--samples <n>` for the bake's samples a pixel, 128 by default, fewer for a quick look):

    ART=instances/divided-world/ui/steel-chair/art
    python -I docs/research/2026-12-13-steel-chair-renders/wear.py $ART --json /tmp/wear.json --sheet /tmp/wear-sheet.png
    python -I docs/research/2026-12-13-steel-chair-renders/models.py -- $ART --wear /tmp/wear.json

`wear.py` takes about 2 s and is exactly repeatable (a fixed seed). `models.py` takes about 20 s on 4 cores; run twice it differs in a dozen
beveled vertices of the chair's seat (Blender's bevel is not exactly repeatable), which changes nothing the eye or the fit can see.
The art is then checked by `instances/divided-world/ui/steel-chair/art.test.ts` and `mesh.fits.acceptance.test.ts`.
