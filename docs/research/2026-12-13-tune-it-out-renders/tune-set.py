"""Tune It Out's set, rendered (see README.md beside this file, "The build").

    python -I tune-set.py -- <out-dir> [--samples 160] [--px 3] [--only plate-v,plate-h,knob,wood,bezel,grille,glass] [--font <ttf>]

Builds everything from nothing under Blender's Python module (`pip install bpy==5.3.0 pillow fonttools brotli`) and writes PNG layers and
manifest.json to <out-dir>; pack.py turns them into the WebP files the stylesheet names, under instances/divided-world/ui/tune-it-out/art/.
manifest.json is written from LAYOUT and its neighbors below, the one table the renders are laid out from, so the page and the pictures cannot disagree. One Blender unit is one CSS pixel, the camera is
orthographic and looks straight down at the panel, and the light comes from the upper left, as a page's shadows do.

The layers, and why they are split so:
  wood.png          the cabinet's veneer, which repeats down its length (its noise is sampled round a circle), so a panel of any height is covered
  plate-{v,h}.png   the brushed plate with its ticks, lettering, screws and the lamp unlit, over its own shadow; v stands beside the screen, h lies under it on a phone
  lamp-{v,h}.png    the lamp lit, with the light it throws on the plate: a patch that lies exactly over the plate's lamp
  knob-NN.png       the knob at FRAMES turns across one flute, with its shadow: the light stays put and the flutes crawl, which a turned picture cannot do
  pointer.png       the knob's painted line alone, which the page turns: paint is flat, so it takes a turn without its light turning
  wood.png, bezel.png, grille.png   the veneer, the screen's bezel (cut in nine by the page) and the grille with the instance's coin on its cap (cut in three)
  glass.png         a slightly domed black glossy sheet under the same light; pack.py turns its luminance into the shine's alpha
"""
import bpy, bmesh, math, os, sys

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def opt(name, default):
    return argv[argv.index(name) + 1] if name in argv else default
OUT = argv[0] if argv and not argv[0].startswith('--') else 'out'
SAMPLES = int(opt('--samples', '160'))
PX = float(opt('--px', '3'))
ONLY = set(opt('--only', 'plate-v,plate-h,knob,wood,bezel,grille,glass').split(','))
FONT = opt('--font', '')
os.makedirs(OUT, exist_ok=True)

FLUTES = 12                 # the grip's flutes: the knob looks the same every 360 / 12 = 30 degrees
FRAMES = 15                 # pictures across one flute, 2 degrees apart
KNOB_BOX = 64               # the knob's frame, in units: the knob is 46 across, and its shadow falls down and right
LAMP_BOX = 56
BEZEL = {'box': 120, 'border': 14, 'radius': 14}     # the screen's bezel, rendered once and cut in nine: its corners keep their size, its sides stretch
GRILLE = {'frame': (112, 76), 'plate': (104, 68), 'cap': 26, 'row': 8, 'rows': 5, 'foot': 10, 'coin': 8}   # cut in three down its length: the cap with the coin, rows of slots that repeat, the foot
GLASS = {'box': (160, 120), 'dome': 30.0, 'peak': 0.2}   # the shine's sheet, stretched over any screen by the page; its brightest point is alpha 0.2
LIGHT = (-0.45, 0.55, 1.0)  # toward the light: up and to the left of the page, and out of it

# where things are on each plate, in units from the plate's middle, y up. manifest.json carries the same numbers to the page
LAYOUT = {
    'v': {'frame': (112, 232), 'plate': (104, 224), 'knobs': [(0, 66), (0, -54)], 'labels': [(0, 22), (0, -98)], 'lamp': (0, 6), 'lamp_label': (0, -9),
          'screws': [(-45, 105), (45, 105), (-45, -105), (45, -105)]},
    'h': {'frame': (280, 108), 'plate': (264, 100), 'knobs': [(-84, 8), (84, 8)], 'labels': [(-84, -38), (84, -38)], 'lamp': (0, 30), 'lamp_label': (0, 15),
          'coin': (0, -14), 'coin_radius': 9,
          'screws': [(-125, 43), (125, 43), (-125, -43), (125, -43)]},   # 280 wide, so the plate is whole on the narrowest panel (285 px at a 320 px viewport)
}
NAMES = ['FINE TUNING', 'VERTICAL HOLD']
NAME_SIZE = 10.0            # the names' em, in units: the 10 px capitals the page set them in

