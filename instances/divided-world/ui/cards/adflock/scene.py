"""AdFlock card art: a flock of pop-up windows flying like birds across a sky, in a V, each with a title bar,
a red close box and a pair of white wings."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))   # rig.py is one folder up, shared by every card
sys.dont_write_bytecode = True           # no __pycache__ beside the card folders: the art guard reads every folder there as a card's
import bpy
import rig

OUT = sys.argv[-1]
rnd = random.Random(int(os.environ.get('FLOCK_SEED', '11')))
sc = rig.reset()
rig.backdrop(26, [(0.0, '#ffb48c'), (0.28, '#ff8fa8'), (0.55, '#6aa8f0'), (1.0, '#1f4fc0')], strength=1.0)
rig.world((0.55, 0.65, 0.9), 0.7)

# ---- a low sun and clouds -----------------------------------------------------------------------------
rig.ball((1.0, 14, -2.2), 1.9, rig.glow('sun', (1.0, 0.85, 0.55), 6), 'sun', 48)
rig.ball((1.0, 13.5, -2.2), 3.0, rig.glow('sunhalo', (1.0, 0.75, 0.5), 1.0, alpha=0.04), 'sunhalo', 48)
cloud = rig.plastic('cloud', rig.hexrgb('#fff4f0'), rough=0.9)
cloud_lo = rig.plastic('cloud-lo', rig.hexrgb('#ffd2cc'), rough=0.9)
def puff(x, y, z, s, mat=cloud, seed=0):
    r = random.Random(seed)
    for i in range(7):
        rig.ball((x + (i - 3) * 0.55 * s + r.uniform(-0.15, 0.15) * s, y + r.uniform(-0.3, 0.3), z + r.uniform(0.0, 0.3) * s + (0.3 * s if 1 < i < 5 else 0)),
                 s * (0.55 + r.uniform(-0.1, 0.25) + (0.2 if 1 < i < 5 else 0)), mat, 'cloud', 20, scale=(1, 0.8, 0.7))
puff(-2.9, 9, -3.5, 1.2, cloud_lo, 1)           # the clouds sit low and spread wide; none stands in the left margin beside the letters
puff(3.5, 11, -4.3, 1.7, cloud_lo, 2)
puff(-0.2, 7, -5.0, 1.0, cloud, 3)
puff(4.2, 12, -0.8, 0.9, cloud, 4)

# ---- a window with wings --------------------------------------------------------------------------------
LOOKS = {'classic': ('#2a52d6', '#d9dbe3', '#ffffff', '#3d4fb5'), 'loud': ('#d6232a', '#ffe14a', '#fff6a8', '#8a1018'),
         'chat': ('#13a05a', '#e4f3e8', '#ffffff', '#0b6a3b'), 'slick': ('#7a3fd0', '#2a2038', '#463863', '#c9a8ff')}
wingmat = rig.plastic('wing', rig.hexrgb('#fbfdff'), rough=0.5, coat=0.3)
white = rig.plastic('white', (0.95, 0.95, 0.97), rough=0.4, coat=0.2)
redx = rig.plastic('close', rig.hexrgb('#e8281e'), rough=0.25, coat=0.6)
gray = rig.plastic('gray-line', rig.hexrgb('#8d90a0'), rough=0.5)
def front(name, outline, y0, y1, mat, loc, bevel=0.01):
    o = rig.slab(name, outline, y0, y1, mat, bevel); o.location = loc; return o

def window(look, flap, art):
    """Built facing the camera at 1.0 wide, 0.76 tall, about the origin; `flap` is the wings' lift in degrees."""
    bar, body, panel, line = LOOKS[look]
    frame = rig.plastic('frame', rig.hexrgb(body), rough=0.35, coat=0.4)
    barm = rig.plastic('bar', rig.hexrgb(bar), rough=0.3, coat=0.7)
    panm = rig.plastic('panel', rig.hexrgb(panel), rough=0.5)
    inkm = rig.plastic('ink', rig.hexrgb(line), rough=0.5)
    parts = [front('frame', rig.rrect(1.0, 0.76, 0.05, 3), -0.03, 0.03, frame, (0, 0, 0), 0.015)]
    parts.append(front('title', rig.rrect(0.92, 0.14, 0.03, 2), -0.05, -0.02, barm, (0, 0, 0.27), 0.01))
    parts.append(front('close', rig.rrect(0.11, 0.1, 0.02, 2), -0.07, -0.04, redx, (0.38, 0, 0.27), 0.01))
    for sgn in (-1, 1):                                      # the x
        x = front('x', rig.rrect(0.1, 0.018, 0.005, 1), -0.085, -0.07, white, (0.38, 0, 0.27), 0.003); x.rotation_euler = (0, math.radians(45 * sgn), 0); parts.append(x)
    parts.append(front('title-txt', rig.rrect(0.32, 0.03, 0.01, 1), -0.065, -0.04, white, (-0.25, 0, 0.27), 0.004))
    parts.append(front('panel', rig.rrect(0.88, 0.52, 0.02, 2), -0.05, -0.02, panm, (0, 0, -0.07), 0.008))
    if art == 'pic':
        parts.append(front('pic', rig.rrect(0.34, 0.34, 0.02, 2), -0.065, -0.04, barm, (-0.25, 0, -0.04), 0.006))
        parts.append(front('l1', rig.rrect(0.34, 0.04, 0.01, 1), -0.065, -0.04, inkm, (0.2, 0, 0.03), 0.004))
        parts.append(front('l2', rig.rrect(0.26, 0.04, 0.01, 1), -0.065, -0.04, inkm, (0.16, 0, -0.05), 0.004))
        parts.append(front('btn', rig.rrect(0.22, 0.09, 0.03, 2), -0.07, -0.04, redx, (0.2, 0, -0.16), 0.008))
    elif art == 'burst':
        parts.append(front('burst', rig.star(9, 0.24, 0.13), -0.065, -0.04, redx, (-0.2, 0, -0.06), 0.006))
        parts.append(front('l1', rig.rrect(0.36, 0.05, 0.01, 1), -0.065, -0.04, inkm, (0.22, 0, 0.02), 0.004))
        parts.append(front('l2', rig.rrect(0.3, 0.05, 0.01, 1), -0.065, -0.04, inkm, (0.19, 0, -0.08), 0.004))
    else:
        for k, w in enumerate((0.7, 0.55, 0.62, 0.4)):
            parts.append(front('l', rig.rrect(w, 0.045, 0.01, 1), -0.065, -0.04, inkm, (-0.44 + w / 2 + 0.06, 0, 0.1 - k * 0.1), 0.004))
    for sgn in (-1, 1):                                       # two wings, the feathers a tapered outline, lifted off the side
        wing = rig.slab('wing', [(0, 0.2), (0.35, 0.34), (0.8, 0.42), (1.15, 0.26), (0.95, 0.14), (1.2, 0.0), (0.9, -0.04), (1.0, -0.2), (0.6, -0.14), (0.0, -0.18)],
                        -0.03, 0.03, wingmat, 0.02)
        wing.scale = (sgn * 0.62, 1, 0.62); wing.location = (sgn * 0.5, 0.02, 0.0)
        wing.rotation_euler = (0, math.radians(-sgn * flap), 0)
        wing.rotation_mode = 'XYZ'
        parts.append(wing)
    return parts

