"""
Steel Chair's objects as solids: each object's rigid parts as triangle meshes, and a ball of each material lit once (a "matcap"), which the
page looks a surface's color up in by the way the surface faces. Proof 2 of this folder, grown into the build's script (the README's "The build").

  python -I models.py -- <art-dir> --wear <wear.json> [--samples 128]

`wear.py` runs first: it paints the wear pictures and writes wear.json, which says, for each part, how its picture is laid on it (`wrap`, `box`)
and where it is in the object's wear file (`map`). This script writes, into <art-dir>:

  meshes.bin   the vertices (12 bytes each: int16 x, y, z in 1/256 px; int8 normal; uint8 material; uint8 shade; one 0 byte) then the
               uint16 indices, little-endian; and meshes.json, the index of it. The format is Task 1's (mesh.ts `readMeshes`).
  matcaps.webp one 128 px ball a material, side by side in the index's order.

Each part is in the frame `rigOf` (mesh.ts) hangs it in: its piece's own frame as chair.ts has it, or the object's: x right, y DOWN, z toward
the reader, 1 unit a CSS px. Each vertex's shade is its ambient occlusion, baked (255 fully open), and a vertex shared by triangles is written
once. The script stops, naming the part, when a part has no entry in wear.json, a vertex is out of int16's reach or the triangles pass 16,000.
"""
import bpy, bmesh, math, os, sys, json, struct, importlib.util
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
argv = sys.argv[sys.argv.index('--') + 1:]
OUTDIR = argv[0]
WEAR = json.load(open(argv[argv.index('--wear') + 1]))
SAMPLES = argv[argv.index('--samples') + 1] if '--samples' in argv else '128'
here = os.path.dirname(os.path.abspath(__file__))
import tempfile, shutil
# bake.py reads its own settings from sys.argv at import, so it is driven by rewriting argv (no bake of its own: --only none, a scratch out dir)
BAKE_TMP = tempfile.mkdtemp()
sys.argv = [sys.argv[0], '--', BAKE_TMP, '--only', 'none', '--samples', SAMPLES, '--px', '1']
spec = importlib.util.spec_from_file_location('bake', os.path.join(here, 'bake.py')); B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)
sc = B.sc
from PIL import Image

MATS = ['chrome', 'enamel', 'rubber', 'galv', 'galv-dark', 'hollow', 'red', 'label', 'brass', 'yellow', 'alu', 'plastic', 'steel-dull', 'primer']
def mats():
    m = B.material
    return {
        'chrome': m('chrome', (0.86, 0.88, 0.92), rough=0.13, metallic=1.0),
        # less mirror than the first pass (0.36 rough, 0.6 metallic, a lighter base): in this bright room that one went white where it faced the light,
        # and hid the marks; this one reads (154, 162, 178) head on and (202, 212, 232) at the light, a gray enamel

        'enamel': m('enamel', (0.22, 0.24, 0.29), rough=0.5, metallic=0.3),
        'rubber': m('rubber', (0.03, 0.03, 0.035), rough=0.5),
        'galv': m('galv', (0.74, 0.77, 0.8), rough=0.34, metallic=1.0),
        'galv-dark': m('galv-dark', (0.5, 0.53, 0.56), rough=0.3, metallic=1.0),
        'hollow': m('hollow', (0.1, 0.11, 0.12), rough=0.6, metallic=0.7),
        'red': m('red', (0.68, 0.02, 0.015), rough=0.2, coat=1.0),
        'label': m('label', (0.88, 0.88, 0.82), rough=0.6),
        'brass': m('brass', (0.83, 0.62, 0.26), rough=0.22, metallic=1.0),
        'yellow': m('yellow', (0.9, 0.55, 0.03), rough=0.38, coat=0.5),
        'alu': m('alu', (0.86, 0.87, 0.89), rough=0.3, metallic=1.0),
        'plastic': m('plastic', (0.04, 0.04, 0.045), rough=0.3, coat=0.4),
        'steel-dull': m('steel-dull', (0.42, 0.43, 0.45), rough=0.55, metallic=1.0),
        'primer': m('primer', (0.78, 0.74, 0.62), rough=0.7),
    }
