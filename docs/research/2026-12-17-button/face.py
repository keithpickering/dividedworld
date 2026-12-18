# Draws the face printed on the "I Really Wish I Weren't Here Right Now!" button: python3 face.py <Some Time Later.otf> face.png
import sys
from PIL import Image, ImageDraw, ImageFont
font_path, out = sys.argv[1], sys.argv[2]
N = 2048
BG = (246, 160, 240)      # lavender-pink face (brighter and more saturated than the reference: the rig's AgX view mutes it)
INK = (118, 22, 176)      # purple ink
EDGE = (74, 8, 116)       # darker purple outline on the ink
img = Image.new('RGB', (N, N), BG)
d = ImageDraw.Draw(img)
# The face's printable circle is the middle of the texture: radius FACE px (the dome's edge).
TRACK = 0.09              # extra space between letters, as a fraction of the line's size
GAP = 0.07                # the space between one line's ink and the next's, as a fraction of FACE: the same for every pair
FACE = 0.80 * N / 2
lines = [("I", 255), ("REALLY WISH", 212), ("I WEREN'T", 236), ("HERE", 365), ("RIGHT NOW!", 200)]


def set_line(text, size):
    """The line drawn alone, cropped to its ink (the stroke included), so lines of any size stack by what is printed."""
    f = ImageFont.truetype(font_path, size)
    track = TRACK * size
    total = sum(f.getlength(c) for c in text) + track * (len(text) - 1)
    layer = Image.new('RGBA', (int(total + size * 2), size * 3), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    x = size
    for c in text:
        d.text((x, size * 1.5), c, font=f, fill=INK, anchor='lm', stroke_width=int(size * 0.035), stroke_fill=EDGE)
        x += f.getlength(c) + track
    return layer.crop(layer.getbbox())


img = Image.new('RGB', (N, N), BG)
set_lines = [set_line(t, s) for t, s in lines]
gap = GAP * FACE
y = N / 2 - (sum(l.height for l in set_lines) + gap * (len(set_lines) - 1)) / 2
for l in set_lines:
    img.paste(l, (round(N / 2 - l.width / 2), round(y)), l)
    y += l.height + gap
img.save(out)
