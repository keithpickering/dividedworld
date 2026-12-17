# Time Machine's tape: the proofs

Record, written 2026-12-13. What was tried in the design session that asks whether Time Machine's tape should look
more like one (the card's design is `docs/plans/2026-11-21-time-machine-design.md`, section 4.6; the owner's audit of
the post effects' art named it a smaller opportunity: a screen effect, not an object).

## What is here

- `tape.py`: makes three small pictures in plain alpha from numbers alone (numpy and pillow, no render):
  the tracking band's torn streaks, the head-switching noise along a played tape's bottom edge, and a tile of fine
  snow. `python -I tape.py mock/art`.
- `mock/index.html`: today's tape above the draft, on a light and (`?dark=1`) a dark board. It is held still for the
  photograph; `?still=0` lets it move.
- `01-draft.jpg`: today and the first draft, light and dark. Its read-out was set in VT323 and lay over the words.
- `02-readout.jpg`: the read-out as the owner then chose it: REW while the rewind runs (`?rew=1`), then PLAY and the
  date, in Silkscreen, a face the instance already ships, on a strip of its own above the words.

## The draft

The soft tracking line becomes a band of torn white and dark streaks. A strip of noise sits along the area's bottom
edge. Fine snow lies over the area at a few percent. The read-out is white on black boxes, as a VCR's on-screen
display is, so it reads on any theme. Nothing blends, and every part takes no pointer.

## What the draft does not show

The rewind's first streaks, reduced motion, and the ORIGIN box.

## The build

The build (`docs/plans/2026-12-13-time-machine-tape-plan.md`, Task 2) ran `tape.py` as it stands, with numpy 2.5.3 and
pillow 13.0.0, into `instances/divided-world/ui/time-machine/art/`: `noise-band.webp` (1024 by 56), `noise-foot.webp`
(1024 by 18) and `grain.webp` (256 by 256), each drawn at half that size, about 24 KB in all. Their terms are that
folder's `licenses.json` (CC0, the instance's own), and its `art.test.ts` holds their sizes, that every visible pixel
is pure white or pure black, that the snow stays faint, and the folder's budget.