M = mats()
# what shows where a finish is worn through, and how readily it wears (0 never). Bare aluminum under the chair's enamel, dull steel under chrome,
# galvanizing, red paint, brass and aluminum, red paint under the label, primer under the ladder's yellow; nothing under rubber and plastic.
UNDER = {'chrome': ('steel-dull', 0.5), 'enamel': ('alu', 1.0), 'rubber': ('rubber', 0), 'galv': ('steel-dull', 0.55), 'galv-dark': ('steel-dull', 0.7), 'hollow': ('hollow', 0), 'red': ('steel-dull', 1.0), 'label': ('red', 0.8), 'brass': ('steel-dull', 0.4), 'yellow': ('primer', 1.0), 'alu': ('steel-dull', 0.6), 'plastic': ('plastic', 0), 'steel-dull': ('steel-dull', 0), 'primer': ('primer', 0)}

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
def brick(x, y, z, w, h, d, mat, bevel=0.3, segs=2):
    o = B.box('brick', 0, 0, w, h, -d / 2, d / 2, mat, bevel=bevel)
    if bevel: o.modifiers['bevel'].segments = segs
    o.location = (x, y, z); return o
def arc3(center, radius, a0, a1, plane='xy', n=10):
    pts = []
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n); u, v = radius * math.cos(a), radius * math.sin(a)
        pts.append((center[0] + u, center[1] + v, center[2]) if plane == 'xy' else (center[0] + u, center[1], center[2] + v) if plane == 'xz' else (center[0], center[1] + u, center[2] + v))
    return pts

# ---------------------------------------------------------------- taking a part: its triangles, welded, with the ambient occlusion of each vertex
PARTS = {}
AO_RAYS = 48          # cosine-weighted directions about the normal, the same for every vertex
AO_REACH = 14.0       # px: a thing farther off than this does not shade a point
def sky(i):
    """The i-th of AO_RAYS directions over a point, cosine-weighted (more of them near the normal), turned by the golden angle each step."""
    z = math.sqrt((i + 0.5) / AO_RAYS); r = math.sqrt(1 - z * z); a = i * 2.399963
    return (r * math.cos(a), r * math.sin(a), z)
DIRS = [sky(i) for i in range(AO_RAYS)]
def q16(v): return max(-32768, min(32767, round(v * 256)))
def q8(v): return max(-127, min(127, round(v * 127)))

def openness(bvh, p, n):
    """How open the point `p` (normal `n`) is, 0 to 1: the share of the sky over it, from AO_RAYS rays, a nearer hit shading more than a far one."""
    n = Vector(n).normalized()
    t = (Vector((0, 1, 0)) if abs(n.x) > 0.9 else Vector((1, 0, 0))).cross(n).normalized(); b = n.cross(t)
    o = Vector(p) + n * 0.06; shut = 0.0
    for x, y, z in DIRS:
        hit = bvh.ray_cast(o, t * x + b * y + n * z, AO_REACH)
        if hit[0] is not None: shut += 1.0 - hit[3] / AO_REACH
    return 1.0 - shut / AO_RAYS

