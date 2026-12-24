Record, written 2026-12-23.

# Graffiti: a drawing that arrives is sprayed on (design)

Designed with the owner on 2026-12-23, from a take of the Effects Deck. The plan is
`docs/plans/2026-12-23-graffiti-spray-on-plan.md`. The owner's sound and the mock they chose are in
`docs/research/2026-12-23-graffiti-spray-on/`.

## 1. The problem

Another player's drawing appears on a wall whole, at once and in silence. The owner, on the deck's Graffiti take: "it sort of
looks like some of the scribbles just load in a bit late, though the intent is to communicate they are being added at different
times." Then: "I do think a spray on effect would help", with a sound for it.

## 2. What was decided

**A drawing that arrives is sprayed on, line by line, by a can.** Its lines go on in the order they were drawn, each along its
own path. The game's rendered can, in the color of the line going on, moves with its nozzle at the end of the paint. The owner's
sound plays once. A drawing takes 0.8 s however much is in it, the length of the sound. Its drips hang when the can has gone, as a
drawer's own do when the can is lifted.

**When it plays** (the owner: "yes to the rest"):

- when another character's drawing arrives on a wall the reader is looking at;
- for the card's first drawing, once its landing has ended.

**When it does not, and the drawing is there at once, as today:**

- the drawings a wall holds when the page opens, or when the wall is first read;
- the reader's own character's drawing, which they have just watched go on;
- a wall the reader cannot see: off the screen, under a shut cover, or in a hidden tab;
- while the reader is drawing on that wall themselves: their own can is on it, and two would be confusing;
- a drawing this page has already shown. A rewind puts the wall back as it stood and later gives it back, and neither is anybody
  drawing.

**Reduced motion.** The drawing is there at once, and the sound still plays (a sound is not motion).

**Several at once.** They go on one after another. At most three are kept: the one being sprayed and the two newest. The others are
put up at once, so a busy wall or a page that has caught up is never more than about 2.4 s behind.

**What is on the wall is what is there.** Paint can be scrubbed from the moment it is seen: a reader's press takes what has been
sprayed, and paint still to come is not there to be hit.

Correction, 2026-12-23: the owner decided on #2537 that a scrub may thin paint of the same drawing that is still to come, within the sponge's
reach, because a saved wash names a drawing and its presses and never when they were made. Another drawing arriving over a scrubbed patch still
lies on top.

## 3. Weighed

- **The same without the can.** Shown to the owner. The paint alone leaves it unsaid that somebody is there.
- **A mist that sharpens into the drawing.** Shown to the owner. It looks like a picture loading.
- **The drawer's own speed.** Their timing is not kept, and a slow drawing would hold the wall for minutes. Reading it out would
  also be a new clue about the player, which nobody asked for.
- **A length that follows the drawing's.** Every length would need its own cut of the sound, and a long tag would hold the others.
- **A sound for the reader's own can in draw mode.** It has none today, and the owner did not ask for one. Open, below.

## 4. The rules

- **The layers.** Divided World's alone. The engine already tells a card when its landing has ended (`CardUi.entrance`,
  `EffectProps.landing`), and lets it hold the next one (`holdLandings`).
- **The masks.** Everything is computed from the drawing's public Act and from what this screen shows. The one comparison is with the
  reader's own character, on their own screen. Nothing is sent, and no new time is shown: the drawing arrives when it does today.
- **Append-only.** Nothing is written. The Act is read as it is.
- **Ways out.** The one state is a drawing part way on. It ends by itself after 0.8 s (2.4 s at most with others before it), and at once
  if the wall is covered, leaves the screen, is drawn on, or its tab is hidden. A landing that never says it has ended leaves nothing
  withheld: the wall is shown whole.
- **What an effect fills.** The paint fills the content area as the wall does. The can is held in front of the wall, as the reader's own
  is, so it may overhang the area's border. It takes no press, covers no word from a screen reader, and is gone with the drawing.
- **An accessible path.** It is no obstacle and asks nothing of a reader. The sound is captioned, as every game sound is.
- **Two worlds.** The arena's: a card's effect on a post. No screen is added.
- **At a busy instance.** The cost is one wall's: at each frame one group's paint is laid again, as it is while a drawer draws. Only walls
  on the screen animate, and at most three drawings wait on each.

## 5. Open

- Whether the reader's own can should be heard while they draw. It needs a loop, and is the owner's to ask for.
- The sound's level is a starting point, tuned by ear.
