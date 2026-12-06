# Kick Me renders (docs/plans/2026-12-06-kick-me-renders-plan.md, Task 3). Grown from the prototype sign.py and paint.py.
#   python -I kick-me.py -- <out-dir> [--samples 64] [--only rest|kick1|kick2|kick3] [--check] [--exposure 2]
# Writes <out-dir>/{rest,kick1,kick2,kick3}-{shade,uv,tape,shadow}.webp (each a horizontal strip of frames), sheet.webp (the flat
# cardboard with its lettering), soles.webp, splotches.webp, grain.webp and manifest.json. With --check it renders rest stage 1 directly with
# the board textured by the flat sheet, composites the packed layers with the page's arithmetic and exits 1 when the mean difference is
# above 6/255; --check --exposure 1 composites with the wrong factor, the check's red run. Needs `pip install bpy pillow` (Blender as a module)
# and fonts/GloriaHallelujah.ttf beside this script (the sheet's lettering). What the proofs settled about the sign's geometry and light is in
# README.md, "What the proofs settled".
# Notes:
#   --only rewrites the static files (sheet, soles, splotches, grain) too, and needs the out-dir's manifest.json from a full run (it keeps the
#   other sheets' reach and the stages in it). The render is seeded (cycles seed 0, not animated), so a re-run on the same machine and bpy is repeatable.
#   --check renders rest stage 1 only (a still, unrotated sign; no press, hang or torn tape) and writes its comparison image (the direct render on
#   the left, the page's wrap on the right) to the system temp folder, printing the path; it writes nothing into <out-dir> but a scratch _tmp,
#   removed on exit. Its red run, --check --exposure 1, and both means are recorded in the README. It does not exercise the kick frames.
#
# What a frame is: the sign (2 x 0.9 world units, 320 px wide) with its tape and its shadow on the post, in a frame the same for every sheet.
#   shade   the sign as white matte board, lit, exposure -1 (the page multiplies by 2), straight alpha = coverage. Lossy WebP, lossless alpha.
#   uv      where each pixel lies on the flat sheet, 12 bits each, packed R = u>>4, G = v>>4, B = (u&15)*16 + (v&15); u = n/4095 (to the sheet's
#           last texel), v up. Lossless, opaque; an uncovered pixel is (0, 0, 0) and a covered one never is (u and v are held at 1 or more).
#   tape    the tape alone, the sign held out, exposure 0. Lossy WebP, lossless alpha.
#   shadow  the sign's and tape's shadow on the post: black, alpha is the final strength (0.55 of the catcher's, baked in).
# The page wraps the sheet: each pixel samples the sheet (bilinear, in linear light, at u*(w-1), (1-v)*(h-1)), times shade x 2, the shadow under,
# the tape over, straight alpha in sRGB (paint.py's wrap).
import bpy, bmesh, sys, os, io, json, math, time, shutil, atexit, tempfile
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from mathutils import Vector, Matrix

T0 = time.time()
HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
pos = [a for a in argv if not a.startswith('--')]
def opt(n, d, c=str): return c(argv[argv.index(n) + 1]) if n in argv else d
OUT = pos[0]; os.makedirs(OUT, exist_ok=True)
SAMPLES = opt('--samples', 64, int)
ONLY = opt('--only', None)
CHECK = '--check' in argv
CHECK_EXPOSURE = opt('--exposure', 2, float)
EXPOSURE = 2                                  # the factor the shade layer is stored under (render exposure -1), multiplied back by the page
FONT = os.path.join(HERE, 'fonts', 'GloriaHallelujah.ttf')
SHADOW_STRENGTH = 0.55                        # the shadow layer's alpha is the catcher's times this
PPU = 160                                     # pixels per world unit: the sign (2 units) is 320 px, twice the 160 css px the page draws it at most
SW, SH, TH = 2.0, 0.9, 0.022                  # the sign, and the board's thickness
FW_PX, FH_PX = 432, 304                       # the frame: 2.7 x 1.9 units
TOP_U = 0.70                                  # world units above the border line (y = 0) that the frame holds: the sun is low and its shadow falls up and right
BORDER = round(TOP_U * PPU)                   # the border line's row in the frame
SHEET_W, SHEET_H = 800, 360                   # the flat sheet: the sign's 2 : 0.9

