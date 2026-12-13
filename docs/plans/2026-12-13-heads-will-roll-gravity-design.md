Record, written 2026-12-13.

# Heads Will Roll: gravity

The owner, auditing the effects' art: "a bigger problem with that effect is movement altogether, the gravity effect is undercut by seemingly random and
linear "bobbing"", and of a space backdrop, "it would be neat". This design replaces the motion, the sizes and the sky of Heads Will Roll
(`docs/plans/2026-11-27-season-two-cards-design.md`, sections 1.3 and 2). The card's rules, its price, catching, the reel-in and its numbers, the labels
and the picker are unchanged. The research, its mock and its pictures are `docs/research/2026-12-13-heads-will-roll-gravity/`.

## 1. Why it bobs

Three things, each visible in the paths the mock draws (`01-busy-post.jpg`):

- A sun moves at one fixed speed and is steered toward the middle, away from the other sun and back from each wall. A post's box leaves it little room,
  so its path is short straight runs with sharp turns, and its satellites are carried through every turn.
- The rings are drawn nearly edge on, about a sixth as tall as wide, so a head going round slides left and right.
- Nothing speeds up or slows down, so nothing looks pulled.

## 2. The motion

Every path is a Kepler ellipse, worked out from the clock and never steered: a head is quickest at its path's near point and slowest at its far point,
sweeping equal areas in equal times. There are no walls. A path that fits the box at its far point fits it always, so no clamp is needed and no head can
turn sharply.

Weighed and set aside:

- **Two systems, each sun with its own satellites.** Today's shape. In a post's box two systems leave each one about half the room.
- **Stepped gravity, every head pulling on every other.** The liveliest, but chaotic: heads are flung out, walls or a leash come back, and the sharp turns
  with them.

The camera opens the disc of paths as far as the box's height allows (a tall box sees it from higher up), with today's perspective: nearer heads are
larger and lie over farther ones.

## 3. The middle

The heaviest head is the planet. Another head joins it in the middle when it has at least 60% of the planet's mass, up to as many as the `suns` setting
says; the heads in the middle go round the point they share, each at a distance set by the others' mass. A close race between two reactions is a pair
circling each other, and when one pulls ahead the other falls out to be a moon. The React head is in the middle only when it is the only head.

Weighed and set aside: always one planet (a close second would be a moon of nearly the planet's size, and the `suns` setting would be retired); always two
(a 9 and a 1 would pair up).

Every other head is a moon. A lone planet's moons go round the planet; a pair's moons go round the pair's shared point. Heavier moons hold the nearer
paths, the React head the farthest, and the paths' far points are spread from just past the middle out to the box's sides, so the system fills the box
whatever the count. Each moon's ellipse is turned and tipped its own way. Moons pass behind the planet and are out of a pointer's reach while they do.

## 4. Sizes

The owner: "we don't need to shy away from rendering the emojis far larger than they would appear otherwise; the slight unwieldy nature is the point."

The planet is 56% of the box's height, at most 30% of its width and at most 240 px. Every other kind is the planet's size times
`(its mass / the planet's mass)` to the power 0.8, and never under 18 px. The React head is 26 px. Nine reactions against one is about 140 px against
24 px in a 250 px post. Weighed and set aside: today's sizes (59 px against 37 px), and a gentler set (100 px against 26 px).

## 5. No word stays covered

The card has no end and no clear, and a planet this size sits on the post's words. So a head in the middle always travels a loop wider than itself:
every place it covers comes clear once in each trip round, and a trip takes 32 seconds. A reader waits a few seconds for a word, never forever
(CLAUDE.md, "No player is ever stuck"). What a head covers is judged as today: the heads take the pointer, the layer around them none, and the words
are read out, selected and copied whole, since a head is drawn over them and hides nothing from those (CLAUDE.md, "An obstacle blocks only what it
sits on").

## 6. When the post changes

A count that changes, a kind that joins or leaves, or a setting that changes gives every head a new path. Each head glides from where it is to its new
path in about a second and never jumps; its size changes at once, as today. A resize places the heads at once.

## 7. Reduced motion, and a post as it was

Under reduced motion nothing glides. Left there, the planet would cover the same words for good, so the heads are set down in new places every
10 seconds, all at once and without a glide: no place stays under a middle head through four set-downs in a row, and no head is set down hidden behind
another. Every press still reels in, for the time a catch of the moving head would cost (CLAUDE.md, "An accessible path costs what the obstacle
costs"). A post shown as it was at a moment (History's `still`) is frozen in its first set-down: it is a record, and the live post is where the words
are read.

Weighed and set aside: heads that never move under reduced motion. That is today's behavior with small heads; with a planet it is a dead end.

## 8. The sky

Today's sky is eight repeating dots on navy. The new one is a picture made from seeded noise (`space.py` in the research folder; no render and no
photograph): dust clouds in blue, teal, magenta and rust with dark lanes through them, a few thousand faint stars, and over it a second picture of
bright stars alone that slides slowly sideways (held still under reduced motion and on a still post). The owner asked for "more varied/nebulous
colors" than the first draft's purple; the clouds' color is pulled four ways by four fields of noise. The clouds' brightness is capped so the words,
drawn in `#f2f5ff`, keep 4.5 to 1 over every part of them. Forced colors keeps today's plain ground, and a redrawn post keeps its terminal stars.

## 9. What does not change

The card's rules and settings (`headsWillRoll.*`, all five, with their bounds; no setting changes shape); `headMass`, `reelSeconds`, the tab order;
catching by press and the reel-in; the React head and its picker; the author's plain heads; the labels, the Lens report bar its sentence on reduced
motion; what is private (nothing here reads who reacted beyond the reader's own).

## Open

- Sound. None is designed here.
- Whether a moon's pass behind the planet should be shown (a dimmed moon) is left to the build's by-eye review.
