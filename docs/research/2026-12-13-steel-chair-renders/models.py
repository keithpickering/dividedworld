"""
Steel Chair's objects as solids: each object's rigid parts as triangle meshes, and a ball of each material lit once (a "matcap"), which the
page looks a surface's color up in by the way the surface faces. Proof 2 of this folder; bake.py's flat pictures were proof 1.

  python -I models.py -- <out-dir> [--samples 128]

Writes meshes.json (a part's triangles: positions, normals and a material index a vertex, in the object's own frame as chair.ts has it:
x right, y DOWN, z toward the reader, 1 unit a CSS px) and matcaps.webp (one 128 px ball a material, side by side).
"""
import bpy, bmesh, math, os, sys, json, importlib.util
from mathutils import Vector, Matrix
argv = sys.argv[sys.argv.index('--') + 1:]
OUTDIR = argv[0]
SAMPLES = argv[argv.index('--samples') + 1] if '--samples' in argv else '128'
here = os.path.dirname(os.path.abspath(__file__))
sys.argv = [sys.argv[0], '--', OUTDIR, '--only', 'none', '--samples', SAMPLES, '--px', '1']
spec = importlib.util.spec_from_file_location('bake', os.path.join(here, 'bake.py')); B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)
sc = B.sc
from PIL import Image

MATS = ['chrome', 'enamel', 'rubber', 'galv', 'hollow', 'red', 'label', 'ink', 'ink-red', 'brass', 'yellow', 'alu', 'plastic', 'galv-dark', 'steel-dull', 'rust', 'primer']
def mats():
    m = B.material
    return {
        'chrome': m('chrome', (0.86, 0.88, 0.92), rough=0.13, metallic=1.0),
        'enamel': m('enamel', (0.47, 0.5, 0.57), rough=0.36, metallic=0.6),
        'rubber': m('rubber', (0.03, 0.03, 0.035), rough=0.5),
        'galv': m('galv', (0.74, 0.77, 0.8), rough=0.34, metallic=1.0),
        'galv-dark': m('galv-dark', (0.5, 0.53, 0.56), rough=0.3, metallic=1.0),
        'hollow': m('hollow', (0.1, 0.11, 0.12), rough=0.6, metallic=0.7),
        'red': m('red', (0.68, 0.02, 0.015), rough=0.2, coat=1.0),
        'label': m('label', (0.88, 0.88, 0.82), rough=0.6),
        'ink': m('ink', (0.04, 0.04, 0.045), rough=0.6),
        'ink-red': m('ink-red', (0.7, 0.04, 0.03), rough=0.5),
        'brass': m('brass', (0.83, 0.62, 0.26), rough=0.22, metallic=1.0),
        'yellow': m('yellow', (0.9, 0.55, 0.03), rough=0.38, coat=0.5),
        'alu': m('alu', (0.86, 0.87, 0.89), rough=0.3, metallic=1.0),
        'plastic': m('plastic', (0.04, 0.04, 0.045), rough=0.3, coat=0.4),
        'steel-dull': m('steel-dull', (0.42, 0.43, 0.45), rough=0.55, metallic=1.0),
        'rust': m('rust', (0.32, 0.15, 0.07), rough=0.8),
        'primer': m('primer', (0.78, 0.74, 0.62), rough=0.7),
    }
M = mats()
# what shows where a finish is worn through, and how readily it wears (0 never)
UNDER = {'chrome': ('steel-dull', 0.5), 'enamel': ('alu', 1.0), 'rubber': ('rubber', 0), 'galv': ('rust', 0.55), 'galv-dark': ('rust', 0.7), 'hollow': ('rust', 0.5), 'red': ('steel-dull', 1.0), 'label': ('red', 0.8), 'ink': ('label', 0.8), 'ink-red': ('label', 0.8), 'brass': ('steel-dull', 0.4), 'yellow': ('primer', 1.0), 'alu': ('steel-dull', 0.6), 'plastic': ('plastic', 0), 'steel-dull': ('steel-dull', 0), 'rust': ('rust', 0), 'primer': ('primer', 0)}

