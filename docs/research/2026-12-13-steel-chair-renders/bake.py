"""
Steel Chair's pieces, rendered: one picture for each flat piece the page's CSS-3D rig already draws (chair.ts), lit from straight
above so a picture is right whichever way its piece is turned; the page adds the light's direction as the piece tumbles.

  python -I bake.py -- <out-dir> [--samples 96] [--px 4] [--only chair,can,extinguisher,ladder] [--font <ttf>]

1 unit is 1 CSS px of the piece at rest; y is up here and down on the page, so a picture's top is its piece's top.
Needs bpy (Blender as a module) and pillow.
"""
import bpy, bmesh, math, os, sys, json, tempfile
from mathutils import Vector
from PIL import Image

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def opt(name, default):
    return argv[argv.index(name) + 1] if name in argv else default
OUT = argv[0] if argv and not argv[0].startswith('--') else 'out'
SAMPLES = int(opt('--samples', '96'))
PX = float(opt('--px', '4'))
ONLY = set(opt('--only', 'chair,can,extinguisher,ladder').split(','))
FONT = opt('--font', '')
TMP = tempfile.mkdtemp()
os.makedirs(OUT, exist_ok=True)
SIZES = {}

# ---------------------------------------------------------------- scene
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
    # a dim room with one broad soft box straight overhead and a rim of gray: metal mirrors the box as a band down its middle
    w = bpy.data.worlds.new('room'); sc.world = w; w.use_nodes = True
    n, l = w.node_tree.nodes, w.node_tree.links
    tc = n.new('ShaderNodeTexCoord')
    sep = n.new('ShaderNodeSeparateXYZ'); l.new(tc.outputs['Generated'], sep.inputs[0])
    m = n.new('ShaderNodeMapRange'); m.interpolation_type = 'SMOOTHSTEP'
    m.inputs['From Min'].default_value = 0.55; m.inputs['From Max'].default_value = 0.97
    m.inputs['To Min'].default_value = 0.24; m.inputs['To Max'].default_value = 0.62
    l.new(sep.outputs['Z'], m.inputs['Value'])
    bg = n['Background']; bg.inputs['Color'].default_value = (1.0, 0.98, 0.95, 1); l.new(m.outputs['Result'], bg.inputs['Strength'])
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 0.55; sun.data.angle = math.radians(35)
    sun.rotation_euler = (0, 0, 0)
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.clip_end = 1000; cam.location = (0, 0, 300)
    return sc

def shoot(sc, name, w, h, quality=90):
    cam = sc.camera; cam.data.ortho_scale = max(w, h)
    sc.render.resolution_x, sc.render.resolution_y = max(1, round(w * PX)), max(1, round(h * PX))
    sc.render.resolution_percentage = 100
    png = os.path.join(TMP, name + '.png'); sc.render.filepath = png
    bpy.ops.render.render(write_still=True)
    Image.open(png).save(os.path.join(OUT, name + '.webp'), quality=quality, method=6)
    SIZES[name] = [w, h]
    print('wrote', name, flush=True)

def clear():
    for o in list(bpy.data.objects):
        if o.name not in ('sun', 'cam'): bpy.data.objects.remove(o, do_unlink=True)