# ---------------------------------------------------------------- scene, light, camera
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    sc.cycles.filter_width = 1.0     # a narrow pixel filter keeps the lettering's edges crisp at 10 px
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    # the world is a dim room with two soft boxes in it, for the metal to mirror: a broad one where the light is, a thin one opposite
    w = bpy.data.worlds.new('room'); sc.world = w; w.use_nodes = True
    n, l = w.node_tree.nodes, w.node_tree.links
    tc = n.new('ShaderNodeTexCoord')
    def box(direction, lo, hi):
        d = n.new('ShaderNodeVectorMath'); d.operation = 'DOT_PRODUCT'; d.inputs[1].default_value = norm(direction)
        l.new(tc.outputs['Generated'], d.inputs[0])
        m = n.new('ShaderNodeMapRange'); m.interpolation_type = 'SMOOTHSTEP'; m.inputs['From Min'].default_value = lo; m.inputs['From Max'].default_value = hi
        l.new(d.outputs['Value'], m.inputs['Value'])
        return m.outputs['Result']
    a = n.new('ShaderNodeMath'); a.operation = 'MULTIPLY'; a.inputs[1].default_value = 1.5; l.new(box((-0.5, 0.75, 0.9), 0.55, 0.9), a.inputs[0])
    b = n.new('ShaderNodeMath'); b.operation = 'MULTIPLY'; b.inputs[1].default_value = 0.7; l.new(box((0.9, -0.6, 0.5), 0.8, 0.95), b.inputs[0])
    s = n.new('ShaderNodeMath'); s.operation = 'ADD'; l.new(a.outputs[0], s.inputs[0]); l.new(b.outputs[0], s.inputs[1])
    s2 = n.new('ShaderNodeMath'); s2.operation = 'ADD'; s2.inputs[1].default_value = 0.09; l.new(s.outputs[0], s2.inputs[0])
    bg = n['Background']; bg.inputs['Color'].default_value = (1.0, 0.96, 0.9, 1); l.new(s2.outputs[0], bg.inputs['Strength'])
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 1.5; sun.data.angle = math.radians(14)
    from mathutils import Vector
    sun.rotation_euler = (-Vector(LIGHT)).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(sun)
    return sc

def norm(v):
    k = math.sqrt(sum(c * c for c in v))
    return tuple(c / k for c in v)

def camera(sc, cx, cy, w, h):
    cam = bpy.data.objects.get('cam')
    if cam is None:
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
        cam.data.type = 'ORTHO'; cam.data.clip_end = 1000
    cam.location = (cx, cy, 300); cam.rotation_euler = (0, 0, 0)
    cam.data.ortho_scale = max(w, h)
    sc.render.resolution_x, sc.render.resolution_y = round(w * PX), round(h * PX)
    sc.render.resolution_percentage = 100

def render(sc, name):
    sc.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)
    print('wrote', name, flush=True)

