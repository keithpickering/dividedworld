"""Present For You card art: a wrapped box with a big bow lying on a forum post, one ribbon tail trailing across
the post, and in the tail's shadow, a question mark."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))   # rig.py is one folder up, shared by every card
sys.dont_write_bytecode = True           # no __pycache__ beside the card folders: the art guard reads every folder there as a card's
import bpy
import rig

OUT = sys.argv[-1]
sc = rig.reset()
rig.backdrop(26, [(0.0, '#10030a'), (0.45, '#6a1c3c'), (0.7, '#33091f'), (1.0, '#14040c')])
rig.world((0.12, 0.03, 0.07), 0.6)
Z0 = -0.2                                   # the post's top face: a wide slab lying on the floor of the picture
rig.floor(Z0 - 0.3, rig.plastic('floor', rig.hexrgb('#3a1228'), rough=0.5), y=2)

# ---- the forum post: a dark card with a header band, an avatar, and lines of words ---------------------------
postm = rig.plastic('post', rig.hexrgb('#f3e9e2'), rough=0.5, coat=0.15)
bandm = rig.plastic('band', rig.hexrgb('#d24a2c'), rough=0.35, coat=0.5)
linem = rig.plastic('line', rig.hexrgb('#b9a9a2'), rough=0.6)
avatar = rig.plastic('avatar', rig.hexrgb('#46b4ff'), rough=0.25, coat=0.6)
PW, PD = 5.0, 4.4
def flat(name, outline, z0, z1, mat, x, y, bevel=0.01):
    """A flat outline (read as x and y here) given thickness upward, on the post."""
    import bmesh
    bm = bmesh.new(); f = [bm.verts.new((p[0], p[1], z0)) for p in outline]; b = [bm.verts.new((p[0], p[1], z1)) for p in outline]
    bm.faces.new(reversed(f)); bm.faces.new(b)
    n = len(outline)
    for i in range(n): bm.faces.new((f[i], f[(i + 1) % n], b[(i + 1) % n], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.materials.append(mat)
    o.location = (x, y, 0); md = o.modifiers.new('bevel', 'BEVEL'); md.width = bevel; md.segments = 2; md.limit_method = 'ANGLE'
    return o
flat('post', rig.rrect(PW, PD, 0.12, 4), Z0 - 0.3, Z0, postm, 0, 0.2, 0.05)
flat('band', rig.rrect(PW - 0.2, 0.5, 0.06, 3), Z0, Z0 + 0.02, bandm, 0, 0.2 + PD / 2 - 0.4, 0.005)
flat('avatar-ring', [(math.cos(a) * 0.3, math.sin(a) * 0.3) for a in [math.tau * k / 32 for k in range(32)]], Z0, Z0 + 0.03, avatar, -PW / 2 + 0.55, 0.2 + PD / 2 - 1.05, 0.005)
for k, w in enumerate((1.4, 1.0)):
    flat('name', rig.rrect(w, 0.1, 0.03, 2), Z0, Z0 + 0.025, linem, -PW / 2 + 1.0 + w / 2, 0.2 + PD / 2 - 0.98 - k * 0.2, 0.003)
for k, w in enumerate((3.8, 3.4, 3.6, 2.0)):
    flat('words', rig.rrect(w, 0.11, 0.03, 2), Z0, Z0 + 0.02, linem, -PW / 2 + 0.3 + w / 2 + 0.2, 0.2 - 1.15 - k * 0.3, 0.003)

# ---- the gift: a box in teal paper with gold dots, ribbon over its top and down its sides -------------------
paper = rig.plastic('paper', rig.hexrgb('#1fb8a8'), rough=0.3, coat=0.5)
dots = rig.plastic('dots', rig.hexrgb('#ffd45a'), rough=0.3, coat=0.4)
ribbon = rig.plastic('ribbon', rig.hexrgb('#e8281e'), rough=0.18, coat=1.0)
ribbon_dk = rig.plastic('ribbon-dark', rig.hexrgb('#a8120e'), rough=0.25, coat=0.8)
BX, BY, BS = -0.15, 0.9, 2.3                                   # the box sits toward the back of the post
BH = 1.9
rig.box('gift', BS, BS, BH, paper, (BX, BY, Z0), bevel=0.06)
rig.box('lid', BS + 0.2, BS + 0.2, 0.3, paper, (BX, BY, Z0 + BH - 0.1), bevel=0.05)
TOP = Z0 + BH + 0.2
rig.box('rib-x', BS + 0.24, 0.42, 0.34, ribbon, (BX, BY, Z0 + BH - 0.12), bevel=0.04)      # across the lid
rig.box('rib-y', 0.42, BS + 0.24, 0.35, ribbon, (BX, BY, Z0 + BH - 0.13), bevel=0.04)
rig.box('rib-front', 0.42, 0.05, BH - 0.05, ribbon, (BX, BY - BS / 2 - 0.02, Z0), bevel=0.01)   # down the near face
rig.box('rib-right', 0.05, 0.42, BH - 0.05, ribbon, (BX + BS / 2 + 0.02, BY, Z0), bevel=0.01)
for i, (px, pz) in enumerate(((-0.7, 0.35), (0.6, 0.9), (-0.55, 1.2), (0.7, 0.3), (0.0, 0.7), (-0.3, 0.1), (0.2, 1.3))):   # dots on the near face
    if abs(px) < 0.3: continue
    rig.cone((BX + px, BY - BS / 2 - 0.0, Z0 + pz), (BX + px, BY - BS / 2 - 0.03, Z0 + pz), 0.1, 0.1, dots, 20).rotation_euler = (math.radians(90), 0, 0)

# ---- the bow: loops of ribbon stood on the lid's middle, a knot, two tails ---------------------------------------
KX, KY, KZ = BX, BY, TOP + 0.06
def loop(yaw, size, lift, mat=ribbon):
    pts = []
    n = 40
    for k in range(n + 1):
        t = k / n
        a = math.tau * t
        # a teardrop in the loop's own plane: r along x, h up
        r = size * math.sin(math.pi * t) * (0.55 + 0.45 * math.sin(math.pi * t))
        x = size * 0.1 + size * 0.95 * (1 - math.cos(a)) / 2
        h = size * 0.62 * math.sin(a) * (0.6 + 0.4 * math.sin(a / 2))
        pts.append((x, 0, h * lift + 0.04))
    # rotate about the knot's z, yaw degrees
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    pts = [(KX + p[0] * c - p[1] * s, KY + p[0] * s + p[1] * c, KZ + p[2]) for p in pts]
    return rig.tube('loop', pts, 0.27 * size ** 0.5 * 0.7, mat, res=8)
for yaw, size, lift in ((0, 1.5, 1.0), (180, 1.5, 1.0), (55, 1.2, 0.95), (125, 1.2, 0.95), (-55, 1.2, 0.95), (-125, 1.2, 0.95), (90, 0.9, 0.9), (-90, 0.9, 0.9)):
    loop(yaw, size, lift, ribbon if yaw % 120 else ribbon_dk)
rig.ball((KX, KY, KZ + 0.12), 0.34, ribbon, 'knot', 32, scale=(1.1, 1.1, 0.85))
# two tails: tapered ribbons trailing off the lid toward the viewer's right, the long one down onto the post
def tail(pts, w, mat=ribbon):
    rig.tube('tail', pts, w, mat, res=8)
    for p in (pts[0], pts[-1]): rig.ball(p, w, mat, 'tail-end', 12)
TAIL_END = (BX + 2.1, BY - 1.7, Z0 + 0.06)
tail([(KX + 0.1, KY, KZ + 0.1), (KX + 0.9, KY - 0.2, KZ - 0.05), (KX + 1.5, KY - 0.5, Z0 + BH - 0.3), (BX + BS / 2 + 0.55, BY - 0.8, Z0 + 0.9), (BX + 2.4, BY - 1.2, Z0 + 0.4), TAIL_END], 0.2)
tail([(KX - 0.1, KY, KZ + 0.05), (KX - 1.1, KY - 0.2, KZ - 0.12), (KX - 1.6, KY - 0.7, Z0 + BH - 0.9), (BX - 1.8, BY - 1.5, Z0 + 0.15)], 0.17, ribbon_dk)

# ---- a question mark in the ribbon's shadow: the tail's shadow on the post falls as a '?' ------------------------
shade = rig.glow('shade', (0.08, 0.01, 0.03), 0.0, alpha=0.78)               # a dark, see-through stain on the post
q = rig.text('?', 2.7, shade, (BX + 1.5, BY - 2.2, Z0 + 0.04), depth=0.002, bevel=0.0, rot=(-math.radians(90), 0, 0))
q.rotation_euler = (0, 0, math.radians(-12))

# ---- light ----------------------------------------------------------------------------------------------------------------
rig.area('key', (-4, -6, 9), 3.0, 2600, rgb=(1.0, 0.93, 0.85), look_at=(0, 0, 0.5))
rig.area('fill', (7, -7, 3), 4.0, 900, rgb=(1.0, 0.55, 0.75), look_at=(0, 0, 0), glossy=False)
rig.area('rim', (3, 6, 5), 4.0, 2200, rgb=(1.0, 0.4, 0.55), look_at=(0, 0, 0.5), glossy=False)
rig.camera(60, elev=32, target=(0, 0.6, 0.9))
rig.render(OUT)
