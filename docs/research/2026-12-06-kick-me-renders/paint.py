# The page's side of the Kick Me proof: paint the flat sheet (cardboard, lettering, prints, dirt) and wrap it over a render through its uv layer.
# Run: python -I paint.py -- <render-dir> <font.ttf> <out.png> [--seed N]
import bpy, sys, os, math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

argv = sys.argv[sys.argv.index('--') + 1:]
pos = [a for a in argv if not a.startswith('--')]
def opt(n, d, c=str): return c(argv[argv.index(n) + 1]) if n in argv else d
RD, FONT, OUTP = pos[0], pos[1], pos[2]
SEED = opt('--seed', 1, int)
TW, TH = 1000, 450

def load(path):
    im = bpy.data.images.load(path); im.colorspace_settings.name = 'Non-Color'
    w, h = im.size; a = np.array(im.pixels[:], np.float32).reshape(h, w, 4)[::-1]
    bpy.data.images.remove(im); return a
def lin(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
def noise(h, w, scale, rng, octaves=4):
    out = np.zeros((h, w), np.float32); amp = 1.0; tot = 0
    for o in range(octaves):
        sh = (max(2, int(h / scale * 2 ** o)), max(2, int(w / scale * 2 ** o)))
        n = Image.fromarray((rng.random(sh) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
        out += amp * (np.asarray(n, np.float32) / 255 - 0.5); tot += amp; amp *= 0.5
    return out / tot

# ---------------------------------------------------------------- the flat sheet: cardboard and lettering (the same on every sign)
def base_sheet():
    rng = np.random.default_rng(11)
    kraft = np.array([196, 152, 102], np.float32) / 255
    mott = noise(TH, TW, 120, rng, 5) * 0.10 + noise(TH, TW, 12, rng, 2) * 0.05
    flutes = 0.025 * np.sin(np.arange(TW)[None, :] / 16 * 2 * np.pi) * np.ones((TH, 1))
    specks = (rng.random((TH, TW)) > 0.996) * rng.uniform(-0.25, 0.1, (TH, TW))
    col = kraft[None, None, :] * (1 + mott + flutes + specks)[..., None]
    img = Image.fromarray(np.clip(col * 255, 0, 255).astype(np.uint8))
    # the marker: Gloria Hallelujah, a little tilted, written twice a hair apart so the strokes have a pen's unevenness
    ink = Image.new('L', (TW, TH), 0); d = ImageDraw.Draw(ink)
    size = 230
    ft = ImageFont.truetype(FONT, size)
    bb = d.textbbox((0, 0), 'KICK ME', font=ft)
    while bb[2] - bb[0] > TW - 130: size -= 6; ft = ImageFont.truetype(FONT, size); bb = d.textbbox((0, 0), 'KICK ME', font=ft)
    x0 = (TW - (bb[2] - bb[0])) / 2 - bb[0]; y0 = (TH - (bb[3] - bb[1])) / 2 - bb[1] - 18
    for dx, dy in ((0, 0), (2, 1), (-1, 2)): d.text((x0 + dx, y0 + dy), 'KICK ME', font=ft, fill=255, stroke_width=3)
    ink = ink.rotate(-3, resample=Image.BICUBIC, center=(TW / 2, TH / 2))
    ink = ink.filter(ImageFilter.GaussianBlur(1.1))
    a = np.asarray(ink, np.float32) / 255 * (0.92 + 0.08 * noise(TH, TW, 30, rng, 2)[..., None][..., 0])
    marker = np.array([22, 14, 12], np.float32) / 255
    base = np.asarray(img, np.float32) / 255
    base = base * (1 - a[..., None]) + marker * a[..., None]
    return base

# ---------------------------------------------------------------- a boot sole, drawn once at 340 px long: an alpha mask of its tread
def sole(rng, lugs='chevron'):
    L, Wd = 340, 140; m = Image.new('L', (Wd, L), 0); d = ImageDraw.Draw(m)
    d.ellipse((4, 0, Wd - 4, 170), fill=255); d.polygon([(10, 90), (Wd - 8, 90), (Wd - 22, 205), (24, 205)], fill=255)
    d.rounded_rectangle((20, 220, Wd - 18, L - 2), radius=40, fill=255)
    outline = np.asarray(m, np.float32) / 255
    t = Image.new('L', (Wd, L), 0); dt = ImageDraw.Draw(t)
    for y in range(8, L, 22):
        if 200 < y < 222: continue
        if lugs == 'chevron':
            dt.line([(8, y + 10), (Wd / 2, y), (Wd - 8, y + 10)], fill=255, width=10)
        else:
            for x in range(12, Wd, 26): dt.rectangle((x, y, x + 15, y + 12), fill=255)
    tread = np.asarray(t, np.float32) / 255
    rim = np.asarray(m.filter(ImageFilter.MinFilter(9)), np.float32) / 255
    return outline * np.maximum(tread, outline - rim)                       # the lugs, and the sole's rim

def stamp(sheet, rng, kick):
    """One kick, painted where its seed says: dirt pressed in by the sole, uneven, smeared along the kick, a scrape around it."""
    m = sole(rng, 'chevron' if rng.random() < 0.6 else 'block')
    h, w = m.shape
    press = np.clip(0.8 + 1.1 * noise(h, w, 60, rng, 3) + rng.uniform(-0.2, 0.2) + np.linspace(rng.uniform(-0.5, 0.3), rng.uniform(-0.3, 0.5), h)[:, None], 0, 1)
    a = m * press
    img = Image.fromarray((a * 255).astype(np.uint8))
    # a slide: part of the print smeared along the sole's length
    sm = img.filter(ImageFilter.BoxBlur(2)); img = Image.blend(img, sm, 0.4)
    ang = rng.uniform(0, 360); scale = rng.uniform(1.05, 1.25)
    img = img.resize((int(w * scale), int(h * scale)), Image.BICUBIC).rotate(ang, expand=True, resample=Image.BICUBIC)
    A = np.asarray(img, np.float32) / 255
    cx = rng.uniform(0.12, 0.88) * TW; cy = rng.uniform(0.1, 0.9) * TH
    x0, y0 = int(cx - A.shape[1] / 2), int(cy - A.shape[0] / 2)
    mud = np.array(rng.choice([[48, 33, 20], [58, 46, 34], [36, 29, 24]]), np.float32) / 255
    # the scrape first: the liner rubbed pale and fuzzy where the boot dragged
    scr = np.asarray(Image.fromarray((A * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(14)), np.float32) / 255
    paste(sheet, scr * 0.45 * np.clip(0.5 + noise(*scr.shape, 10, rng, 2) * 2, 0, 1), np.array([0.86, 0.74, 0.58]), x0, y0)
    # the slide: a fainter copy dragged a little along the kick, then the print itself
    dx, dy = rng.normal(0, 14, 2)
    paste(sheet, np.asarray(Image.fromarray((A * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3)), np.float32) / 255 * 0.45, mud, x0 + int(dx), y0 + int(dy))
    paste(sheet, A, mud, x0, y0)
    # a spray of grit off the toe
    for _ in range(int(rng.integers(6, 18))):
        r = rng.uniform(1.5, 5); px = cx + rng.normal(0, 90); py = cy + rng.normal(0, 60)
        g = Image.new('L', (24, 24), 0); ImageDraw.Draw(g).ellipse((12 - r, 12 - r, 12 + r, 12 + r), fill=255)
        paste(sheet, np.asarray(g.filter(ImageFilter.GaussianBlur(0.8)), np.float32) / 255 * 0.8, mud, int(px), int(py))

def splotch(sheet, rng):
    """One boo's worth of dirt: a soft blotch with a darker rim, sometimes a splatter."""
    r = rng.uniform(18, 55); n = int(r * 3)
    yy, xx = np.mgrid[-n:n, -n:n].astype(np.float32)
    ang = np.arctan2(yy, xx); rr = np.sqrt(xx ** 2 + yy ** 2)
    edge = r * (1 + 0.35 * noise(2 * n, 2 * n, 20, rng, 3) * 2)
    A = np.clip((edge - rr) / 4, 0, 1)
    rim = np.clip(1 - np.abs(edge - rr - 3) / 5, 0, 1)
    A = A * (0.25 + 0.2 * noise(2 * n, 2 * n, 14, rng, 2)) + rim * 0.25
    col = np.array(rng.choice([[90, 70, 48], [60, 52, 44], [110, 84, 52]]), np.float32) / 255
    paste(sheet, np.clip(A, 0, 1), col, int(rng.uniform(0, TW) - n), int(rng.uniform(0, TH) - n))

def paste(sheet, A, col, x0, y0):
    h, w = A.shape; X0, Y0 = max(0, x0), max(0, y0); X1, Y1 = min(TW, x0 + w), min(TH, y0 + h)
    if X1 <= X0 or Y1 <= Y0: return
    a = np.clip(A[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0, None], 0, 1)
    sheet[Y0:Y1, X0:X1] = sheet[Y0:Y1, X0:X1] * (1 - a) + col * a

# ---------------------------------------------------------------- wrap the sheet over a render
def wrap(sheet, st):
    shade = load(f'{RD}/shade-{st}.png'); uv = load(f'{RD}/uv-{st}.png'); tape = load(f'{RD}/tape-{st}.png'); shadow = load(f'{RD}/shadow-{st}.png')
    H, W = shade.shape[:2]
    have = uv[..., 3] > 0.5
    U = uv[..., 0].copy(); V = uv[..., 1].copy()
    # pixels the sign covers but whose one uv sample missed it take a neighbor's
    for _ in range(3):
        miss = (shade[..., 3] > 0.01) & ~have
        if not miss.any(): break
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            src = np.roll(np.roll(have, dy, 0), dx, 1); m = miss & src
            U[m] = np.roll(np.roll(U, dy, 0), dx, 1)[m]; V[m] = np.roll(np.roll(V, dy, 0), dx, 1)[m]; have = have | m; miss = miss & ~m
    sx = np.clip(U * (TW - 1), 0, TW - 1); sy = np.clip((1 - V) * (TH - 1), 0, TH - 1)
    x0 = np.floor(sx).astype(int); y0 = np.floor(sy).astype(int); x1 = np.minimum(x0 + 1, TW - 1); y1 = np.minimum(y0 + 1, TH - 1)
    fx = (sx - x0)[..., None]; fy = (sy - y0)[..., None]
    L = lin(sheet)
    alb = (L[y0, x0] * (1 - fx) + L[y0, x1] * fx) * (1 - fy) + (L[y1, x0] * (1 - fx) + L[y1, x1] * fx) * fy
    sa = shade[..., 3:4]
    light = lin(np.clip(shade[..., :3] / np.maximum(sa, 1e-6), 0, 1)) * 2       # straight -> linear, exposure back
    c = alb * light * sa                                                      # premultiplied sign
    # the shadow on the post, under it
    sha = shadow[..., 3:4] * 0.55
    pre = c + np.zeros(3) * sha * (1 - sa); A = sa + sha * (1 - sa)
    # tape over
    ta = tape[..., 3:4]; tc = lin(np.clip(tape[..., :3] / np.maximum(ta, 1e-6), 0, 1)) * ta
    pre = tc + pre * (1 - ta); A = ta + A * (1 - ta)
    return pre, A

def on(pre, A, bg):
    b = lin(np.array(bg, np.float32) / 255)
    return srgb(pre + b * (1 - A))

if __name__ == '__main__':
    stages = [0, 1, 2, 3]
    rng_k = [np.random.default_rng(SEED * 100 + k) for k in range(3)]
    rng_d = np.random.default_rng(SEED * 1000)
    sheet = base_sheet(); sheets = [sheet.copy()]
    boos = [0, 2, 5, 9]                                                      # dirt splotches shown at each stage, for the proof
    done = 0
    for k in range(3):
        stamp(sheet, rng_k[k], k)
        while done < boos[k + 1]: splotch(sheet, rng_d); done += 1
        sheets.append(sheet.copy())
    tiles = []
    for bg in ((246, 246, 240), (28, 28, 34)):
        row = []
        for st in stages:
            pre, A = wrap(sheets[st], st)
            img = on(pre, A, bg)
            # the post's top border, where the tape holds the sign: a line across the middle
            H, W = img.shape[:2]
            row.append((img * 255).astype(np.uint8))
        tiles.append(np.concatenate(row, 1))
    Image.fromarray(np.concatenate(tiles, 0)).save(OUTP)
    Image.fromarray((np.clip(sheets[3], 0, 1) * 255).astype(np.uint8)).save(OUTP.replace('.png', '-sheet.png'))
    print('wrote', OUTP)
