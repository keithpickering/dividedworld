# It's Curtains, rendered: the proofs

Record, written 2026-12-13. What was tried in the design session that asks whether It's Curtains' cloth should be
rendered (`docs/plans/2026-11-23-its-curtains-design.md` is the card's design; the owner's audit of the post effects'
art named this one second, after Steel Chair).

## What is here

- `drape.py`: the draft's Blender script (Blender 5.3 as a Python module, `pip install bpy==5.3.0 pillow numpy`, run
  with `python -I drape.py -- mock/art`). It models twelve pleats of hung cloth (a fan of small gathers at the heading,
  a run, a hem with its stitch line over a lip of floor) and six swags with a rope braid and a rail, renders them in a
  neutral gray velvet, and splits each render into two pictures that are alpha alone: `-shade` (black) and `-light`
  (white). It also renders the fringe, one gold bead and one tassel.
- `mock/`: a page that draws today's curtain (the game's own `curtains.css` and `drawing.ts`, bundled by
  `npx esbuild mock/mock.ts --bundle --format=iife --outfile=mock/mock.js`) above the rendered one. Serve the folder
  and open `index.html?fabric=red&w=1078&h=420`; `show=new` draws the rendered one alone. A press opens a curtain.
- `01-draft-red.jpg`, `02-draft-fabrics.jpg`, `03-draft-short.jpg`: the first draft as the owner was shown it.
- `04-trim.jpg`, `05-trim-close.jpg`: the trim two ways, beads on the braid (upper) and a fringe with a tassel at each
  join (lower; `trim=fringe` on the page). The owner chose the fringe and tassels.
- `06-strength.jpg`: the folds at three strengths in red and black (`--shade` and `--light` of 0.6 and 0.5, 0.85 and
  0.8, 1 and 1). The owner chose the first, the top row. The pictures in `mock/art/` are the middle one.

The design that came of it is `docs/plans/2026-12-13-its-curtains-renders-design.md`.

## How the draft is drawn

Nothing blends. A pleat's background is the shade pictures over the fabric's mid color, and a pseudo-element in the
fabric's light color is cut by the light pictures (`mask-image`). So one set of pictures serves all six fabrics, and a
seventh costs nothing. Each of the twelve pleats shows its twelfth of the pictures, so the halves still move pleat by
pleat as they do today. The heading and the hem keep their size and the run between them stretches, so a curtain of
any height is covered. The swags are one picture across the width, cut to their shape by a mask; the beads are one
rendered bead placed where `swagArt` puts today's circles, so they stay round at any width.

## What the draft does not show

The spotlights, the glint on the trim, the next curtain of a stack under the first, the fabric's lag as it opens,
forced colors, and a box on a phone drawn at its real density. At a phone's width a hairline shows where the run meets
the hem: the two pictures' edges land on a fraction of a pixel.

## The build

The plan's Task 2 (`docs/plans/2026-12-13-its-curtains-renders-plan.md`) grew `drape.py` into the script that makes the
game's pictures, `instances/divided-world/ui/its-curtains/art/`. What changed from the draft:

- The defaults are the owner's choices, `--shade 0.6 --light 0.5`.
- The pictures are cut at exactly the rows the page draws: the heading 336 px tall (`DRAPE.top` 168, doubled), the hem 272
  (`DRAPE.hem` 136, doubled, with about 12 px of floor lip under its stitch line), the run 4 rows, all 2400 px wide (twelve
  pleats of 100 px at twice the density). The draft cut where the camera's tilt put them. The heading's last row and the
  hem's first row are the run's profile exactly.
- The braid, the fringe and the rail are one render, `swag-trim.webp` (the draft wrote the fringe apart). The swags are
  2400 by 156; the tassel 48 by 96.
- The bead is gone, and so is the gray render: the output folder holds the eleven pictures and nothing else. The
  sizes are printed at the end of the run.

To run it: in a scratch venv, `pip install bpy==5.3.0 pillow numpy`, then
`python -I docs/research/2026-12-13-its-curtains-renders/drape.py -- <out-dir>` (about two minutes on four cores;
`--only drape,swag,tassel` renders part, `--samples` and `--px` are as before), and copy the `.webp` files into the art
folder. `licenses.json` there is written by hand. `art.test.ts` beside the folder holds the sizes, that a shade is black
and a light white, the run, the joins and the 500 KB budget.
