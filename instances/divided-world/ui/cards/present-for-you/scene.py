"""Present For You card art: a gift on a forum post, wrapped in paper printed with question marks, with flat ribbon
over its sides and lid, a bow of flat folded loops, and two flat tails trailing down onto the post."""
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

# ---- flat ribbon: a band swept along a path, its width kept flat to the normal given at each point --------------------
def sweep(name, ctrl, width, mat, closed=False, per=14, thick=0.035):
    """A flat band of ribbon. `ctrl` is a list of (point, normal): the band's centerline and which way its face looks
    there; both are smoothed with a Catmull-Rom curve. The band is as wide as `width`, across the centerline and across
    the normal, so it lies flat the way cloth ribbon does, never as a tube."""
    import bmesh
    from mathutils import Vector
    P = [Vector(c[0]) for c in ctrl]; N = [Vector(c[1]).normalized() for c in ctrl]; n = len(P)
    def cr(a, b, c, d, t):
        return 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t ** 3)
    def at(arr, i):
        return arr[i % n] if closed else arr[max(0, min(n - 1, i))]
    pts, nrm = [], []
    for i in range(n if closed else n - 1):
        for k in range(per):
            t = k / per
            pts.append(cr(at(P, i - 1), at(P, i), at(P, i + 1), at(P, i + 2), t)); nrm.append(cr(at(N, i - 1), at(N, i), at(N, i + 1), at(N, i + 2), t).normalized())
    if not closed: pts.append(P[-1]); nrm.append(N[-1])
    m = len(pts)
    bm = bmesh.new(); L, R = [], []
    for i in range(m):
        t = (pts[(i + 1) % m] - pts[i - 1]) if closed else (pts[min(i + 1, m - 1)] - pts[max(i - 1, 0)])
        side = t.cross(nrm[i]).normalized()
        w = width * (1.0 if not callable(getattr(sweep, 'taper', None)) else sweep.taper(i / (m - 1)))
        L.append(bm.verts.new(pts[i] + side * w / 2)); R.append(bm.verts.new(pts[i] - side * w / 2))
    for i in range(m if closed else m - 1):
        j = (i + 1) % m
        bm.faces.new((L[i], L[j], R[j], R[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for f in me.polygons: f.use_smooth = True
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.materials.append(mat)
    so = o.modifiers.new('thick', 'SOLIDIFY'); so.thickness = thick; so.offset = 0
    return o

# ---- the gift: a box in teal paper printed with gold question marks, flat ribbon over its lid and sides ------------------
paper = rig.plastic('paper', rig.hexrgb('#1fb8a8'), rough=0.3, coat=0.5)
print_ = rig.plastic('print', rig.hexrgb('#ffd45a'), rough=0.3, coat=0.4)
ribbon = rig.plastic('ribbon', rig.hexrgb('#e8281e'), rough=0.18, coat=1.0)
ribbon_dk = rig.plastic('ribbon-dark', rig.hexrgb('#a8120e'), rough=0.25, coat=0.8)
BX, BY, BS = -0.15, 0.9, 2.3                                   # the box sits toward the back of the post
BH = 1.9
rig.box('gift', BS, BS, BH, paper, (BX, BY, Z0), bevel=0.06)
rig.box('lid', BS + 0.2, BS + 0.2, 0.3, paper, (BX, BY, Z0 + BH - 0.1), bevel=0.05)
TOP = Z0 + BH + 0.2                                            # the lid's top face
rig.box('rib-x', BS + 0.24, 0.42, 0.34, ribbon, (BX, BY, Z0 + BH - 0.12), bevel=0.04)      # across the lid
rig.box('rib-y', 0.42, BS + 0.24, 0.35, ribbon, (BX, BY, Z0 + BH - 0.13), bevel=0.04)
rig.box('rib-front', 0.42, 0.05, BH - 0.05, ribbon, (BX, BY - BS / 2 - 0.02, Z0), bevel=0.01)   # down the near face
rig.box('rib-right', 0.05, 0.42, BH - 0.05, ribbon, (BX + BS / 2 + 0.02, BY, Z0), bevel=0.01)
# the wrapping paper's print: a big gold question mark on each panel beside the ribbon, small ones between and below
FY = BY - BS / 2 - 0.012                                       # just off the near face, so the print sits on the paper
for px, pz, sz, tilt in ((-0.68, 0.9, 1.25, 10), (0.68, 0.9, 1.25, -10), (-0.68, 0.2, 0.42, -14), (0.68, 0.2, 0.42, 14), (-0.68, 1.62, 0.34, 12), (0.68, 1.62, 0.34, -12)):
    q = rig.text('?', sz, print_, (BX + px, FY, Z0 + pz), depth=0.01, bevel=0.0)
    q.rotation_euler = (math.radians(90), math.radians(tilt), 0)

# ---- the bow: flat loops of ribbon, each a flat teardrop band laid up from the knot, a knot, two flat tails ---------------
KX, KY, KZ = BX, BY, TOP + 0.04
def loop(yaw, length, tilt, mat, wide=0.42):
    """A loop of folded ribbon: a flat teardrop band, its face looking up, hinged at the knot and lifted `tilt` degrees,
    turned `yaw` degrees about the knot."""
    ctrl = []
    for k in range(16):
        a = math.tau * k / 16
        x = 0.22 + length * (1 - math.cos(a)) / 2; y = length * 0.46 * math.sin(a) * math.sin(a / 2) * 1.0
        ctrl.append(((x, y, 0.0), (0, 0, 1)))
    o = sweep('loop', ctrl, wide, mat, closed=True, per=4, thick=0.04)
    o.rotation_euler = (0, -math.radians(tilt), math.radians(yaw)); o.location = (KX, KY, KZ + 0.04)
    return o
for yaw, length, tilt, dk in ((20, 1.5, 22, 0), (200, 1.5, 22, 0), (-35, 1.35, 26, 1), (145, 1.35, 26, 1), (95, 1.15, 34, 0), (-80, 1.15, 34, 0), (70, 0.8, 50, 1), (-145, 0.8, 50, 1)):
    loop(yaw, length, tilt, ribbon_dk if dk else ribbon)
rig.box('knot', 0.5, 0.5, 0.2, ribbon, (KX, KY, TOP), bevel=0.06)
# two tails: flat ribbon off the knot, over the lid's edge, down the box's side and onto the post
U = (0, 0, 1)
sweep('tail', [((KX + 0.2, KY - 0.08, TOP + 0.05), U), ((KX + 0.85, KY - 0.14, TOP + 0.05), U), ((KX + 1.4, KY - 0.24, TOP + 0.02), (0.55, 0, 0.83)),
               ((KX + 1.8, KY - 0.4, TOP - 0.5), (0.95, -0.05, 0.3)), ((KX + 1.95, KY - 0.75, Z0 + 0.55), (0.8, -0.3, 0.5)),
               ((KX + 2.0, KY - 1.3, Z0 + 0.12), U), ((KX + 1.85, KY - 1.95, Z0 + 0.06), U)], 0.46, ribbon, per=10)
sweep('tail', [((KX - 0.2, KY - 0.06, TOP + 0.05), U), ((KX - 0.8, KY - 0.2, TOP + 0.05), U), ((KX - 1.4, KY - 0.35, TOP + 0.02), (-0.55, 0, 0.83)),
               ((KX - 1.8, KY - 0.55, TOP - 0.5), (-0.95, -0.05, 0.3)), ((KX - 1.95, KY - 0.9, Z0 + 0.55), (-0.8, -0.3, 0.5)),
               ((KX - 1.9, KY - 1.45, Z0 + 0.12), U), ((KX - 1.55, KY - 2.0, Z0 + 0.06), U)], 0.42, ribbon_dk, per=10)

# ---- light ----------------------------------------------------------------------------------------------------------------
rig.area('key', (-4, -6, 9), 3.0, 2600, rgb=(1.0, 0.93, 0.85), look_at=(0, 0, 0.5))
rig.area('fill', (7, -7, 3), 4.0, 900, rgb=(1.0, 0.55, 0.75), look_at=(0, 0, 0), glossy=False)
rig.area('rim', (3, 6, 5), 4.0, 2200, rgb=(1.0, 0.4, 0.55), look_at=(0, 0, 0.5), glossy=False)
# ---- the geometry check: no loop or tail vertex may lie inside the box or its lid, or below the post's top ----------------
if os.environ.get('ART_VERIFY'):
    dg = bpy.context.evaluated_depsgraph_get(); bad = 0; lo = 9.0; badby = {}
    for o in sc.objects:
        if o.name.startswith(('loop', 'tail')):
            for v in o.evaluated_get(dg).to_mesh().vertices:
                p = o.matrix_world @ v.co
                inbox = abs(p.x - BX) < BS / 2 - 0.005 and abs(p.y - BY) < BS / 2 - 0.005 and Z0 < p.z < Z0 + BH - 0.01
                inlid = abs(p.x - BX) < BS / 2 + 0.095 and abs(p.y - BY) < BS / 2 + 0.095 and Z0 + BH - 0.25 < p.z < TOP - 0.005
                if inbox or inlid: bad += 1; badby.setdefault(o.name + str(o.get('i', '')), 0); badby[o.name + str(o.get('i', ''))] += 1
                if o.name.startswith('loop'): lo = min(lo, p.z - TOP)
    print('VERIFY clipping vertices:', bad, badby, ' lowest loop vertex above lid top:', round(lo, 3))
rig.camera(60, elev=32, target=(0, 0.6, 0.9))
rig.render(OUT)