# ---------------------------------------------------------------- materials
def material(name, rgb, rough=0.4, metallic=0.0, coat=0.0, aniso=0.0, radial=False, emit=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metallic
    if coat: b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = 0.06
    if aniso:
        b.inputs['Anisotropic'].default_value = aniso
        if radial:
            t = n.new('ShaderNodeTangent'); t.direction_type = 'RADIAL'; t.axis = 'Z'; l.new(t.outputs[0], b.inputs['Tangent'])
    if emit: b.inputs['Emission Color'].default_value = (*rgb, 1); b.inputs['Emission Strength'].default_value = emit
    return m

def brushed(name, rgb):
    """Brushed sheet: fine lines along x, as bump and as a little roughness."""
    m = material(name, rgb, rough=0.34, metallic=1.0, aniso=0.6)
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n['Principled BSDF']
    tc = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (0.012, 1.7, 1.0)
    l.new(tc.outputs['Object'], mp.inputs['Vector'])
    no = n.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 1.0; no.inputs['Detail'].default_value = 3.0
    l.new(mp.outputs['Vector'], no.inputs['Vector'])
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.3; bump.inputs['Distance'].default_value = 0.4
    l.new(no.outputs['Fac'], bump.inputs['Height']); l.new(bump.outputs['Normal'], b.inputs['Normal'])
    r = n.new('ShaderNodeMapRange'); r.inputs['To Min'].default_value = 0.27; r.inputs['To Max'].default_value = 0.42
    l.new(no.outputs['Fac'], r.inputs['Value']); l.new(r.outputs['Result'], b.inputs['Roughness'])
    t = n.new('ShaderNodeTangent'); t.direction_type = 'RADIAL'; t.axis = 'Y'; l.new(t.outputs[0], b.inputs['Tangent'])
    return m

def veneer(period):
    """Walnut, its grain along y, repeating every `period` units of y: the noise is sampled round a circle, so its two ends meet."""
    m = bpy.data.materials.new('veneer'); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n['Principled BSDF']; b.inputs['Roughness'].default_value = 0.5; b.inputs['Coat Weight'].default_value = 0.25; b.inputs['Coat Roughness'].default_value = 0.25
    tc = n.new('ShaderNodeTexCoord'); sep = n.new('ShaderNodeSeparateXYZ'); l.new(tc.outputs['Object'], sep.inputs[0])
    def math_(op, a, bv=None):
        x = n.new('ShaderNodeMath'); x.operation = op
        if isinstance(a, float): x.inputs[0].default_value = a
        else: l.new(a, x.inputs[0])
        if bv is not None:
            if isinstance(bv, float): x.inputs[1].default_value = bv
            else: l.new(bv, x.inputs[1])
        return x.outputs[0]
    ang = math_('MULTIPLY', sep.outputs['Y'], math.tau / period)
    def circle(radius, xscale):
        c = n.new('ShaderNodeCombineXYZ')
        l.new(math_('MULTIPLY', sep.outputs['X'], xscale), c.inputs['X'])
        l.new(math_('MULTIPLY', math_('COSINE', ang), radius), c.inputs['Y'])
        l.new(math_('MULTIPLY', math_('SINE', ang), radius), c.inputs['Z'])
        return c.outputs[0]
    def noise(vec, scale, detail):
        x = n.new('ShaderNodeTexNoise'); x.inputs['Scale'].default_value = scale; x.inputs['Detail'].default_value = detail
        l.new(vec, x.inputs['Vector']); return x.outputs['Fac']
    slow = noise(circle(0.55, 0.035), 1.0, 2.0)                    # the figure: where the bands wander
    bands = math_('SINE', math_('ADD', math_('MULTIPLY', sep.outputs['X'], 0.42), math_('MULTIPLY', slow, 9.0)))
    fiber = noise(circle(1.3, 1.9), 1.0, 4.0)                     # the fibers: fine, long streaks
    pores = noise(circle(6.0, 3.1), 1.0, 1.0)
    fac = math_('ADD', math_('MULTIPLY', math_('ADD', math_('MULTIPLY', bands, 0.5), 0.5), 0.4), math_('MULTIPLY', fiber, 0.6))
    ramp = n.new('ShaderNodeValToRGB'); e = ramp.color_ramp.elements
    e[0].position = 0.15; e[0].color = (0.035, 0.014, 0.006, 1); e[1].position = 0.95; e[1].color = (0.20, 0.085, 0.032, 1)
    mid = ramp.color_ramp.elements.new(0.55); mid.color = (0.105, 0.043, 0.017, 1)
    l.new(fac, ramp.inputs['Fac'])
    dark = n.new('ShaderNodeMix'); dark.data_type = 'RGBA'; dark.blend_type = 'MULTIPLY'
    pr = n.new('ShaderNodeMapRange'); pr.inputs['From Min'].default_value = 0.62; pr.inputs['From Max'].default_value = 0.75; l.new(pores, pr.inputs['Value'])
    l.new(pr.outputs['Result'], dark.inputs[0]); l.new(ramp.outputs['Color'], dark.inputs[6]); dark.inputs[7].default_value = (0.45, 0.4, 0.38, 1)
    l.new(dark.outputs[2], b.inputs['Base Color'])
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.08; l.new(fiber, bump.inputs['Height']); l.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m

# ---------------------------------------------------------------- shapes
def obj_from(bm, name, mat, smooth=False, split=None):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    me.materials.append(mat)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    if split is not None:
        mod = o.modifiers.new('split', 'EDGE_SPLIT'); mod.split_angle = math.radians(split)
    return o

def loft(name, rings, mat, seg=216, split=35):
    """A solid of revolution whose radius may vary round it: `rings` is a list of (z, radius(theta)), bottom to top; the top is closed."""
    bm = bmesh.new(); loops = []
    for z, rad in rings:
        loops.append([bm.verts.new((rad(math.tau * i / seg) * math.sin(math.tau * i / seg), rad(math.tau * i / seg) * math.cos(math.tau * i / seg), z)) for i in range(seg)])
    for a, b in zip(loops, loops[1:]):
        for i in range(seg):
            bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from(bm, name, mat, smooth=True, split=split)

def rrect(w, h, r, seg=8):
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg); pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts

