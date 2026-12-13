"""Packs tune-set.py's PNG layers into the WebP files the stylesheet names (see README.md, "The build").

    python -I pack.py <layers-dir> <art-dir>

Run it over the layers of a full `tune-set.py` run (every layer and manifest.json must be there). Beside the pictures it writes licenses.json, and copies
manifest.json (which tune-set.py wrote from its layout table). The pictures are everything the folder holds apart from those two, and total at most 400 KB.

knob.webp is one row of the knob's frames, left to right; lamp-{v,h}.webp fade out toward their edges, so the lit patch has no seam on the plate;
wood-h.webp is wood-v.webp on its side, for the phone's panel, whose length is its width. glass.webp is white, with the luminance of the dome render as its alpha:
the render's floor is taken off, its edges softened, and its brightest point scaled to alpha 0.2.
"""
import json, os, shutil, sys
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
M = json.load(open(os.path.join(src, 'manifest.json')))
BUDGET = 400 * 1024                          # the folder's pictures, as art.test.ts holds them
GLASS_PEAK = M['glass']['peak']
PX = M['px']
load = lambda name: Image.open(os.path.join(src, name)).convert('RGBA')
def sized(im, name, w, h):
    """A layer is its frame in units times px: a partial run at another --px fails here, not on the page."""
    assert im.size == (round(w * PX), round(h * PX)), f'{name} is {im.size}, not {(round(w * PX), round(h * PX))} (px {PX}); pass the same --px on every run'
    return im
save = lambda im, name, q=88: im.save(os.path.join(out, name), 'WEBP', quality=q, alpha_quality=100, method=6)

kb = M['knob']['box']
frames = [sized(load(f'knob-{k:02d}.png'), f'knob-{k:02d}.png', kb, kb) for k in range(M['knob']['frames'])]
strip = Image.new('RGBA', (frames[0].width * len(frames), frames[0].height))
for k, f in enumerate(frames): strip.paste(f, (k * f.width, 0))
save(strip, 'knob.webp', 90)
save(sized(load('pointer.png'), 'pointer.png', kb, kb), 'pointer.webp', 92)
for kind in ('v', 'h'):
    save(sized(load(f'plate-{kind}.png'), f'plate-{kind}.png', *M['plates'][kind]['frame']), f'plate-{kind}.webp', 92)
    lamp = sized(load(f'lamp-{kind}.png'), f'lamp-{kind}.png', M['lamp']['box'], M['lamp']['box'])
    w = lamp.width
    mask = Image.new('L', (w, w), 0)
    ImageDraw.Draw(mask).ellipse((w * 0.1, w * 0.1, w * 0.9, w * 0.9), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(w * 0.06))
    lamp.putalpha(ImageChops.multiply(lamp.getchannel('A'), mask))
    save(lamp, f'lamp-{kind}.webp', 90)
save(sized(load('bezel.png'), 'bezel.png', M['bezel']['box'], M['bezel']['box']), 'bezel.webp', 92)
save(sized(load('grille.png'), 'grille.png', *M['grille']['frame']), 'grille.webp', 92)

# the shine: sRGB 8-bit render -> softened -> linear luminance -> floor off -> peak at 0.2
g = sized(Image.open(os.path.join(src, 'glass.png')).convert('RGB'), 'glass.png', 160, 120)
soft = np.asarray(g.filter(ImageFilter.GaussianBlur(4 * M['px'])), dtype=np.float64) / 255
lin = np.where(soft <= 0.04045, soft / 12.92, ((soft + 0.055) / 1.055) ** 2.4)
lum = lin @ np.array([0.2126, 0.7152, 0.0722])
lum -= lum.min()
alpha = np.rint(lum / lum.max() * GLASS_PEAK * 255).astype(np.uint8)
shine = Image.new('RGBA', g.size, (255, 255, 255, 0)); shine.putalpha(Image.fromarray(alpha, 'L'))
shine.save(os.path.join(out, 'glass.webp'), 'WEBP', lossless=True, exact=True, method=6)

wood = sized(load('wood.png').convert('RGB'), 'wood.png', 128, 256)
wood.save(os.path.join(out, 'wood-v.webp'), 'WEBP', quality=82, method=6)
wood.rotate(90, expand=True).save(os.path.join(out, 'wood-h.webp'), 'WEBP', quality=82, method=6)
shutil.copy(os.path.join(src, 'manifest.json'), os.path.join(out, 'manifest.json'))

pictures = sorted(f for f in os.listdir(out) if f.endswith('.webp'))
licenses = [{
    'files': pictures,
    'maker': 'Divided World',
    'terms': {'name': 'CC0 1.0', 'url': 'https://creativecommons.org/publicdomain/zero/1.0/'},
    'source': 'docs/research/2026-12-13-tune-it-out-renders/tune-set.py',
    'work': "Tune It Out's set, pre-rendered: the knob's strip and pointer, the control plate and its lamp, the grille and its coin, the screen's bezel and glass, the veneer",
    'note': "Rendered in Blender (bpy) by tune-set.py and packed with Pillow by pack.py. The lettering is set in Barlow Condensed (SIL OFL 1.1); the font itself is not shipped.",
}]
with open(os.path.join(out, 'licenses.json'), 'w') as f:
    json.dump(licenses, f, indent=2); f.write('\n')
total = 0
for f in sorted(os.listdir(out)):
    n = os.path.getsize(os.path.join(out, f)); total += n if f.endswith('.webp') else 0
    print(f'{n:>8} {f}')
print(f'{total:>8} pictures in all (budget {BUDGET})')
