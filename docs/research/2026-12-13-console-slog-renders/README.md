# Console Slog as a monitor: the proofs

Record, written 2026-12-13. What was tried in the design session that asks whether Console Slog's terminal should sit
in a rendered monitor (the card's design is `docs/plans/2026-11-27-season-two-cards-design.md`, section 3; the owner's
audit of the post effects' art named this one third, after Steel Chair and It's Curtains).

## What is here

- `monitor.py`: the draft's Blender script (Blender 5.3 as a Python module, `pip install bpy==5.3.0 pillow`, run with
  `python -I monitor.py -- mock/art`, `--case black` for a black case). It renders a monitor's bezel as one picture to
  be cut in nine (16 px at the top and the sides, 30 px at the foot, with a badge in the left corner piece and a power
  button and its lamp in the right) with its shadow on the glass, and the glass's shine as white in plain alpha.
- `mock/index.html`: today's terminal (its rules copied from `slog.css`) above the same terminal in the monitor. Serve
  the folder; `?w=340&long=1` is a phone's width with a longer post, `show=new` the monitor alone.
- `01-draft.jpg`: today and the monitor at a thread's width, a longer post, and a phone's width.
- `02-case.jpg`: the case in beige and in black.

## How the draft is drawn

The bezel is a `border-image` over the content area's borders, taking no pointer. The terminal's padding grows by the
bezel's width, so the words are never under it: the post is 46 px taller and its lines 32 px shorter. The glass's dark
corners are a gradient under the words, so they dim no letter; the shine lies over them at a few percent. Nothing blends.

## What the draft does not show

The typing, an image loading in bands, the forms other cards lend, a cover over the terminal, forced colors, and the
ORIGIN box.
