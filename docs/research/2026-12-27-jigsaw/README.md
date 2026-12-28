Record, written 2026-12-27.

# The jigsaw bench

The playable mockups for the jigsaw card's design session. `01-bench.html` tries swapped and loose pieces; `02-bench.html` has the
loose ones alone, with the way through by words. What they have settled so far:

- **Loose pieces**, not swapped ones ("Loose is a lot of fun").
- **A still picture.** The pieces show the post's effects as they stood when it was cut; they move again once it is solved. The
  owner, on their phone: "glitter moving is the entire cause of the slowness it seems. 48 is smooth without it."
- **A rare, in 12, 24 or 48 pieces.** The owner first took 12, 18 and 24 because 48 lagged, and once it was smooth chose 48 as "a
  real power play for people with the aura to spend", which "differentiates it from Tune it Out, a similar layer but easier
  puzzle". The owner's runs, all on the picture post at phone width:
  12 pieces in 0:37 and 0:42, 24 in 2:50 and 3:27. Doubling the pieces took nearly five times as long.
- **What the lag was.** Under simulated touch with the processor held to a sixth, a drag of a loose piece ran at:

| | 24 pieces | 48 pieces |
|---|---|---|
| As first built, effects moving in every piece | 57 fps | 46 fps |
| Effects moving, pieces placed by transform | 48 fps | 30 fps |
| Effects held still, pieces placed by transform | 60 fps | 59 fps |

  So what costs is drawing a moving effect into every piece at every frame. Chromium without a GPU is not a phone, and no
  number here was taken on one.
- **The same puzzle by words**, for a keyboard, a switch or a screen reader. The owner chose it over a timed hold, and added that each
  piece's geometry is told: a corner, an edge or an inner piece, and which sides are flat, a tab or a hole.
  - With the geometry told, a wordless piece takes 0.02 to 0.46 wrong tries on average in a simulated solver (24 and 48 pieces, a
    quarter to three quarters of them wordless), so no piece needs to place itself.
  - A piece dropped in the wrong spot goes back where it lay. In the same kind of simulation, at an assumed 0.2 s a press, trying
    every spot blind would take about half an honest solve's time (400 s against 894 s for 48 pieces) if the piece stayed in hand,
    and about the same (888 s) if it goes back.
  - What a piece reads out is only what it shows: the card must leave out words an effect covers (the engine's cover contract),
    which the bench does not do.
- **The name is Cut to Pieces**, the owner's: "Means 'to overwhelm an opponent' and also describes the literal act."
- **A finger's drag is easily lost to the page's scroll.** What the build should take from the bench: the piece takes its press on an
  HTML box cut to its outline, never on an SVG path, where `touch-action` does nothing; and a piece lands where the finger left, not
  where the last move was reported. In simulated touch all 46 drags landed on a quiet machine, and 182 of 184 with nine pages run at
  once on four cores; the two that fell short were not traced.
- **The cut is shown, after a glimpse of 0.8 seconds** ("A works"): the whole post, then the slices, then the burst, once for each reader.
