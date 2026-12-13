"""
Time Machine's tape noise: three small pictures in plain alpha, made from numbers alone (no render).

  python -I tape.py <out-dir>

`noise-band.webp`: the tracking band, torn white and dark streaks, strongest along its middle; it tiles across.
`noise-foot.webp`: the head-switching noise along the bottom edge of a played tape; it tiles across.
`grain.webp`: a tile of fine snow at a few percent.
Needs numpy and pillow.
"""
import sys, os
import numpy as np
from PIL import Image

OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(1985)

def streaks(w, h, run, white):
    """Rows of runs: each row is made of stretches of one value, `run` px long on average, so the noise is torn sideways as tape noise is."""
    a = np.zeros((h, w)); v = np.zeros((h, w))
    for y in range(h):
        x = 0
        while x < w:
            n = max(1, int(rng.exponential(run)))
            v[y, x:x + n] = 1.0 if rng.random() < white else 0.0
            a[y, x:x + n] = rng.random() ** 1.5
            x += n
    return v, a

def save(v, a, name):
    h, w = v.shape
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[..., :3] = (v * 255)[..., None]; out[..., 3] = np.clip(a, 0, 1) * 255
    Image.fromarray(out, 'RGBA').save(os.path.join(OUT, name), lossless=True, method=6)
    print(name, os.path.getsize(os.path.join(OUT, name)))

# the tracking band: 512 by 28 at twice the density it is drawn at
W, H = 1024, 56
v, a = streaks(W, H, 14, 0.72)
env = np.exp(-((np.arange(H) - H / 2) / (H * 0.22)) ** 2)[:, None]
a = a * env * 0.9
a[:, :] *= (rng.random((H, 1)) > 0.25)          # some rows drop out whole
save(v, a, 'noise-band.webp')

# the foot: 512 by 9, denser, leaning dark, strongest at the very bottom
W, H = 1024, 18
v, a = streaks(W, H, 30, 0.5)
a = a * (np.linspace(0.15, 1, H) ** 1.5)[:, None] * 0.85
save(v, a, 'noise-foot.webp')

# the grain: 128 by 128, single px snow
g = rng.random((256, 256))
v = (rng.random((256, 256)) > 0.5).astype(float)
a = np.where(g > 0.82, 0.07, 0.0) * rng.random((256, 256))
save(v, a * 1.6, 'grain.webp')