def slab(name, outline, z0, z1, mat, bevel=0.0):
    bm = bmesh.new()
    top = bm.faces.new([bm.verts.new((x, y, z1)) for x, y in outline])
    ext = bmesh.ops.extrude_face_region(bm, geom=[top])
    bmesh.ops.translate(bm, vec=(0, 0, z0 - z1), verts=[v for v in ext['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = obj_from(bm, name, mat)
    if bevel:
        mod = o.modifiers.new('bevel', 'BEVEL'); mod.width = bevel; mod.segments = 3; mod.limit_method = 'ANGLE'; mod.angle_limit = math.radians(40)
    return o

def bar(name, x, y, z, w, h, angle, mat, thick=0.04):
    """A flat mark on a surface: w across, h along, turned by `angle` (degrees, clockwise from up), its middle at (x, y)."""
    o = slab(name, [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], 0, thick, mat)
    o.location = (x, y, z); o.rotation_euler = (0, 0, -math.radians(angle)); return o

def text(body, x, y, z, size, mat, font):
    cu = bpy.data.curves.new('t', 'FONT'); cu.body = body; cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.space_character = 1.12
    if font: cu.font = font
    o = bpy.data.objects.new('label', cu); bpy.context.scene.collection.objects.link(o)
    o.location = (x, y, z); cu.materials.append(mat); return o

def group(name, objs):
    e = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(e)
    for o in objs: o.parent = e
    return e

# ---------------------------------------------------------------- the knob
def knob(M):
    """A fluted Bakelite knob with a skirt and a spun brass cap; its pointer is paint, and separate. 46 across, 15 tall, standing on z = 0."""
    R, D = 19.8, 2.6
    flute = lambda depth, r: (lambda t: r - depth * (0.5 + 0.5 * math.cos(FLUTES * t)) ** 2.2)
    rnd = lambda r: (lambda t: r)
    body = loft('knob', [(0, rnd(22.6)), (0.7, rnd(23.0)), (1.6, rnd(22.8)), (3.6, rnd(20.6)), (3.9, flute(D * 0.6, R)), (4.6, flute(D, R)), (12.2, flute(D, R - 0.5)),
                         (13.4, flute(D * 0.5, R - 1.4)), (14.0, rnd(16.6)), (14.1, rnd(14.6)), (13.5, rnd(14.4))], M['bakelite'])
    cap = loft('cap', [(13.2, rnd(14.3)), (14.3, rnd(14.3)), (14.75, rnd(13.6)), (15.0, rnd(11.0)), (15.15, rnd(6.0)), (15.2, rnd(0.01))], M['brass'], split=60)
    # the pointer: a painted groove across the cap toward 12 o'clock, and a tooth of the same paint on the skirt below it
    p1 = bar('pointer', 0, 8.6, 15.1, 1.9, 9.6, 0, M['ink'], thick=0.1)
    p2 = bar('pointer', 0, 21.6, 0, 2.1, 2.6, 0, M['cream'], thick=0.1)
    p2.location = (0, 21.75, 2.72); p2.rotation_euler = (math.atan2(-2.0, 2.2), 0, 0)
    return group('knob-body', [body, cap]), group('knob-pointer', [p1, p2])

# ---------------------------------------------------------------- a plate
def plate(kind, M, font):
    L = LAYOUT[kind]; pw, ph = L['plate']; objs = []
    objs.append(slab('plate', rrect(pw, ph, 5), -1.6, 0, M['plate'], bevel=0.45))
    for (kx, ky) in L['knobs']:
        for i in range(36):                                               # a ring of ticks, every third one long: the dial turns past a full circle, so the ring has no ends
            a = i * 10; long = i % 3 == 0
            r0, r1 = 26.6, (30.6 if long else 28.9)
            rm = (r0 + r1) / 2
            objs.append(bar('tick', kx + rm * math.sin(math.radians(a)), ky + rm * math.cos(math.radians(a)), 0, 0.95 if long else 0.7, r1 - r0, a, M['ink']))
        objs.append(loft('well', [(0, lambda t: 24.2), (0.05, lambda t: 24.2)], M['ink'], seg=96))   # the shade under the knob's skirt
        objs[-1].location = (kx, ky, 0)
    for name, (lx, ly) in zip(NAMES, L['labels']):
        objs.append(text(name, lx, ly, 0.04, NAME_SIZE, M['ink'], font))
    objs.append(text('TUNED', *L['lamp_label'], 0.04, NAME_SIZE, M['ink'], font))
    for i, (sx, sy) in enumerate(L['screws']):
        objs.append(loft('screw', [(0, lambda t: 3.3), (0.7, lambda t: 3.3), (1.05, lambda t: 2.6), (1.15, lambda t: 0.01)], M['steel'], seg=48))
        objs[-1].location = (sx, sy, 0)
        for turn in (0, 90):
            objs.append(bar('slot', sx, sy, 1.1, 0.75, 4.2, 23 + 37 * i + turn, M['ink'], thick=0.06))
    # the lamp: a chromed bezel and a faceted jewel
    lx, ly = L['lamp']
    bez = loft('bezel', [(0, lambda t: 7.4), (1.2, lambda t: 7.4), (2.0, lambda t: 6.6), (2.0, lambda t: 5.3), (0.6, lambda t: 5.2)], M['chrome'], seg=64)
    bez.location = (lx, ly, 0); objs.append(bez)
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=5.25)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.01], context='VERTS')
    jewel = obj_from(bm, 'jewel', M['jewel']); jewel.scale = (1, 1, 0.75); jewel.location = (lx, ly, 0.8); objs.append(jewel)
    if 'coin' in L: objs.append(coin(L['coin_radius'], *L['coin']))
    return objs, jewel

