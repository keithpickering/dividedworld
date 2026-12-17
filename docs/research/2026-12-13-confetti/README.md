Record, written 2026-12-13.

# Confetti: paper and foil

The owner's note, after the skeuomorphism audit's plans went to build: It's Curtains and Present For You throw the same confetti
(`instances/divided-world/ui/its-curtains/confetti.ts`), and it is "relatively standard SaaS confetti" beside Glitter Bomb's glitter, which looks like
glitter.

## Why today's reads as a web page's confetti

- Every piece is a flat rectangle in one flat color. Its flip is its height scaled by a cosine, so both sides are the same color and it never catches light.
- It sways on a sine and falls at a steady rate. Paper flutters: it brakes when it faces its fall, and slips sideways and drops when it is edge on.
- One shape, one material, and it vanishes the moment it reaches the floor.

## The draft

`mock/confetti2.ts`, thrown beside the game's own in `mock/` (`02-live.html` is the same page in one file; `01-throw.jpg` is four moments of the first draft's throw, `04-throw.jpg` eight moments of the second's, and
`03-streamers.jpg` its streamers alone; the mock takes `?only=streamers`).

- A piece is a thin sheet with a face and a paler back, tumbling about an axis in its own plane, shaded by its angle to one light.
- About three in ten are foil: gold and silver that flash white as their face passes the light.
- Air acts on the sheet's angle: face on it is braked, edge on it slides along itself. The throw is two cannons at the post's bottom corners, fast out and
  braked hard.
- Slips, punched circles, and a few streamers. The first draft drew a streamer along where its thrown end had been, so its tail hung fixed in the air
  and never came down (the owner's note). The second is a chain of points paid out from a thrown roll: ribbon that has left the roll is braked and
  falls as paper, no two neighbors may be farther apart than the ribbon between them, and every point comes down and lies on the floor.
- A piece that lands lies on the post's floor for about two seconds, then fades.

Still one page-wide canvas, seeded, and none under reduced motion, as today.

## Where it is thrown from

Today both cards throw from along the content area's bottom edge. The mock's default is two cannons at the bottom corners, aimed up and in (a stage's,
for It's Curtains). `?from=box` fountains the throw out of a gift box's mouth instead (`05-from-the-box.jpg`, `06-live-from-the-box.html`; the red
rectangle stands in for the box), for Present For You, whose burst today starts at the post's foot and not at the box.

## Present For You's box (the owner's note on the mock above)

The owner, on seeing the fountain: the gift should be laid out as that mock stood, "a looming gift box that anybody would be tempted to click/open, but
only the receiver can", where today it is left-aligned beside "A present for (username)", which "sort of spoils the mystique"; a press by someone who
cannot open it may use the box's shake and a tooltip. So this session takes the box's layout in too.

`mock/present.html` (`08-live-looming-box.html` in one file; `07-looming-box.jpg` is four moments): today's box beside a centered one 168 px wide with no
words, which is a button for every reader. Pressed by anyone but the post's author it shakes and a tooltip says who can open it; pressed by the author it
opens, and the confetti fountains from its mouth. The box in the mock is `docs/research/2026-12-05-present-renders/present.py` run at `--size 320`
(the shipped sheets are 192 px frames, drawn at 96 px; at 320 the sheets come to 565 KB against today's 318 KB), cut out of that run's preview.
