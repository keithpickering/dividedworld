"""Record, written 2026-12-06. Renders the toolbar mock's throbber, flip.webp: the card back's coin, cut from
instances/divided-world/ui/card-back/art.webp at its rim, turned about its upright in FRAMES steps, side by side in one
strip. Each frame's glow is drawn from that frame's own outline, so it narrows with the coin as it turns edge-on,
in the colors of the render's own glow round the coin (sampled just outside its rim). Past a quarter turn the coin
shows its face mirrored, as a CSS rotateY would. toolbar.js inlines the strip: after a change here, run this from the
repository's root and paste the new base64 into toolbar.js's `flip`."""
import math, os
from PIL import Image, ImageChops, ImageFilter

here = os.path.dirname(os.path.abspath(__file__))
art = Image.open(os.path.join(here, '../../../instances/divided-world/ui/card-back/art.webp')).convert('RGBA')
cx, cy, rc = 528, 846, 366          # the coin's center and rim in the render
FRAMES, WORK, OUT = 10, 512, 96     # the turn's steps; each frame drawn at WORK px square, saved at OUT
D = round(WORK * 0.72)              # the coin's width in a frame, leaving room round it for the glow

disc = art.crop((cx - rc, cy - rc, cx + rc, cy + rc))
m = Image.new('L', disc.size, 0)
px = m.load()
for y in range(disc.height):
    for x in range(disc.width):
        px[x, y] = round(255 * min(1, max(0, rc + 0.5 - math.hypot(x - rc + .5, y - rc + .5))))
disc.putalpha(m)
disc = disc.resize((D, D), Image.LANCZOS)

def glow(alpha, radius, color, strength):
    a = alpha.filter(ImageFilter.GaussianBlur(radius)).point(lambda v: min(255, round(v * strength)))
    layer = Image.new('RGBA', alpha.size, color + (0,))
    layer.putalpha(a)
    return layer

strip = Image.new('RGBA', (OUT * FRAMES, OUT), (0, 0, 0, 0))
for k in range(FRAMES):
    c = math.cos(2 * math.pi * k / FRAMES)
    w = max(2, round(D * abs(c)))
    face = disc if c >= 0 else disc.transpose(Image.FLIP_LEFT_RIGHT)
    face = face.resize((w, D), Image.LANCZOS)
    frame = Image.new('RGBA', (WORK, WORK), (0, 0, 0, 0))
    frame.alpha_composite(face, ((WORK - w) // 2, (WORK - D) // 2))
    shape = frame.getchannel('A')
    out = Image.new('RGBA', (WORK, WORK), (0, 0, 0, 0))
    out.alpha_composite(glow(shape, 46, (30, 110, 200), 1.8))   # the wide blue haze the render's glow fades into
    out.alpha_composite(glow(shape, 22, (46, 200, 225), 2.4))   # the cyan close round the rim
    out.alpha_composite(glow(shape, 6, (120, 245, 255), 1.6))   # a bright line hugging the rim
    out.alpha_composite(frame)
    strip.alpha_composite(out.resize((OUT, OUT), Image.LANCZOS), (k * OUT, 0))
strip.save(os.path.join(here, 'flip.webp'), quality=90)
