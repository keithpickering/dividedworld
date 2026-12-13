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