# ---- the flock: a V heading up and to the left, nearer birds larger --------------------------------------
# (look, art, x, y, z, size, roll, yaw, pitch, flap)
FLOCK = [
    ('classic', 'pic',   -0.55, -1.6, 2.35, 1.12, -14, 14, -8, 28),     # the leader
    ('loud',    'burst',  0.95, -0.8, 1.55, 0.88, -10, 20, -6, -8),
    ('chat',    'text',   2.05, 0.2, 0.95, 0.7, -8, 26, -4, 36),
    ('slick',   'pic',   -1.7, -0.5, 1.25, 0.9, -16, 8, -10, 40),
    ('classic', 'text',  -2.5, 1.0, 0.45, 0.62, -12, 4, -8, -12),
    ('loud',    'pic',    0.3, 1.5, 3.3, 0.7, -12, 18, -10, 34),
    ('chat',    'burst', -1.55, 2.2, 3.55, 0.6, -18, 10, -12, -6),
    ('classic', 'burst', -0.9, 4.0, 0.05, 0.5, -6, 20, -6, 30),
    ('slick',   'text',   1.8, 3.2, 2.85, 0.5, -10, 24, -8, 38),
    ('loud',    'text',   2.45, 2.0, 3.8, 0.4, -14, 14, -10, 20),
    ('chat',    'pic',   -2.6, 5.0, 2.5, 0.4, -8, 6, -6, 24),
    ('slick',   'burst', -0.2, 6.0, 0.9, 0.36, -10, 16, -6, -10),
    ('classic', 'text',   2.2, 5.5, 1.3, 0.34, -8, 22, -6, 30),
]
for look, art, x, y, z, size, roll, yaw, pitch, flap in FLOCK:
    rig.group(window(look, flap, art), loc=(x, y, z), rot=(pitch, roll, yaw), scale=size)
    # a faint streak behind it, so it reads as flying
    back = [(x + 0.9 * size * t, y + 0.05, z - 0.35 * size * t) for t in (0.8, 1.2, 1.6, 2.0)]
    rig.tube('streak', back, 0.012 * size + 0.004, rig.glow('streak', (1, 1, 1), 2.0, alpha=0.2), res=2)

# ---- light -------------------------------------------------------------------------------------------------
rig.area('key', (-5, -9, 8), 4.0, 2600, rgb=(1.0, 0.95, 0.88), look_at=(0, 0, 1.5))
rig.area('fill', (6, -8, 1), 5.0, 900, rgb=(0.7, 0.8, 1.0), look_at=(0, 0, 1.5), glossy=False)
rig.area('rim', (4, 4, 6), 4.0, 1600, rgb=(1.0, 0.7, 0.5), look_at=(0, 0, 1.5), glossy=False)
rig.camera(60, fstop=None, elev=0, target=(0, 0, 0))
rig.render(OUT)
