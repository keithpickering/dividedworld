"""
Steel Chair's wear, authored: one picture for each part that has any, laid on the part without unwrapping, and one WebP an object (6 px a unit).
RGB is what the surface is multiplied by (grime, rubber marks, the dark side of a scratch; on the fire extinguisher, the label's printing and the
gauge's face). Alpha is where the finish is worn through to what is under it (models.py `UNDER` says what, and how readily).
Not a formula over every surface: each mark is put where that object takes it, and light: a few scratches and scuffs, the paint mostly whole.

  python -I wear.py <art-dir> --json <wear.json> [--sheet <contact-sheet.png>]

Writes <art-dir>/wear-chair.webp, wear-can.webp, wear-ladder.webp and wear-extinguisher.webp, and <wear.json> (--json is required, so nothing but the four pictures lands in the art folder), which models.py reads: for each part
its object, `wrap`, `box` and `map` (where its picture is in the object's file, as fractions: left, top, width, height), the fields meshes.json
gives the part. `--sheet` also writes a contact sheet of the four pictures (the surface a mid gray, the worn through a pale amber).

How a picture is laid on a part (the renderer's, Task 4; every part is in its frame as models.py has it, x right, y down, z toward the reader):
  flat    u = x / box.w + 0.5, v = y / box.h + 0.5: on the part's own x and y, its frame's origin in the middle of the box.
  round   u = atan2(z, -x) / 2 pi, taken into 0 to 1 (0 on the part's -x side, 0.25 at the front, facing the reader, 0.5 on +x), v = y / box.h + 0.5:
          about the part's y axis. u grows left to right across the front, so a picture reads as it is painted.
          The picture is as wide as the part is round (its radius times 2 pi, at 6 px a unit), so a mark's width is about right at that radius.
A picture is only used inside its `map`, and a mark near the edge of a round picture's seam (u = 0 and 1) is avoided.
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

S = 6                                   # px a unit
GUTTER = 4                              # px between the pictures of an object's file, filled with their edges so a sample at an edge finds its own
rs = np.random.RandomState(4)
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'

# object: [(part, wrap, box width, box height, picture width in px or None for its box)]; models.py takes every one of these parts
OBJECTS = {
    'chair': [('chair-back', 'flat', 46, 90), ('chair-seat', 'flat', 42, 38), ('chair-rear', 'flat', 42, 58)],
    'can': [('can-body', 'round', 0, 84, round(2 * math.pi * 24.4 * S)), ('can-lid', 'round', 0, 12, None)],
    'ladder': [('ladder-front', 'flat', 30, 96), ('ladder-tread', 'flat', 22, 13), ('ladder-rear', 'flat', 26, 92), ('ladder-spreader', 'flat', 20, 16)],
    'extinguisher': [('ext-body', 'round', 0, 90, round(2 * math.pi * 13.3 * S))],
}

# ---------------------------------------------------------------- tools
def px(units): return int(round(units * S))

_noise = {}
def cloud(w, h, feature, stretch=1.0, spread=0.6):
    """Noise over a w by h unit picture, standard score (mean 0, spread 1), its marks about `feature` units across, `stretch` times longer down
    the picture. It wraps at the edges, as a round picture must."""
    W, H = px(w), px(h)
    f = np.fft.fft2(rs.rand(H, W)); ky, kx = np.meshgrid(np.fft.fftfreq(H), np.fft.fftfreq(W), indexing='ij')
    k = np.hypot(kx, ky * stretch); k[0, 0] = 1e-9
    g = np.real(np.fft.ifft2(f * np.exp(-(np.log(k * feature * S) / spread) ** 2)))
    return (g - g.mean()) / g.std()

def grid(w, h):
    """Each pixel's place in units."""
    y, x = np.mgrid[0:px(h), 0:px(w)]
    return (x + 0.5) / S, (y + 0.5) / S

def blur(a, r): return np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r))) / 255.0