# ---------------------------------------------------------------- the light the balls are lit by: the page's, from the upper left and in front
def room():
    w = sc.world; n, l = w.node_tree.nodes, w.node_tree.links
    for x in list(n):
        if x.type not in ('OUTPUT_WORLD', 'BACKGROUND'): n.remove(x)
    tc = n.new('ShaderNodeTexCoord')
    def box(direction, lo, hi, gain):
        d = n.new('ShaderNodeVectorMath'); d.operation = 'DOT_PRODUCT'; d.inputs[1].default_value = Vector(direction).normalized()
        l.new(tc.outputs['Generated'], d.inputs[0])
        m = n.new('ShaderNodeMapRange'); m.interpolation_type = 'SMOOTHSTEP'; m.inputs['From Min'].default_value = lo; m.inputs['From Max'].default_value = hi; m.inputs['To Max'].default_value = gain
        l.new(d.outputs['Value'], m.inputs['Value']); return m.outputs['Result']
    parts = [box((-0.5, 0.75, 0.55), 0.5, 0.92, 2.6), box((0.9, -0.2, 0.3), 0.82, 0.96, 0.9), box((0, -1, 0.15), -0.2, 0.9, 0.5), box((0, 1, 0), -1, 1, 0.5)]
    acc = parts[0]
    for p in parts[1:]:
        a = n.new('ShaderNodeMath'); a.operation = 'ADD'; l.new(acc, a.inputs[0]); l.new(p, a.inputs[1]); acc = a.outputs[0]
    base = n.new('ShaderNodeMath'); base.operation = 'ADD'; base.inputs[1].default_value = 0.1; l.new(acc, base.inputs[0])
    bg = n['Background']; bg.inputs['Color'].default_value = (0.93, 0.96, 1.0, 1); l.new(base.outputs[0], bg.inputs['Strength'])
    sun = bpy.data.objects['sun']; sun.data.energy = 2.4; sun.data.angle = math.radians(10)
    sun.rotation_euler = (-Vector((-0.45, 0.62, 0.64))).to_track_quat('-Z', 'Y').to_euler()

def balls():
    room()
    cam = sc.camera; cam.location = (0, 0, 300); cam.rotation_euler = (0, 0, 0)
    strip = Image.new('RGBA', (128 * len(MATS), 128))
    for i, name in enumerate(MATS):
        B.clear()
        bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=1.0)
        o = bpy.context.object; o.data.materials.append(M[name])
        for p in o.data.polygons: p.use_smooth = True
        cam.data.ortho_scale = 2.0; sc.render.resolution_x = sc.render.resolution_y = 128
        sc.render.filepath = os.path.join(B.TMP, 'ball.png'); bpy.ops.render.render(write_still=True)
        im = Image.open(sc.render.filepath).convert('RGBA')
        # the ball's rim is half clear: spread its color outward so a lookup at the rim finds color
        px = im.load()
        for y in range(128):
            for x in range(128):
                dx, dy = x - 63.5, y - 63.5; r = math.hypot(dx, dy)
                if r > 61:
                    sx, sy = 63.5 + dx * 61 / r, 63.5 + dy * 61 / r; c = px[int(sx), int(sy)]; px[x, y] = (c[0], c[1], c[2], 255)
        strip.paste(im, (128 * i, 0))
    strip.convert('RGB').save(os.path.join(OUTDIR, 'matcaps.webp'), quality=92)
    B.clear()

