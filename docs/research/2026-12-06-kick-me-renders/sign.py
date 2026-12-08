# Kick Me sign proof (design session, 2026-12-06). Builds a cardboard sign procedurally and renders, per stage 0..3:
#   shade-<s>.png  the sign in white matte cardboard, lit (RGBA, exposure -1: the page multiplies by 2)
#   uv-<s>.png     where each pixel lies on the flat sheet: R,G = u,v (16-bit, Raw), alpha = coverage of one sample
#   tape-<s>.png   the tape alone, the sign held out
#   shadow-<s>.png the sign's and tape's shadow on the post (shadow catcher)
# Run: python -I sign.py -- <out-dir> [--samples 64] [--stages 0,1,2,3]
import bpy, bmesh, sys, os, math, random
import numpy as np
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
pos = [a for a in argv if not a.startswith('--')]
def opt(n, d, c=str): return c(argv[argv.index(n) + 1]) if n in argv else d
OUT = pos[0]; os.makedirs(OUT, exist_ok=True)
SAMPLES = opt('--samples', 64, int)
STAGES = [int(x) for x in opt('--stages', '0,1,2,3').split(',')]
PPU = opt('--ppu', 150, float)              # pixels per world unit; the sign is 2 units wide
FW, FH = 2.7, 1.9                           # the frame, in world units
SW, SH, TH = 2.0, 0.9, 0.022                # the sign, and the board's thickness

bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = SAMPLES; s.cycles.use_denoising = True
s.render.film_transparent = True
s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'
s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'; s.render.image_settings.color_depth = '16'
s.render.dither_intensity = 0.0
s.render.resolution_x = int(FW * PPU); s.render.resolution_y = int(FH * PPU); s.render.resolution_percentage = 100
w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.214, 0.214, 0.214, 1)

cam_d = bpy.data.cameras.new('cam'); cam_d.type = 'ORTHO'; cam_d.ortho_scale = FW
cam = bpy.data.objects.new('cam', cam_d); s.collection.objects.link(cam); s.camera = cam
cam.location = (0, -0.05, 10)
sun_d = bpy.data.lights.new('sun', 'SUN'); sun_d.energy = 3.2; sun_d.angle = math.radians(3)
sun = bpy.data.objects.new('sun', sun_d); s.collection.objects.link(sun)
sun.rotation_euler = (math.radians(38), math.radians(-30), math.radians(-20))   # from the upper left, grazing enough to read creases

# ---------------------------------------------------------------- the crumple: one field per stage, each stage keeping the last's
rnd = random.Random(7)
NX, NY = 220, 100
def fbm(x, y, oct, seed):
    v = np.zeros_like(x); a = 1.0; f = 1.0
    r = np.random.default_rng(seed)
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
CREASES = [  # added one stage at a time: (stage, point, angle, depth, width, length)
    (1, (-0.25, 0.05), 1.25, 0.045, 0.05, 0.42), (1, (0.45, -0.18), 0.35, -0.03, 0.04, 0.35),
    (2, (0.1, 0.12), 2.6, 0.06, 0.045, 0.5), (2, (-0.62, -0.2), 0.9, -0.05, 0.035, 0.3), (2, (0.7, 0.2), 1.9, 0.04, 0.04, 0.25),
    (3, (-0.05, -0.22), 0.15, 0.07, 0.04, 0.6), (3, (0.32, 0.25), 1.1, -0.06, 0.03, 0.3), (3, (-0.45, 0.28), 2.2, 0.05, 0.03, 0.25),
]
DENTS = [(1, (-0.3, -0.1), 0.05, 0.16), (2, (0.42, 0.05), 0.06, 0.15), (3, (-0.05, 0.0), 0.08, 0.2)]
def field(stage, x, y):
    z = 0.025 * np.sin(x * 1.3 + 0.4) * np.cos(y * 2.0)                    # a board is never flat
    z += (0.004 + 0.006 * stage) * fbm(x, y, 5, 3)                          # fine wrinkles, more each kick
    for st, p, a, dp, wd, ln in CREASES:
        if st <= stage: z += 1.6 * crease(x, y, p, a, dp, wd, ln)
    for st, p, dp, r in DENTS:
        if st <= stage: z += 1.4 * dent(x, y, p, dp, r)
    return z

