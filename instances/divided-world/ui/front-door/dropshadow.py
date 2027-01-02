#!/usr/bin/env python3
"""Make the front-door Wiggler sheet with a drop shadow.

Reads wiggler-sheet.gif beside this file (the owner's own sprite sheet, from
2005, copied from ui/hype) and writes wiggler-sheet-dropshadow.gif beside it.

Every pixel that is not pure white is the sprite, its borders, headings and
credit text alike. Each one casts a shadow, so the owner's request for a shadow
under everything is met. The shadow is meant to look like Photoshop's Drop
Shadow with its defaults left alone: black at 75% opacity, offset a few pixels
and softly blurred. The original goes on top at (0,0) with its white made
transparent so the shadow shows through, over white, and the result is saved as
a GIF with a 256-color palette. The canvas is 3 px wider and taller than the
original (188x390 becomes 191x393); the sheet's own white margins hold the rest
of the blur.

Run from the repository root:
    python3 instances/divided-world/ui/front-door/dropshadow.py

Source of the requirement: docs/plans/2026-11-23-wiggler-front-door-design.md,
section 6.
"""

from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

HERE = Path(__file__).resolve().parent
SOURCE = HERE / "wiggler-sheet.gif"
OUTPUT = HERE / "wiggler-sheet-dropshadow.gif"

GROW = 3  # pixels added to the canvas's width and height
OFFSET = 4  # pixels right and down
BLUR = 1.5  # Gaussian radius, pixels
OPACITY = 0.75
WHITE = (255, 255, 255)
BLACK = (0, 0, 0)


def main() -> None:
    original = Image.open(SOURCE).convert("RGB")
    width, height = original.size
    canvas_size = (width + GROW, height + GROW)

    # The sprite: opaque wherever the sheet is not pure white.
    difference = ImageChops.difference(original, Image.new("RGB", original.size, WHITE))
    bands = difference.split()
    mask = ImageChops.lighter(ImageChops.lighter(bands[0], bands[1]), bands[2]).point(lambda value: 255 if value else 0)

    # Its shadow: offset down and right, blurred, then thinned to OPACITY.
    shadow = Image.new("L", canvas_size, 0)
    shadow.paste(mask, (OFFSET, OFFSET))
    shadow = shadow.filter(ImageFilter.GaussianBlur(BLUR)).point(lambda value: round(value * OPACITY))

    result = Image.new("RGB", canvas_size, WHITE)
    result.paste(BLACK, (0, 0), shadow)
    result.paste(original, (0, 0), mask)

    result.quantize(colors=256).save(OUTPUT, format="GIF")


if __name__ == "__main__":
    main()
