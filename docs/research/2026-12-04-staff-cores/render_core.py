"""Render one staff core: python -I render_core.py -- <blend> <persona> <outdir> [samples] [scale%] [both|square|portrait] [cap.blend]"""
import bpy, colorsys, sys, math
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
BLEND, PERSONA, OUT = argv[0], argv[1], argv[2]
SAMPLES = int(argv[3]) if len(argv) > 3 else 160
PCT = int(argv[4]) if len(argv) > 4 else 100

P = {
    # Star-gold, warmer than FanGaME's yellow; a solid disc that is brightest at its heart.
    'ontopic': dict(color=(1.0, 0.30, 0.025), iris='solid', cam=(0.38, -5.2, -0.6), roll=1.5, seed=3,
                    back=(0.060, 0.030, 0.016), glow=(0.35, -0.25)),
    # Cool cyan-green; a thin ring around a black center, like an inspection scope.
    'quality-control': dict(color=(0.04, 1.0, 0.55), iris='ring', cam=(-1.1, -4.95, 0.9), roll=-3.0, seed=11,
                            back=(0.010, 0.032, 0.036), glow=(-0.3, 0.2)),
    # Hot pink, in the owner's baseball cap and round sunglasses: his idea of looking human (after Bob the Ball).
    'coolguy': dict(color=(1.0, 0.045, 0.30), iris='solid', cam=(0.85, -4.95, 0.45), roll=2.0, seed=23,
                    back=(0.050, 0.012, 0.040), glow=(0.3, 0.2), look=(0.0, 0.0, 0.17), lens=(60, 46), dressed=True),
}[PERSONA]
COLOR = (*P['color'], 1.0)

bpy.ops.wm.open_mainfile(filepath=BLEND)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 8
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.render.resolution_percentage = PCT


