"""
The end card's flames: a small simulation of burning gas, drawn in a 2000s web GIF's colors.

    python3 flames.py [--out DIR] [--seed N]      (needs numpy, scipy and pillow)

Gas rises off a burning floor in a box that wraps at its sides, so the strip tiles. Each step moves the gas along its own flow, lets heat lift it,
sharpens its curls (vorticity confinement) and makes the flow whole again (no divergence, by Fourier transform). What burns is one number: 1 where the gas leaves
the floor, burning down as it rises; the picture is that number through a fire palette.

Each frame's top and bottom rows are drawn twice, so a frame enlarged (skins.css) shows no hairline of the one above or below it.
"""
import argparse, os
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter
from PIL import Image

ap = argparse.ArgumentParser(); ap.add_argument('--out', default=os.path.dirname(os.path.abspath(__file__))); ap.add_argument('--seed', type=int, default=11)
ap.add_argument('--lift', type=float, default=.75); ap.add_argument('--burn', type=float, default=1.75); ap.add_argument('--curl', type=float, default=.1); ap.add_argument('--colors', type=int, default=64); ap.add_argument('--wind', type=float, default=1.35)
a = ap.parse_args()
W, H, SHOWN = 640, 320, 200          # the box, and how much of it above the floor is in the picture
FRAMES, FPS, SUB, WARM = 36, 30, 4, 45     # frames kept, their rate, steps in each, and frames run before the first is kept
FLOOR = 24                           # rows under the picture, where the gas is let in
rng = np.random.default_rng(a.seed)
dt = 1 / (FPS * SUB)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)     # y goes up
kx = 2 * np.pi * np.fft.rfftfreq(W); ky = 2 * np.pi * np.fft.fftfreq(H)
KX, KY = np.meshgrid(kx, ky); K2 = KX**2 + KY**2; K2[0, 0] = 1

RISE = 0  # set below
def move(f, u, v):
    return map_coordinates(f, [np.clip(yy - (v + RISE) * dt, 0, H - 1), xx - u * dt], order=1, mode='grid-wrap')
def whole(u, v):
    U, V = np.fft.rfft2(u), np.fft.rfft2(v); D = (KX * U + KY * V) / K2
    return np.fft.irfft2(U - KX * D, s=(H, W)), np.fft.irfft2(V - KY * D, s=(H, W))
def noise(size):
    n = gaussian_filter(rng.standard_normal(W), size, mode='wrap'); return n / n.std()

u = np.zeros((H, W)); v = np.zeros((H, W)); heat = np.zeros((H, W))
beds = [(noise(34), noise(34), 4), (noise(9), noise(9), 10), (noise(4), noise(4), 17)]   # the floor burns unevenly, and the uneven places wander
# The draft: the air over a wide fire rises faster the higher it is, which pulls every puff out into a tongue.
RISE = a.wind * (130 + 420 * np.clip((yy - FLOOR) / 150, 0, 1))
top = np.clip((yy - (H - 60)) / 60, 0, 1)
frames, t = [], 0.0
for f in range(WARM + FRAMES):
    for _ in range(SUB):
        bed = sum(w * (p * np.cos(s * t) + q * np.sin(s * t)) for (p, q, s), w in zip(beds, (.4, .7, .4)))
        src = np.clip(.84 + .42 * bed, .12, 1.15)
        r = np.exp(-((yy - FLOOR + 4) / 9) ** 2)
        heat = np.maximum(heat, r * src[None, :])
        v += dt * a.lift * 2600 * np.clip(heat, 0, 1) ; v += dt * 900 * r * src[None, :]
        w = np.gradient(v, axis=1) - np.gradient(u, axis=0); m = np.abs(w)
        gy, gx = np.gradient(gaussian_filter(m, 1, mode='wrap')); l = np.hypot(gx, gy) + 1e-3
        u += dt * a.curl * 55 * (gy / l) * w; v -= dt * a.curl * 55 * (gx / l) * w
        u *= 1 - 1.2 * dt; v *= 1 - 1.2 * dt; u *= 1 - top * .2; v *= 1 - top * .2
        v[:FLOOR - 12] = 0; u[:FLOOR - 12] = 0
        u, v = whole(u, v)
        heat, u, v = move(heat, u, v), move(u, u, v), move(v, u, v)
        heat = np.clip(heat - dt * a.burn * (1.5 + 1.6 * (1 - heat)), 0, None) * (1 - top * .3)
        t += dt
    if f >= WARM: frames.append((heat[FLOOR:FLOOR + SHOWN] * np.clip((SHOWN - np.arange(SHOWN)) / 50, 0, 1)[:, None])[::-1])

stops = [(0, (0, 0, 0)), (.07, (44, 0, 0)), (.20, (140, 8, 0)), (.38, (222, 44, 0)), (.58, (255, 112, 0)), (.80, (255, 190, 20)), (1.0, (255, 240, 96)), (1.1, (255, 252, 190))]
xs = [s for s, _ in stops]
def paint(h):
    h = np.clip(h ** 1.25 * .98, 0, 1.1); return np.stack([np.interp(h, xs, [c[i] for _, c in stops]) for i in range(3)], -1)
strip = Image.fromarray(np.concatenate([paint(h) for h in frames]).round().astype(np.uint8))
strip = strip.quantize(a.colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
rows = np.pad(np.asarray(strip).reshape(FRAMES, SHOWN, W), ((0, 0), (1, 1), (0, 0)), 'edge').reshape(-1, W)
edged = Image.fromarray(rows); edged.putpalette(strip.getpalette()); strip = edged
os.makedirs(a.out, exist_ok=True); p = os.path.join(a.out, 'flames.png'); strip.save(p, optimize=True)
print(p, strip.size, os.path.getsize(p), 'speed', float(np.abs(v).max()))
