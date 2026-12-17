# Draws the face printed on the "I Really Wish I Weren't Here" button: python3 face.py <Some Time Later.otf> face.png
import sys
from PIL import Image, ImageDraw, ImageFont
font_path, out = sys.argv[1], sys.argv[2]
N = 2048
BG = (236, 146, 230)      # lavender-pink face (saturated past the reference: the rig's AgX view desaturates)
INK = (118, 22, 176)      # purple ink
EDGE = (74, 8, 116)       # darker purple outline on the ink
img = Image.new('RGB', (N, N), BG)
d = ImageDraw.Draw(img)
# The face's printable circle is the middle of the texture: radius FACE px (the dome's edge).
TRACK = 0.09
FACE = 0.80 * N / 2
lines = [("I", 255, -0.66), ("REALLY WISH", 212, -0.39), ("I WEREN'T", 236, -0.09), ("HERE", 365, 0.25), ("RIGHT NOW!", 200, 0.59)]
for text, size, y in lines:
    f = ImageFont.truetype(font_path, size)
    cx, cy = N / 2, N / 2 + y * FACE
    track = TRACK * size  # extra space between letters
    total = sum(f.getlength(c) for c in text) + track * (len(text) - 1)
    x = cx - total / 2
    for c in text:
        d.text((x, cy), c, font=f, fill=INK, anchor='lm', stroke_width=int(size * 0.035), stroke_fill=EDGE)
        x += f.getlength(c) + track
img.save(out)
