"""
The fire's frames one above another, for a drawing that goes by its own clock and not the GIF's (the Effects Deck's end card, ui/deck/skins.css).

    python3 frames.py

It reads fire.gif beside it and writes fire-frames.png beside it: the same pixels, first frame at the top. Each
frame's top and bottom rows are drawn twice, so a frame enlarged shows no hairline of the one above or below it.
"""
import os
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))
fire = Image.open(os.path.join(here, 'fire.gif'))
strip = Image.new('RGB', (fire.width, (fire.height + 2) * fire.n_frames))
for i in range(fire.n_frames):
    fire.seek(i)
    frame = fire.convert('RGB')
    for dy in (0, 2, 1):
        strip.paste(frame, (0, i * (fire.height + 2) + dy))
colors = strip.getcolors(256)
if colors:
    strip = strip.quantize(len(colors), dither=Image.Dither.NONE)
strip.save(os.path.join(here, 'fire-frames.png'), optimize=True)
print(f'fire-frames.png: {strip.width} by {strip.height}, {fire.n_frames} frames of {fire.height} and its two edges, {fire.info.get("duration")} ms each')
