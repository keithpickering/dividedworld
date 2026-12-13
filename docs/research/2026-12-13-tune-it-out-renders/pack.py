"""Packs tune-set.py's PNG layers into the WebP files the mock loads (see README.md).

    python -I pack.py <layers-dir> <art-dir>

knob.webp is one row of the knob's frames, left to right; lamp-{v,h}.webp fade out toward their edges, so the lit patch has no seam on the plate;
wood-h.webp is wood-v.webp on its side, for the phone's panel, whose length is its width. layout.json is copied beside them.
"""
import json, os, shutil, sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
L = json.load(open(os.path.join(src, 'layout.json')))
load = lambda name: Image.open(os.path.join(src, name)).convert('RGBA')
save = lambda im, name, q=88: im.save(os.path.join(out, name), 'WEBP', quality=q, alpha_quality=100, method=6)

frames = [load(f'knob-{k:02d}.png') for k in range(L['frames'])]
strip = Image.new('RGBA', (frames[0].width * len(frames), frames[0].height))
for k, f in enumerate(frames): strip.paste(f, (k * f.width, 0))
save(strip, 'knob.webp')
save(load('pointer.png'), 'pointer.webp', 92)
for kind in ('v', 'h'):
    save(load(f'plate-{kind}.png'), f'plate-{kind}.webp', 90)
    lamp = load(f'lamp-{kind}.png')
    w = lamp.width
    mask = Image.new('L', (w, w), 0)
    ImageDraw.Draw(mask).ellipse((w * 0.1, w * 0.1, w * 0.9, w * 0.9), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(w * 0.06))
    lamp.putalpha(ImageChops.multiply(lamp.getchannel('A'), mask))
    save(lamp, f'lamp-{kind}.webp', 90)
for name in ('bezel', 'grille'): save(load(f'{name}.png'), f'{name}.webp', 90)
wood = load('wood.png').convert('RGB')
wood.save(os.path.join(out, 'wood-v.webp'), 'WEBP', quality=82, method=6)
wood.rotate(90, expand=True).save(os.path.join(out, 'wood-h.webp'), 'WEBP', quality=82, method=6)
shutil.copy(os.path.join(src, 'layout.json'), os.path.join(out, 'layout.json'))
for f in sorted(os.listdir(out)): print(f'{os.path.getsize(os.path.join(out, f)):>8} {f}')