def coin(radius, x, y):
    """The instance's coin (instances/divided-world/ui/card-back/coin.py) struck in two metals, standing on z = 0: a dark bronze rim, the board half above in bright
    gold, the glass half below in deep bronze, a pale gold seam between them and a dot in each (dark on the gold, pale on the bronze). The two metals differ in
    lightness as well as hue, so they stay apart at 16 units across."""
    R = 9.0
    rim = material('coin-rim', (0.13, 0.06, 0.025), rough=0.3, metallic=1.0)
    gold = material('gold', (1.0, 0.64, 0.14), rough=0.2, metallic=1.0)
    bronze = material('bronze', (0.44, 0.16, 0.045), rough=0.4, metallic=1.0)
    pale = material('pale-gold', (1.0, 0.90, 0.58), rough=0.15, metallic=1.0)
    half = lambda sgn: [(math.cos(a) * (R - 1.7), sgn * (0.75 + math.sin(a) * (R - 1.7))) for a in (math.pi * j / 32 for j in range(33))]
    parts = [loft('coin', [(0, lambda t: R), (0.9, lambda t: R), (1.25, lambda t: R - 0.4), (1.25, lambda t: R - 1.1), (0.6, lambda t: R - 1.3)], rim, seg=96)]
    parts.append(slab('board', half(1), 0.5, 1.15, gold, bevel=0.2)); parts.append(slab('glass', half(-1), 0.5, 0.95, bronze, bevel=0.2))
    parts.append(slab('seam', rrect(2 * R - 3.0, 0.9, 0.3, 4), 0.5, 1.3, pale, bevel=0.12))
    for dy, mat in ((R * 0.45, rim), (-R * 0.45, pale)):
        d = loft('dot', [(0, lambda t: 1.75), (0.35, lambda t: 1.6), (0.6, lambda t: 1.0), (0.66, lambda t: 0.01)], mat, seg=40); d.location = (0, dy, 1.0 if dy > 0 else 0.8); parts.append(d)
    g = group('badge', parts); g.location = (x, y, 0); g.scale = (radius / R, radius / R, 1)
    return g