class G:
    """A small node-graph helper: inputs may be sockets or constants."""
    def __init__(self, mat):
        self.nt = mat.node_tree
        for n in list(self.nt.nodes):
            self.nt.nodes.remove(n)
        self.N, self.L = self.nt.nodes, self.nt.links

    def new(self, kind, **props):
        n = self.N.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def set(self, sock, v):
        if hasattr(v, 'is_output'):
            self.L.new(v, sock)
        else:
            sock.default_value = v

    def math(self, op, a, b=None, clamp=False):
        m = self.new('ShaderNodeMath', operation=op, use_clamp=clamp)
        self.set(m.inputs[0], a)
        if b is not None:
            self.set(m.inputs[1], b)
        return m.outputs[0]

    def vmath(self, op, a, b=None):
        m = self.new('ShaderNodeVectorMath', operation=op)
        self.set(m.inputs[0], a)
        if b is not None:
            self.set(m.inputs[1], b)
        return m.outputs['Value' if op in ('LENGTH', 'DOT_PRODUCT', 'DISTANCE') else 'Vector']

    def mix(self, fac, a, b, blend='MIX'):
        m = self.new('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        self.set(m.inputs['Factor'], fac)
        self.set(m.inputs[6], a)
        self.set(m.inputs[7], b)
        return m.outputs[2]

    def fmix(self, fac, a, b):
        m = self.new('ShaderNodeMix', data_type='FLOAT')
        self.set(m.inputs['Factor'], fac)
        self.set(m.inputs[2], a)
        self.set(m.inputs[3], b)
        return m.outputs[0]

    def ramp(self, fac, p0, p1):
        r = self.new('ShaderNodeValToRGB')
        r.color_ramp.elements[0].position = p0
        r.color_ramp.elements[1].position = p1
        self.set(r.inputs[0], fac)
        return r.outputs['Color']

    def smooth(self, x, e0, e1):
        m = self.new('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
        self.set(m.inputs['Value'], x)
        m.inputs['From Min'].default_value = e0
        m.inputs['From Max'].default_value = e1
        return m.outputs[0]

    def sep(self, v):
        s = self.new('ShaderNodeSeparateXYZ')
        self.set(s.inputs[0], v)
        return s.outputs


# ---------- Metal: painted-metal panels, brushed, scuffed, finely scratched ----------
g = G(bpy.data.materials['Material.002'])
out = g.new('ShaderNodeOutputMaterial')
bsdf = g.new('ShaderNodeBsdfPrincipled')
g.L.new(bsdf.outputs[0], out.inputs[0])
obj = g.new('ShaderNodeTexCoord').outputs['Object']
seed = P['seed']
# Brushing runs around the equator: noise stretched along Z.
brush = g.new('ShaderNodeTexNoise', noise_dimensions='4D')
g.set(brush.inputs['Vector'], g.vmath('MULTIPLY', obj, (2.0, 2.0, 160.0)))
brush.inputs['W'].default_value = seed
brush.inputs['Scale'].default_value = 4.0
brush.inputs['Detail'].default_value = 6.0
# Grime and wear: a medium noise through a contrasty ramp.
scuff = g.new('ShaderNodeTexNoise', noise_dimensions='4D')
g.set(scuff.inputs['Vector'], obj)
scuff.inputs['W'].default_value = seed * 1.7
scuff.inputs['Scale'].default_value = 7.0
scuff.inputs['Detail'].default_value = 12.0
scuff.inputs['Roughness'].default_value = 0.62
grime = g.sep(g.ramp(scuff.outputs['Fac'], 0.6, 0.82))[0]
# Fine scratches: thin Voronoi edges, thinned out by a second noise so they come in patches.
vor = g.new('ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE', voronoi_dimensions='4D')
g.set(vor.inputs['Vector'], g.vmath('MULTIPLY', obj, (1.0, 1.0, 2.5)))
vor.inputs['Scale'].default_value = 11.0
vor.inputs['W'].default_value = seed * 0.37
line = g.math('SUBTRACT', 1.0, g.smooth(vor.outputs['Distance'], 0.0, 0.012))
patch = g.new('ShaderNodeTexNoise')
g.set(patch.inputs['Vector'], obj)
patch.inputs['Scale'].default_value = 3.0
scratch = g.math('MULTIPLY', line, g.smooth(patch.outputs['Fac'], 0.5, 0.62))

base = g.mix(grime, (0.64, 0.64, 0.62, 1), (0.44, 0.43, 0.41, 1))
base = g.mix(g.math('MULTIPLY', scratch, 0.6), base, (0.82, 0.82, 0.82, 1))
g.set(bsdf.inputs['Base Color'], base)
g.set(bsdf.inputs['Metallic'], g.fmix(grime, 0.85, 0.7))
rough = g.math('ADD', g.math('MULTIPLY', brush.outputs['Fac'], 0.22), 0.20)
rough = g.fmix(g.math('MULTIPLY', grime, 0.6), rough, 0.55)
rough = g.fmix(g.math('MULTIPLY', scratch, 0.7), rough, 0.12)
g.set(bsdf.inputs['Roughness'], rough)
g.set(bsdf.inputs['Anisotropic'], 0.35)
bump = g.new('ShaderNodeBump')
bump.inputs['Strength'].default_value = 0.18
bump.inputs['Distance'].default_value = 0.002
g.set(bump.inputs['Height'], g.math('ADD', g.math('MULTIPLY', brush.outputs['Fac'], 0.4), g.math('MULTIPLY', scratch, -0.8)))
g.set(bsdf.inputs['Normal'], bump.outputs[0])

# ---------- LCD: a pixel grid behind glass, with the iris drawn on it ----------
g = G(bpy.data.materials['Material.001'])
out = g.new('ShaderNodeOutputMaterial')
obj = g.new('ShaderNodeTexCoord').outputs['Object']
xyz = g.sep(obj)
R = 0.279                    # the disc's radius in object space
CELLS = 34                   # pixels across the disc's diameter
cell = 2 * R / CELLS
u = g.math('DIVIDE', xyz[0], cell)
v = g.math('DIVIDE', xyz[2], cell)
# The iris is sampled at each pixel's center, so its edge steps like a real panel.
cu = g.math('MULTIPLY', g.math('ADD', g.math('FLOOR', u), 0.5), cell / R)
cv = g.math('MULTIPLY', g.math('ADD', g.math('FLOOR', v), 0.5), cell / R)
r_px = g.math('SQRT', g.math('ADD', g.math('POWER', cu, 2.0), g.math('POWER', cv, 2.0)))
r = g.math('DIVIDE', g.math('SQRT', g.math('ADD', g.math('POWER', xyz[0], 2.0), g.math('POWER', xyz[2], 2.0))), R)

if P['iris'] == 'solid':
    edge = 0.5
    disc = g.math('SUBTRACT', 1.0, g.smooth(r_px, edge - 0.02, edge + 0.02))
    heart = g.math('POWER', g.math('SUBTRACT', 1.0, g.math('DIVIDE', r_px, edge), clamp=True), 1.6)
    lit = g.math('MULTIPLY', disc, g.math('ADD', 0.85, g.math('MULTIPLY', heart, 0.45)))
    bleed = g.math('MULTIPLY', g.math('SUBTRACT', 1.0, g.smooth(r, edge, edge + 0.35)), 0.10)
else:
    inner, outer = 0.355, 0.455
    ring = g.math('MULTIPLY', g.smooth(r_px, inner - 0.02, inner + 0.02),
                  g.math('SUBTRACT', 1.0, g.smooth(r_px, outer - 0.02, outer + 0.02)))
    # A faint reticle ring well inside, barely there: the scope's own markings.
    reticle = g.math('MULTIPLY', g.smooth(r_px, 0.135, 0.155),
                     g.math('SUBTRACT', 1.0, g.smooth(r_px, 0.17, 0.19)))
    lit = g.math('ADD', g.math('MULTIPLY', ring, 1.45), g.math('MULTIPLY', reticle, 0.0))
    bleed = g.math('MULTIPLY', g.math('MULTIPLY', g.smooth(r, inner - 0.12, inner), g.math('SUBTRACT', 1.0, g.smooth(r, outer, outer + 0.18))), 0.08)

# Pixel mask: square cells with dark gaps, and RGB-ish subpixel columns kept subtle.
fu = g.math('FRACT', u)
fv = g.math('FRACT', v)
gap = g.math('MULTIPLY', g.math('MULTIPLY', g.smooth(fu, 0.04, 0.12), g.math('SUBTRACT', 1.0, g.smooth(fu, 0.82, 0.9))),
             g.math('MULTIPLY', g.smooth(fv, 0.04, 0.12), g.math('SUBTRACT', 1.0, g.smooth(fv, 0.82, 0.9))))
scan = g.math('ADD', 0.82, g.math('MULTIPLY', 0.18, g.math('SINE', g.math('MULTIPLY', v, 2 * math.pi * 0.5))))
mask = g.math('MULTIPLY', gap, scan)
# Panel falloff toward the bezel.
vign = g.math('SUBTRACT', 1.0, g.math('MULTIPLY', g.smooth(r, 0.7, 1.0), 0.55))
strength = g.math('MULTIPLY', g.math('ADD', g.math('MULTIPLY', lit, mask), bleed), vign)
emis_col = g.mix(0.0, COLOR, COLOR)
em = g.new('ShaderNodeEmission')
g.set(em.inputs['Color'], emis_col)
g.set(em.inputs['Strength'], g.math('MULTIPLY', strength, 3.0 if P['iris'] == 'solid' else 3.6))
# Unlit pixels: a faint grey backlight so the grid reads where the iris is not.
dark = g.new('ShaderNodeEmission')
dark.inputs['Color'].default_value = (0.55, 0.62, 0.70, 1)
g.set(dark.inputs['Strength'], g.math('MULTIPLY', g.math('MULTIPLY', gap, vign), 0.028))
# The glass: near-black, glossy, with a smudge noise in its roughness.
smudge = g.new('ShaderNodeTexNoise')
g.set(smudge.inputs['Vector'], obj)
smudge.inputs['Scale'].default_value = 9.0
glass = g.new('ShaderNodeBsdfPrincipled')
glass.inputs['Base Color'].default_value = (0.004, 0.005, 0.006, 1)
glass.inputs['Metallic'].default_value = 0.0
g.set(glass.inputs['Roughness'], g.math('ADD', 0.04, g.math('MULTIPLY', g.smooth(smudge.outputs['Fac'], 0.45, 0.7), 0.14)))
glass.inputs['Coat Weight'].default_value = 1.0
glass.inputs['Coat Roughness'].default_value = 0.03
a1 = g.new('ShaderNodeAddShader')
g.L.new(glass.outputs[0], a1.inputs[0]); g.L.new(em.outputs[0], a1.inputs[1])
a2 = g.new('ShaderNodeAddShader')
g.L.new(a1.outputs[0], a2.inputs[0]); g.L.new(dark.outputs[0], a2.inputs[1])
g.L.new(a2.outputs[0], out.inputs[0])

# ---------- What coolguy2003 wears: the owner's cap, and sunglasses built here ----------
if P.get('dressed'):
    CAP = argv[6]
    with bpy.data.libraries.load(CAP) as (src, dst):
        dst.objects = ['hat', 'Sphere.002']
    root = bpy.data.objects.new('cap', None)
    sc.collection.objects.link(root)
    for o in dst.objects:
        sc.collection.objects.link(o)
        o.parent = root
    # The cap's brim faces +X in its own file and the core's eye faces -Y. It faces forward and sits level, clear of the shell all round.
    root.scale = (0.96, 0.96, 0.864)
    root.location = (0.0, 0.02, 1.18)
    root.rotation_euler = (0, 0, math.radians(-90))
    # The red twill turned to the gear's blue (ui/gear/baseball-cap-blue/rig.json).
    hue = 220 / 360
    for m in {m for o in dst.objects for m in o.data.materials}:
        for n in m.node_tree.nodes:
            if n.type == 'VALTORGB':
                for e in n.color_ramp.elements:
                    h, sat, val = colorsys.rgb_to_hsv(*e.color[:3])
                    e.color = (*colorsys.hsv_to_rgb((h + hue) % 1, sat, 1 - (1 - val) * (1 - 0.05)), 1)

    # A white front panel between blue sides; the brim stays blue.
    top = max(v.co.z for v in dst.objects[0].data.vertices)
    for m in {m for o in dst.objects for m in o.data.materials}:
        nt = m.node_tree
        bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        old = bs.inputs['Base Color'].links[0].from_socket
        tc = nt.nodes.new('ShaderNodeTexCoord'); sp = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(tc.outputs['Object'], sp.inputs[0])
        def mth(op, a, b=None, c=None):
            q = nt.nodes.new('ShaderNodeMath'); q.operation = op
            for i, x in enumerate((a, b, c)):
                if x is None: continue
                if hasattr(x, 'is_output'): nt.links.new(x, q.inputs[i])
                else: q.inputs[i].default_value = x
            return q.outputs[0]
        x, y, z = sp.outputs[:3]
        z = mth('SUBTRACT', z, top - 0.168)
        front = mth('GREATER_THAN', x, mth('MULTIPLY_ADD', mth('ABSOLUTE', y), 1.0, 0.05))
        rad = mth('SQRT', mth('ADD', mth('POWER', x, 2.0), mth('POWER', y, 2.0)))
        dome = mth('LESS_THAN', rad, mth('MULTIPLY_ADD', z, -0.25, 0.8))
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'
        nt.links.new(mth('MULTIPLY', front, dome), mx.inputs['Factor'])
        nt.links.new(old, mx.inputs[6]); mx.inputs[7].default_value = (0.80, 0.80, 0.78, 1)
        nt.links.new(mx.outputs[2], bs.inputs['Base Color'])
    # Worn at eye height, where the bridge and the lenses hide all but a little of his one eye.
    CZ = 0.0
    FRONT = 0.97
    KS = 0.86      # the shades' size, across and up

    def outline(side, grow, n=64):
        """A round lens, in the glasses' own x and z."""
        pts = []
        for i in range(n):
            t = 2 * math.pi * i / n
            c, d = math.cos(t), math.sin(t)
            rad = 0.275 + grow * 0.45
            pts.append((side * (0.385 + c * rad), d * rad))
        return pts

    def bend(x, z, off=0.0):
        return (x, -(FRONT + off) + 0.50 * x * x, CZ + z)

    def mesh(name, verts, faces, mat, bevel=0.0):
        me = bpy.data.meshes.new(name)
        me.from_pydata(verts, [], faces)
        me.validate()
        ob = bpy.data.objects.new(name, me)
        sc.collection.objects.link(ob)
        me.materials.append(mat)
        bm_fix(me)
        if bevel:
            b = ob.modifiers.new('b', 'BEVEL')
            b.width, b.segments, b.limit_method, b.angle_limit = bevel, 4, 'ANGLE', math.radians(40)
        for p in me.polygons:
            p.use_smooth = True
        return ob

    def bm_fix(me):
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()

    plastic = bpy.data.materials.new('Acetate')
    plastic.use_nodes = True
    b = plastic.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.006, 0.006, 0.008, 1)
    b.inputs['Roughness'].default_value = 0.16
    b.inputs['Coat Weight'].default_value = 1.0
    b.inputs['Coat Roughness'].default_value = 0.04
    # The lens: dark glass that mirrors the room and lets some of what is behind it through.
    tint = bpy.data.materials.new('Lens')
    tint.use_nodes = True
    g = G(tint)
    out = g.new('ShaderNodeOutputMaterial')
    see = g.new('ShaderNodeBsdfTransparent')
    see.inputs[0].default_value = (0.010, 0.008, 0.010, 1)
    gloss = g.new('ShaderNodeBsdfGlossy')
    gloss.inputs['Color'].default_value = (0.34, 0.32, 0.36, 1)
    gloss.inputs['Roughness'].default_value = 0.10
    fres = g.new('ShaderNodeFresnel')
    fres.inputs['IOR'].default_value = 1.75
    mixs = g.new('ShaderNodeMixShader')
    g.L.new(fres.outputs[0], mixs.inputs[0]); g.L.new(see.outputs[0], mixs.inputs[1]); g.L.new(gloss.outputs[0], mixs.inputs[2])
    g.L.new(mixs.outputs[0], out.inputs[0])

    T = 0.040
    parts = []
    for side in (-1, 1):
        inner, outer = outline(side, 0.0), outline(side, 0.050)
        n = len(inner)
        v = [bend(x, z, T) for x, z in outer] + [bend(x, z, T) for x, z in inner] + [bend(x, z, -T) for x, z in outer] + [bend(x, z, -T) for x, z in inner]
        f = []
        for i in range(n):
            j = (i + 1) % n
            f += [(i, j, n + j, n + i), (2 * n + i, 3 * n + i, 3 * n + j, 2 * n + j), (i, 2 * n + i, 2 * n + j, j), (n + i, n + j, 3 * n + j, 3 * n + i)]
        parts.append(mesh('rim', v, f, plastic, 0.013))
        # The lens as a grid of rings, so it follows the bend.
        rings = 10
        lv = [bend(side * 0.385, 0.0, 0.012)]
        for k in range(1, rings + 1):
            lv += [bend(side * 0.385 + (x - side * 0.385) * k / rings, z * k / rings, 0.012) for x, z in outline(side, 0.008)]
        lf = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
        for k in range(rings - 1):
            for i in range(n):
                j = (i + 1) % n
                lf.append((1 + k * n + i, 1 + (k + 1) * n + i, 1 + (k + 1) * n + j, 1 + k * n + j))
        parts.append(mesh('lens', lv, lf, tint))
        # The arm: from the hinge back round the shell.
        cu = bpy.data.curves.new('arm', 'CURVE')
        cu.dimensions = '3D'
        sp = cu.splines.new('BEZIER')
        path = [(side * 0.685, -FRONT + 0.50 * 0.685 ** 2, CZ + 0.05), (side * 0.915 / KS, -0.26, CZ + 0.09), (side * 0.93 / KS, 0.35, CZ + 0.12)]
        sp.bezier_points.add(len(path) - 1)
        for bp, co in zip(sp.bezier_points, path):
            bp.co = co
            bp.handle_left_type = bp.handle_right_type = 'AUTO'
        cu.extrude = 0.020
        cu.bevel_depth = 0.018
        cu.bevel_resolution = 4
        cu.materials.append(plastic)
        arm = bpy.data.objects.new('arm', cu)
        sc.collection.objects.link(arm)
        parts.append(arm)
    # The bridge.
    v, f, m = [], [], 14
    for i in range(m + 1):
        x = -0.10 + 0.20 * i / m
        arch = 0.035 * math.cos(x / 0.10 * math.pi / 2)
        top, bot = 0.135 + arch, 0.045 + arch
        v += [bend(x, top, T), bend(x, bot, T), bend(x, bot, -T), bend(x, top, -T)]
        if i:
            a, c = 4 * (i - 1), 4 * i
            f += [(a + q, a + (q + 1) % 4, c + (q + 1) % 4, c + q) for q in range(4)]
    f += [(0, 1, 2, 3), (4 * m, 4 * m + 1, 4 * m + 2, 4 * m + 3)]
    parts.append(mesh('bridge', v, f, plastic, 0.012))
    # Worn a little crooked.
    hold = bpy.data.objects.new('shades', None)
    hold.rotation_euler = (0, math.radians(4), 0)
    hold.scale = (KS, 1, KS)
    sc.collection.objects.link(hold)
    for o in parts:
        o.parent = hold

if P.get('dressed'):
    # The shell may not show through the cap: outward from each shell point the cap covers, the cap must be the farther surface.
    from mathutils.bvhtree import BVHTree
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    cap = next(o for o in dst.objects if o.name.startswith('hat'))
    ce = cap.evaluated_get(dg); cm = ce.to_mesh()
    W = [cap.matrix_world @ v.co for v in cm.vertices]
    tree = BVHTree.FromPolygons(W, [tuple(p.vertices) for p in cm.polygons])
    poke = 0; near = 9
    for n in ('Sphere', 'Sphere.002'):
        e = bpy.data.objects[n].evaluated_get(dg); me = e.to_mesh()
        for v in me.vertices:
            d = v.co.normalized()
            hit = tree.ray_cast(Vector((0, 0, 0)), d)
            if hit[0] is None: continue
            gap = hit[3] - v.co.length
            near = min(near, gap); poke += gap < 0.004
    print('shell points through the cap:', poke, 'closest gap %.3f' % near)
    if poke:
        sys.exit('the shell shows through the cap: raise it, widen it or level it')

# ---------- Lights ----------
key = bpy.data.objects['Light']
key.data.energy = 900
key.data.shadow_soft_size = 1.2
key.data.color = (1.0, 0.97, 0.93)
rim = bpy.data.objects['Point']
rim.data.color = P['color']
rim.data.energy = 420
rim.data.shadow_soft_size = 1.6
# A broad soft card above and in front: the long highlight a polished shell needs.
bpy.ops.object.light_add(type='AREA', location=(0.6, -3.0, 3.6))
card = bpy.context.object
card.data.energy = 160
card.data.size = 3.5
card.data.color = (0.92, 0.95, 1.0)
card.rotation_euler = (Vector((0, 0, 0)) - card.location).to_track_quat('-Z', 'Y').to_euler()
# A low fill from the right so the underside is not lost.
bpy.ops.object.light_add(type='AREA', location=(3.2, -3.0, -1.6))
fill = bpy.context.object
fill.data.energy = 150 if P.get('dressed') else 70
fill.data.size = 2.5
fill.data.color = (0.85, 0.9, 1.0)
fill.rotation_euler = (Vector((0, 0, 0)) - fill.location).to_track_quat('-Z', 'Y').to_euler()
# The iris spills its own color into the socket.
bpy.ops.object.light_add(type='POINT', location=(0.0, -0.62, 0.0))
spill = bpy.context.object
if P.get('dressed'):
    # Behind the shades: it lights the shell and the backs of the frames, so the glow leaks out round them.
    spill.location = (0.0, -0.9, 0.0)
    spill.visible_camera = spill.visible_glossy = spill.visible_transmission = False
spill.data.color = P['color']
spill.data.energy = 18 if P.get('dressed') else 4.0 if P['iris'] == 'solid' else 2.5
spill.data.shadow_soft_size = 0.12
# It lights the socket walls only: on the LCD's glass it would show as a lit disc and fill the iris.
shells = bpy.data.collections.new('SpillReceivers')
for n in ('Sphere', 'Sphere.002'):
    shells.objects.link(bpy.data.objects[n])
if P.get('dressed'):
    for o in parts:
        if 'lens' not in o.name:
            shells.objects.link(o)
spill.light_linking.receiver_collection = shells
if P.get('dressed'):
    # The eye's light, bounced off the backs of the lenses onto the shell: a faint glow behind each, so it shows round the frames.
    for side in (-1, 1):
        bpy.ops.object.light_add(type='POINT', location=(side * 0.35, -0.88, CZ))
        leak = bpy.context.object
        leak.data.color = P['color']
        leak.data.energy = 170
        leak.data.shadow_soft_size = 0.10
        leak.visible_camera = leak.visible_glossy = leak.visible_transmission = False
        leak.light_linking.receiver_collection = shells

# ---------- World and backdrop: a dark room with a haze of the core's own color ----------
w = bpy.data.worlds['World']
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.012, 0.013, 0.016, 1)
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 7.0, 0), rotation=(math.pi / 2, 0, 0))
wall = bpy.context.object
wm = bpy.data.materials.new('Backdrop')
wall.data.materials.append(wm)
g = G(wm)
out = g.new('ShaderNodeOutputMaterial')
obj = g.new('ShaderNodeTexCoord').outputs['Object']
xyz = g.sep(obj)
gx, gy = P['glow']
# The plane's local Y is world -Z after its rotation, so the glow's height is negated.
d = g.math('SQRT', g.math('ADD', g.math('POWER', g.math('SUBTRACT', xyz[0], gx * 6), 2.0),
                          g.math('POWER', g.math('ADD', xyz[1], gy * 6), 2.0)))