def scratches(w, h, marks):
    """Thin lines worn through, each with its dark side: (x, y, angle in degrees, length, bend, width) in units. Returns (worn, dark)."""
    bright = Image.new('L', (px(w), px(h)), 0); dark = Image.new('L', (px(w), px(h)), 0)
    for x, y, a, ln, bend, wide in marks:
        a = math.radians(a)
        pts = [((x + t * ln * math.cos(a) + bend * math.sin(math.pi * t) * -math.sin(a)) * S, (y + t * ln * math.sin(a) + bend * math.sin(math.pi * t) * math.cos(a)) * S) for t in np.linspace(0, 1, 14)]
        ImageDraw.Draw(bright).line(pts, fill=255, width=max(1, round(wide * S)))
        ImageDraw.Draw(dark).line([(px + 0.25 * S, py + 0.3 * S) for px, py in pts], fill=255, width=max(1, round(wide * S)))
    f = lambda im, b: np.asarray(im.filter(ImageFilter.GaussianBlur(b))) / 255.0
    return f(bright, 0.6), f(dark, 1.0)

def fields(w, h, grain):
    """The two noises a scuff is torn and rubbed by, made once a picture size and grain."""
    if (w, h, grain) not in _noise: _noise[(w, h, grain)] = (cloud(w, h, 2.4 * grain), cloud(w, h, 1.5 * grain))
    return _noise[(w, h, grain)]

def scuff(w, h, cx, cy, rx, ry, turn, strength=0.85, ragged=0.55, grain=1.0):
    """An irregular worn patch (not an oval): an ellipse whose edge is torn by noise, and rubbed through in patches inside."""
    x, y = grid(w, h); c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    u, v = (x - cx) * c + (y - cy) * s, -(x - cx) * s + (y - cy) * c
    d = np.hypot(u / rx, v / ry)
    edge, inside = fields(w, h, grain)
    field = 1.0 - d + ragged * 0.55 * edge
    return np.clip(field / 0.22, 0, 1) * np.clip(0.85 + 0.2 * inside, 0, 1) * strength

def edge_grime(w, h, r, depth=4.0, amount=0.22):
    """A multiplier: darker toward the rim of a sheet, where hands and floors rub, with a little broad blotching."""
    x, y = grid(w, h); qx, qy = np.abs(x - w / 2) - (w / 2 - r), np.abs(y - h / 2) - (h / 2 - r)
    inside = -(np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r)
    broad = np.clip(0.5 + 0.25 * cloud(w, h, 14), 0, 1)
    return 1 - amount * np.clip(1 - inside / depth, 0, 1) * (0.5 + broad)

def tint(shade, warm=0.0):
    """A gray multiplier to RGB, a touch warm where `warm` (0 to 1) says."""
    return np.dstack([shade, shade * (1 - 0.02 * warm), shade * (1 - 0.06 * warm)])

class Pic:
    """A part's picture: worn (alpha, 0 to 1) and a multiplier (RGB, 0 to 1), in units from the top left."""
    def __init__(self, w, h, width=None):
        self.w, self.h = w, h
        self.W, self.H = (width if width else px(w)), px(h)
        self.worn = np.zeros((self.H, self.W)); self.rgb = np.ones((self.H, self.W, 3))
    def wear(self, a): self.worn = np.clip(np.maximum(self.worn, a), 0, 1)
    def dim(self, m): self.rgb = self.rgb * (m[..., None] if m.ndim == 2 else m)
    def put(self, other, x, y):
        """Lay another picture (units x, y from this one's top left) over this one's."""
        px, py = round(x * S), round(y * S); h, w = other.worn.shape
        self.worn[py:py + h, px:px + w] = other.worn; self.rgb[py:py + h, px:px + w] = other.rgb

def sheet(w, h, r, marks, patches, grime=0.2):
    """A painted sheet: a few scratches, a scuffed patch or two, the dark side of each scratch, and grime toward its rim. Paint is mostly whole."""
    p = Pic(w, h)
    bright, dark = scratches(w, h, marks)
    p.wear(bright)
    for cx, cy, rx, ry, turn in patches: p.wear(scuff(w, h, cx, cy, rx, ry, turn))
    p.dim(edge_grime(w, h, r, amount=grime) * (1 - 0.4 * dark * (1 - bright)))
    return p

