Record, written 2026-12-27.

# The jigsaw bench

`01-bench.html` is the playable mockup for the jigsaw card's design session. What it has settled so far:

- **Loose pieces**, not swapped ones ("Loose is a lot of fun").
- **12, 18 or 24 pieces**, at nothing more, 1.00 and 2.00 to play. The owner's runs, all on the picture post at phone width:
  12 pieces in 0:37 and 0:42, 24 in 2:50 and 3:27. Doubling the pieces took nearly five times as long.
- **48 lagged on the owner's phone.** Under simulated touch with the processor held to a sixth, a drag of a loose piece ran at:

| | 24 pieces | 48 pieces |
|---|---|---|
| As first built, effects moving in every piece | 57 fps | 46 fps |
| Effects moving, pieces placed by transform | 48 fps | 30 fps |
| Effects held still, pieces placed by transform | 60 fps | 59 fps |

  So what costs is drawing a moving effect into every piece at every frame. Chromium without a GPU is not a phone, and no
  number here was taken on one.
