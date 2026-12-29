"""Cut to Pieces card art: a forum post caught bursting into twelve jigsaw pieces, seen a little from above, its avatar
and its lines of words split across them, a blade's bright cut still running through the gap down the middle, over
Salty's pink. (The card cuts a forum post into a jigsaw puzzle, to be put back together.)"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))   # rig.py is one folder up, shared by every card
sys.dont_write_bytecode = True           # no __pycache__ beside the card folders: the art guard reads every folder there as a card's
import numpy as np
import bpy, bmesh
from mathutils import Vector
import rig

OUT = sys.argv[-1]
rnd = random.Random(int(os.environ.get('CUT_SEED', '3')))
sc = rig.reset()
FLOOR = -2.5
PW, PH = 4.2, 3.4                        # the post, before it is cut
COLS, ROWS = 4, 3
THICK = 0.42

def ident(o):
    sc.collection.objects.link(o)
    return o

# ---- the post, painted flat: every piece's face is its own part of this one picture ----------------------------------
TW, TH = 1260, 1020
yy, xx = np.mgrid[0:TH, 0:TW] + 0.5      # from the top left
tex = np.zeros((TH, TW, 3))
def srgb(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
def paint(u0, v0, u1, v1, color, r=0):
    """A rounded rectangle from (u0, v0) to (u1, v1), in parts of the post's width and height, r in pixels."""
    cx, cy = (u0 + u1) * TW / 2, (v0 + v1) * TH / 2; hw, hh = (u1 - u0) * TW / 2, (v1 - v0) * TH / 2
    qx, qy = np.abs(xx - cx) - hw + r, np.abs(yy - cy) - hh + r
    d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
    a = np.clip(0.5 - d, 0, 1)[..., None]
    tex[:] = tex * (1 - a) + srgb(color) * a
def disc(u, v, rx, color, ry=None):
    ry = ry or rx
    d = (np.hypot((xx - u * TW) / rx, (yy - v * TH) / ry) - 1) * min(rx, ry)
    a = np.clip(0.5 - d, 0, 1)[..., None]
    tex[:] = tex * (1 - a) + srgb(color) * a
paint(0, 0, 1, 1, '#fff6f8')
paint(0, 0, 1, 0.17, '#4a0c2c')                                   # the header bar, with its pills and its dots
paint(0.035, 0.05, 0.46, 0.12, '#ffd7e5', 30)
for i, c in enumerate(('#ff3d7f', '#ffd21f', '#ff3d7f')):
    disc(0.80 + i * 0.065, 0.085, 24, c)
paint(0, 0.17, 1, 0.19, '#ff3d7f')
paint(0, 0.19, 0.345, 1, '#ffc4d8')                               # the side panel
paint(0.345, 0.19, 0.355, 1, '#ff7aa8')
# the avatar: an invented face, a violet one with three tufts, on a yellow square
AU0, AV0, AU1, AV1 = 0.035, 0.245, 0.31, 0.585
paint(AU0 - 0.012, AV0 - 0.014, AU1 + 0.012, AV1 + 0.014, '#3a0a22', 34)
paint(AU0, AV0, AU1, AV1, '#ffd21f', 26)
ac, av = (AU0 + AU1) / 2, (AV0 + AV1) / 2 + 0.025
def spike(pts, color):
    """A triangle, its corners in parts of the post's width and height."""
    p = [(u * TW, v * TH) for u, v in pts]
    turn = np.sign((p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]))
    d = np.min([turn * ((x1 - x0) * (yy - y0) - (y1 - y0) * (xx - x0)) / math.hypot(x1 - x0, y1 - y0)
                for (x0, y0), (x1, y1) in zip(p, p[1:] + p[:1])], axis=0)
    a = np.clip(0.5 + d, 0, 1)[..., None]
    tex[:] = tex * (1 - a) + srgb(color) * a
for du, tip in ((-0.065, -0.085), (0.0, 0.0), (0.065, 0.085)):      # three tufts
    spike([(ac + du - 0.038, av - 0.08), (ac + du + 0.038, av - 0.08), (ac + tip, av - 0.215 + abs(tip) * 0.35)], '#7a3cf0')
paint(ac - 0.103, av - 0.118, ac + 0.103, av + 0.122, '#7a3cf0', 82)
for s in (-1, 1):
    disc(ac + s * 0.043, av - 0.030, 40, '#ffffff', 46)
    disc(ac + s * 0.043 + 0.006, av - 0.024, 21, '#1c0512', 26)
    disc(ac + s * 0.043 + 0.012, av - 0.040, 8, '#ffffff')