# ---------------------------------------------------------------- the chair
def chair_tube(pic, columns, feet, reach=22):
    """Chrome tube: dulled, in streaks along its length, only near its feet (y `feet`): `columns` are the x ranges of the tube, in units."""
    x, y = grid(pic.w, pic.h)
    near = np.clip(1 - (feet - y) / reach, 0, 1) * (y < feet + 1)
    streak = cloud(pic.w, pic.h, 4, stretch=6.0)
    dull = np.clip((streak + 1.3 * near - 1.0) / 0.5, 0, 1) * near
    on = np.zeros_like(x)
    for a, b in columns: on = np.maximum(on, ((x >= a) & (x <= b)).astype(float))
    dull = dull * on
    pic.wear(dull * 0.9)
    smudge = np.clip((cloud(pic.w, pic.h, 3, stretch=3.0) * near - 0.9) / 0.6, 0, 1) * on
    pic.dim(1 - 0.22 * smudge)

def chair_back():
    p = Pic(46, 90)
    chair_tube(p, [(0, 3.2), (42.8, 46)], 85)
    # the backrest, the top 26 of the 90 and 41 wide: what the chair is swung by, and what lands. Its sheet is laid in at its own place.
    rest = sheet(41, 26, 5, [(3, 6.5, 5, 22, 0.5, 0.26), (16, 19, -12, 19, -0.7, 0.26), (26, 4, 18, 11, 0.4, 0.26), (7, 22, -4, 14, 0.3, 0.26), (30, 15, 35, 9, 0.6, 0.26)],
                 [(29.5, 11.5, 2.9, 1.9, -20)])
    p.put(rest, 2.5, 0)
    return p

def chair_seat():
    # the seat: scratched across, and rubbed where it is sat on (one patch, off the middle, not round)
    return sheet(42, 38, 5, [(5, 8, 20, 24, 0.6, 0.26), (13, 27, -25, 20, -0.8, 0.26), (22, 5, 15, 17, 0.5, 0.26), (25, 31, -8, 14, 0.4, 0.26), (8, 19, 40, 10, -0.3, 0.26)],
                 [(23, 19, 3.4, 2.3, 25)])

def chair_rear():
    p = Pic(42, 58)
    chair_tube(p, [(0, 3.2), (38.8, 42)], 54, reach=18)
    return p

# ---------------------------------------------------------------- the ladder
def ladder_rails(w, h, rails, ends, top):
    """Two rails (x ranges) scraped at their ends: lines along the rail, a few short scuffs, and grime where hands and floors meet them."""
    p = Pic(w, h); x, y = grid(w, h)
    marks = []; patches = []
    for a, b in rails:
        mid = (a + b) / 2
        for k in range(4):     # the bottom end, where the ladder is dragged and dropped
            marks.append((a + 0.6 + rs.rand() * (b - a - 1.2), ends - 3 - rs.rand() * 12, 90 + rs.randn() * 3, 4 + rs.rand() * 7, rs.randn() * 0.15, 0.3 + rs.rand() * 0.25))
        marks.append((a + 0.8 + rs.rand() * (b - a - 1.6), top + 2 + rs.rand() * 4, 90 + rs.randn() * 3, 3 + rs.rand() * 4, 0.1, 0.3))
        patches.append((mid, ends - 2.5, 1.7, 2.8, 8))
        patches.append((mid + 0.4, top + 2.5, 1.3, 1.8, -10))
    bright, dark = scratches(w, h, marks)
    p.wear(bright)
    for cx, cy, rx, ry, turn in patches: p.wear(scuff(w, h, cx, cy, rx, ry, turn, strength=0.8))
    grime = np.clip((cloud(w, h, 10, stretch=2.5) - 0.2) / 1.4, 0, 1) * np.clip(1 - np.abs(y - ends) / 12, 0, 1)
    p.dim(1 - 0.1 * grime - 0.4 * dark * (1 - bright))
    return p

def ladder_front(): return ladder_rails(30, 96, [(0, 6), (24, 30)], 87, 5)
def ladder_rear(): return ladder_rails(26, 92, [(0, 5), (21, 26)], 83, 4)

