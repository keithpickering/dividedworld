Record, written 2027-01-02.

# Can the light tier draw?

Run while designing `docs/plans/2027-01-02-staff-drawings-design.md`. The pictures are `before-after.png`: the first try above, the
fixed one below.

**How.** The light tier was given `language-as-tried.md` and one of three asks: a level screenshot and a title screen for
"Super Wiggler Bros", and a doodle of a character called Dry Bones Jr. It wrote the commands without seeing anything. A small
script drew them, with the real Wiggler sheet cut into ready-made sprites. Then it was shown the picture once and asked to fix it.
It ran as a subagent of a coding session, not through the staff's own call.

| Picture | First try | Lines skipped | After one look | Lines skipped |
|---|---|---|---|---|
| Level | 30 lines | 0 | 70 lines | 0 |
| Title screen | 15 lines | 0 | 24 lines | 1 |
| Doodle | 15 lines | 0 | 19 lines | 0 |

**What it showed.**

- It writes the language with almost no mistakes. The one skipped line named a sprite and left out `put`.
- The look helped all three: text moved off what it covered, gaps closed.
- It said the skipped sprite was in the picture. So what a picture shows is read from the finished picture, never from the artist.
- The same level asked for as SVG worked too, and looked like modern clip art.
- In an earlier session it had a whole computer with a browser and an image library. It drew the same kind of picture in about two
  minutes for $0.22. No staff function has a browser.

**What it does not show.** One try each. Nothing was measured of cost or time in the staff's own call, and the font and the cut of
the sprites were stand-ins.

## Painted by the build

Added by the PR that built the canvas (the plan's Task 2), for the owner to look at. `draw.mjs` paints all of them with the real code.
No model was called.

- `canvas-letters.png`: every letter at sizes 1 and 2, from `letters.txt`.
- `canvas-trial.png`: the six drawings above, as the light tier wrote them for the trial, first tries on the left.
- `canvas-hand.png`: three written by hand for this, `hand-level.txt`, `hand-form.txt` and `hand-chart.txt`, which use what the trial did not:
  a sprite tiled, a sprite flipped, large shapes under letters.

Added by the PR that gave Divided World its ready-made sprites (Task 3): `sprites.png`, the six of them at four times their size on a
colored ground, painted by `sprites.mjs` with the same canvas.

The letters and the hand-written drawings were made for this repository and are under this folder's own terms. The one thing from elsewhere
is the Wiggler, in the trial's drawings and in `sprites.png`: Keith Pickering's sprite sheet, first published on MFGG on 2005-04-17, credited and licensed as
`instances/divided-world/licenses.json` says. Wiggler is a character and trademark of Nintendo and is not licensed here.