_LIFT = {}
def lift(stage):
    if stage not in _LIFT:
        X, Y = np.meshgrid(np.linspace(-SW / 2, SW / 2, NX), np.linspace(-SH / 2, SH / 2, NY))
        _LIFT[stage] = -float(field(stage, X, Y).min())                     # the sign rests on the post: its lowest point touches it
    return _LIFT[stage]

def fold_corner(V, stage):
    """From stage 2 the bottom-left corner is dog-eared: points past the fold line turn about it, more at stage 3."""
    if stage < 2: return V
    ang = math.radians(38 if stage == 2 else 70)
    p = np.array([-1.0, -0.17]); dvec = np.array([0.78, -0.62]); dvec /= np.linalg.norm(dvec)   # the line from (-1,-0.17) toward the bottom edge
    rel = V[:, :2] - p; side = rel[:, 0] * dvec[1] - rel[:, 1] * dvec[0]
    m = side > 0
    axis = Vector((dvec[0], dvec[1], 0)); R = np.array(Matrix.Rotation(-ang, 3, axis))
    q = V[m] - np.array([p[0], p[1], 0]); V[m] = q @ R.T + np.array([p[0], p[1], 0])
    return V

def sign_mesh(stage):
    xs = np.linspace(-SW / 2, SW / 2, NX); ys = np.linspace(-SH / 2, SH / 2, NY)
    X, Y = np.meshgrid(xs, ys)
    jag = (0.004 * np.sin(X * 23 + 1.3) + 0.003 * np.sin(X * 61)) * np.sign(Y) * (np.abs(Y) > SH / 2 - 1e-6)              # a cut edge is never straight
    Z = field(stage, X, Y) + lift(stage)
    V = np.stack([X.ravel(), (Y + jag).ravel(), Z.ravel()], -1)
    V = fold_corner(V, stage)
    U = np.stack([((X + SW / 2) / SW).ravel(), ((Y + SH / 2) / SH).ravel()], -1)
    me = bpy.data.meshes.new(f'sign{stage}'); bm = bmesh.new(); uvl = bm.loops.layers.uv.new()
    vs = [bm.verts.new(v) for v in V]
    for j in range(NY - 1):
        for i in range(NX - 1):
            a, b, c, d = j * NX + i, j * NX + i + 1, (j + 1) * NX + i + 1, (j + 1) * NX + i
            f = bm.faces.new((vs[a], vs[b], vs[c], vs[d]))
            for lp, k in zip(f.loops, (a, b, c, d)): lp[uvl].uv = U[k]
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(f'sign{stage}', me); s.collection.objects.link(o)
    sol = o.modifiers.new('board', 'SOLIDIFY'); sol.thickness = TH; sol.offset = -1
    return o, Z

def surface_z(stage, x, y): return float(field(stage, np.array(x), np.array(y))) + lift(stage)

def tape_mesh(name, cx, cy, ang, stage, side, peel, torn):
    """A strip 0.34 x 0.2 across the sign's side edge: on the sign it follows the board, past the edge it lies on the post (z = -TH)."""
    nx, ny = 40, 12; L, Wd = 0.34, 0.2
    me = bpy.data.meshes.new(name); bm = bmesh.new(); vs = []
    for j in range(ny):
        for i in range(nx):
            u = (i / (nx - 1) - 0.5) * L; v = (j / (ny - 1) - 0.5) * Wd
            x = cx + u * math.cos(ang) - v * math.sin(ang); y = cy + u * math.sin(ang) + v * math.cos(ang)
            inward = (x - side * SW / 2) * -side                             # > 0 over the sign
            if inward > 0.0:
                z = surface_z(stage, max(-SW / 2, min(SW / 2, x)), y) + 0.004
            else:
                z = -TH + 0.002 + 0.02 * min(1, -inward / 0.02) * 0
                z = max(z, -TH + 0.002) if inward < -0.015 else (surface_z(stage, side * SW / 2, y) * (1 + inward / 0.015) + (-TH) * (-inward / 0.015)) + 0.003
            out_t = i / (nx - 1) if side > 0 else 1 - i / (nx - 1)          # 1 at the strip's outer end
            if peel > 0: z += peel * max(0.0, out_t - 0.72) ** 2 * 6        # the outer end lifts off the post
            if torn and out_t < 0.5: continue
            vs.append(bm.verts.new((x, y, z)))
        # keep rows aligned
    cols = nx if not torn else sum(1 for i in range(nx) if not ((i / (nx - 1) if side > 0 else 1 - i / (nx - 1)) < 0.5))
    for j in range(ny - 1):
        for i in range(cols - 1):
            a, b = j * cols + i, j * cols + i + 1; c, d = (j + 1) * cols + i + 1, (j + 1) * cols + i
            bm.faces.new((vs[a], vs[b], vs[c], vs[d]))
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); s.collection.objects.link(o)
    return o