def ladder_tread():
    """A tread: five grip ribs along it; the crest of each is polished through where feet are put, most in the middle."""
    p = Pic(22, 13); x, y = grid(22, 13)
    along = cloud(22, 13, 2.6, stretch=0.4)
    for k in range(5):
        ry = 11.3 - 2.4 * k
        band = np.clip(1 - np.abs(y - ry) / 0.7, 0, 1)
        feet = np.exp(-((x - 11) / 6.5) ** 2) * 1.6 + 0.2
        p.wear(band * np.clip((along + rs.randn() * 0.3 + feet - 1.2) / 0.5, 0, 1))
    bright, dark = scratches(22, 13, [(3, 3, 10, 9, 0.3, 0.25), (12, 10, -8, 8, 0.3, 0.25)])
    p.wear(bright * 0.85)
    p.dim(edge_grime(22, 13, 0.8, depth=1.5, amount=0.25) * (1 - 0.35 * dark))
    return p

def ladder_spreader():
    return sheet(20, 16, 2, [(3, 4, 12, 9, 0.3, 0.25), (9, 12, -10, 8, 0.3, 0.25)], [(15, 10.5, 1.2, 0.9, 20)], grime=0.2)

# ---------------------------------------------------------------- the can
CAN_R = 24.4
def can_body():
    """The barrel: a dull rim, and by each of the three dents (models.py DENTS) a scrape where it was struck. The galvanizing is otherwise whole."""
    W = px(2 * math.pi * CAN_R); w = W / S
    p = Pic(w, 84, W); x, y = grid(w, 84)
    rim = np.clip(1 - np.minimum(y, 84 - y) / 5.5, 0, 1)
    streak = cloud(w, 84, 4, stretch=0.35)
    p.wear(np.clip((streak * 0.45 + rim * 1.2 - 0.55) / 0.9, 0, 1) * rim * 0.8 * np.where(y < 42, 1.0, 0.5))
    marks, patches = [], []
    for th, along, side in ((1.2, -14, 1), (3.9, 18, -1), (5.3, -22, 1)):
        cx, cy = ((math.pi - th) % math.tau) * CAN_R - side * 7.0, along + 42      # u = (pi - angle) / 2 pi: the angle models.py DENTS has, as the picture's
        for k in range(3):
            marks.append((cx - 3 + k * 2.3 + rs.randn() * 0.4, cy - 4 + k * 1.6, 62 + rs.randn() * 6, 6 + rs.rand() * 6, rs.randn() * 0.3, 0.3))
        patches.append((cx + 1, cy + 1.5, 1.8, 1.2, 35))
    bright, dark = scratches(w, 84, marks)
    p.wear(bright)
    for cx, cy, rx, ry, turn in patches: p.wear(scuff(w, 84, cx, cy, rx, ry, turn, strength=0.75))
    soot = np.clip((cloud(w, 84, 22, stretch=1.5) - 0.3) / 1.5, 0, 1) * np.clip((y - 60) / 24, 0, 1)
    p.dim(1 - 0.07 * soot - 0.35 * dark * (1 - bright))
    return p

def can_lid():
    return None       # the lid has no wear picture: its rim is the can's to wear

# ---------------------------------------------------------------- the fire extinguisher
EXT_R = 13.3
def ext_body():
    """The red cylinder, 90 tall (a picture row is a y: the valve's end is the top). From the top: the neck and valve, which have none; the shoulder
    and the red above the label; the label with its printing; the red below it, chipped at the foot; the skirt. The gauge's face is on the neck."""
    W = px(2 * math.pi * EXT_R); w = W / S
    p = Pic(w, 90, W); x, y = grid(w, 90)
    th = np.broadcast_to((np.arange(W) + 0.5) / W * math.tau, (p.H, W))
    # the red below the label: chips at the foot, small and ragged, more of them lower; the skirt (plastic) from 87.5 down wears nothing
    for _ in range(8):
        cx = (0.08 + rs.rand() * 0.84) * w; cy = 80 + rs.rand() ** 0.6 * 7.0
        p.wear(scuff(w, 90, cx, cy, 0.8 + rs.rand() * 1.0, 0.5 + rs.rand() * 0.7, rs.rand() * 180, strength=1.0, grain=0.7) * (y < 87.6))
    bright, dark = scratches(w, 90, [(0.3 * w, 74, 12, 9, 0.5, 0.28), (0.62 * w, 33, -70, 8, 0.4, 0.26), (0.47 * w, 25, 15, 5, 0.2, 0.26)])
    p.wear(bright)
    printed = label_print(p, W)
    gauge_face(p, W, th)
    soot = np.clip((cloud(w, 90, 20, stretch=2.0) - 0.3) / 1.5, 0, 1) * np.clip((y - 55) / 30, 0, 1)
    p.dim(1 - 0.07 * soot - 0.35 * dark * (1 - bright))
    p.rgb = p.rgb * printed
    return p

