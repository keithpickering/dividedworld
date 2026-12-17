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

## The build

Written 2026-12-16 (docs/plans/2026-12-13-console-slog-monitor-plan.md, Task 2). `monitor.py` was grown from the draft; the art it
writes is committed in `instances/divided-world/ui/console-slog/art/`, and `03-build.jpg` is the by-eye proof: the bezel over the
terminal's black at a thread's width (640 px, shown plain and with the drive lamp lit) and a phone's (390 px), beside `01-draft.jpg`, and
the foot at four times the size.

What changed from the draft:

- The badge's letters are Barlow Condensed SemiBold (the face Tune It Out's plates use), not Blender's own; the script turns the woff2 into a
  TTF in a temporary folder with fontTools and keeps nothing.
- A third well, for the drive lamp, sits between the badge and the power lamp: dark amber, centered 58 px from the right border and 13 px
  from the bottom. `drive-on.webp` (24 by 24 px at twice the density) is the same scene with the lamp's material lit, everything else held
  out (a holdout material) and a soft amber glow added with Pillow, so it lies exactly over the dark lamp when its middle is placed there.
- The case's outer corners are rounded (3 px) and the picture is cut to that outline, so the drop shadow the light throws past the case does
  not show as a dark edge; the draft's were square.
- The glass's alpha is scaled so its largest is 20 of 255 (0.078), under the 0.08 the 10:1 contrast of the phosphor needs; it is saved
  lossless, so the alpha is not smeared by the encoder.
- The script writes `layout.json` (edge, cut, inset, radius, drive: the numbers it shares with the page), which `art.test.ts` holds equal to
  `MONITOR` in `monitor.ts`. The draft's `box` and `px` are no longer written.

Written 2026-12-16, after the owner's answer on issue #1785 (the engine's "+ React" chip covered the badge in the foot's left corner): the badge moved
to the center of the foot as its own picture, `badge.webp` (56 by 24 CSS px at twice the density, `BADGE` in `monitor.ts`, carried in `layout.json`),
laid over the bezel so it keeps its size at every width while the nine-slice is unchanged. `monitor.py` now renders the bezel with plain case in
the foot-left corner, and the badge from the same scene with the case a shadow catcher (the plate's own soft shadow stays) and everything else held
out, as `drive-on.webp` is. Its middle is 13 px from the area's bottom border, as the drive lamp's: the render puts the plate in the case's flat
there, a little under the foot's middle (15). `04-badge.jpg` is the by-eye proof at 1280 px and 390 px, clear of the chip.

To run it (Blender 5.3 as a Python module, CPU only, in a scratch venv that is not committed):

    python -m venv venv && venv/bin/pip install bpy==5.3.0 pillow fonttools brotli
    venv/bin/python -I docs/research/2026-12-13-console-slog-renders/monitor.py -- instances/divided-world/ui/console-slog/art \
      --font instances/divided-world/ui/fonts/BarlowCondensed-SemiBold.woff2

It takes about half a minute. `licenses.json` in the art folder is written by hand. Then
`node --experimental-strip-types --test instances/divided-world/ui/console-slog/art.test.ts` and `node tools/check-licenses.mjs`.

`05-signature.jpg` is the by-eye proof of issue #1806, taken from e2e/season-two-cards.spec.ts's room case: the post's signature, "Last edited" line and "+ React" chip on the screen, above the case's foot, in the engine's bright ink, in the light and the dark theme at 1280 px and 390 px.