def catcher(size):
    c = slab('catcher', [(-size, -size), (size, -size), (size, size), (-size, size)], -1.7, -1.6, bpy.data.materials.new('none'))
    c.is_shadow_catcher = True; return c

def lamp_on(jewel, M, on):
    jewel.data.materials[0] = M['jewel-on' if on else 'jewel']
    glow = bpy.data.objects.get('glow')
    if on and glow is None:
        glow = bpy.data.objects.new('glow', bpy.data.lights.new('glow', 'POINT'))
        glow.data.color = (1.0, 0.12, 0.06); glow.data.energy = 2600; glow.data.shadow_soft_size = 3
        bpy.context.scene.collection.objects.link(glow)
    if glow: glow.location = (jewel.location.x, jewel.location.y, 7.5); glow.hide_render = not on

def materials():
    return {
        'plate': brushed('plate', (0.80, 0.62, 0.36)),
        'bakelite': material('bakelite', (0.055, 0.026, 0.014), rough=0.28, coat=0.5),
        'brass': material('brass', (0.86, 0.62, 0.26), rough=0.26, metallic=1.0, aniso=0.85, radial=True),
        'cream': material('cream', (0.86, 0.80, 0.62), rough=0.6),
        'ink': material('ink', (0.012, 0.010, 0.008), rough=0.65),
        'steel': material('steel', (0.62, 0.60, 0.56), rough=0.3, metallic=1.0),
        'chrome': material('chrome', (0.85, 0.85, 0.85), rough=0.12, metallic=1.0),
        'jewel': material('jewel', (0.22, 0.012, 0.012), rough=0.08, coat=1.0),
        'jewel-on': material('jewel-on', (1.0, 0.05, 0.02), rough=0.1, coat=1.0, emit=2.2),
    }

# ---------------------------------------------------------------- the renders
for kind in ('v', 'h'):
    if f'plate-{kind}' not in ONLY: continue
    sc = reset(); M = materials()
    font = bpy.data.fonts.load(FONT) if FONT else None
    L = LAYOUT[kind]
    objs, jewel = plate(kind, M, font)
    catcher(400)
    camera(sc, 0, 0, *L['frame'])
    render(sc, f'plate-{kind}.png')
    lamp_on(jewel, M, True)
    camera(sc, *L['lamp'], LAMP_BOX, LAMP_BOX)
    render(sc, f'lamp-{kind}.png')

if 'knob' in ONLY:
    sc = reset(); M = materials()
    # the knob stands on a plate as it does on the page, so the plate is in its reflections and takes its shadow; the plate itself is not in the picture
    floor = slab('floor', rrect(300, 300, 5), -1.6, 0, M['plate']); floor.is_shadow_catcher = True
    body, pointer = knob(M)
    camera(sc, 0, 0, KNOB_BOX, KNOB_BOX)
    for o in pointer.children: o.hide_render = True
    for k in range(FRAMES):
        body.rotation_euler = (0, 0, -math.radians(k * 360 / FLUTES / FRAMES))
        render(sc, f'knob-{k:02d}.png')
    body.rotation_euler = (0, 0, 0)
    for o in pointer.children: o.hide_render = False
    for o in body.children: o.is_holdout = True
    floor.hide_render = True
    render(sc, 'pointer.png')