def label_print(p, W):
    """The label (units 48.6 to 70.2 down the picture): a red head with FIRE EXTINGUISHER, three squares, lines; on the front, a quarter turn
    toward the reader. Returns the multiplier the printing is. Printed by multiplying the cream paper, so the white of a letter is the paper."""
    img = Image.new('RGB', (W, p.H), (255, 255, 255)); d = ImageDraw.Draw(img)
    top = 48.6 * S; cx = W * 0.25; k = S * EXT_R / 13.25     # a label unit in px along the round
    X = lambda u: cx + u * k
    ink, red, white = (24, 24, 28), (212, 36, 28), (255, 255, 255)
    d.rectangle([X(-15), top + 0.9 * S, X(15), top + 6.3 * S], fill=red)
    f = ImageFont.truetype(FONT, round(2.2 * S))
    d.text((X(0), top + 3.6 * S), 'FIRE EXTINGUISHER', font=f, fill=white, anchor='mm')
    f2 = ImageFont.truetype(FONT, round(3.0 * S))
    for i, (u, letter) in enumerate(((-10.5, 'A'), (-5.5, 'B'), (-0.5, 'C'))):
        d.rectangle([X(u - 2.0), top + 8.2 * S, X(u + 2.0), top + 12.4 * S], fill=red if i == 1 else ink)
        d.text((X(u), top + 10.4 * S), letter, font=f2, fill=white, anchor='mm')
    for j, (u0, u1) in enumerate(((4, 14), (4, 12), (4, 14), (4, 10))):
        d.rectangle([X(u0), top + (8.4 + j * 1.2) * S, X(u1), top + (8.9 + j * 1.2) * S], fill=ink)
    d.rectangle([X(-13.5), top + 14.2 * S, X(13.5), top + 14.6 * S], fill=ink)
    f3 = ImageFont.truetype(FONT, round(1.2 * S))
    d.text((X(0), top + 16.6 * S), 'PULL PIN  AIM LOW  SQUEEZE  SWEEP', font=f3, fill=ink, anchor='mm')
    out = np.asarray(img).astype(float) / 255.0
    return out

def gauge_face(p, W, th):
    """The gauge's face, on the neck 36 above the middle at the front: the dial is on a plane facing the reader 6.5 from the axis, so each pixel's
    place on it follows from its angle round the axis (u as above): x = -6.5 / tan(angle). Cream face (the surface), a green wedge, a red one and a needle."""
    yy = (np.arange(p.H) + 0.5)[:, None] / S - 45.0
    with np.errstate(divide='ignore', invalid='ignore'):
        gx = -6.5 / np.tan(th)
    gy = -(yy + 36.0)                # up the dial
    r = np.hypot(gx, gy); ang = np.degrees(np.arctan2(gx, gy))         # degrees clockwise from up
    face = (r < 3.15) & (th > 0.7) & (th < 2.4)
    green, red, ink = np.array([0.30, 0.66, 0.34]), np.array([0.86, 0.16, 0.12]), np.array([0.09, 0.09, 0.1])
    m = np.ones((p.H, p.W, 3))
    m[face & (np.abs(ang) < 28)] = green; m[face & (ang < -30) & (ang > -110)] = red
    needle = face & (np.abs(gx * math.cos(math.radians(12)) - gy * math.sin(math.radians(12))) < 0.2) & (gy * math.cos(math.radians(12)) + gx * math.sin(math.radians(12)) > -0.3)
    m[needle] = ink
    p.rgb = p.rgb * m

# ---------------------------------------------------------------- files
PICTURES = {'chair-back': chair_back, 'chair-seat': chair_seat, 'chair-rear': chair_rear, 'can-body': can_body, 'can-lid': can_lid,
            'ladder-front': ladder_front, 'ladder-tread': ladder_tread, 'ladder-rear': ladder_rear, 'ladder-spreader': ladder_spreader, 'ext-body': ext_body}

