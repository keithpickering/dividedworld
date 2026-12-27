Record, written 2026-12-27.

# The jigsaw bench

`01-bench.html` is the playable mockup for the jigsaw card's design session. What it has settled so far:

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