disc(ac, av + 0.055, 62, '#ffffff', 36)                           # an open grin: a white disc under a face-colored one
disc(ac, av + 0.032, 74, '#7a3cf0', 30)
paint(0.055, 0.64, 0.29, 0.70, '#4a0c2c', 22)                     # the name, and what stands under it
paint(0.085, 0.74, 0.26, 0.775, '#c2255f', 14)
paint(0.085, 0.81, 0.26, 0.845, '#c2255f', 14)
for i in range(3):
    disc(0.10 + i * 0.07, 0.915, 27, '#ff3d7f')
for v, words in ((0.265, (24, 29)), (0.43, (16, 36)), (0.555, (30, 17)), (0.74, (21, 31)), (0.845, (27, 13))):
    u = 0.40                                                      # the words: soft bars, two at most on any piece
    for w in words:                                               # (their lengths in hundredths)
        paint(u, v, u + w / 100, v + 0.042, '#a35f81', 21)
        u += w / 100 + 0.03
paint(0.40, 0.90, 0.57, 0.965, '#ff3d7f', 24)                     # two buttons at the foot
paint(0.60, 0.90, 0.77, 0.965, '#ffc4d8', 24)

img = bpy.data.images.new('post', TW, TH, alpha=True)
img.pixels.foreach_set(np.dstack([tex[::-1], np.ones((TH, TW))]).astype(np.float32).ravel())
img.pack()

# ---- materials -------------------------------------------------------------------------------------------------------
face, n, l, b = rig.material('face')
it = n.new('ShaderNodeTexImage'); it.image = img; it.extension = 'EXTEND'
l.new(it.outputs['Color'], b.inputs['Base Color']); l.new(it.outputs['Color'], b.inputs['Emission Color'])
b.inputs['Emission Strength'].default_value = 0.1; b.inputs['Roughness'].default_value = 0.3
b.inputs['Coat Weight'].default_value = 0.6; b.inputs['Coat Roughness'].default_value = 0.06
b.inputs['Specular IOR Level'].default_value = 0.25
edge = rig.plastic('cut-edge', rig.hexrgb('#ff1f74'), rough=0.2, coat=0.8, emit=0.16)

# ---- the pieces ------------------------------------------------------------------------------------------------------
HEAD = (((.34, -.02), (.44, .0), (.40, .09)), ((.36, .15), (.28, .17), (.29, .26)), ((.30, .36), (.40, .40), (.50, .40)))
def knob():
    """A tab's outline from (0, 0) to (1, 0), out along +v: points of three curves and their mirror."""
    segs, at = [], (0.0, 0.0)
    for c1, c2, p in HEAD:
        segs.append((at, c1, c2, p)); at = p
    m = lambda q: (1 - q[0], q[1])
    segs += [(m(s[3]), m(s[2]), m(s[1]), m(s[0])) for s in reversed(segs)]
    pts = [(0.0, 0.0)]
    for p0, c1, c2, p1 in segs:
        for k in range(1, 9):
            t = k / 8; s = 1 - t
            pts.append(tuple(s ** 3 * p0[i] + 3 * s * s * t * c1[i] + 3 * s * t * t * c2[i] + t ** 3 * p1[i] for i in (0, 1)))
    return pts
KNOB = knob()
xs = [-PW / 2 + PW * i / COLS for i in range(COLS + 1)]
zs = [PH / 2 - PH * j / ROWS for j in range(ROWS + 1)]           # from the top
def cut(a, b, sign):
    """The cut from a to b: straight on the post's rim (sign 0), else with a tab to one side."""
    a, b = Vector(a), Vector(b)
    if not sign:
        return [a, b]
    d = b - a; nrm = Vector((-d.y, d.x)).normalized(); size = min(PW / COLS, PH / ROWS) * sign * 0.95
    return [a + d * u + nrm * (v * size) for u, v in KNOB]
across = {(i, j): cut((xs[i], zs[j]), (xs[i + 1], zs[j]), 0 if j in (0, ROWS) else (1 if (i + j) % 2 else -1))
          for i in range(COLS) for j in range(ROWS + 1)}
down = {(i, j): cut((xs[i], zs[j]), (xs[i], zs[j + 1]), 0 if i in (0, COLS) else (1 if (i + j) % 2 else -1))
        for i in range(COLS + 1) for j in range(ROWS)}