def build(out_dir):
    parts, sheets = {}, {}
    for obj, specs in OBJECTS.items():
        pics = [(spec, PICTURES[spec[0]]()) for spec in specs]
        placed = [(s, p) for s, p in pics if p is not None]
        W = sum(p.W for _, p in placed) + GUTTER * (len(placed) - 1); H = max(p.H for _, p in placed)
        rgba = np.zeros((H, W, 4), dtype='uint8'); rgba[..., :3] = 255; x0 = 0
        for (name, wrap, bw, bh, *px), p in placed:
            rgb = (np.clip(p.rgb, 0, 1) * 255 + 0.5).astype('uint8'); al = (np.clip(p.worn, 0, 1) * 255 + 0.5).astype('uint8')
            block = np.dstack([rgb, al])
            rgba[:p.H, x0:x0 + p.W] = block
            rgba[p.H:, x0:x0 + p.W] = block[-1:]            # rows below a short picture repeat its last
            if x0 + p.W < W: rgba[:, x0 + p.W:x0 + p.W + GUTTER] = rgba[:, x0 + p.W - 1:x0 + p.W]
            parts[name] = {'object': obj, 'wrap': wrap, 'box': [bw, bh], 'map': [x0 / W, 0, p.W / W, p.H / H], 'file': f'wear-{obj}.webp'}
            x0 += p.W + GUTTER
        for (name, wrap, bw, bh, *px), p in pics:
            if p is None: parts[name] = {'object': obj, 'wrap': wrap, 'box': [bw, bh], 'map': None, 'file': f'wear-{obj}.webp'}
        # the gutters after the first picture were filled from it; the last picture's gutter does not exist
        img = Image.fromarray(rgba, 'RGBA')
        img.save(os.path.join(out_dir, f'wear-{obj}.webp'), 'WEBP', quality=82, alpha_quality=92, method=6, exact=True)
        sheets[obj] = (img, [(s[0], parts[s[0]]['map']) for s, _ in placed])
        print('wrote', f'wear-{obj}.webp', W, 'by', H, flush=True)
    return parts, sheets

def contact_sheet(sheets, path):
    """The four pictures as they would look on a gray surface: multiplied in, the worn-through pale amber, each scaled to fit a cell."""
    cells = []
    for obj, (img, maps) in sheets.items():
        a = np.asarray(img).astype(float) / 255.0
        surface = np.array([0.66, 0.68, 0.72]); under = np.array([0.98, 0.9, 0.62])
        shown = (surface * (1 - a[..., 3:4]) + under * a[..., 3:4]) * a[..., :3]
        pic = Image.fromarray((np.clip(shown, 0, 1) * 255).astype('uint8'))
        scale = min(1.0, 900 / pic.width, 700 / pic.height); pic = pic.resize((round(pic.width * scale), round(pic.height * scale)), Image.LANCZOS)
        d = ImageDraw.Draw(pic)
        for name, m in maps:
            d.text((m[0] * pic.width + 6, 4), name, fill=(10, 10, 10), font=ImageFont.truetype(FONT, 13))
        cells.append((obj, pic))
    cw, ch = 940, 740
    out = Image.new('RGB', (cw * 2, ch * 2), (233, 237, 245)); d = ImageDraw.Draw(out)
    for i, (obj, pic) in enumerate(cells):
        ox, oy = (i % 2) * cw + 20, (i // 2) * ch + 40
        d.text((ox, oy - 28), f'{obj}: the picture an object wears (worn through in amber, the surface a gray, the rest what it is multiplied by)', fill=(20, 28, 44), font=ImageFont.truetype(FONT, 14))
        out.paste(pic, (ox, oy))
    out.save(path)

if __name__ == '__main__':
    out_dir = sys.argv[1]; opt = lambda n: sys.argv[sys.argv.index(n) + 1] if n in sys.argv else None
    json_path = opt('--json')
    if not json_path: sys.exit('wear.py: --json <wear.json> is required (models.py reads it); it is not written into the art folder')
    os.makedirs(out_dir, exist_ok=True)
    parts, sheets = build(out_dir)
    json.dump({'parts': parts}, open(json_path, 'w'), indent=1)
    if opt('--sheet'): contact_sheet(sheets, opt('--sheet'))