haze = g.math('POWER', g.math('SUBTRACT', 1.0, g.math('DIVIDE', d, 9.0), clamp=True), 2.2)
cloud = g.new('ShaderNodeTexNoise')
g.set(cloud.inputs['Vector'], obj)
cloud.inputs['Scale'].default_value = 0.35
cloud.inputs['Detail'].default_value = 4.0
haze = g.math('MULTIPLY', haze, g.math('ADD', 0.6, g.math('MULTIPLY', cloud.outputs['Fac'], 0.8)))
bg = g.new('ShaderNodeEmission')
bg.inputs['Color'].default_value = (*P['back'], 1)
g.set(bg.inputs['Strength'], g.math('ADD', 0.08, g.math('MULTIPLY', haze, 1.3)))
g.L.new(bg.outputs[0], out.inputs[0])
wall.visible_shadow = False
wall.visible_glossy = False
wall.visible_diffuse = False

# ---------- Camera ----------
cam = sc.camera
target = Vector(P.get('look', (0, 0, 0)))
cam.location = Vector(P['cam'])
q = (target - cam.location).to_track_quat('-Z', 'Y')
cam.rotation_euler = q.to_euler()
cam.rotation_euler.rotate_axis('Z', math.radians(P['roll']))
cam.data.dof.use_dof = True
cam.data.dof.focus_distance = (target - cam.location).length - (0.8 if P.get('dressed') else 0.6)
cam.data.dof.aperture_fstop = 2.8


def shot(name, w, h, lens, shift_y=0.0, shift_x=0.0):
    sc.render.resolution_x, sc.render.resolution_y = w, h
    cam.data.lens = lens
    cam.data.sensor_fit = 'AUTO'
    cam.data.shift_x, cam.data.shift_y = shift_x, shift_y
    sc.render.filepath = f'{OUT}/{PERSONA}-{name}.png'
    bpy.ops.render.render(write_still=True)


which = argv[5] if len(argv) > 5 else 'both'
if which in ('both', 'square'):
    shot('square', 1024, 1024, P.get('lens', (72, 58))[0])
if which in ('both', 'portrait'):
    shot('portrait', 768, 1152, P.get('lens', (72, 58))[1], shift_y=-0.12, shift_x=-0.04 if P.get('dressed') else 0.0)