if 'wood' in ONLY:
    sc = reset(); sc.render.film_transparent = False
    W, P = 128, 256
    slab('wood', [(-W, -P), (W, -P), (W, P), (-W, P)], -1, 0, veneer(P))
    camera(sc, 0, 0, W, P)
    render(sc, 'wood.png')

def frame(name, loops, mat):
    """A ring-shaped solid from outlines of one vertex count, each (points, z), bridged in order."""
    bm = bmesh.new(); rings = [[bm.verts.new((x, y, z)) for x, y in pts] for pts, z in loops]
    n = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from(bm, name, mat, smooth=True, split=30)

if 'bezel' in ONLY:
    sc = reset(); M = materials()
    S, B, RI = BEZEL['box'], BEZEL['border'], BEZEL['radius']
    at = lambda d, sq=False: rrect(S - 2 * d, S - 2 * d, 0.01 if sq else RI + B - d, 12)
    mask = material('mask', (0.018, 0.017, 0.016), rough=0.33, coat=0.25)
    frame('bezel', [(at(0, True), -1), (at(0, True), 5), (at(2.0), 5), (at(2.0), 5), (at(4.4), 5), (at(5.2), 4.5), (at(13.0), 1.3), (at(14.0), 0.9), (at(14.0), -1)], mask)
    frame('bead', [(at(2.1), 5), (at(2.3), 5.55), (at(3.1), 5.7), (at(3.9), 5.55), (at(4.1), 5)], M['brass'])   # a gold bead round the mask, the plate's metal
    glass = slab('glass', [(-S, -S), (S, -S), (S, S), (-S, S)], -1.1, -1, bpy.data.materials.new('none')); glass.is_shadow_catcher = True
    camera(sc, 0, 0, S, S)
    render(sc, 'bezel.png')