# ---------------------------------------------------------------- shapes, built y up; `take` turns a part to the page's frame
def lathe(name, profile, mat, seg=40, wave=None, cap=True):
    """A solid of revolution about y: `profile` is (radius, y) from one end to the other; `wave(theta, y)` adds to the radius."""
    bm = bmesh.new(); loops = []
    for rad, y in profile:
        loops.append([bm.verts.new(((rad + (wave(math.tau * i / seg, y) if wave else 0)) * math.cos(math.tau * i / seg), y, (rad + (wave(math.tau * i / seg, y) if wave else 0)) * math.sin(math.tau * i / seg))) for i in range(seg)])
    for a, b in zip(loops, loops[1:]):
        for i in range(seg): bm.faces.new((a[i], b[i], b[(i + 1) % seg], a[(i + 1) % seg]))
    if cap: bm.faces.new(loops[-1]); bm.faces.new(list(reversed(loops[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = B.link(me, name, mat, smooth=True)
    mod = o.modifiers.new('split', 'EDGE_SPLIT'); mod.split_angle = math.radians(50)
    return o

def tube(points, r, mat, res=2):
    o = B.pipe('tube', points, r, mat); o.data.bevel_resolution = res; return o
def plate(w, h, r, t, mat, at=(0, 0, 0), bevel=0.4):
    o = B.slab('plate', B.rrect(w, h, r, seg=5), -t / 2, t / 2, mat, bevel=bevel); o.modifiers['bevel'].segments = 2; o.location = at; return o
def brick(x, y, z, w, h, d, mat, bevel=0.3):
    o = B.box('brick', 0, 0, w, h, -d / 2, d / 2, mat, bevel=bevel)
    if bevel: o.modifiers['bevel'].segments = 2
    o.location = (x, y, z); return o
def arc3(center, radius, a0, a1, plane='xy', n=10):
    pts = []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n); u, v = radius * math.cos(a), radius * math.sin(a)
        pts.append((center[0] + u, center[1] + v, center[2]) if plane == 'xy' else (center[0] + u, center[1], center[2] + v) if plane == 'xz' else (center[0], center[1] + u, center[2] + v))
    return pts

PARTS = {}
def take(name):
    """Every object in the scene becomes the part `name`: triangles in the page's frame (y down), a material index a vertex."""
    dg = bpy.context.evaluated_depsgraph_get(); pos, nor, mat, edge = [], [], [], []
    for o in bpy.data.objects:
        if o.type not in ('MESH', 'CURVE'): continue
        ev = o.evaluated_get(dg); me = ev.to_mesh(); mw = o.matrix_world; nm = mw.to_3x3().inverted().transposed()
        me.calc_loop_triangles(); k = MATS.index(o.material_slots[0].material.name.split('.')[0])
        cn = me.corner_normals
        # how much of an outside corner a vertex is: paint wears off corners first
        bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); sharp = []
        for v in bm.verts:
            a = 0.0
            for e in v.link_edges:
                if len(e.link_faces) == 2 and e.is_convex: a += e.calc_face_angle(0.0)
            sharp.append(min(1.0, a / math.radians(120)))
        bm.free()
        for t in me.loop_triangles:
            for li in reversed(t.loops):
                v = mw @ me.vertices[me.loops[li].vertex_index].co; n = (nm @ Vector(cn[li].vector)).normalized()
                pos += [round(v.x, 2), round(-v.y, 2), round(v.z, 2)]; nor += [round(n.x, 3), round(-n.y, 3), round(n.z, 3)]; mat.append(k); edge.append(round(sharp[me.loops[li].vertex_index], 2))
        ev.to_mesh_clear()
    PARTS[name] = {'pos': pos, 'nor': nor, 'mat': mat}
    print(name, len(mat) // 3, 'triangles', flush=True)
    B.clear()

# ---------------------------------------------------------------- the chair (chair.ts piecesOf: back, seat and rear, each in its piece's own frame)
tube(B.arch(43, 88.5, 7, seg=6), 1.5, M['chrome']).location = (0, -0.75, 0)
for x in (-21.5, 21.5): tube([(x, -45), (x, -40.5)], 1.8, M['rubber'])
plate(41, 26, 5, 1.3, M['enamel'], at=(0, 32, 1))
plate(27, 8, 3.5, 0.5, M['enamel'], at=(0, 32, 1.75), bevel=0.25)
take('chair-back')
plate(42, 38, 5, 1.4, M['enamel'])
for y in (-6.5, 6.5): plate(26, 2.4, 1.2, 0.6, M['enamel'], at=(0, y, 0.85), bevel=0.25)
take('chair-seat')
tube(B.arch(39, 56.5, 7, seg=6), 1.5, M['chrome']).location = (0, -0.75, 0)
for x in (-19.5, 19.5): tube([(x, -29), (x, -24.5)], 1.8, M['rubber'])
tube([(-19.5, -6), (19.5, -6)], 1.2, M['chrome'])
take('chair-rear')

# ---------------------------------------------------------------- the trash can (canPiecesOf): the barrel, 48.8 across and 84 tall, and the lid on it
DENTS = [(1.2, 14, 3.4, 0.5, 13), (3.9, -18, 2.6, 0.4, 10), (5.3, 22, 1.8, 0.3, 8)]   # around, along, depth, how wide around (radians), how tall
def flutes(th, y):
    r = 0.55 * math.cos(20 * th) if abs(y) < 36 else 0.0
    for a, y0, deep, wide, tall in DENTS:
        d = math.atan2(math.sin(th - a), math.cos(th - a))
        r -= deep * math.exp(-(d / wide) ** 2 - ((y - y0) / tall) ** 2)
    return r
prof = [(23.6, -42), (24.4, -41), (24.4, -37)] + [(24.0, y) for y in range(-36, 37, 3)] + [(24.4, 37), (24.4, 40.5), (25.2, 41.2), (25.2, 42), (23.6, 42)]
lathe('barrel', prof, M['galv'], seg=80, wave=flutes, cap=False)
lathe('inside', [(23.6, 42), (23.2, 38)] + [(23.2, y) for y in range(36, -37, -3)] + [(23.2, -40), (0, -40)], M['hollow'], seg=80, wave=flutes, cap=False)
lathe('foot', [(23.6, -42), (22, -41), (0, -41)], M['galv-dark'], seg=40, cap=False)
for y in (-32, 0, 32): lathe('band', [(24.4, y - 2), (25.3, y - 1.2), (25.3, y + 1.2), (24.4, y + 2)], M['galv-dark'], seg=48, cap=False)
for sx in (-1, 1):
    tube([(sx * 24.6, 9, 0), (sx * 28.5, 11, 0), (sx * 28.5, 23, 0), (sx * 24.6, 25, 0)], 1.2, M['galv-dark'])
take('can-body')
lathe('lid', [(27.3, 41.5), (27.3, 43), (26, 44), (24.5, 43.6), (21, 44.6), (19.5, 45.6), (18, 45.2), (13, 46.4), (11.5, 47.2), (10, 46.8), (0, 47.6)], M['galv'], seg=56)
tube([(-9, 47, 0), (-9, 52, 0)] + arc3((-7, 52, 0), 2, 180, 90, n=3)[1:] + arc3((7, 52, 0), 2, 90, 0, n=3) + [(9, 47, 0)], 1.5, M['plastic'])
take('can-lid')

# ---------------------------------------------------------------- the fire extinguisher (extinguisherPiecesOf): 27 across and 90 tall, its spout at (18, -39.6) on the page
lathe('tank', [(11.5, -45), (13.1, -44), (13.1, 20), (12.6, 23.5), (10.8, 26.6), (8, 28.6), (5.6, 29.4)], M['red'], seg=48)
lathe('skirt', [(13.3, -45), (13.3, -42.5)], M['plastic'], seg=48, cap=False)
label = lathe('label', [(13.25, -25.2), (13.25, -3.6)], M['label'], seg=48, cap=False)
lathe('stripe', [(13.3, -8.4), (13.3, -4.2)], M['ink-red'], seg=48, cap=False)
lathe('rule', [(13.3, -24.6), (13.3, -22.8)], M['ink'], seg=48, cap=False)
for a in (60, 90, 120):
    th = math.radians(a); brick(13.3 * math.cos(th), -14.5, 13.3 * math.sin(th), 5, 5.4, 0.3, M['ink-red'] if a == 90 else M['ink'], bevel=0).rotation_euler = (0, math.radians(90 - a), 0)
lathe('neck', [(5.6, 29.4), (5.6, 33), (4.4, 33.6), (4.4, 39), (5.2, 39.6), (5.2, 43), (3, 44)], M['brass'], seg=24)
brick(-1.8, 45.2, 0, 27, 2.2, 6.3, M['plastic'], bevel=0.6).rotation_euler = (0, 0, math.radians(-7))
brick(-4, 41.5, 0, 16, 2, 5, M['plastic'], bevel=0.6)
lathe('gauge', [(4.5, 0), (4.5, 1.6), (3.6, 2), (3.4, 1.4), (0, 1.4)], M['brass'], seg=24).matrix_world = Matrix.Translation((0, 36, 5)) @ Matrix.Rotation(math.radians(90), 4, 'X')
lathe('face', [(3.4, 1.45), (0, 1.5)], M['label'], seg=24, cap=False).matrix_world = Matrix.Translation((0, 36, 5)) @ Matrix.Rotation(math.radians(90), 4, 'X')
tube([(4.5, 39.6, 0), (12, 40.6, 0), (16.5, 39.9, 0)], 2.0, M['rubber'], res=3)
tube([(16.5, 39.9, 0), (20.5, 39.2, 0)], 2.6, M['brass'], res=3)
take('ext-body')

# ---------------------------------------------------------------- the step ladder (ladderPiecesOf): front, four treads, rear and spreader, each in its piece's frame
for sx in (-1, 1):
    brick(sx * 12, -2, 0, 6, 92, 3, M['yellow'], bevel=0.5)
    brick(sx * 12, -46, 0, 6.6, 4.4, 3.6, M['rubber'], bevel=0.6)
    for y in range(-36, 40, 21): lathe('rivet', [(0.9, 0), (0.7, 0.5), (0, 0.6)], M['alu'], seg=10).matrix_world = Matrix.Translation((sx * 12, y, 1.5)) @ Matrix.Rotation(math.radians(90), 4, 'X')
brick(0, 44.5, 0.5, 30, 7, 5, M['plastic'], bevel=1.0)
take('ladder-front')
plate(22, 13, 0.8, 1.4, M['alu'])
for k in range(5): brick(0, -4.8 + k * 2.4, 0.9, 21, 1.0, 0.5, M['alu'], bevel=0.2)
take('ladder-tread')
for sx in (-1, 1):
    brick(sx * 10.5, 0, 0, 5, 92, 2.6, M['yellow'], bevel=0.5)
    brick(sx * 10.5, -44, 0, 5.6, 4.4, 3.2, M['rubber'], bevel=0.6)
for y in (-20, 12): brick(0, y, 0, 21, 3, 1.2, M['alu'], bevel=0.3)
take('ladder-rear')
plate(20, 3.2, 1.2, 1.0, M['alu'], at=(0, 5, 0)); plate(20, 3.2, 1.2, 1.0, M['alu'], at=(0, -5, 0))
take('ladder-spreader')

balls()
json.dump({'materials': MATS, 'under': [[MATS.index(UNDER[m][0]), UNDER[m][1]] for m in MATS], 'parts': PARTS}, open(os.path.join(OUTDIR, 'meshes.json'), 'w'), separators=(',', ':'))
print('bytes', os.path.getsize(os.path.join(OUTDIR, 'meshes.json')))
