"""Heads Will Roll's backdrop, a draft: deep space made from seeded noise (no render, no photograph). Two pictures:
space.webp, the dark sky with its dust clouds and faint stars, and stars.webp, the bright stars alone on a clear ground, which the page may slide
slowly over the sky. Run: python -I space.py <out folder>"""
import sys
import numpy as np
from PIL import Image, ImageFilter

W, H = 1280, 720
# The most a cloud's relative luminance may be: 4.5 to 1 under #f2f5ff (luminance 0.905) is 0.162; a little under it for the grain and the codec.
MOST = 0.14
rng = np.random.default_rng(1969)

def fbm(octaves, base):
    out = np.zeros((H, W), np.float32)
    amp, total = 1.0, 0.0
    for o in range(octaves):
        n = base * 2 ** o
        g = rng.random((max(2, n * H // W), n), dtype=np.float32)
        img = Image.fromarray((g * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC).filter(ImageFilter.GaussianBlur(W / n / 5))
        out += np.asarray(img, np.float32) / 255 * amp
        total += amp
        amp *= 0.5
    out /= total
    lo, hi = np.percentile(out, 2), np.percentile(out, 98)
    return np.clip((out - lo) / (hi - lo), 0, 1)

def stars(count, lo, hi, big):
    a = np.zeros((H, W, 4), np.float32)
    xs, ys = rng.integers(0, W, count), rng.integers(0, H, count)
    level = lo + (hi - lo) * rng.random(count) ** 3
    tint = np.array([[1, 1, 1], [0.8, 0.88, 1], [1, 0.9, 0.75], [1, 0.8, 0.8]], np.float32)[rng.integers(0, 4, count)]
    for x, y, l, t in zip(xs, ys, level, tint):
        a[y, x, :3] = t
        a[y, x, 3] = max(a[y, x, 3], l)
        if big and l > 0.75:
            for dx, dy, k in ((1, 0, .5), (-1, 0, .5), (0, 1, .5), (0, -1, .5), (2, 0, .18), (-2, 0, .18), (0, 2, .18), (0, -2, .18)):
                xx, yy = (x + dx) % W, (y + dy) % H
                if a[yy, xx, 3] < l * k:
                    a[yy, xx, :3] = t
                    a[yy, xx, 3] = l * k
    return a

def main(out):
    cloud, warm, lanes = fbm(6, 5), fbm(5, 3), fbm(6, 7)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    band = np.exp(-(((yy - H * 0.5) - (xx - W / 2) * 0.25) / (H * 0.34)) ** 2)
    dust = np.clip(band * 0.75 + (cloud - 0.55) * 1.5, 0, 1) ** 1.3
    dark = np.clip((lanes - 0.52) * 4, 0, 1)
    dust *= 1 - 0.8 * dark
    sky = np.zeros((H, W, 3), np.float32)
    sky += np.array([6, 9, 26], np.float32)
    # Color: four fields of noise each pull the dust toward one hue (blue, teal, magenta, rust), so no one color holds the sky; the densest knots glow warm.
    hues = np.array([[30, 52, 136], [16, 104, 112], [124, 36, 96], [142, 66, 34]], np.float32)
    pulls = np.stack([fbm(4, 3) for _ in hues], -1) ** 3
    pulls /= pulls.sum(-1, keepdims=True)
    sky += dust[..., None] * (pulls @ hues)
    sky += (np.clip((cloud - 0.72) * 4, 0, 1) * band)[..., None] * np.array([70, 58, 40], np.float32)
    # The words are drawn over this in #f2f5ff and must keep 4.5 to 1 everywhere, so the clouds' luminance is held to MOST (the stars are specks and are not).
    lin = np.where(sky / 255 <= 0.04045, sky / 255 / 12.92, ((sky / 255 + 0.055) / 1.055) ** 2.4)
    lum = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    over = np.maximum(1, lum / MOST)[..., None] ** (1 / 2.2)
    sky = sky / over
    faint = stars(2200, 0.12, 0.7, False)
    sky = sky * (1 - faint[..., 3:]) + faint[..., :3] * 255 * faint[..., 3:]
    sky += (rng.random((H, W, 1), dtype=np.float32) - 0.5) * 3
    Image.fromarray(np.clip(sky, 0, 255).astype(np.uint8)).save(f'{out}/space.webp', quality=82, method=6)
    bright = stars(150, 0.5, 1, True)
    img = Image.fromarray((np.clip(bright, 0, 1) * 255).astype(np.uint8), 'RGBA')
    glow = img.filter(ImageFilter.GaussianBlur(1.6))
    Image.alpha_composite(glow, img).save(f'{out}/stars.webp', quality=88, method=6)

main(sys.argv[1])