def take(name):
    """Every object in the scene becomes the part `name`: welded vertices in the page's frame (y down), each with its occlusion, and its triangles."""
    dg = bpy.context.evaluated_depsgraph_get(); corners = []   # per triangle corner: position, normal (page frame), material
    for o in bpy.data.objects:
        if o.type not in ('MESH', 'CURVE'): continue
        ev = o.evaluated_get(dg); me = ev.to_mesh(); mw = o.matrix_world; nm = mw.to_3x3().inverted().transposed()
        me.calc_loop_triangles(); k = MATS.index(o.material_slots[0].material.name.split('.')[0]); cn = me.corner_normals
        for t in me.loop_triangles:
            for li in reversed(t.loops):     # the page's y is flipped, so a triangle's winding is turned
                v = mw @ me.vertices[me.loops[li].vertex_index].co; n = (nm @ Vector(cn[li].vector)).normalized()
                corners.append(((v.x, -v.y, v.z), (n.x, -n.y, n.z), k))
        ev.to_mesh_clear()
    bvh = BVHTree.FromPolygons([c[0] for c in corners], [(3 * i, 3 * i + 1, 3 * i + 2) for i in range(len(corners) // 3)])
    lit = {}; welded = {}; vertices = []; indices = []
    for i in range(0, len(corners), 3):
        tri = []
        for p, n, k in corners[i:i + 3]:
            key = (q16(p[0]), q16(p[1]), q16(p[2]), q8(n[0]), q8(n[1]), q8(n[2]), k)
            if key not in lit: lit[key] = max(0.0, min(1.0, openness(bvh, [c / 256 for c in key[:3]], [c / 127 for c in key[3:6]])))
            # the shade: 255 where the point is fully open, down to a quarter where the sky is shut out
            at = key + (round(255 * (0.25 + 0.75 * lit[key])),)
            if at not in welded: welded[at] = len(vertices); vertices.append(at)
            tri.append(welded[at])
        if len({vertices[v][:3] for v in tri}) == 3: indices += tri      # a triangle the quantizing flattened is dropped
    PARTS[name] = {'vertices': vertices, 'indices': indices}
    print(name, len(indices) // 3, 'triangles', len(vertices), 'vertices', flush=True)
    B.clear()

# ---------------------------------------------------------------- the chair (chair.ts piecesOf: back, seat and rear, each in its piece's own frame)
# Every vertex stays inside the folded chair's 46 by 90 by 8 box (mesh.fits.acceptance.test.ts): the rubber feet stand in line with the tube they end.
tube(B.arch(43, 88.5, 7, seg=6), 1.5, M['chrome']).location = (0, -0.75, 0)
for x in (-21.3, 21.3): tube([(x, -45), (x, -40.5)], 1.7, M['rubber'])
plate(41, 26, 5, 1.3, M['enamel'], at=(0, 32, 1))
plate(27, 8, 3.5, 0.5, M['enamel'], at=(0, 32, 1.75), bevel=0.25)
take('chair-back')
plate(42, 38, 5, 1.4, M['enamel'])
for y in (-6.5, 6.5): plate(26, 2.4, 1.2, 0.6, M['enamel'], at=(0, y, 0.85), bevel=0.25)
take('chair-seat')
tube(B.arch(39, 56.5, 7, seg=6), 1.5, M['chrome']).location = (0, -0.75, 0)
for x in (-19.5, 19.5): tube([(x, -29), (x, -24.5)], 1.7, M['rubber'])
tube([(-19.5, -6), (19.5, -6)], 1.2, M['chrome'])
take('chair-rear')

# ---------------------------------------------------------------- the trash can (canPiecesOf): the barrel, 48.8 across and 84 tall, and the lid on it
DENTS = [(1.2, 14, 3.4, 0.5, 13), (3.9, -18, 2.6, 0.4, 10), (5.3, 22, 1.8, 0.3, 8)]   # around, along, depth, how wide around (radians), how tall
def dents(th, y):
    r = 0.0
    for a, y0, deep, wide, tall in DENTS:
        d = math.atan2(math.sin(th - a), math.cos(th - a))
        r -= deep * math.exp(-(d / wide) ** 2 - ((y - y0) / tall) ** 2)
    return r
def flutes(th, y):
    return (0.55 * math.cos(18 * th) if abs(y) < 36 else 0.0) + dents(th, y)
prof = [(23.6, -42), (24.4, -41), (24.4, -37)] + [(24.0, y) for y in range(-36, 37, 4)] + [(24.4, 37), (24.4, 40.5), (25.2, 41.2), (25.2, 42), (23.6, 42)]
lathe('barrel', prof, M['galv'], seg=72, wave=flutes, cap=False)
# the inside: dark, and dented where the barrel is (its walls follow the barrel's dents so the two never cross)
lathe('inside', [(23.6, 42), (23.2, 38)] + [(23.2, y) for y in range(36, -37, -4)] + [(23.2, -40), (0, -40)], M['hollow'], seg=48, wave=dents, cap=False)
lathe('foot', [(23.6, -42), (22, -41), (0, -41)], M['galv-dark'], seg=40, cap=False)
for y in (-32, 0, 32): lathe('band', [(24.4, y - 2), (25.3, y - 1.2), (25.3, y + 1.2), (24.4, y + 2)], M['galv-dark'], seg=48, cap=False)
# the side handles stand 1.2 px proud of the wall: no farther out than the plan's fit allows (protrusionOf the can, 1.5)
for sx in (-1, 1):
    tube([(sx * 24.2, 9, 0), (sx * 25.25, 10.5, 0), (sx * 25.25, 23.5, 0), (sx * 24.2, 25, 0)], 1.2, M['galv-dark'])
take('can-body')
lathe('lid', [(27.3, 41.5), (27.3, 43), (26, 44), (24.5, 43.6), (21, 44.6), (19.5, 45.6), (18, 45.2), (13, 46.4), (11.5, 47.2), (10, 46.8), (0, 47.6)], M['galv'], seg=40)
tube([(-9, 47, 0), (-9, 52, 0)] + arc3((-7, 52, 0), 2, 180, 90, n=3)[1:] + arc3((7, 52, 0), 2, 90, 0, n=3) + [(9, 47, 0)], 1.5, M['plastic'])
take('can-lid')

# ---------------------------------------------------------------- the fire extinguisher (extinguisherPiecesOf): 27 across and 90 tall, its spout at (18, -39.6) on the page
# The label is one plain band: its printing (the red head, FIRE EXTINGUISHER, the three squares, the lines) and the gauge's face are in wear.py's picture.
lathe('tank', [(11.5, -45), (13.1, -44), (13.1, 20), (12.6, 23.5), (10.8, 26.6), (8, 28.6), (5.6, 29.4)], M['red'], seg=48)
lathe('skirt', [(13.3, -45), (13.3, -42.5)], M['plastic'], seg=48, cap=False)
lathe('label', [(13.25, -25.2), (13.25, -3.6)], M['label'], seg=48, cap=False)
lathe('neck', [(5.6, 29.4), (5.6, 33), (4.4, 33.6), (4.4, 39), (5.2, 39.6), (5.2, 43), (3, 44)], M['brass'], seg=24)
brick(-1.8, 45.2, 0, 27, 2.2, 6.3, M['plastic'], bevel=0.6).rotation_euler = (0, 0, math.radians(-7))
brick(-4, 41.5, 0, 16, 2, 5, M['plastic'], bevel=0.6)
lathe('gauge', [(4.5, 0), (4.5, 1.6), (3.6, 2), (3.4, 1.4), (0, 1.4)], M['brass'], seg=24).matrix_world = Matrix.Translation((0, 36, 5)) @ Matrix.Rotation(math.radians(90), 4, 'X')
lathe('face', [(3.4, 1.45), (0, 1.5)], M['label'], seg=24, cap=False).matrix_world = Matrix.Translation((0, 36, 5)) @ Matrix.Rotation(math.radians(90), 4, 'X')
tube([(4.5, 39.6, 0), (12, 40.6, 0), (16.5, 39.9, 0)], 2.0, M['rubber'], res=3)
tube([(16.5, 39.9, 0), (19.6, 39.35, 0)], 2.6, M['brass'], res=3)     # ends 0.9 short of the draft's: inside the body's spout reach
take('ext-body')

# ---------------------------------------------------------------- the step ladder (ladderPiecesOf): front, four treads, rear and spreader, each in its piece's frame
# The rubber shoes are as wide as the rails (6), so the front frame stays in its 30 px.
for sx in (-1, 1):
    brick(sx * 12, -2, 0, 6, 92, 3, M['yellow'], bevel=0.5)
    brick(sx * 12, -45.8, 0, 6.0, 4.4, 3.6, M['rubber'], bevel=0.6)
    for y in range(-36, 40, 21): lathe('rivet', [(0.9, 0), (0.7, 0.5), (0, 0.6)], M['alu'], seg=10).matrix_world = Matrix.Translation((sx * 12, y, 1.5)) @ Matrix.Rotation(math.radians(90), 4, 'X')
brick(0, 44.5, 0.5, 30, 7, 5, M['plastic'], bevel=1.0)
take('ladder-front')
plate(22, 13, 0.8, 1.4, M['alu'])
for k in range(5): brick(0, -4.8 + k * 2.4, 0.9, 21, 1.0, 0.5, M['alu'], bevel=0.2, segs=1)
take('ladder-tread')
for sx in (-1, 1):
    brick(sx * 10.5, 0, 0, 5, 92, 2.6, M['yellow'], bevel=0.5)
    brick(sx * 10.5, -44, 0, 5.6, 4.4, 3.2, M['rubber'], bevel=0.6)
for y in (-20, 12): brick(0, y, 0, 21, 3, 1.2, M['alu'], bevel=0.3)
take('ladder-rear')
plate(20, 3.2, 1.2, 1.0, M['alu'], at=(0, 5, 0)); plate(20, 3.2, 1.2, 1.0, M['alu'], at=(0, -5, 0))
take('ladder-spreader')

balls()

# ---------------------------------------------------------------- the files
index_parts, vert_bytes, idx_all, base = {}, bytearray(), [], 0
total = 0
for name, part in PARTS.items():
    w = WEAR['parts'].get(name)
    if w is None: sys.exit('wear.json has no entry for ' + name + '; run wear.py first')
    xs = [v[0] / 256 for v in part['vertices']]; ys = [v[1] / 256 for v in part['vertices']]; zs = [v[2] / 256 for v in part['vertices']]
    if w['map'] is not None:      # a picture is laid on the part's own box, centered on its frame's origin
        bw, bh = w['box']
        if abs(min(ys)) > bh / 2 + 3 or max(ys) > bh / 2 + 3 or (w['wrap'] == 'flat' and max(abs(min(xs)), max(xs)) > bw / 2 + 3):
            print('WARNING', name, 'reaches past its picture: x', min(xs), max(xs), 'y', min(ys), max(ys), 'box', w['box'], flush=True)
    for v in part['vertices']: vert_bytes += struct.pack('<hhhbbbBBB', v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], 0)
    index_parts[name] = {'first': len(idx_all), 'count': len(part['indices']), 'wrap': w['wrap'], 'box': w['box'], 'map': w['map']}
    idx_all += [base + i for i in part['indices']]
    base += len(part['vertices']); total += len(part['indices']) // 3
if base > 65535: sys.exit('%d vertices do not fit uint16 indices' % base)
if total > 16000: sys.exit('%d triangles, over the plan\'s 16,000' % total)
open(os.path.join(OUTDIR, 'meshes.bin'), 'wb').write(bytes(vert_bytes) + struct.pack('<%dH' % len(idx_all), *idx_all))
json.dump({'version': 1, 'vertices': base, 'indices': len(idx_all), 'materials': MATS, 'under': [[MATS.index(UNDER[m][0]), UNDER[m][1]] for m in MATS], 'parts': index_parts},
          open(os.path.join(OUTDIR, 'meshes.json'), 'w'), separators=(',', ':'))
print('triangles', total, 'vertices', base, 'bin bytes', len(vert_bytes) + 2 * len(idx_all))
shutil.rmtree(BAKE_TMP, ignore_errors=True)
shutil.rmtree(B.TMP, ignore_errors=True)  # bake.py's own scratch, where the balls are rendered