# ---------------------------------------------------------------- shared helpers
def lin(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
def noise(h, w, scale, rng, octaves=4):
    out = np.zeros((h, w), np.float32); amp = 1.0; tot = 0
    for o in range(octaves):
        sh = (max(2, int(h / scale * 2 ** o)), max(2, int(w / scale * 2 ** o)))
        n = Image.fromarray((rng.random(sh) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
        out += amp * (np.asarray(n, np.float32) / 255 - 0.5); tot += amp; amp *= 0.5
    return out / tot
def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def webp_lossless(img):
    b = io.BytesIO(); img.save(b, 'WEBP', lossless=True, quality=100, method=6); return b.getvalue()

# ---------------------------------------------------------------- the flat sheet: cardboard and lettering (the same on every sign)
def base_sheet():
    TW, TH_ = SHEET_W, SHEET_H
    rng = np.random.default_rng(11)
    kraft = np.array([196, 152, 102], np.float32) / 255
    mott = noise(TH_, TW, 96, rng, 4) * 0.10 + noise(TH_, TW, 10, rng, 2) * 0.025
    flutes = 0.022 * np.sin(np.arange(TW)[None, :] / 13 * 2 * np.pi) * np.ones((TH_, 1))
    specks = (rng.random((TH_, TW)) > 0.9975) * rng.uniform(-0.2, 0.08, (TH_, TW))
    col = kraft[None, None, :] * (1 + mott + flutes + specks)[..., None]
    img = Image.fromarray(np.clip(col * 255, 0, 255).astype(np.uint8))
    # the marker: Gloria Hallelujah, a little tilted, written three times a hair apart so the strokes have a pen's unevenness
    ink = Image.new('L', (TW, TH_), 0); d = ImageDraw.Draw(ink)
    size = 184; ft = ImageFont.truetype(FONT, size)
    bb = d.textbbox((0, 0), 'KICK ME', font=ft)
    while bb[2] - bb[0] > TW - 104: size -= 4; ft = ImageFont.truetype(FONT, size); bb = d.textbbox((0, 0), 'KICK ME', font=ft)
    x0 = (TW - (bb[2] - bb[0])) / 2 - bb[0]; y0 = (TH_ - (bb[3] - bb[1])) / 2 - bb[1] - 14
    for dx, dy in ((0, 0), (2, 1), (-1, 2)): d.text((x0 + dx, y0 + dy), 'KICK ME', font=ft, fill=255, stroke_width=2)
    ink = ink.rotate(-3, resample=Image.BICUBIC, center=(TW / 2, TH_ / 2)).filter(ImageFilter.GaussianBlur(0.9))
    a = np.asarray(ink, np.float32) / 255 * (0.92 + 0.08 * noise(TH_, TW, 24, rng, 2))
    marker = np.array([22, 14, 12], np.float32) / 255
    base = np.asarray(img, np.float32) / 255
    base = base * (1 - a[..., None]) + marker * a[..., None]
    return Image.fromarray(np.clip(base * 255 + 0.5, 0, 255).astype(np.uint8))

# ---------------------------------------------------------------- sprites: boot soles, dirt splotches, a grain
SOLE_CELL = (120, 280); SOLE_LEN = 270; SS = 3
def sole_outline(ss=SS):
    """A left boot's footprint, toe up, as a filled mask at ss x: outer edge a little rounder than the inner one, which takes the arch."""
    w, h = SOLE_CELL[0] * ss, SOLE_CELL[1] * ss
    ys = np.linspace(0, 1, 1200)
    outer = np.interp(ys, [0, .02, .06, .14, .27, .42, .55, .63, .70, .80, .90, .97, 1], [0, 24, 40, 48, 51, 47, 39, 36, 39, 41, 37, 25, 0])
    inner = np.interp(ys, [0, .02, .06, .14, .27, .42, .55, .63, .70, .80, .90, .97, 1], [0, 24, 38, 44, 46, 36, 21, 19, 27, 34, 33, 23, 0])
    k = np.exp(-np.linspace(-3, 3, 41) ** 2 / 2); k /= k.sum()
    outer = np.convolve(np.pad(outer, 20, mode='edge'), k, 'valid')[:1200]; inner = np.convolve(np.pad(inner, 20, mode='edge'), k, 'valid')[:1200]
    cx = SOLE_CELL[0] / 2 + 3 * np.sin(np.pi * ys)                         # the foot's axis bows a little outward
    y0 = (SOLE_CELL[1] - SOLE_LEN) / 2
    py = (y0 + ys * SOLE_LEN) * ss
    pts = [((cx[i] + outer[i]) * ss, py[i]) for i in range(0, 1200, 6)] + [((cx[i] - inner[i]) * ss, py[i]) for i in range(1199, -1, -6)]
    m = Image.new('L', (w, h), 0); ImageDraw.Draw(m).polygon(pts, fill=255)
    return m, (cx, outer, inner, ys, y0)
def erode(m, px, ss=SS): return m.filter(ImageFilter.MinFilter(2 * (px * ss // 2) + 1))
def sole_work_boot():
    m, (cx, outer, inner, ys, y0) = sole_outline(); w, h = m.size
    body = np.asarray(m, np.float32) / 255
    rim = body - np.asarray(erode(m, 6), np.float32) / 255
    lugs = Image.new('L', (w, h), 0); d = ImageDraw.Draw(lugs)
    yy = lambda f: (y0 + f * SOLE_LEN) * SS
    for zone, (fa, fb) in enumerate(((0.07, 0.52), (0.69, 0.94))):
        row = 0; y = yy(fa)
        while y < yy(fb):
            f = (y / SS - y0) / SOLE_LEN; i = int(np.clip(f, 0, 1) * 1199)
            x1, x2 = (cx[i] - inner[i] + 10) * SS, (cx[i] + outer[i] - 10) * SS
            n = 3; bw = (x2 - x1) / n; off = (bw * 0.5) if row % 2 else 0
            for b in range(-1, n + 1):
                a0, a1 = x1 + b * bw + off + 3 * SS, x1 + (b + 1) * bw + off - 3 * SS
                a0, a1 = max(a0, x1), min(a1, x2)
                if a1 - a0 > 4 * SS: d.rectangle((a0, y, a1, y + 11 * SS), fill=255)
            y += 19 * SS; row += 1
    shank = Image.new('L', (w, h), 0); ds = ImageDraw.Draw(shank)                  # the arch's narrow shank along the outer edge, and a heel step
    for f in np.linspace(0.52, 0.69, 12):
        i = int(f * 1199); ds.rectangle(((cx[i] + outer[i] - 17) * SS, yy(f), (cx[i] + outer[i] - 8) * SS, yy(f) + 9 * SS), fill=255)
    heel = Image.new('L', (w, h), 0); dh = ImageDraw.Draw(heel)
    i0, i1 = int(0.69 * 1199), int(0.95 * 1199)
    dh.rectangle(((cx[i0] - inner[i0] + 4) * SS, yy(0.69), (cx[i0] + outer[i0] - 4) * SS, yy(0.69) + 8 * SS), fill=255)
    tread = np.maximum.reduce([np.asarray(lugs, np.float32) / 255, np.asarray(shank, np.float32) / 255, np.asarray(heel, np.float32) / 255])
    return np.clip(np.maximum(rim, tread * body), 0, 1)
def sole_sneaker():
    m, (cx, outer, inner, ys, y0) = sole_outline(); w, h = m.size
    body = np.asarray(m, np.float32) / 255
    g = Image.new('L', (w, h), 0); d = ImageDraw.Draw(g)
    for f in np.arange(0.06, 0.96, 0.036):                                   # wavy grooves across the sole
        y = (y0 + f * SOLE_LEN) * SS; ph = f * 40
        pts = [(x, y + 5 * SS * math.sin(x / SS / 11 * math.pi + ph)) for x in range(0, w, 6)]
        d.line(pts, fill=255, width=int(3.4 * SS))
    ball = (cx[int(.27 * 1199)] * SS, (y0 + .27 * SOLE_LEN) * SS)              # a pivot ring under the ball of the foot
    d.ellipse((ball[0] - 20 * SS, ball[1] - 20 * SS, ball[0] + 20 * SS, ball[1] + 20 * SS), fill=0)
    d.ellipse((ball[0] - 17 * SS, ball[1] - 17 * SS, ball[0] + 17 * SS, ball[1] + 17 * SS), fill=255); d.ellipse((ball[0] - 13 * SS, ball[1] - 13 * SS, ball[0] + 13 * SS, ball[1] + 13 * SS), fill=0)
    d.ellipse((ball[0] - 8 * SS, ball[1] - 8 * SS, ball[0] + 8 * SS, ball[1] + 8 * SS), fill=255)
    hl = (cx[int(.82 * 1199)] * SS, (y0 + .82 * SOLE_LEN) * SS)                  # concentric arcs under the heel
    for r in (24, 15):
        d.ellipse((hl[0] - r * SS, hl[1] - r * SS, hl[0] + r * SS, hl[1] + r * SS), fill=0); d.ellipse((hl[0] - (r - 4) * SS, hl[1] - (r - 4) * SS, hl[0] + (r - 4) * SS, hl[1] + (r - 4) * SS), fill=255)
    rim = body - np.asarray(erode(m, 5), np.float32) / 255
    grooves = np.asarray(g, np.float32) / 255
    # the grooves are cut out of a solid sole: where the draw above is 255 for the ring, the sole is present; elsewhere a groove is a gap
    solid = body * (1 - grooves)
    solid = np.maximum(solid, rim)
    return np.clip(solid, 0, 1)
def sole_cleat():
    m, (cx, outer, inner, ys, y0) = sole_outline(); w, h = m.size
    body = np.asarray(m, np.float32) / 255
    rim = (body - np.asarray(erode(m, 3), np.float32) / 255) * 0.4            # the plate's faint outline
    st = Image.new('L', (w, h), 0); d = ImageDraw.Draw(st)
    def stud(f, dx, r=8.5, long=0):
        i = int(f * 1199); x = cx[i] + (outer[i] * dx if dx >= 0 else inner[i] * dx); y = y0 + f * SOLE_LEN
        if long: d.rounded_rectangle(((x - r) * SS, (y - long) * SS, (x + r) * SS, (y + long) * SS), radius=r * SS, fill=255)
        else: d.ellipse(((x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS), fill=255)
    for f, dxs in ((0.07, [0.0]), (0.17, [-0.5, 0.55]), (0.30, [-0.62, 0.0, 0.62]), (0.43, [-0.45, 0.5]), (0.73, [-0.45, 0.5]), (0.88, [-0.3, 0.35])): [stud(f, dx) for dx in dxs]
    stud(0.57, 0.5, 6.5, 12)                                                   # a blade in the arch
    return np.clip(np.maximum(rim, np.asarray(st, np.float32) / 255 * body), 0, 1)
def to_cell(a, ss=SS):
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize(SOLE_CELL, Image.LANCZOS)
    return np.asarray(im, np.uint8)
def soles_strip():
    cells = [to_cell(f()) for f in (sole_work_boot, sole_sneaker, sole_cleat)]
    mask = np.concatenate(cells, 1)
    rgba = np.zeros(mask.shape + (4,), np.uint8); rgba[..., :3] = 255; rgba[..., 3] = mask      # a mask kept in alpha: white, the page tints it
    return Image.fromarray(rgba, 'RGBA')

SPL = 96
def polar_blob(rng, R, rough, cx=SPL / 2, cy=SPL / 2, soft=2.2):
    yy, xx = np.mgrid[0:SPL, 0:SPL].astype(np.float32)
    ang = np.arctan2(yy - cy, xx - cx); r = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    edge = np.ones_like(r)
    for k in range(2, 10): edge += rough * rng.uniform(0.3, 1) / (k ** 0.8) * np.sin(k * ang + rng.uniform(0, 6.28))
    return np.clip((R * edge - r) / soft, 0, 1), r, R * edge
def splotch_cell(i):
    rng = np.random.default_rng(300 + i)
    mot = lambda: np.clip(0.78 + 0.5 * noise(SPL, SPL, 7, rng, 3), 0.35, 1)
    if i == 0:                                                                  # a round, dried blotch with a darker rim
        a, r, e = polar_blob(rng, 33, 0.25); rim = np.clip(1 - np.abs(e - r - 3) / 4, 0, 1)
        return np.clip(a * 0.62 * mot() + rim * 0.38 * a, 0, 1)
    if i == 1:                                                                  # a thrown splat: an oval and its droplets
        a, r, e = polar_blob(rng, 24, 0.35, 44, 50); out = a * mot()
        for _ in range(9):
            d, _, _ = polar_blob(rng, rng.uniform(1.5, 5), 0.2, 44 + rng.normal(0, 24), 50 + rng.normal(0, 18), 1.0); out = np.maximum(out, d * 0.9)
        return np.clip(out, 0, 1)
    if i == 2:                                                                  # a starburst
        yy, xx = np.mgrid[0:SPL, 0:SPL].astype(np.float32); ang = np.arctan2(yy - 48, xx - 48); r = np.sqrt((xx - 48) ** 2 + (yy - 48) ** 2)
        spikes = 1 + 0.9 * np.abs(np.sin(ang * 5.5 + 0.7)) ** 3 + 0.25 * np.sin(ang * 13 + 2)
        a = np.clip((17 * spikes - r) / 2.2, 0, 1); return np.clip(a * mot(), 0, 1)
    if i == 3:                                                                  # three blobs run together
        out = np.zeros((SPL, SPL), np.float32)
        for cx_, cy_, R in ((34, 38, 20), (58, 44, 17), (46, 62, 15)):
            a, _, _ = polar_blob(rng, R, 0.3, cx_, cy_); out = np.maximum(out, a)
        return np.clip(out * mot(), 0, 1)
    if i == 4:                                                                  # a drip: a blob and a run down from it
        a, _, _ = polar_blob(rng, 20, 0.2, 48, 30); run = np.zeros((SPL, SPL), np.float32)
        yy, xx = np.mgrid[0:SPL, 0:SPL].astype(np.float32)
        wv = 5.5 - 2.5 * np.clip((yy - 30) / 55, 0, 1)
        run = np.clip((wv - np.abs(xx - 48 - 2 * np.sin(yy / 9))) / 1.8, 0, 1) * (yy > 30) * np.clip((84 - yy) / 4, 0, 1)
        tip, _, _ = polar_blob(rng, 5.5, 0.1, 48 + 2 * math.sin(84 / 9), 84, 1.6)
        return np.clip(np.maximum.reduce([a, run, tip]) * mot(), 0, 1)
    out = np.zeros((SPL, SPL), np.float32)                                      # a fine spray
    for _ in range(46):
        r = rng.uniform(1.0, 4.2) * (1.6 if rng.random() < 0.12 else 1); d, _, _ = polar_blob(rng, r, 0.15, 48 + rng.normal(0, 19), 48 + rng.normal(0, 19), 1.0); out = np.maximum(out, d * rng.uniform(0.6, 1))
    return np.clip(out, 0, 1)
def splotches_strip():
    mask = np.concatenate([(splotch_cell(i) * 255).astype(np.uint8) for i in range(6)], 1)
    rgba = np.zeros(mask.shape + (4,), np.uint8); rgba[..., :3] = 255; rgba[..., 3] = mask
    return Image.fromarray(rgba, 'RGBA')

def tiled_noise(n, cell, rng):
    g = rng.random((n // cell, n // cell)).astype(np.float32)
    big = np.tile(g, (3, 3)); up = np.asarray(Image.fromarray(big, 'F').resize((3 * n, 3 * n), Image.BICUBIC), np.float32)
    return up[n:2 * n, n:2 * n]
def grain_img():
    rng = np.random.default_rng(5); n = 256
    f = 0.5 * tiled_noise(n, 64, rng) + 0.3 * tiled_noise(n, 16, rng) + 0.2 * tiled_noise(n, 4, rng)
    f = (f - f.min()) / (f.max() - f.min())
    v = np.round((0.42 + 0.58 * f) * 31) / 31                                  # 32 levels: the page multiplies a print's pressure by this
    return Image.fromarray((v * 255).astype(np.uint8), 'L').convert('RGB')

# ---------------------------------------------------------------- the page's arithmetic, in numpy (paint.py's wrap; Task 4's wrapPixels)
def unpack_uv(px8):
    r, g, b = [px8[..., c].astype(np.int32) for c in range(3)]
    n_u = r * 16 + (b >> 4); n_v = g * 16 + (b & 15)
    have = (r | g | b) > 0
    return n_u / 4095.0, n_v / 4095.0, have
def wrap_page(sheet8, shade8, uv8, tape8, shadow8, exposure):
    """The layers as decoded (8-bit RGBA, uv RGB) wrapped over the sheet (8-bit RGB): straight-alpha sRGB RGBA floats in 0..1."""
    U, V, have = unpack_uv(uv8); sh, sw = sheet8.shape[:2]
    sx = np.clip(U * (sw - 1), 0, sw - 1); sy = np.clip((1 - V) * (sh - 1), 0, sh - 1)
    x0 = np.floor(sx).astype(int); y0 = np.floor(sy).astype(int); x1 = np.minimum(x0 + 1, sw - 1); y1 = np.minimum(y0 + 1, sh - 1)
    fx = (sx - x0)[..., None]; fy = (sy - y0)[..., None]
    L = lin(sheet8.astype(np.float64) / 255)
    alb = (L[y0, x0] * (1 - fx) + L[y0, x1] * fx) * (1 - fy) + (L[y1, x0] * (1 - fx) + L[y1, x1] * fx) * fy
    S = shade8.astype(np.float64) / 255; sa = S[..., 3:4] * have[..., None]
    c = alb * lin(S[..., :3]) * exposure * sa                                    # premultiplied sign
    sha = shadow8[..., 3:4].astype(np.float64) / 255
    pre = c; A = sa + sha * (1 - sa)
    T = tape8.astype(np.float64) / 255; ta = T[..., 3:4]
    pre = lin(T[..., :3]) * ta + pre * (1 - ta); A = ta + A * (1 - ta)
    return np.concatenate([srgb(pre / np.maximum(A, 1e-6)), A], -1)

# ---------------------------------------------------------------- packing
LOSSY = {'shade': 72, 'tape': 72}
def encode_rgba(layer, arr):
    b = io.BytesIO()
    Image.fromarray(arr, 'RGBA').save(b, 'WEBP', lossless=False, quality=LOSSY[layer], alpha_quality=100, method=6); return b.getvalue()
def encode_shadow(alpha8):
    b = io.BytesIO(); a = np.zeros(alpha8.shape + (4,), np.uint8); a[..., 3] = alpha8
    Image.fromarray(a, 'RGBA').save(b, 'WEBP', lossless=False, quality=20, alpha_quality=100, method=6); return b.getvalue()
def encode_uv(rgb8):
    return webp_lossless(Image.fromarray(rgb8, 'RGB'))
def decode(data, mode='RGBA'): return np.asarray(Image.open(io.BytesIO(data)).convert(mode))
def to8(f): return np.clip(np.rint(f * 255), 0, 255).astype(np.uint8)

def pack_uv(uv, shade_a8):
    """uv: float RGBA (R, G = u, v; alpha = the one sample's coverage). Pixels the shade covers but the sample missed take a neighbor's
    (three passes of a 4-neighbor fill), then u and v go to 12 bits, held at 1 or more so a covered pixel is never (0, 0, 0)."""
    have = uv[..., 3] > 0.5; U = uv[..., 0].copy(); V = uv[..., 1].copy(); cov = shade_a8 > 0
    for _ in range(3):
        miss = cov & ~have
        if not miss.any(): break
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            src = np.roll(np.roll(have, dy, 0), dx, 1); m = miss & src
            U[m] = np.roll(np.roll(U, dy, 0), dx, 1)[m]; V[m] = np.roll(np.roll(V, dy, 0), dx, 1)[m]; have = have | m; miss = miss & ~m
    nu = np.clip(np.rint(U * 4095), 1, 4095).astype(np.int32); nv = np.clip(np.rint(V * 4095), 1, 4095).astype(np.int32)
    out = np.zeros(U.shape + (3,), np.uint8); m = have & cov
    out[..., 0] = np.where(m, nu >> 4, 0); out[..., 1] = np.where(m, nv >> 4, 0); out[..., 2] = np.where(m, ((nu & 15) << 4) | (nv & 15), 0)
    return out

# ---------------------------------------------------------------- the scene
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = SAMPLES; s.cycles.use_denoising = True
s.cycles.seed = 0; s.cycles.use_animated_seed = False
s.render.film_transparent = True
s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'
s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'; s.render.image_settings.color_depth = '16'
s.render.dither_intensity = 0.0
s.render.resolution_x = FW_PX; s.render.resolution_y = FH_PX; s.render.resolution_percentage = 100
w_ = bpy.data.worlds.new('w'); s.world = w_; w_.use_nodes = True
w_.node_tree.nodes['Background'].inputs[0].default_value = (0.214, 0.214, 0.214, 1)
cam_d = bpy.data.cameras.new('cam'); cam_d.type = 'ORTHO'; cam_d.ortho_scale = FW_PX / PPU
cam = bpy.data.objects.new('cam', cam_d); s.collection.objects.link(cam); s.camera = cam
cam.location = (0, (TOP_U - (FH_PX / PPU - TOP_U)) / 2, 10)                    # the frame's middle, so the border line (y = 0) is BORDER px down
sun_d = bpy.data.lights.new('sun', 'SUN'); sun_d.energy = 3.2; sun_d.angle = math.radians(3)
sun = bpy.data.objects.new('sun', sun_d); s.collection.objects.link(sun)
sun.rotation_euler = (math.radians(38), math.radians(-30), math.radians(-20))   # from the upper left, grazing enough to read creases

# ---------------------------------------------------------------- the crumple: one field per stage, each stage keeping the last's (sign.py's)
NX, NY = 220, 100
def fbm(x, y, oct, seed):
    v = np.zeros_like(x); a = 1.0; f = 1.0; r = np.random.default_rng(seed)
    for _ in range(oct):
        ph = r.uniform(0, 6.28, 4); d = r.uniform(0, 3.14)
        u = x * math.cos(d) + y * math.sin(d); t = -x * math.sin(d) + y * math.cos(d)
        v += a * (np.sin(u * f * 3.1 + ph[0]) * np.sin(t * f * 2.3 + ph[1]) + 0.5 * np.sin((u + t) * f * 4.7 + ph[2]))
        a *= 0.5; f *= 2.03
    return v
def crease(x, y, p, ang, depth, width, length):
    dx, dy = math.cos(ang), math.sin(ang)
    along = (x - p[0]) * dx + (y - p[1]) * dy; d = -(x - p[0]) * dy + (y - p[1]) * dx
    fall = np.clip(1 - (np.abs(along) / length) ** 2, 0, 1) ** 1.5
    return depth * np.exp(-np.abs(d) / width) * fall
def dent(x, y, p, depth, r):
    q = ((x - p[0]) ** 2 + (y - p[1]) ** 2) / r ** 2
    return -depth * np.exp(-q) * (1 + 0.25 * np.cos(np.sqrt(q) * 9) * np.exp(-q * 0.5))
CREASES = [
    (1, (-0.25, 0.05), 1.25, 0.045, 0.05, 0.42), (1, (0.45, -0.18), 0.35, -0.03, 0.04, 0.35),
    (2, (0.1, 0.12), 2.6, 0.06, 0.045, 0.5), (2, (-0.62, -0.2), 0.9, -0.05, 0.035, 0.3), (2, (0.7, 0.2), 1.9, 0.04, 0.04, 0.25),
    (3, (-0.05, -0.22), 0.15, 0.07, 0.04, 0.6), (3, (0.32, 0.25), 1.1, -0.06, 0.03, 0.3), (3, (-0.45, 0.28), 2.2, 0.05, 0.03, 0.25),
]
DENTS = [(1, (-0.3, -0.1), 0.05, 0.16), (2, (0.42, 0.05), 0.06, 0.15), (3, (-0.05, 0.0), 0.08, 0.2)]
def field_stage(stage, x, y):
    z = 0.025 * np.sin(x * 1.3 + 0.4) * np.cos(y * 2.0)
    z += (0.004 + 0.006 * stage) * fbm(x, y, 5, 3)
    for st, p, a, dp, wd, ln in CREASES:
        if st <= stage: z += 1.6 * crease(x, y, p, a, dp, wd, ln)
    for st, p, dp, r in DENTS:
        if st <= stage: z += 1.4 * dent(x, y, p, dp, r)
    return z
def field_s(sv, x, y):
    """The crumple at a stage between two: the field of the one below and the one above, mixed."""
    s0 = min(int(math.floor(sv + 1e-9)), 3); f = sv - s0
    z = field_stage(s0, x, y)
    if f > 1e-9 and s0 < 3: z = z * (1 - f) + field_stage(s0 + 1, x, y) * f
    return z
GX, GY = np.meshgrid(np.linspace(-SW / 2, SW / 2, NX), np.linspace(-SH / 2, SH / 2, NY))
PRESS_AT = (0.0, -0.05); PRESS_A = 0.11

def make_z(pose):
    """The sign's height above the post at (x, y): its crumple, the kick's press at the middle, and nothing below the post's face."""
    sv = pose['s']; lift = -float(field_s(sv, GX, GY).min()); P = pose['press']
    def Z(x, y):
        z = field_s(sv, x, y) + lift
        if P != 0: z = z - P * PRESS_A * np.exp(-(((x - PRESS_AT[0]) / 0.55) ** 2 + ((y - PRESS_AT[1]) / 0.32) ** 2))
        return 0.5 * (z + np.sqrt(z * z + 0.004 ** 2))
    return Z

def fold_corner(V, sv):
    """From stage 1 the bottom-left corner is dog-eared: points past the fold line turn about it, more at each stage."""
    ang = math.radians(0 if sv <= 1 else (38 * (sv - 1) if sv <= 2 else 38 + 32 * (sv - 2)))
    if ang < 1e-6: return V
    p = np.array([-1.0, -0.17]); dvec = np.array([0.78, -0.62]); dvec /= np.linalg.norm(dvec)
    rel = V[:, :2] - p; side = rel[:, 0] * dvec[1] - rel[:, 1] * dvec[0]; m = side > 0
    R = np.array(Matrix.Rotation(-ang, 3, Vector((dvec[0], dvec[1], 0))))
    q = V[m] - np.array([p[0], p[1], 0]); V[m] = q @ R.T + np.array([p[0], p[1], 0])
    return V

def sign_mesh(pose, Z, name, uvmap=None):
    X, Y = GX, GY
    jag = (0.004 * np.sin(X * 23 + 1.3) + 0.003 * np.sin(X * 61)) * np.sign(Y) * (np.abs(Y) > SH / 2 - 1e-6)
    V = np.stack([X.ravel(), (Y + jag).ravel(), Z(X, Y).ravel()], -1)
    V = fold_corner(V, pose['s'])
    U = np.stack([((X + SW / 2) / SW).ravel(), ((Y + SH / 2) / SH).ravel()], -1)
    if uvmap: U = uvmap(U)
    faces = []
    for j in range(NY - 1):
        a = j * NX + np.arange(NX - 1); faces.append(np.stack([a, a + 1, a + NX + 1, a + NX], -1))
    faces = np.concatenate(faces)
    me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], faces.tolist()); me.update()
    uvl = me.uv_layers.new(name='UVMap'); uvl.data.foreach_set('uv', U[faces.ravel()].astype(np.float32).ravel())
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); s.collection.objects.link(o)
    sol = o.modifiers.new('board', 'SOLIDIFY'); sol.thickness = TH; sol.offset = -1
    return o

# ---------------------------------------------------------------- the tape: torn, ragged ends and a gloss, painted into a texture of its own
TAPE_L, TAPE_W = 0.36, 0.21
def jag_profile(M, rng, amp):
    xs = np.linspace(0, 1, M)
    return amp * (np.interp(xs, np.linspace(0, 1, 6), rng.uniform(-1, 1, 6)) * 0.55 + np.interp(xs, np.linspace(0, 1, 19), rng.uniform(-1, 1, 19)) * 0.3
                  + np.interp(xs, np.linspace(0, 1, 47), rng.uniform(-1, 1, 47)) * 0.15)
def tape_texture(kind, seed, N=240, M=80):
    """RGBA float, straight, linear, rows from v = 0: the strip along t (0 = its end on the sign, 1 = its outer end). kind: whole, a (outer piece
    of a torn strip), b (the piece left on the sign). Ragged ends, a thin bright rim along each edge, creases, long fibers and a gloss streak."""
    rng = np.random.default_rng(seed)
    t = (np.arange(N) + 0.5) / N; v = (np.arange(M) + 0.5) / M
    T, V = np.meshgrid(t, v)
    cut_in = 0.035 + jag_profile(M, rng, 0.03)[:, None]; cut_out = 0.965 - jag_profile(M, rng, 0.03)[:, None]
    tear = 0.5 + jag_profile(M, rng, 0.085)[:, None]
    lo = tear if kind == 'a' else cut_in; hi = tear if kind == 'b' else cut_out
    inside = np.clip((T - lo) / 0.006, 0, 1) * np.clip((hi - T) / 0.006, 0, 1)
    alpha = np.full(T.shape, 0.40, np.float32)
    alpha *= 1 + 0.07 * np.interp(v, np.linspace(0, 1, 31), rng.uniform(-1, 1, 31))[:, None]                 # fibers: long streaks
    alpha += 0.16 * (np.exp(-V / 0.025) + np.exp(-(1 - V) / 0.025))                                          # the tape's edges catch the light
    for _ in range(4):                                                                                        # creases
        c = rng.uniform(0.1, 0.9); sl = rng.uniform(-0.8, 0.8); w = rng.uniform(0.004, 0.009)
        alpha += rng.uniform(0.12, 0.22) * np.exp(-((T - c - sl * (V - 0.5)) / w) ** 2) * np.clip(1 - np.abs(V - 0.5) * 1.2, 0, 1)
    band = np.exp(-((T * 0.8 + V * 0.6 - 0.62) / 0.06) ** 2) + 0.5 * np.exp(-((T * 0.8 + V * 0.6 - 0.9) / 0.03) ** 2)
    alpha += 0.28 * band                                                                                      # the gloss: a highlight, brighter and more opaque
    for edge, sign in ((lo, 1), (hi, -1)):                                                                    # a torn edge thins toward its end
        ragged = (sign * (T - edge)) if sign > 0 else (edge - T)
        if (edge is tear) or True: alpha *= np.clip(0.5 + ragged / 0.05, 0.5, 1)
    col = np.array([0.92, 0.78, 0.40], np.float32)[None, None, :] + 0.55 * band[..., None] + 0.15 * (alpha[..., None] - 0.4)
    alpha = np.clip(alpha * inside, 0, 1)
    return np.concatenate([np.clip(col, 0, 1), alpha[..., None]], -1).astype(np.float32)
def make_image(name, rgba):
    h, w = rgba.shape[:2]; im = bpy.data.images.new(name, w, h, alpha=True, float_buffer=True)
    im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'CHANNEL_PACKED'; im.pixels.foreach_set(rgba.ravel()); im.pack(); return im
TAPE_IMG = {}
def tape_image(kind, seed):
    k = (kind, seed)
    if k not in TAPE_IMG: TAPE_IMG[k] = make_image(f'tape-{kind}-{seed}', tape_texture(kind, seed))
    return TAPE_IMG[k]

def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; return m
def tape_material(img):
    m = mat('tape'); nt = m.node_tree; b = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; t.interpolation = 'Linear'; t.extension = 'EXTEND'
    nt.links.new(t.outputs['Color'], b.inputs['Base Color']); nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    b.inputs['Roughness'].default_value = 0.2; b.inputs['Specular IOR Level'].default_value = 0.8
    return m
board = mat('board'); bsdf = board.node_tree.nodes['Principled BSDF']
bsdf.inputs['Base Color'].default_value = (1, 1, 1, 1); bsdf.inputs['Roughness'].default_value = 1.0; bsdf.inputs['Specular IOR Level'].default_value = 0.0
uvm = mat('uv'); nt = uvm.node_tree; nt.nodes.clear()
tc = nt.nodes.new('ShaderNodeTexCoord'); em = nt.nodes.new('ShaderNodeEmission'); out_ = nt.nodes.new('ShaderNodeOutputMaterial')
nt.links.new(tc.outputs['UV'], em.inputs['Color']); nt.links.new(em.outputs[0], out_.inputs[0])
hold = mat('hold'); hn = hold.node_tree; hn.nodes.clear()
ho = hn.nodes.new('ShaderNodeHoldout'); ho_out = hn.nodes.new('ShaderNodeOutputMaterial'); hn.links.new(ho.outputs[0], ho_out.inputs[0])
def textured_board(sheet_lin):
    """The check's board: the flat sheet as an image texture on UV, floats in linear light so the filtering is the page's."""
    m = mat('textured'); nt = m.node_tree; b = nt.nodes['Principled BSDF']
    h, w = sheet_lin.shape[:2]
    rgba = np.concatenate([sheet_lin[::-1], np.ones((h, w, 1))], -1).astype(np.float32)
    im = make_image('sheet', rgba)
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; t.interpolation = 'Linear'; t.extension = 'EXTEND'
    nt.links.new(t.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 1.0; b.inputs['Specular IOR Level'].default_value = 0.0
    return m

def tape_obj(name, side, cy, ang, kind, seed, t0, t1, anchor, pose, Z, curl_out=0.0, curl_in=0.0, hang=0.0, carried=1.0):
    """A strip of tape across the sign's side edge, as a grid over (t, v). t = 0.5 is the sign's edge. anchor: 'edge' (on the sign inside the edge,
    draped to the post beyond it), 'post' (flat on the post) or 'sign' (on the sign, its end past the edge lifting off). curl_out, curl_in: the
    angle (rad) the strip's outer or inner end has curled up to. `carried` is how much of the strip's length turns with the sign (a function of t)."""
    nx, ny = 56, 12
    o = np.array([side * math.cos(ang), math.sin(ang)]); pv = np.array([-o[1], o[0]]); C = np.array([side * SW / 2, cy])
    pivot = np.array([SW / 2 - 0.05, 0.0]); th = math.radians(hang)
    ts = np.linspace(t0, t1, nx); vs = (np.linspace(0, 1, ny) - 0.5) * TAPE_W
    verts = []; uvs = []
    for j, v in enumerate(vs):
        for i, t in enumerate(ts):
            d = (t - 0.5) * TAPE_L; z_lift = 0.0
            if curl_out > 0 and t > 0.62:                                               # the outer end curls up off the post
                a = (t - 0.62) * TAPE_L; k = curl_out / ((1 - 0.62) * TAPE_L)
                d = (0.62 - 0.5) * TAPE_L + math.sin(k * a) / k; z_lift = (1 - math.cos(k * a)) / k
            if curl_in > 0 and t < 0.62 and kind == 'a':                                # a torn piece's inner end curls up
                a = (0.62 - t) * TAPE_L; k = curl_in / ((0.62 - t0) * TAPE_L)
                d = (0.62 - 0.5) * TAPE_L - math.sin(k * a) / k; z_lift = (1 - math.cos(k * a)) / k
            if anchor == 'sign' and t > 0.5:                                           # the piece on the sign: its torn end past the edge curls up and out
                a = (t - 0.5) * TAPE_L; k = max(curl_out, 0.05) / ((t1 - 0.5) * TAPE_L)
                d = math.sin(k * a) / k; z_lift = (1 - math.cos(k * a)) / k
            p = C + o * d + pv * v
            inward = (p[0] - side * SW / 2) * -side
            if anchor == 'post': z = -TH + 0.002
            elif anchor == 'sign': z = float(Z(np.clip(p[0], -SW / 2, SW / 2), p[1])) + 0.004
            elif inward > 0: z = float(Z(max(-SW / 2, min(SW / 2, p[0])), p[1])) + 0.004
            elif inward < -0.015: z = -TH + 0.002
            else: z = float(Z(side * SW / 2, p[1])) * (1 + inward / 0.015) + (-TH) * (-inward / 0.015) + 0.003
            z += z_lift
            w = carried * (1 - float(smoothstep(0.45, 0.8, t))) if anchor == 'edge' else carried
            a_ = th * w; c, sn = math.cos(a_), math.sin(a_); q = p - pivot
            verts.append((pivot[0] + q[0] * c - q[1] * sn, pivot[1] + q[0] * sn + q[1] * c, z))
            uvs.append((t, (v / TAPE_W) + 0.5))
    faces = [(j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i) for j in range(ny - 1) for i in range(nx - 1)]
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    uvl = me.uv_layers.new(name='UVMap'); uvl.data.foreach_set('uv', np.array([uvs[k] for f in faces for k in f], np.float32).ravel())
    for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new(name, me); s.collection.objects.link(ob)
    ob.data.materials.append(tape_material(tape_image(kind, seed)))
    return ob

def tape_tip(side, sv): return (0.10 + 0.22 * sv) if side > 0 else (0.14 + 0.26 * sv)    # how far each outer end has lifted: more with each stage
def tapes_of(pose, Z):
    sv = pose['s']; hang = pose['hang']; out = []
    out.append(tape_obj('tr', +1, 0.0, math.radians(4), 'whole', 2, 0.0, 1.0, 'edge', pose, Z, curl_out=tape_tip(+1, sv), hang=hang))
    if pose['torn']:
        out.append(tape_obj('tla', -1, 0.0, math.radians(-5), 'a', 1, 0.38, 1.0, 'post', pose, Z, curl_out=tape_tip(-1, 3), curl_in=pose['a_end']))
        out.append(tape_obj('tlb', -1, 0.0, math.radians(-5), 'b', 1, 0.0, 0.64, 'sign', pose, Z, curl_out=pose['b_flap'], hang=hang))
    else:
        out.append(tape_obj('tl', -1, 0.0, math.radians(-5), 'whole', 1, 0.0, 1.0, 'edge', pose, Z, curl_out=tape_tip(-1, sv), hang=hang))
    return out

catcher_me = bpy.data.meshes.new('post'); bm_ = bmesh.new()
bmesh.ops.create_grid(bm_, x_segments=1, y_segments=1, size=3); bm_.to_mesh(catcher_me); bm_.free()
catcher = bpy.data.objects.new('post', catcher_me); s.collection.objects.link(catcher); catcher.location.z = -TH - 0.001
catcher.is_shadow_catcher = True

def setmat(o, m): o.data.materials.clear(); o.data.materials.append(m)
def read_png(path):
    im = bpy.data.images.load(path); im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'CHANNEL_PACKED'
    w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[::-1].copy()
    bpy.data.images.remove(im); return a
def render(path, exposure=0.0, raw=False, samples=None, filt=1.5):
    s.view_settings.view_transform = 'Raw' if raw else 'Standard'; s.view_settings.exposure = exposure
    s.cycles.samples = samples or SAMPLES; s.cycles.use_denoising = samples is None; s.cycles.filter_width = filt
    s.render.filepath = path; bpy.ops.render.render(write_still=True); return read_png(path)

TMP = os.path.join(OUT, '_tmp'); os.makedirs(TMP, exist_ok=True)
atexit.register(shutil.rmtree, TMP, ignore_errors=True)               # also on a SystemExit (the frame-edge guard, --check)
def render_frame(pose, tag, textured=None, uvmap=None):
    """The four layers of one pose, as float arrays (shade, uv, tape, shadow); textured: the check's board material instead."""
    Z = make_z(pose)
    o = sign_mesh(pose, Z, 'sign', uvmap)
    pivot = Vector((SW / 2 - 0.05, 0.0, 0)); R = Matrix.Translation(pivot) @ Matrix.Rotation(math.radians(pose['hang']), 4, 'Z') @ Matrix.Translation(-pivot)
    o.matrix_world = R
    tapes = tapes_of(pose, Z)
    res = {}
    catcher.visible_camera = False
    P = lambda n: os.path.join(TMP, f'{tag}-{n}.png')
    if textured is not None:                                                          # the check's reference: the textured board, tape on it, no post
        # the sheet's own uv, remapped to Blender's texel centers so that u x (w - 1) is where the texture is read
        setmat(o, textured); res['ref'] = render(P('ref')); res['shadow_ref'] = None
        for t in tapes: t.visible_camera = False
        o.visible_camera = False; catcher.visible_camera = True; setmat(o, board)
        res['shadow_ref'] = render(P('shref')); catcher.visible_camera = False; o.visible_camera = True
        for ob in [o] + tapes: bpy.data.objects.remove(ob)
        return res
    setmat(o, board)
    for t in tapes: t.hide_render = True                                              # the shade is the board alone: the tape's own tint and shadow are the tape layer's
    res['shade'] = render(P('shade'), exposure=-1)
    for t in tapes: t.hide_render = False
    setmat(o, uvm); o.visible_shadow = False
    res['uv'] = render(P('uv'), raw=True, samples=1, filt=0.01)
    o.visible_shadow = True
    setmat(o, hold)
    for t in tapes: t.visible_camera = True
    res['tape'] = render(P('tape'))
    setmat(o, board); o.visible_camera = False
    for t in tapes: t.visible_camera = False
    catcher.visible_camera = True
    res['shadow'] = render(P('shadow'))
    o.visible_camera = True; catcher.visible_camera = False
    for ob in [o] + tapes: bpy.data.objects.remove(ob)
    return res

# ---------------------------------------------------------------- the poses: four stages at rest, and the three kicks
HANG = {0: 0.0, 1: 0.0, 2: 1.5, 3: 13.0}                                           # degrees the sign has slipped on its right strip
FLAP, A_END = 1.0, 0.45                                                            # stage 3's torn strips: the flap on the sign and the post piece's torn end
def rest_pose(k):
    return dict(s=float(k), press=0.0, hang=HANG[k], torn=(k == 3), a_end=A_END, b_flap=FLAP)
def ease(i, a=1.5, b=5.0): return float(smoothstep(a, b, i))
PRESS = [0, .35, 1.0, -.30, .18, -.07, .02, 0]
HANG3 = [1.5, 1.5, 1.5, 3.0, 8.0, 14.5, 17.0, 15.0, 12.0, 10.8, 11.2, 12.2, 12.8, 13.0]    # kick 3: still, the tear, past 13 to ~17, back to ~11, settled
FLAP3 = [0, 0, 0, 0.5, 1.4, 1.7, 1.4, 1.2, 1.05, 0.95, 1.0, 1.05, 1.0, FLAP]
AEND3 = [0, 0, 0, 0.2, 0.5, 0.55, 0.5, 0.5, 0.48, 0.45, 0.45, 0.45, 0.45, A_END]
def kick_poses(k):
    n = 14 if k == 3 else 8; poses = []
    for i in range(n):
        e = ease(i); press = PRESS[i] if i < len(PRESS) else 0.0
        if k == 1: hang = 0.0
        elif k == 2: hang = 1.5 * e
        else: hang = HANG3[i]
        poses.append(dict(s=(k - 1) + e, press=press, hang=hang, torn=(k == 3 and i >= 3), a_end=AEND3[i] if k == 3 else 0, b_flap=FLAP3[i] if k == 3 else 0))
    return poses
SHEETS = {'rest': [rest_pose(k) for k in range(4)], 'kick1': kick_poses(1), 'kick2': kick_poses(2), 'kick3': kick_poses(3)}
FPS = 24

def bbox(a8):
    ys, xs = np.nonzero(a8 > 0)
    return (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1) if len(xs) else None

def clean(r):
    """A render's layers as 8 bits. The denoiser leaves a haze of alpha under 8/255 (and a little more at the frame's rim); it is zeroed, with the color under it."""
    shade = to8(r['shade']); tape = to8(r['tape']); sha = to8(r['shadow'][..., 3] * SHADOW_STRENGTH)
    for a in (shade, tape): a[a[..., 3] < 8] = 0
    sha[sha < 8] = 0
    sha[shade[..., 3] == 255] = 0                                                              # under the opaque sign the shadow is never seen: only its fringe is stored
    for a in (shade, tape, sha): a[0] = 0; a[-1] = 0; a[:, 0] = 0; a[:, -1] = 0               # the rim row is denoiser edge noise; the check below reads the next ring in
    return shade, tape, sha

def render_sheet(name, poses):
    frames = {k: [] for k in ('shade', 'uv', 'tape', 'shadow')}; boxes = []; reach_bottom = 0; reach_top = FH_PX
    for i, pose in enumerate(poses):
        r = render_frame(pose, f'{name}-{i}')
        shade8, tape8, sha = clean(r)
        for what, a in (('shade', shade8[..., 3]), ('tape', tape8[..., 3]), ('shadow', sha)):
            e = np.concatenate([a[1], a[-2], a[:, 1], a[:, -2]])
            if (e > 0).any(): raise SystemExit(f'{name} frame {i}: the {what} reaches the frame\'s edge; the frame is too small')
        uv8 = pack_uv(r['uv'], shade8[..., 3])
        frames['shade'].append(shade8); frames['tape'].append(tape8); frames['uv'].append(uv8); frames['shadow'].append(sha)
        sb = bbox(shade8[..., 3]); tb = bbox(tape8[..., 3])
        boxes.append(sb)
        reach_bottom = max(reach_bottom, sb[3], tb[3]); reach_top = min(reach_top, sb[1], tb[1])
        print(f'  {name} {i}: sign box {sb}, tape {tb}  [{time.time() - T0:.0f}s]', flush=True)
    sizes = {}
    for layer, fr in frames.items():
        strip = np.concatenate(fr, 1)
        data = encode_rgba(layer, strip) if layer in ('shade', 'tape') else (encode_uv(strip) if layer == 'uv' else encode_shadow(strip))
        open(os.path.join(OUT, f'{name}-{layer}.webp'), 'wb').write(data); sizes[layer] = len(data)
    print(f'{name}: {sizes}', flush=True)
    return dict(boxes=boxes, bottom=reach_bottom, top=reach_top)

def write_static():
    sheet = base_sheet(); open(os.path.join(OUT, 'sheet.webp'), 'wb').write(webp_lossless(sheet))
    soles = soles_strip(); open(os.path.join(OUT, 'soles.webp'), 'wb').write(webp_lossless(soles))
    spl = splotches_strip(); open(os.path.join(OUT, 'splotches.webp'), 'wb').write(webp_lossless(spl))
    open(os.path.join(OUT, 'grain.webp'), 'wb').write(webp_lossless(grain_img()))
    return sheet

# ---------------------------------------------------------------- the self-check: the page's arithmetic against a direct render
def self_check():
    sheet = base_sheet(); sheet_b = webp_lossless(sheet); sheet8 = decode(sheet_b, 'RGB')              # the sheet as the page gets it
    pose = rest_pose(1)
    layers = render_frame(pose, 'check')
    shade, tape, sha = clean(layers)
    uvb = encode_uv(pack_uv(layers['uv'], shade[..., 3]))
    d_shade = decode(encode_rgba('shade', shade)); d_tape = decode(encode_rgba('tape', tape)); d_uv = decode(uvb, 'RGB'); d_sha = decode(encode_shadow(sha))
    page = wrap_page(sheet8, d_shade, d_uv, d_tape, d_sha, CHECK_EXPOSURE)
    # the reference: the same pose with the board textured by the sheet (filtered at the page's texel mapping), tape over it, the post's shadow beneath
    h, w = sheet8.shape[:2]
    def uvmap(U):                                                                                      # page u, v -> Blender's: the page reads u x (w - 1) from texel 0's center
        return np.stack([(U[:, 0] * (w - 1) + 0.5) / w, 1 - ((1 - U[:, 1]) * (h - 1) + 0.5) / h], -1)
    ref = render_frame(pose, 'checkref', textured=textured_board(lin(sheet8.astype(np.float64) / 255)), uvmap=uvmap)
    A = ref['ref']; S = ref['shadow_ref'][..., 3:4] * SHADOW_STRENGTH
    Ar = A[..., 3:4]; col = A[..., :3]                                                                  # the PNG is straight alpha and already sRGB (the Standard view)
    m = Ar[..., 0] > 0.99
    d = np.abs(page[..., :3] - col)[m] * 255
    print(f'rest stage 1: mean {d.mean():.2f}/255, p99 {np.percentile(d, 99):.1f}, over {int(m.sum())} opaque pixels (composited with exposure {CHECK_EXPOSURE:g})')
    Image.fromarray(np.concatenate([to8(np.where(Ar > 0.5, col, 0.5)), to8(np.where(page[..., 3:4] > 0.5, page[..., :3], 0.5))], 1)).save(CHECK_PNG := os.path.join(tempfile.gettempdir(), 'kick-me-check.png'))
    print('comparison image:', CHECK_PNG)
    shutil.rmtree(TMP, ignore_errors=True)
    if d.mean() > 6: print('CHECK FAILED: a mean above 6/255'); sys.exit(1)
    print('CHECK OK: the mean is at or below 6/255'); sys.exit(0)

if CHECK: self_check()

# ---------------------------------------------------------------- the sheets and the manifest
manifest_path = os.path.join(OUT, 'manifest.json')
old = json.load(open(manifest_path)) if os.path.exists(manifest_path) and ONLY else {}
reach = old.get('reach', {}); stages = old.get('stages')
write_static()
for name, poses in SHEETS.items():
    if ONLY and name != ONLY: continue
    r = render_sheet(name, poses)
    reach[name] = {'top': r['top'], 'bottom': r['bottom']}
    if name == 'rest':
        stages = [{'box': {'x': b[0], 'y': b[1], 'w': b[2] - b[0], 'h': b[3] - b[1]}} for b in r['boxes']]
shutil.rmtree(TMP, ignore_errors=True)
SIGN_W = SW * PPU
below = (max(v['bottom'] for v in reach.values()) - BORDER) / SIGN_W
above = (BORDER - min(v['top'] for v in reach.values())) / SIGN_W
sheets = {n: {'frames': len(p), **({'fps': FPS, 'impact': 2} if n != 'rest' else {}), 'layers': ['shade', 'uv', 'tape', 'shadow']} for n, p in SHEETS.items()}
man = {
    'frame': {'w': FW_PX, 'h': FH_PX}, 'ppu': PPU, 'exposure': EXPOSURE,
    'border': BORDER, 'center': FW_PX / 2, 'signWidth': SIGN_W, 'signHeight': SH * PPU,
    'below': round(below, 4), 'above': round(above, 4),
    'stages': stages, 'sheets': sheets,
    'uv': {'bits': 12, 'pack': 'r = u >> 4, g = v >> 4, b = (u & 15) * 16 + (v & 15); u = n / 4095 of the sheet\'s last texel, v up; (0, 0, 0) is no sign', 'sample': 'u x (w - 1), (1 - v) x (h - 1), bilinear in linear light'},
    'shadow': {'strength': SHADOW_STRENGTH, 'note': 'baked into the layer\'s alpha; its color is black'},
    'sheet': {'file': 'sheet.webp', 'w': SHEET_W, 'h': SHEET_H},
    'sprites': {
        'soles': {'file': 'soles.webp', 'cell': {'w': SOLE_CELL[0], 'h': SOLE_CELL[1]}, 'count': 3, 'length': SOLE_LEN, 'mask': 'alpha', 'names': ['work boot', 'sneaker', 'cleat']},
        'splotches': {'file': 'splotches.webp', 'cell': {'w': SPL, 'h': SPL}, 'count': 6, 'mask': 'alpha'},
        'grain': {'file': 'grain.webp', 'w': 256, 'h': 256, 'mask': 'gray', 'tiles': True},
    },
    'reach': reach,
}
json.dump(man, open(manifest_path, 'w'), indent=2); open(manifest_path, 'a').write('\n')
total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.endswith('.webp'))
print(f'done in {time.time() - T0:.0f}s; {total} bytes of webp; below {below:.3f}, above {above:.3f}')
