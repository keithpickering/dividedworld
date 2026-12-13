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

## What the owner chose

- One system, more spread out, with the heads far larger: "the slight unwieldy nature is the point. A "Jupiter vs. Its moons" contrast could maximize the
  comedic effect." `04-sizes.jpg` is today's sizes, a larger set and the planet and moons, one head in the middle; `05-two-suns.jpg` is two in the middle.
- Two heads share the middle only when they are rivals.
- The sky: dust clouds and drifting stars, with "more varied/nebulous colors" than the first draft's purple. `space.py` makes it from seeded noise;
  `07-sky-busy.jpg` and `08-sky-quiet.jpg` show it (`?sky=1` in the mock; 08 was taken before the clouds' brightness was capped for the words).

`mock/gravity.ts` is a draft for looking at, not the build's code: it has no easing when a count changes, no places for a still screen, and a lone planet
that barely travels. The design is `docs/plans/2026-12-13-heads-will-roll-gravity-design.md`.

## The build

The sky in the game is `space.py` run as it stands, into `instances/divided-world/ui/heads-will-roll/art/`
(`docs/plans/2026-12-13-heads-will-roll-gravity-plan.md`, Task 2). In a scratch virtual environment with `pip install numpy pillow`:
`python -I docs/research/2026-12-13-heads-will-roll-gravity/space.py instances/divided-world/ui/heads-will-roll/art`. The seed is fixed, so a run
gives the same two pictures. `instances/divided-world/ui/heads-will-roll/art.test.ts` holds their sizes, the clouds' contrast under the words, the
stars' clear ground and the folder's budget.