def piece(i, j):
    ring = across[i, j][:-1] + down[i + 1, j][:-1] + across[i, j + 1][::-1][:-1] + down[i, j][::-1][:-1]
    c = Vector(((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2))
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap')
    f = [bm.verts.new((p.x - c.x, -THICK / 2, p.y - c.y)) for p in ring]
    k = [bm.verts.new((p.x - c.x, THICK / 2, p.y - c.y)) for p in ring]
    front, back = bm.faces.new(f), bm.faces.new(list(reversed(k)))
    for q in range(len(ring)):
        side = bm.faces.new((f[q], k[q], k[(q + 1) % len(ring)], f[(q + 1) % len(ring)])); side.material_index = 1
    back.material_index = 1
    for loop in front.loops:
        loop[uv].uv = ((loop.vert.co.x + c.x) / PW + 0.5, (loop.vert.co.z + c.y) / PH + 0.5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('piece'); bm.to_mesh(me); bm.free()
    me.materials.append(face); me.materials.append(edge)
    o = ident(bpy.data.objects.new('piece', me))
    md = o.modifiers.new('bevel', 'BEVEL'); md.width = 0.04; md.segments = 3; md.limit_method = 'ANGLE'; md.angle_limit = math.radians(50)
    return o, c

# Each half of the post still holds together, its pieces only just parting along their cuts; three of those nearest the blade
# have left it and come tumbling at the viewer, and a corner has started to lift: (across, toward the viewer, up) from their places, and degrees turned.
FLOWN = {
    (1, 2): (-0.66, 2.4, -0.80, (-14, -24, 20)),
    (2, 0): (0.02, 1.1, 0.36, (22, 18, -24)),
    (2, 2): (0.20, 2.5, -0.74, (-8, 6, 16)),
    (0, 0): (-0.09, 0.05, 0.12, (-2, -5, 3)),
}
GAP = 0.31                               # how far each half has parted from the blade's line
PART = 0.085                             # and how far a piece still in its half stands from the next
parts = []
for i in range(COLS):
    for j in range(ROWS):
        o, c = piece(i, j)
        gap = PART * (0.4 if i < 2 and j < 2 else 1.0)    # closer about the avatar, so that the face still reads
        dx, near, dz, turn = FLOWN.get((i, j), ((i % 2 - 0.5) * 2 * gap, 0.0, (1 - j) * gap * 1.3, (rnd.uniform(-2, 2), 0.0, rnd.uniform(-2, 2))))
        o.location = (c.x + dx + (GAP if i >= COLS // 2 else -GAP), -near, c.y + dz + (0.1 if i >= COLS // 2 else -0.1))
        o.rotation_euler = tuple(math.radians(a) for a in turn)
        parts.append(o)

# ---- the cut: a bright tapered streak down the gap, painted with its own glow -----------------------------------------
def streak(name, width, length, loc, roll, strength, core='#ffffff', halo='#ff3d7f', core_w=0.075, opacity=1.0):
    w, h = 128, 512
    u = (np.arange(w) + 0.5) / w * 2 - 1; v = (np.arange(h) + 0.5) / h * 2 - 1
    U, V = np.meshgrid(u, v)
    taper = np.clip(1 - np.abs(V) ** 2.2, 0, 1)
    hot = np.clip((core_w * taper - np.abs(U)) / 0.03 + 0.5, 0, 1) * (taper > 0)
    soft = np.exp(-(U / (0.30 * taper + 1e-3)) ** 2) * taper * 0.9
    a = np.clip(hot + soft, 0, 1)
    rgb = srgb(halo)[None, None] * (1 - hot[..., None]) + srgb(core)[None, None] * hot[..., None]
    pic = bpy.data.images.new(name, w, h, alpha=True)
    pic.pixels.foreach_set(np.dstack([rgb, a * opacity]).astype(np.float32).ravel()); pic.pack()
    m, n, l, b = rig.material(name)
    t = n.new('ShaderNodeTexImage'); t.image = pic; t.extension = 'CLIP'
    em = n.new('ShaderNodeEmission'); l.new(t.outputs['Color'], em.inputs['Color']); em.inputs['Strength'].default_value = strength
    tr = n.new('ShaderNodeBsdfTransparent'); mx = n.new('ShaderNodeMixShader')
    l.new(t.outputs['Alpha'], mx.inputs[0]); l.new(tr.outputs[0], mx.inputs[1]); l.new(em.outputs[0], mx.inputs[2])
    l.new(mx.outputs[0], n['Material Output'].inputs['Surface'])
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=(math.radians(90), roll, 0))
    o = bpy.context.object; o.scale = (width, length, 1); o.data.materials.append(m)
    o.visible_shadow = False
    return o
parts.append(streak('cut', 1.25, 6.0, (0.0, -0.3, 0.0), math.radians(1.5), 1.8))
spark = rig.glow('spark', rig.hexrgb('#ffb3d0'), 2.2)
lean = math.radians(1.5)                  # slivers of light struck off the blade, lying the way it runs
for x, z, length in ((-0.20, 1.95, 0.42), (0.19, 0.95, 0.30), (-0.17, -0.35, 0.34), (0.16, -1.45, 0.46), (-0.13, -2.15, 0.22), (0.14, 2.35, 0.24)):
    d = Vector((math.sin(lean), 0, math.cos(lean))) * length / 2; a = Vector((x + z * math.sin(lean), -0.45, z))
    parts.append(rig.cone(a, a + d, 0.028, 0.0, spark, 8)); parts.append(rig.cone(a, a - d, 0.028, 0.0, spark, 8))

ROLL = -15                                # the cut leans, top to the right
rig.group(parts, loc=(0.14, 0.3, 1.24), rot=(-13, -ROLL, 13), scale=0.97)

# ---- the ground: a glossy checker floor under a pink glow -------------------------------------------------------------
rig.backdrop(16, [(0.0, '#14030a'), (0.42, '#3c0822'), (0.56, '#8e1244'), (0.72, '#4a0826'), (1.0, '#14030a')])
rig.world((0.10, 0.015, 0.05), 0.6)
rig.floor(FLOOR, rig.checker('tiles', '#580e33', '#200512', 56, rough=0.12), size=60, y=8)
crumb = rig.plastic('crumb', rig.hexrgb('#ff6a9c'), rough=0.2, coat=0.6, emit=0.15)
pale = rig.plastic('crumb-pale', rig.hexrgb('#ffe3ec'), rough=0.3, coat=0.4, emit=0.15)
for k in range(20):                       # crumbs of the post falling
    x = rnd.uniform(-2.5, 2.5); z = rnd.uniform(-2.7, -0.7); s = rnd.uniform(0.035, 0.09)
    o = rig.slab('crumb', [(-s, -s * 0.6), (s, -s * 0.3), (s * 0.2, s)], -0.02, 0.02, crumb if k % 3 else pale, 0.008)
    o.location = (x, rnd.uniform(-1.5, 1.0), z); o.rotation_euler = (rnd.uniform(-1, 1), rnd.uniform(0, 6), rnd.uniform(-1, 1))

# ---- lights ----------------------------------------------------------------------------------------------------------
rig.area('key', (-6, -7, 7), 3.0, 1100, rgb=(1.0, 0.9, 0.78), look_at=(0, 0, 1.0), glossy=False)     # warm, from the upper left
rig.area('gleam', (-4.5, -9, 4.5), 2.2, 160, rgb=(1.0, 0.95, 0.9), look_at=(0, 0, 1.2))               # and its soft shine on the card
rig.area('fill', (7, -8, 0), 4.0, 200, rgb=(1.0, 0.55, 0.75), look_at=(0, 0, 0.5), glossy=False)
rig.area('front', (1.0, -10, 2.0), 5.0, 170, rgb=(1.0, 0.93, 0.9), look_at=(0, 0, 0.5), glossy=False)
rig.area('pool', (0, 1.6, -1.2), 2.5, 150, rgb=(1.0, 0.3, 0.55), look_at=(0, 1.0, FLOOR), glossy=False)
rig.area('rim', (5, 3, 5), 3.0, 1200, rgb=(1.0, 0.35, 0.6), look_at=(0, 0, 1.0), glossy=False)
rig.area('rimL', (-5, 3, 2), 3.0, 600, rgb=(1.0, 0.45, 0.65), look_at=(0, 0, 1.0), glossy=False)
roll = math.radians(-ROLL)
for k, z in enumerate((-1.4, 0.0, 1.4)):  # the blade's own light, down the gap: it catches the cut sides on both banks
    pl = bpy.data.lights.new('cutlight', 'POINT'); pl.energy = 30; pl.color = (1.0, 0.12, 0.38); pl.shadow_soft_size = 0.15
    po = ident(bpy.data.objects.new('cutlight', pl)); po.location = (0.14 + z * math.sin(roll), 0.1, 1.24 + z * math.cos(roll))
rig.camera(60, elev=10, target=(0, 0, 0.1))
rig.render(OUT)
