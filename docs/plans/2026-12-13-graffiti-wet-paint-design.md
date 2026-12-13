Record, written 2026-12-13.

# Graffiti: wet paint and a rendered can

The last of the effects audited for skeuomorphism. The audit's note: "the cans are small drawn icons, which was your choice in its design; the paint
strokes are flat." This design changes how Graffiti's paint is drawn and replaces its drawn can
(`docs/plans/2026-11-11-graffiti-design.md`, `docs/plans/2026-11-27-graffiti-everywhere-design.md`). Its rules are untouched: what a draw and a wash
are, what counts toward the wall's limit, the sponge, what a press hits, the caps, the colors, the stencils and the sounds. The research, its mock
and its pictures are `docs/research/2026-12-13-graffiti-paint/`.

## 1. What today's paint shows

Drawn by the game's own painter (`01-light.jpg`, `02-dark.jpg`): a line is one flat color with a stair-stepped edge (the painter's 2 px cells, drawn
as they are); nothing says the paint has depth or was wet; the overspray is a glow the line's own color, which on a dark post reads as a light
behind the line; the speckle is square.

## 2. The paint

The owner chose the whole draft:

- **A smooth edge.** A line's edge is worked out from the line itself and feathered, so it is smooth at any screen density. Paint the sponge has
  thinned keeps the soft, cell-by-cell look it has today: it is being rubbed away.
- **Thickness.** A line is a little heavier along its middle than at its edge. The coats are treated as a height and lit from the top left: the
  upper edge of a line catches the light, the lower edge falls into shade, and a faint sheen lies where the paint is thickest. Two lines that cross
  show the upper one's edge on the lower.
- **Mist.** The glow becomes a mist of round dots of mixed sizes, most of them fine and near the line, and the speckle's dots are round. It thins
  with the paint beside it, as the glow does today.
- **Drips.** A stock or fat line runs: up to five drips a line, each at most 2.5 ems long, a thin run with a bulb at its foot, falling from the
  line's lower edge. A skinny line never runs. Where they fall and how long they are comes from a generator seeded by the line's own points, so
  every screen shows the same drips on the same line.

Weighed and set aside: the same without drips (a tag keeps exactly its drawer's shape, but the paint never reads as wet); smooth edges alone.

Stored walls, legacy draws and stencils get the same look, since only the drawing of the paint changes and no Act is rewritten (CLAUDE.md,
"Append-only").

## 3. What a drip is

Decoration, as the overspray and the speckle are. A drip does not count toward the wall's limit, and it is no ink: a press on a drip alone hits
nothing, and nothing under it is covered for a press, a selection or a screen reader (the wall's canvas takes no pointer today, and the post's
words are never made inert). A drip is drawn only while the paint at its root is there, and fades with it as that paint is thinned: scrubbing or
washing a line takes its drips with it, so a drip is never left standing over the words with no way to remove it (CLAUDE.md, "No player is ever
stuck"). A drip that would fall past the content area's bottom border stops at it: the border is the wall's floor (CLAUDE.md, "An effect fills
the post, border to border").

A line still being drawn has no drips. They appear when the can is lifted. Weighed and set aside for now: drips that visibly run down when a line
lands (recorded under Open).

## 4. The can

The owner: "the UI look has also evolved a bit since we drew the vector cans. At that time there was a vector sponge, now it's prerendered. We
should go ahead and render a spray can with a swappable color, maybe pivot it based on cursor position like the sponge."

One can, modeled and rendered in Blender (`can.py` in the research folder): a painted body with a pale label and a dark stripe, a steel shoulder
and foot, a ring in the can's color under a white nozzle. It is rendered as a sheet of 5 by 5 poses with the nozzle's tip at the same point of
every cell: the can held at the wall, leaning away from the post's middle. The paint is rendered gray and split into two pictures, where the
color goes (a mask) and everything drawn over it (the metal, the label, the paint's shade and shine), so one sheet serves all fourteen colors with
no blending.

It replaces the drawn can everywhere, so there is one can: the cursor in draw mode, posed by where the pointer is in the post as the sponge is
(`poseOf`); the toolbar's fourteen cans and the Draw tile's icon, in the upright pose. The puff of spray while pressed is unchanged. Weighed and
set aside: the rendered can for the cursor only, keeping the drawn cans in the toolbar.

In the toolbar the can's color is what the control means, so the color is kept under forced colors, and each control keeps its name as today.

## Open

- Drips that grow when a line lands (about half a second, at once under reduced motion).
- The model is a draft: the poses for the top of a post look squat, and the build refines it by eye.