catcher_me = bpy.data.meshes.new('post'); bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=3); bm.to_mesh(catcher_me); bm.free()
catcher = bpy.data.objects.new('post', catcher_me); s.collection.objects.link(catcher); catcher.location.z = -TH - 0.001
catcher.is_shadow_catcher = True

def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; return m
board = mat('board'); bsdf = board.node_tree.nodes['Principled BSDF']
bsdf.inputs['Base Color'].default_value = (1, 1, 1, 1); bsdf.inputs['Roughness'].default_value = 1.0
bsdf.inputs['Specular IOR Level'].default_value = 0.0
uvm = mat('uv'); nt = uvm.node_tree; nt.nodes.clear()
tc = nt.nodes.new('ShaderNodeTexCoord'); em = nt.nodes.new('ShaderNodeEmission'); out = nt.nodes.new('ShaderNodeOutputMaterial')
nt.links.new(tc.outputs['UV'], em.inputs['Color']); nt.links.new(em.outputs[0], out.inputs[0])
tapem = mat('tape'); tb = tapem.node_tree.nodes['Principled BSDF']
tb.inputs['Base Color'].default_value = (0.95, 0.85, 0.55, 1); tb.inputs['Roughness'].default_value = 0.35
tb.inputs['Alpha'].default_value = 0.38
hold = mat('hold'); hn = hold.node_tree; hn.nodes.clear()
ho = hn.nodes.new('ShaderNodeHoldout'); ho_out = hn.nodes.new('ShaderNodeOutputMaterial'); hn.links.new(ho.outputs[0], ho_out.inputs[0])

def setmat(o, m):
    o.data.materials.clear(); o.data.materials.append(m)

def render(path, exposure=0.0, raw=False, samples=None, filt=1.5):
    s.view_settings.view_transform = 'Raw' if raw else 'Standard'; s.view_settings.exposure = exposure
    s.cycles.samples = samples or SAMPLES; s.cycles.use_denoising = samples is None
    s.cycles.filter_width = filt
    s.render.filepath = path; bpy.ops.render.render(write_still=True)

HANG = {0: 0.0, 1: 0.0, 2: 1.5, 3: 13.0}                                  # degrees the sign has slipped on its right strip
for st in STAGES:
    o, _ = sign_mesh(st)
    tapes = [tape_mesh(f'tl{st}', -SW / 2, 0.0, math.radians(-5), st, -1, peel=0.01 * st, torn=(st == 3)),
             tape_mesh(f'tr{st}', SW / 2, 0.0, math.radians(4), st, +1, peel=0.006 * st, torn=False)]
    pivot = Vector((SW / 2 - 0.05, 0.0, 0)); R = Matrix.Translation(pivot) @ Matrix.Rotation(math.radians(HANG[st]), 4, 'Z') @ Matrix.Translation(-pivot)
    o.matrix_world = R
    if st == 3: tapes[1].matrix_world = R
    else:
        for t in tapes: t.matrix_world = R
    # shade: white board, tape casts shadow but is not seen
    setmat(o, board); [setmat(t, tapem) for t in tapes]
    for t in tapes: t.visible_camera = False
    catcher.visible_camera = False
    render(f'{OUT}/shade-{st}.png', exposure=-1)
    # uv
    setmat(o, uvm); o.visible_shadow = False
    render(f'{OUT}/uv-{st}.png', raw=True, samples=1, filt=0.01)
    o.visible_shadow = True
    # tape: the sign held out
    setmat(o, hold); [setattr(t, 'visible_camera', True) for t in tapes]
    render(f'{OUT}/tape-{st}.png')
    # shadow on the post
    setmat(o, board); o.visible_camera = False; [setattr(t, 'visible_camera', False) for t in tapes]; catcher.visible_camera = True
    render(f'{OUT}/shadow-{st}.png')
    o.visible_camera = True; catcher.visible_camera = False
    for ob in [o] + tapes: bpy.data.objects.remove(ob)
print('rendered', STAGES)
