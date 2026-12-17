Record, written 2026-12-13.

# Graffiti: the paint's look

The last of the effects the owner asked to have audited for skeuomorphism. The audit's note on it: "the cans are small drawn icons, which was your
choice in its design; the paint strokes are flat."

`mock/` paints one sample wall twice: with the game's own painter (`instances/divided-world/cards/graffiti/spray.ts`, `paintWall`) and with a draft
(`mock/paint2.ts`). Build it with
`npx esbuild docs/research/2026-12-13-graffiti-paint/mock/mock.ts --bundle --format=iife --outfile=docs/research/2026-12-13-graffiti-paint/mock/mock.js`
and serve the folder. `?drips=0`, `?light=0` and `?mist=0` turn off one part of the draft each.

What today's paint shows (`01-light.jpg`, `02-dark.jpg`, today above the draft):

- A line is one flat color, and its edge is stair-stepped: the painter's cells are 2 px, drawn as they are.
- Nothing says the paint has depth or was wet: no thicker middle, no light on it, no runs.
- The overspray is a soft glow the line's own color, which on a dark post reads as a light behind the line, and the speckle is square.

The draft lays the same strokes and then lights them: a feathered edge, a heavier middle, light from the top left on the paint's height, drips from
the lower edge of the stock and fat lines, and a mist of round dots in place of the glow. It is a draft for looking at. It has no sponge, no cells and
no cache, and it joins a line's segments more roughly than the game's painter does (the seam where the silver line crosses the cyan one).

## The can

The owner, on the draft: "I like the whole draft, and I'd say the UI look has also evolved a bit since we drew the vector cans. At that time there was a
vector sponge, now it's prerendered. We should go ahead and render a spray can with a swappable color, maybe pivot it based on cursor position like the
sponge."

`can.py` models a can in Blender and renders a sheet of 5 by 5 poses, the nozzle's tip at one point of every cell, as the sponge's sheet is laid out
(`instances/divided-world/cards/whoops/cursor.ts`). The paint is rendered gray and split into `can-paint.webp` (where the color goes, as a mask) and
`can-over.webp` (the metal, the label, and the paint's shade and shine), so the page gives a can any color with a mask and no blending. `03-can.jpg`
shows six cans stood on the wall at the pose for where they are (`?pins=1`), and the toolbar's row: five of today's drawn cans, then all fourteen
colors rendered. In the mock the can also follows the pointer over the two draft walls.

## The build

Written 2026-12-16, for Task 3 of `docs/plans/2026-12-13-graffiti-wet-paint-plan.md`. Run in a scratch venv on Python 3.11 (the `bpy` wheels need it), on the CPU, about
10 seconds:

    python3.11 -m venv venv && venv/bin/pip install bpy pillow numpy
    venv/bin/python -I can.py out --samples 96

It prints `can.json: {"cell": 144, "n": 5, "tip": {"x": 0.5, "y": 0.12}}` and writes `out/can-paint.webp` (31 KB) and `out/can-over.webp` (101 KB), 720 by 720 px
each, which are copied to `instances/divided-world/cards/graffiti/`; `can-sheet.ts` there holds the same tip.

What the first look changed in the model. The top row was the can seen from under its foot: the pitch was -38 degrees plus 10 more at the top (-48), so the
body was foreshortened to about two thirds and the can read squat. The pitch is now -26 plus 8 times the pointer's height (-34 at the top, -18 at the
bottom), so the body shows in every pose and the foot is still an ellipse. The camera's view is 7.0 wide instead of 6.5 and the tip sits at 0.12 of a
cell's height instead of 0.14, so the longest pose keeps a margin at the cell's bottom. The label, the stripe and the nozzle are as they were.
The upright pose, the one with no roll and the least pitch, is the bottom middle cell (column 2, row 4).

`04-can-sheet.jpg` is the built sheet, every pose, in black, white and yellow, on a light ground above and a dark one below: each can is its color masked by
`can-paint.webp` with `can-over.webp` drawn over it, as the page does.