# ---------------------------------------------------------------- materials
def material(name, rgb, rough=0.4, metallic=0.0, coat=0.0, bump=0.0, bump_scale=3.0, stretch=(1, 1, 1), mottle=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metallic
    if coat: b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = 0.08
    if bump or mottle:
        tc = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch
        l.new(tc.outputs['Object'], mp.inputs['Vector'])
        no = n.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = bump_scale; no.inputs['Detail'].default_value = 4.0
        l.new(mp.outputs['Vector'], no.inputs['Vector'])
        if bump:
            bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = 0.3
            l.new(no.outputs['Fac'], bp.inputs['Height']); l.new(bp.outputs['Normal'], b.inputs['Normal'])
        if mottle:
            vo = n.new('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 0.9; l.new(tc.outputs['Object'], vo.inputs['Vector'])
            mix = n.new('ShaderNodeMapRange'); mix.inputs['To Min'].default_value = 1 - mottle; mix.inputs['To Max'].default_value = 1 + mottle * 0.4
            l.new(vo.outputs['Color'], mix.inputs['Value'])
            mul = n.new('ShaderNodeVectorMath'); mul.operation = 'SCALE'; mul.inputs[0].default_value = rgb
            l.new(mix.outputs['Result'], mul.inputs['Scale']); l.new(mul.outputs['Vector'], b.inputs['Base Color'])
    return m

def mats():
    return {
        'enamel': material('enamel', (0.68, 0.71, 0.77), rough=0.45, metallic=0.3, bump=0.12, bump_scale=1.6, stretch=(1, 0.15, 1)),
        'chrome': material('chrome', (0.82, 0.84, 0.88), rough=0.16, metallic=1.0),
        'rubber': material('rubber', (0.025, 0.025, 0.03), rough=0.55),
        'galv': material('galv', (0.7, 0.74, 0.77), rough=0.5, metallic=0.35, bump=0.06, bump_scale=0.5, mottle=0.22),
        'galv-dark': material('galv-dark', (0.4, 0.43, 0.46), rough=0.45, metallic=0.4, mottle=0.2),
        'hollow': material('hollow', (0.09, 0.1, 0.11), rough=0.7, metallic=0.6),
        'red': material('red', (0.72, 0.03, 0.025), rough=0.4),
        'red-dark': material('red-dark', (0.3, 0.02, 0.02), rough=0.4),
        'label': material('label', (0.86, 0.86, 0.8), rough=0.7),
        'ink': material('ink', (0.03, 0.03, 0.035), rough=0.6),
        'ink-red': material('ink-red', (0.7, 0.03, 0.02), rough=0.5),
        'green': material('green', (0.05, 0.42, 0.1), rough=0.5),
        'brass': material('brass', (0.8, 0.6, 0.25), rough=0.25, metallic=1.0),
        'yellow': material('yellow', (0.86, 0.52, 0.03), rough=0.5, bump=0.05, bump_scale=6, stretch=(1, 0.05, 1)),
        'yellow-dark': material('yellow-dark', (0.5, 0.28, 0.02), rough=0.5),
        'alu': material('alu', (0.72, 0.74, 0.77), rough=0.45, metallic=0.4, bump=0.1, bump_scale=2.5, stretch=(0.05, 1, 1)),
        'plastic': material('plastic', (0.05, 0.05, 0.055), rough=0.35, coat=0.3),
    }

# ---------------------------------------------------------------- shapes
def link(me, name, mat, smooth=False):
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.materials.append(mat)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    return o

def rrect(w, h, r, seg=8):
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg); pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts

def ngon(radius, sides, turn=0.0):
    return [(radius * math.cos(turn + math.tau * k / sides), radius * math.sin(turn + math.tau * k / sides)) for k in range(sides)]

def slab(name, outline, z0, z1, mat, bevel=0.0, at=(0, 0)):
    bm = bmesh.new()
    top = bm.faces.new([bm.verts.new((x, y, z1)) for x, y in outline])
    ext = bmesh.ops.extrude_face_region(bm, geom=[top])
    bmesh.ops.translate(bm, vec=(0, 0, z0 - z1), verts=[v for v in ext['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = link(me, name, mat); o.location = (at[0], at[1], 0)
    if bevel:
        mod = o.modifiers.new('bevel', 'BEVEL'); mod.width = bevel; mod.segments = 4; mod.limit_method = 'ANGLE'; mod.angle_limit = math.radians(40)
        for p in me.polygons: p.use_smooth = True
    return o

def pipe(name, points, radius, mat, z=0.0, cyclic=False):
    """A round tube through `points` ((x, y) or (x, y, z)), its corners left sharp: round a corner by giving its arc's points."""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = radius; cu.bevel_resolution = 8; cu.use_fill_caps = True
    sp = cu.splines.new('POLY'); sp.points.add(len(points) - 1); sp.use_cyclic_u = cyclic
    for p, q in zip(sp.points, points): p.co = (q[0], q[1], q[2] if len(q) > 2 else z, 1)
    o = bpy.data.objects.new(name, cu); bpy.context.scene.collection.objects.link(o); cu.materials.append(mat)
    return o

def arch(w, h, r, seg=10):
    """A tube's path bent into an arch w by h: up the left side, round two corners of radius r, down the right. Its feet are at -h / 2."""
    pts = [(-w / 2, -h / 2)]
    for cx, cy, a0 in ((-w / 2 + r, h / 2 - r, 180), (w / 2 - r, h / 2 - r, 90)):
        for i in range(seg + 1):
            a = math.radians(a0 - 90 * i / seg); pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    pts.append((w / 2, -h / 2))
    return pts

def disc(name, rings, mat, seg=96):
    """A solid of revolution about z: `rings` is (radius, z) from the rim in to the middle."""
    bm = bmesh.new(); loops = []
    for rad, z in rings:
        loops.append([bm.verts.new((rad * math.cos(math.tau * i / seg), rad * math.sin(math.tau * i / seg), z)) for i in range(seg)])
    for a, b in zip(loops, loops[1:]):
        for i in range(seg): bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    return link(me, name, mat, smooth=True)

def box(name, x, y, w, h, z0, z1, mat, bevel=0.0):
    return slab(name, [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], z0, z1, mat, bevel, at=(x, y))

def words(body, x, y, z, size, mat):
    cu = bpy.data.curves.new('t', 'FONT'); cu.body = body; cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.extrude = 0.02
    if FONT: cu.font = bpy.data.fonts.load(FONT)
    o = bpy.data.objects.new('t', cu); bpy.context.scene.collection.objects.link(o); cu.materials.append(mat); o.location = (x, y, z); return o

# ---------------------------------------------------------------- the chair
def chair(sc, M):
    # the seat, 42 by 38: a stamped sheet with a rolled rim, a shallow dish and two ribs pressed across it
    slab('rim', rrect(42, 38, 5), -0.9, 0.5, M['enamel'], bevel=0.7)
    slab('dish', rrect(35, 31, 3.5), 0.0, 0.25, M['enamel'], bevel=0.5)
    for y in (-6.5, 6.5): slab('rib', rrect(26, 2.2, 1.1), 0.2, 0.55, M['enamel'], bevel=0.3, at=(0, y))
    shoot(sc, 'chair-seat', 42, 38); clear()
    # the backrest, 42 by 26: the same sheet, one long pressing
    slab('rim', rrect(42, 26, 5), -0.9, 0.5, M['enamel'], bevel=0.7)
    slab('dish', rrect(35, 19, 4), 0.0, 0.3, M['enamel'], bevel=0.5)
    slab('press', rrect(24, 7, 3.5), 0.1, -0.2, M['enamel'], bevel=0.4)
    shoot(sc, 'chair-backrest', 42, 26); clear()
    # the frames: one bent tube each, rubber feet on the legs
    for name, w, h in (('chair-back', 46, 90), ('chair-rear', 42, 58)):
        pipe('tube', arch(w - 3, h - 1.5, 6.5), 1.5, M['chrome']).location = (0, -0.75, 0)
        for x in (-(w - 3) / 2, (w - 3) / 2): pipe('foot', [(x, -h / 2), (x, -h / 2 + 4.2)], 1.5, M['rubber'], z=0.02).data.bevel_depth = 1.5
        shoot(sc, name, w, h); clear()
    # a leg seen from the side, as the two crossed strips show it: 3 wide
    for name, h in (('chair-leg-90', 90), ('chair-leg-58', 58)):
        pipe('tube', [(0, -h / 2), (0, h / 2 - 1.5)], 1.5, M['chrome'])
        pipe('foot', [(0, -h / 2), (0, -h / 2 + 4.2)], 1.5, M['rubber'], z=0.02)
        shoot(sc, name, 3, h); clear()

# ---------------------------------------------------------------- the trash can
def can(sc, M):
    # one side of the twelve, 12.63 by 84: galvanized sheet with two pressed flutes, plain at the rims; flat, so the page shades it round
    W = 2 * 24.4 * math.sin(math.pi / 12)
    box('sheet', 0, 0, W + 2, 84, -1, 0, M['galv'])
    for x in (-W / 4, W / 4):
        slab('flute', rrect(2.4, 60, 1.2), 0, 0.5, M['galv'], bevel=0.5, at=(x, 0))
    for y in (-41, 41): box('roll', 0, y, W + 2, 2.4, 0, 0.7, M['galv'], bevel=0.6)
    shoot(sc, 'can-side', W, 84); clear()
    W2 = 2 * 24.9 * math.sin(math.pi / 12)
    box('band', 0, 0, W2 + 2, 3.2, -1, 0.8, M['galv-dark'], bevel=0.8)
    shoot(sc, 'can-band', W2, 4); clear()
    # the lid from above, 54.6 across: a rolled rim, three rings pressed into a low dome
    disc('lid', [(27.3, -1), (27.3, 0.2), (26, 0.9), (24.6, 0.3), (21, 0.9), (19.5, 1.5), (18, 1.0), (13, 1.6), (11.5, 2.2), (10, 1.7), (0, 2.2)], M['galv'])
    shoot(sc, 'can-lid', 54.6, 54.6); clear()
    # the can's mouth with the lid off: the rim and the dark inside; and its foot
    disc('mouth', [(24.4, -1), (24.4, 0.4), (23.2, 0.7), (22.4, 0.2), (21.8, -6), (0, -30)], M['hollow'])
    disc('rim', [(24.4, -1), (24.4, 0.4), (23.2, 0.7), (22.4, 0.2), (22.2, -0.5)], M['galv'])
    shoot(sc, 'can-mouth', 48.8, 48.8); clear()
    disc('foot', [(24.4, -1), (24.4, 0.5), (22.5, 0.6), (21.5, -1.4), (0, -1.4)], M['galv-dark'])
    shoot(sc, 'can-foot', 48.8, 48.8); clear()
    for name, h, r, mat in (('can-handle', 20, 1.5, 'galv-dark'), ('can-lid-handle', 22, 2, 'plastic'), ('can-lid-post', 5, 1.5, 'plastic')):
        pipe('t', [(0, -h / 2), (0, h / 2)], r, M[mat]); shoot(sc, name, 2 * r, h); clear()

# ---------------------------------------------------------------- the fire extinguisher
def extinguisher(sc, M):
    W = 2 * 13.1 * math.sin(math.pi / 12)      # 6.78
    box('paint', 0, 0, W + 2, 72, -1, 0, M['red'])
    box('weld', 0, -33, W + 2, 1.2, 0, 0.25, M['red'], bevel=0.25)
    shoot(sc, 'ext-side', W, 70.2); clear()
    # the label, all the way round: twelve sides of 6.99 by 21.6, one picture cut in twelve by the page. Seven sides are printed, five are paint.
    WL = 2 * 13.45 * math.sin(math.pi / 12); L = 12 * WL
    box('paint', 0, 0, L + 2, 23, -1, 0, M['red'])
    lw = 7 * WL
    box('paper', 0, 0, lw - 1, 20.4, 0, 0.06, M['label'])
    box('head', 0, 7.4, lw - 1, 5.6, 0.06, 0.1, M['ink-red'])
    words('FIRE EXTINGUISHER', 0, 7.3, 0.1, 4.6, M['label'])
    for i, x in enumerate((-17, -10, -3)):
        box('pict', x, -1.2, 5.6, 5.6, 0.06, 0.1, M['ink'] if i != 1 else M['ink-red'], bevel=0)
        words('ABC'[i], x, -1.3, 0.1, 4.6, M['label'])
    for k, y in enumerate((1.0, -0.6, -2.2, -3.8)): box('line', 11 - (k % 2) * 1.5, y, 17 - (k % 2) * 3, 0.55, 0.06, 0.1, M['ink'])
    box('foot', 0, -7.6, lw - 4, 2.2, 0.06, 0.1, M['ink'])
    words('PULL PIN  AIM LOW  SQUEEZE  SWEEP', 0, -7.65, 0.1, 1.9, M['label'])
    shoot(sc, 'ext-label', L, 21.6); clear()
    # the shoulder from above (a dome with the neck's hole) and the foot
    disc('dome', [(13.1, -3), (12.6, -0.8), (10.5, 1.2), (7.5, 2.2), (5.6, 2.5), (0, 2.5)], M['red'])
    shoot(sc, 'ext-top', 26.2, 26.2); clear()
    disc('foot', [(13.1, -1), (13.1, 0.5), (11.8, 0.6), (11, -1.5), (0, -2.2)], M['red-dark'])
    shoot(sc, 'ext-foot', 26.2, 26.2); clear()
    WN = 2 * 5.6 * math.sin(math.pi / 8)
    box('neck', 0, 0, WN + 2, 21, -1, 0, M['plastic'])
    for y in (-6, 0, 6): box('ring', 0, y, WN + 2, 1.4, 0, 0.5, M['brass'], bevel=0.4)
    shoot(sc, 'ext-neck', WN, 19.8); clear()
    # the gauge, 9 across: a brass ring, a white face with the green wedge and a needle in it
    disc('ring', [(4.5, -0.5), (4.5, 0.5), (3.6, 0.7), (3.4, 0.1), (0, 0.1)], M['brass'])
    disc('face', [(3.4, 0.1), (0, 0.12)], M['label'])
    slab('green', [(0, 0)] + [(3.1 * math.sin(math.radians(a)), 3.1 * math.cos(math.radians(a))) for a in range(-28, 29, 7)], 0.12, 0.16, M['green'])
    slab('red', [(0, 0)] + [(3.1 * math.sin(math.radians(a)), 3.1 * math.cos(math.radians(a))) for a in range(-110, -29, 9)], 0.12, 0.16, M['ink-red'])
    box('needle', 0.5, 1.1, 0.45, 3.0, 0.16, 0.22, M['ink']).rotation_euler = (0, 0, math.radians(-12))
    shoot(sc, 'ext-gauge', 9, 9); clear()
    slab('lever', rrect(27, 6.3, 1.5), -0.6, 0.4, M['plastic'], bevel=0.4)
    box('grip', -3, 0, 14, 3.2, 0.3, 0.7, M['plastic'], bevel=0.3)
    shoot(sc, 'ext-lever', 27, 6.3); clear()
    for name, h, r, mat in (('ext-valve', 8, 2.5, 'brass'), ('ext-hose', 14, 2, 'rubber')):
        pipe('t', [(0, -h / 2), (0, h / 2)], r, M[mat])
        if name == 'ext-hose':
            for k in range(6): pipe('rib', [(0, -h / 2 + 1.2 + k * 2.3), (0, -h / 2 + 1.9 + k * 2.3)], 2.15, M['rubber'])
        shoot(sc, name, 2 * r, h); clear()
    slab('nozzle', rrect(4.5, 5.4, 1), -0.5, 0.5, M['brass'], bevel=0.4); shoot(sc, 'ext-nozzle', 4.5, 5.4); clear()

# ---------------------------------------------------------------- the step ladder
def ladder(sc, M):
    for name, w, h, rail in (('ladder-front', 30, 96, 6), ('ladder-rear', 26, 92, 5)):
        # two channel rails and a top cap: the rails' flanges stand up at their edges
        for sx in (-1, 1):
            x = sx * (w / 2 - rail / 2)
            box('web', x, -2, rail, h - 4, -0.8, 0.0, M['yellow'])
            for e in (-1, 1): box('flange', x + e * (rail / 2 - 0.6), -2, 1.2, h - 4, 0, 0.9, M['yellow'], bevel=0.35)
            for y in range(int(-h / 2) + 10, int(h / 2) - 8, 21): disc('rivet', [(0.9, 0), (0.7, 0.45), (0, 0.6)], M['alu'], seg=20).location = (x, y, 0)
            box('shoe', x, -h / 2 + 2.2, rail + 0.2, 4.4, -0.8, 1.1, M['rubber'], bevel=0.5)
        slab('cap', rrect(w, 7, 2), -0.8, 1.4, M['plastic'] if name == 'ladder-front' else M['yellow-dark'], bevel=0.7, at=(0, h / 2 - 3.5))
        shoot(sc, name, w, h); clear()
    for name, h, rail in (('ladder-rail-96', 96, 6), ('ladder-rail-92', 92, 5)):
        box('web', 0, -2, rail, h - 4, -0.8, 0.3, M['yellow'], bevel=0.3)
        box('shoe', 0, -h / 2 + 2.2, rail, 4.4, -0.8, 0.8, M['rubber'], bevel=0.4)
        box('cap', 0, h / 2 - 3.5, rail, 7, -0.8, 0.8, M['plastic'] if h == 96 else M['yellow-dark'], bevel=0.4)
        shoot(sc, name, rail, h); clear()
    # a tread, 22 by 13: aluminum with grip ribs along it
    slab('tread', rrect(22, 13, 0.8), -0.8, 0, M['alu'], bevel=0.3)
    for k in range(5): box('rib', 0, -4.8 + k * 2.4, 21, 1.0, 0, 0.45, M['alu'], bevel=0.3)
    shoot(sc, 'ladder-tread', 22, 13); clear()
    # the spreader, 20 by 16: a pressed brace with a slot and two rivets
    slab('brace', rrect(20, 16, 2), -0.8, 0, M['alu'], bevel=0.4)
    slab('press', rrect(14, 9, 2), 0, 0.35, M['alu'], bevel=0.3)
    for x in (-7.6, 7.6): disc('rivet', [(1.1, 0), (0.9, 0.5), (0, 0.7)], M['yellow-dark'], seg=20).location = (x, 0, 0)
    shoot(sc, 'ladder-spreader', 20, 16); clear()

sc = reset()  # one scene for every picture
M = mats()
for part, fn in (('chair', chair), ('can', can), ('extinguisher', extinguisher), ('ladder', ladder)):
    if part in ONLY: fn(sc, M)
sizes = os.path.join(OUT, 'sizes.json')
old = json.load(open(sizes)) if os.path.exists(sizes) else {}
old.update(SIZES); json.dump(old, open(sizes, 'w'), indent=1)
