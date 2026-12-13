"""
The chair's wear, authored: one picture per part, laid flat on the part (its own x and y), RGB what the surface is multiplied by (grime,
rubber marks, the dark side of a scratch) and alpha where the finish is worn through to the metal under it. Not a formula over every
surface: each mark is put where a ringside chair takes it.  python -I wear.py <out.png>
"""
import math, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
S = 6                                   # px a unit
rs = np.random.RandomState(4)
PARTS = {'chair-back': (46, 90), 'chair-seat': (42, 38), 'chair-rear': (42, 58)}

def cloud(w, h, lo, hi, stretch=1.0):
    n = 512; f = np.fft.fft2(rs.rand(n, n)); ky, kx = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n, indexing='ij')
    k = np.hypot(kx * stretch, ky); g = np.real(np.fft.ifft2(f * ((k >= lo) & (k <= hi)))); g = (g - g.min()) / (g.max() - g.min())
    return np.asarray(Image.fromarray((g * 255).astype('uint8')).resize((w, h), Image.BICUBIC)) / 255.0

def rim(w, h, r):
    """How far inside a rounded rectangle each pixel is, in units (negative outside)."""
    y, x = np.mgrid[0:h * S, 0:w * S]; x = np.abs((x + 0.5) / S - w / 2); y = np.abs((y + 0.5) / S - h / 2)
    qx, qy = x - (w / 2 - r), y - (h / 2 - r)
    return -(np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r)

def scratches(w, h, marks):
    """Thin lines worn to the metal, each with its dark side: (x, y, angle, length, bend) in units."""
    bright = Image.new('L', (w * S, h * S), 0); dark = Image.new('L', (w * S, h * S), 0)
    for x, y, a, ln, bend, wide in marks:
        pts = [((x + t * ln * math.cos(a) + bend * math.sin(math.pi * t) * -math.sin(a)) * S, (y + t * ln * math.sin(a) + bend * math.sin(math.pi * t) * math.cos(a)) * S) for t in np.linspace(0, 1, 14)]
        ImageDraw.Draw(bright).line(pts, fill=255, width=max(1, round(wide * S)))
        ImageDraw.Draw(dark).line([(px + 0.25 * S, py + 0.3 * S) for px, py in pts], fill=255, width=max(1, round(wide * S)))
    f = lambda im, b: np.asarray(im.filter(ImageFilter.GaussianBlur(b))) / 255.0
    return f(bright, 0.6), f(dark, 1.0)

def sheet(w, h, r, sat, hits):
    """A painted sheet: chipped at its rim, rubbed through where it is sat on or struck, scratched, and grimy toward its edges."""
    inside = rim(w, h, r)
    fine, mid, broad = cloud(w * S, h * S, 30, 110), cloud(w * S, h * S, 6, 30, stretch=0.35), cloud(w * S, h * S, 1, 5)
    chips = np.clip((fine * 0.6 + mid * 0.4 - 0.34 - 0.2 * np.clip(inside / 2.2, 0, 1)) / 0.07, 0, 1) * (inside < 3.5)
    y, x = np.mgrid[0:h * S, 0:w * S]; x = (x + 0.5) / S; y = (y + 0.5) / S
    rub = np.zeros_like(fine)
    for cx, cy, rx, ry, much in sat:
        rub = np.maximum(rub, np.clip(much * np.exp(-((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2) + 0.55 * mid - 0.62, 0, 1) / 0.12)
    marks = []
    for cx, cy, n, reach in hits:
        for _ in range(n): a = rs.rand() * math.tau; marks.append((cx + rs.randn() * 1.5, cy + rs.randn() * 1.5, a, reach * (0.4 + rs.rand()), rs.randn() * 0.8, 0.3))
    for _ in range(7): marks.append((rs.rand() * w, rs.rand() * h, 0.5 + rs.randn() * 0.25, 10 + rs.rand() * 22, rs.randn() * 1.5, 0.28))
    bright, dark = scratches(w, h, marks)
    worn = np.clip(np.maximum(np.maximum(chips, np.clip(rub, 0, 1) * 0.85), bright), 0, 1)
    shade = (1 - 0.3 * np.clip(1 - inside / 5, 0, 1) * broad * 1.6) * (1 - 0.45 * dark * (1 - bright)) * (0.86 + 0.14 * broad)
    return worn, np.clip(shade, 0, 1)

def tubes(w, h, low):
    """Chrome tube: dulled in streaks along its length, worst near the feet (`low`, the y the feet are at), and scuffed dark here and there."""
    streak = cloud(w * S, h * S, 8, 60, stretch=6.0); broad = cloud(w * S, h * S, 1, 6)
    y = (np.mgrid[0:h * S, 0:w * S][0] + 0.5) / S
    near = np.clip(1 - np.abs(y - low) / 30, 0, 1)
    worn = np.clip((streak + 0.25 * near + 0.2 * broad - 0.72) / 0.1, 0, 1)
    return worn, 1 - 0.3 * np.clip((broad - 0.55) / 0.2, 0, 1)

def part(name):
    w, h = PARTS[name]
    if name == 'chair-seat': worn, shade = sheet(w, h, 5, [(21, 17, 12, 9, 1.15), (10, 30, 6, 4, 0.9)], [(30, 8, 5, 9)])
    else:
        worn, shade = tubes(w, h, h)
        if name == 'chair-back':     # the backrest is the top 26 of the 90: it is what the chair is swung by, and what lands
            bw, bs = sheet(42, 26, 5, [(14, 12, 9, 6, 1.1)], [(29, 13, 9, 11), (9, 7, 4, 6)])
            worn[0:26 * S, 2 * S:44 * S] = bw; shade[0:26 * S, 2 * S:44 * S] = bs
    rgb = (np.dstack([shade, shade * 0.99, shade * 0.97]) * 255).astype('uint8')
    return Image.fromarray(np.dstack([rgb, (worn * 255).astype('uint8')]), 'RGBA')

W = sum(w for w, _ in PARTS.values()) * S; H = max(h for _, h in PARTS.values()) * S
atlas = Image.new('RGBA', (W, H), (255, 255, 255, 0)); x = 0; rects = {}
for name, (w, h) in PARTS.items():
    atlas.paste(part(name), (x, 0)); rects[name] = [x / W, 0, w * S / W, h * S / H, w, h]; x += w * S
atlas.save(sys.argv[1])
import json; json.dump(rects, open(sys.argv[1].replace('.png', '.json'), 'w'))
