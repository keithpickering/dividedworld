Record, written 2026-12-13.

# Heads Will Roll: why the motion bobs, and a gravity draft

The owner's words: "the gravity effect is undercut by seemingly random and linear "bobbing"".

`mock/` runs the game's own `orbit.ts` beside a draft (`mock/gravity.ts`) and draws each head's path behind it. Build it with
`npx esbuild docs/research/2026-12-13-heads-will-roll-gravity/mock/mock.ts --bundle --format=iife --outfile=docs/research/2026-12-13-heads-will-roll-gravity/mock/mock.js`
and serve the folder. `?few=1` is a quiet post, `?h=` the box's height, `?trail=` the seconds of path drawn, `?fast=` seconds run before the first frame,
`?still=1` holds it there. `03-live.html` is the same page in one file.

What the paths show (`01-busy-post.jpg`, `02-quiet-post.jpg`, today above and the draft below):

- **The suns' paths are jagged.** A sun moves at one fixed speed (26 px a second) and is steered: toward the middle, away from the other sun, and
  turned back at each wall. In a post's box the room between the walls is small, often none, so a sun's path is short straight runs with sharp turns,
  and every head that goes round it is carried through the same turns.
- **The rings are seen nearly edge on.** The camera's 22 degree tilt and the fit to the box's height together draw a ring about a sixth as tall as it
  is wide, so a head going round reads as sliding left and right.
- **Nothing speeds up or slows down.** A head goes round its ring at one speed and a sun drifts at one speed, so nothing looks pulled.

The draft: every path is a Kepler ellipse worked out from the clock. The suns go round the middle they share; every other head goes round that
middle on its own ellipse, heavier ones nearer, faster near the middle and slower far out. The camera opens the disc as far as the box's height allows.
Nothing is steered and there are no walls, since an ellipse that fits the box at its far point always fits.