if 'grille' in ONLY:
    sc = reset(); M = materials()
    G = GRILLE; pw, ph = G['plate']; fh = G['frame'][1]
    pl = slab('plate', rrect(pw, ph, 5), -1.6, 0, M['plate'])
    top = fh / 2 - G['cap']                                             # the top of the first row of slots
    cut = bmesh.new()
    for k in range(G['rows']):
        y = top - G['row'] * (k + 0.5)
        face = cut.faces.new([cut.verts.new((x, y + dy, 1)) for x, dy in rrect(66, 3.2, 1.55, 6)])
        ext = bmesh.ops.extrude_face_region(cut, geom=[face]); bmesh.ops.translate(cut, vec=(0, 0, -4), verts=[v for v in ext['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(cut, faces=cut.faces)
    cutter = obj_from(cut, 'cutter', M['ink']); cutter.hide_render = True; cutter.display_type = 'WIRE'
    bo = pl.modifiers.new('slots', 'BOOLEAN'); bo.operation = 'DIFFERENCE'; bo.object = cutter
    bv = pl.modifiers.new('bevel', 'BEVEL'); bv.width = 0.4; bv.segments = 3; bv.limit_method = 'ANGLE'; bv.angle_limit = math.radians(40)
    slab('cloth', rrect(pw - 6, ph - 6, 3), -1.5, -1.3, material('cloth', (0.02, 0.014, 0.01), rough=0.95))
    for i, (sx, sy) in enumerate([(-45, ph / 2 - 7), (45, ph / 2 - 7)]):
        sr = loft('screw', [(0, lambda t: 3.3), (0.7, lambda t: 3.3), (1.05, lambda t: 2.6), (1.15, lambda t: 0.01)], M['steel'], seg=48); sr.location = (sx, sy, 0)
        for turn in (0, 90): bar('slot', sx, sy, 1.1, 0.75, 4.2, 61 + 47 * i + turn, M['ink'], thick=0.06)
    coin(G['coin'], 0, fh / 2 - (4 + G['cap']) / 2)       # centered on the cap's face: the plate's top is 4 units in from the frame's
    catcher(400)
    camera(sc, 0, 0, *G['frame'])
    render(sc, 'grille.png')

if 'glass' in ONLY:
    # a slightly domed black glossy sheet the screen's shape, under the same room: the broad soft box shows in it up and to the left, the thin one faintly down and to the right.
    # The sun is put out (its mirror image would be one white point, and the shine is the room's windows); pack.py takes the luminance as alpha and scales its peak to 0.2.
    sc = reset(); sc.render.film_transparent = False
    for o in bpy.data.objects:
        if o.type == 'LIGHT': o.hide_render = True
    for nd in sc.world.node_tree.nodes:                                       # no ambient floor: a uniform glow would haze the whole screen, and the shine is the windows alone
        if nd.type == 'MATH' and nd.operation == 'ADD' and abs(nd.inputs[1].default_value - 0.09) < 1e-6: nd.inputs[1].default_value = 0.0
    for nd in sc.world.node_tree.nodes:                                       # the windows, narrower than the metal's: the glass is flat enough to show the whole room otherwise
        if nd.type == 'MAP_RANGE' and abs(nd.inputs['From Min'].default_value - 0.55) < 1e-6: nd.inputs['From Min'].default_value, nd.inputs['From Max'].default_value = 0.80, 0.97
        if nd.type == 'MAP_RANGE' and abs(nd.inputs['From Min'].default_value - 0.8) < 1e-6 and abs(nd.inputs['From Max'].default_value - 0.95) < 1e-6: nd.inputs['From Min'].default_value, nd.inputs['From Max'].default_value = 0.80, 0.95
        if nd.type == 'MATH' and nd.operation == 'MULTIPLY' and abs(nd.inputs[1].default_value - 0.7) < 1e-6: nd.inputs[1].default_value = 0.3   # the thin window is the fainter
    sc.view_settings.exposure = 3.0                                           # stops: the render only needs to hold its shape in 8 bits, pack.py divides this out
    GW, GH = GLASS['box']; H = GLASS['dome']
    bm = bmesh.new()
    res, m = 2, 1.15                                                          # the sheet is a seventh wider than the view, so the dome's rim is never in the picture
    vs = [[bm.verts.new((-GW * m + 2 * GW * m * i / (GW * res), -GH * m + 2 * GH * m * j / (GH * res), 0)) for i in range(GW * res + 1)] for j in range(GH * res + 1)]
    for j in range(GH * res):
        for i in range(GW * res): bm.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]))
    for row in vs:
        for v in row:
            v.co.z = H * (1 - (v.co.x / (GW * m / 2)) ** 2) * (1 - (v.co.y / (GH * m / 2)) ** 2) if abs(v.co.x) <= GW * m / 2 and abs(v.co.y) <= GH * m / 2 else 0.0
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    sheet = obj_from(bm, 'glass', material('black-glass', (0.004, 0.004, 0.004), rough=0.04, coat=0.0), smooth=True)
    camera(sc, 0, 0, GW, GH)
    render(sc, 'glass.png')

def num(v): return int(v) if float(v).is_integer() else v
import json
manifest = {
    'px': num(PX),
    'knob': {'flutes': FLUTES, 'frames': FRAMES, 'box': KNOB_BOX},
    'lamp': {'box': LAMP_BOX},
    'plates': {k: {'frame': list(L['frame']), 'knobs': [list(p) for p in L['knobs']], 'lamp': list(L['lamp'])} for k, L in LAYOUT.items()},
    'grille': {'frame': list(GRILLE['frame']), 'cap': GRILLE['cap'], 'row': GRILLE['row'], 'foot': GRILLE['foot']},
    'bezel': dict(BEZEL),
    'glass': {'peak': GLASS['peak']},
}
with open(os.path.join(OUT, 'manifest.json'), 'w') as f:
    json.dump(manifest, f, indent=2)
    f.write('\n')
