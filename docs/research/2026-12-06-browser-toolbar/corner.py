"""Record, written 2026-12-06. Joins shots.cjs's corner-*.png into 08-corner-coin.png, one above the other, and removes them."""
import glob, os
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__))
parts = sorted(glob.glob(os.path.join(here, 'corner-*.png')))
ims = [Image.open(p) for p in parts]
gap = 8
out = Image.new('RGB', (ims[0].width, sum(i.height for i in ims) + gap * (len(ims) - 1)), '#fff')
y = 0
for im in ims:
    out.paste(im, (0, y)); y += im.height + gap
out.save(os.path.join(here, '08-corner-coin.png'))
for p in parts: os.remove(p)
