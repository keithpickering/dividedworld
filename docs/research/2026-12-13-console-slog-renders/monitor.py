"""
Console Slog's terminal as a monitor (docs/plans/2026-12-13-console-slog-monitor-plan.md, Task 2): the case's bezel, cut in nine so its corners
keep their size and its sides stretch; the glass's shine; the drive lamp lit; and layout.json, the numbers the page shares with the art.

  python -I monitor.py -- <out-dir> --font <BarlowCondensed-SemiBold.woff2> [--samples 96] [--px 2] [--case beige|black]

Writes bezel.webp, glass.webp, drive-on.webp, badge.webp and layout.json into <out-dir> (the build's is instances/divided-world/ui/console-slog/art/).
1 unit is 1 CSS px; y is up. The bezel is 16 px at the top and the sides and 30 px at the foot, where the power button and its lamp (right corner)
sit, with the drive lamp's well beside them; the left corner is plain case. The bezel's picture is BOX wide and tall at PX times that density, and
the page cuts it at CUT from each edge. The badge is its own picture (badge.webp, BADGE's size at that density) the page lays over the foot's middle. The constants below equal instances/divided-world/ui/console-slog/monitor.ts's MONITOR, which
art.test.ts holds against layout.json. The badge's face is turned from a woff2 to a TTF in a temporary folder with fontTools, never kept.
Needs bpy (Blender as a module), pillow, fonttools and brotli.
"""
import bpy, bmesh, math, os, sys, json, tempfile
from fontTools.ttLib import TTFont
from mathutils import Vector
from PIL import Image

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def opt(name, default):
    return argv[argv.index(name) + 1] if name in argv else default
OUT = argv[0] if argv and not argv[0].startswith('--') else 'out'
FONT = opt('--font', None)
if not FONT: sys.exit('--font <BarlowCondensed-SemiBold.woff2> is needed')
SAMPLES = int(opt('--samples', '96')); PX = float(opt('--px', '2')); CASE = opt('--case', 'beige')
os.makedirs(OUT, exist_ok=True)

CAP = 20                                           # the glass's largest alpha, of 255: 0.078, under the 0.08 the page's contrast needs
BOX = (240, 180)                                   # the picture, px
EDGE = {'top': 16, 'side': 16, 'foot': 30}         # the bezel's widths
CUT = {'top': 40, 'side': 72, 'foot': 56}          # where the page cuts the picture: each corner piece holds its curve, and the foot's hold the badge and the button
INSET = {'top': 6, 'side': 10, 'foot': 8}          # the room the words keep from the bezel (the page's; carried to layout.json)
RADIUS = 9                                         # the screen's corners
DRIVE = {'right': 58, 'bottom': 13, 'size': 5}     # the drive lamp's middle from the right and bottom borders, and its width
BADGE = {'w': 56, 'h': 24, 'bottom': 13}           # the badge's picture, CSS px (the plate is 44 by 13, the rest is its shadow's room), centered on the area's width, its middle this far from the bottom border
OUTER = 3                                          # the case's outer corner radius
LIGHT = (-0.45, 0.55, 1.0)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
    w = bpy.data.worlds.new('room'); sc.world = w; w.use_nodes = True
    n, l = w.node_tree.nodes, w.node_tree.links
    tc = n.new('ShaderNodeTexCoord')
    def box(direction, lo, hi):
        k = math.sqrt(sum(c * c for c in direction))
        d = n.new('ShaderNodeVectorMath'); d.operation = 'DOT_PRODUCT'; d.inputs[1].default_value = tuple(c / k for c in direction)
        l.new(tc.outputs['Generated'], d.inputs[0])
        m = n.new('ShaderNodeMapRange'); m.interpolation_type = 'SMOOTHSTEP'; m.inputs['From Min'].default_value = lo; m.inputs['From Max'].default_value = hi
        l.new(d.outputs['Value'], m.inputs['Value'])
        return m.outputs['Result']
    a = n.new('ShaderNodeMath'); a.operation = 'MULTIPLY'; a.inputs[1].default_value = 0.8; l.new(box((-0.5, 0.75, 0.9), 0.55, 0.9), a.inputs[0])
    s2 = n.new('ShaderNodeMath'); s2.operation = 'ADD'; s2.inputs[1].default_value = 0.12; l.new(a.outputs[0], s2.inputs[0])
    bg = n['Background']; bg.inputs['Color'].default_value = (1.0, 0.97, 0.92, 1); l.new(s2.outputs[0], bg.inputs['Strength'])
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 1.25; sun.data.angle = math.radians(18)
    sun.rotation_euler = (-Vector(LIGHT)).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.clip_end = 1000; cam.location = (0, 0, 300)
    return sc

def shoot(sc, name, w, h):
    sc.camera.data.ortho_scale = max(w, h)
    sc.render.resolution_x, sc.render.resolution_y = round(w * PX), round(h * PX)
    sc.render.filepath = os.path.join(OUT, name + '.png')
    bpy.ops.render.render(write_still=True)
    im = Image.open(sc.render.filepath); os.remove(sc.render.filepath)
    return im

def material(name, rgb, rough=0.5, metallic=0.0, coat=0.0, emit=0.0, grain=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metallic
    if coat: b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = 0.05
    if emit: b.inputs['Emission Color'].default_value = (*rgb, 1); b.inputs['Emission Strength'].default_value = emit
    if grain:      # the fine pebble of a molded case
        tc = n.new('ShaderNodeTexCoord'); no = n.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 3.2; no.inputs['Detail'].default_value = 2.0
        l.new(tc.outputs['Object'], no.inputs['Vector'])
        bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = grain; bp.inputs['Distance'].default_value = 0.25
        l.new(no.outputs['Fac'], bp.inputs['Height']); l.new(bp.outputs['Normal'], b.inputs['Normal'])
    return m

def obj_from(bm, name, mat, smooth=False, split=None):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.materials.append(mat)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    if split is not None:
        mod = o.modifiers.new('split', 'EDGE_SPLIT'); mod.split_angle = math.radians(split)
    return o

def rrect(w, h, r, cx=0.0, cy=0.0, seg=10):
    pts = []
    for ox, oy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg); pts.append((cx + ox + r * math.cos(a), cy + oy + r * math.sin(a)))
    return pts

def frame(name, loops, mat):
    bm = bmesh.new(); rings = [[bm.verts.new((x, y, z)) for x, y in pts] for pts, z in loops]
    n = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from(bm, name, mat, smooth=True, split=30)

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

W, H = BOX
ow, oh = W - 2 * EDGE['side'], H - EDGE['top'] - EDGE['foot']          # the screen's opening
ocy = (EDGE['foot'] - EDGE['top']) / 2

# ---------------------------------------------------------------- the bezel
sc = reset()
if CASE == 'black':
    case = material('case', (0.03, 0.03, 0.032), rough=0.42, grain=0.25); lip = material('lip', (0.012, 0.012, 0.012), rough=0.3, coat=0.2)
else:
    case = material('case', (0.56, 0.5, 0.36), rough=0.55, grain=0.3); lip = material('lip', (0.2, 0.185, 0.15), rough=0.45)
open_at = lambda grow, r: rrect(ow + 2 * grow, oh + 2 * grow, r, 0, ocy)
out_at = lambda d, r: rrect(W - 2 * d, H - 2 * d, r)
frame('case', [(out_at(0, OUTER), -1), (out_at(0, OUTER), 6.2), (out_at(1.6, OUTER - 1.6), 7.6), (open_at(6.5, RADIUS + 6.5), 7.6), (open_at(5.6, RADIUS + 5.6), 7.0)], case)
frame('lip', [(open_at(5.6, RADIUS + 5.6), 7.0), (open_at(0.8, RADIUS + 0.8), 0.9), (open_at(0, RADIUS), 0.6), (open_at(0, RADIUS), -1)], lip)
glass = slab('glass', [(-W, -H), (W, -H), (W, H), (-W, H)], -1.1, -1, bpy.data.materials.new('none')); glass.is_shadow_catcher = True
fy = -H / 2 + EDGE['foot'] / 2 - 2                                      # the foot's middle line
# the power button and its lamp, in the right corner piece
btn = material('button', (0.5, 0.46, 0.36) if CASE != 'black' else (0.05, 0.05, 0.05), rough=0.5)
slab('well', rrect(19, 11, 3, W / 2 - 24, fy), 7.0, 7.62, lip)
slab('button', rrect(17, 9, 2.4, W / 2 - 24, fy), 7.0, 8.6, btn, bevel=0.8)
slab('lampwell', rrect(7, 7, 3.4, W / 2 - 44, fy), 7.0, 7.62, lip)
bpy.ops.mesh.primitive_uv_sphere_add(radius=2.3, segments=24, ring_count=12, location=(W / 2 - 44, fy, 7.2)); bpy.ops.object.shade_smooth()
bpy.context.object.data.materials.append(material('lamp', (0.1, 1.0, 0.25), rough=0.2, emit=5.0))
# the drive lamp: a third well, dark amber (drive-on.webp lights it); its middle is MONITOR.drive from the right and bottom borders
dx, dy = W / 2 - DRIVE['right'], -H / 2 + DRIVE['bottom']
slab('drivewell', rrect(8, 8, 3.8, dx, dy), 7.0, 7.62, lip)
bpy.ops.mesh.primitive_uv_sphere_add(radius=DRIVE['size'] / 2, segments=24, ring_count=12, location=(dx, dy, 7.2)); bpy.ops.object.shade_smooth()
drive = bpy.context.object; drive.name = 'drive'
drive.data.materials.append(material('drive-off', (0.5, 0.2, 0.02), rough=0.2, emit=0.12))
im = shoot(sc, 'bezel', W, H)
# the case's own outline is the picture's edge: the drop shadow the light throws past the case is cut off (the page's border is square under it), antialiased at 4x
from PIL import ImageChops, ImageDraw, ImageFilter
S = 4; cut = Image.new('L', (im.width * S, im.height * S), 0)
ImageDraw.Draw(cut).rounded_rectangle((0, 0, im.width * S - 1, im.height * S - 1), radius=OUTER * PX * S, fill=255)
cut = cut.resize(im.size, Image.LANCZOS)
im = im.convert('RGBA'); im.putalpha(ImageChops.multiply(im.getchannel('A'), cut))
im.save(os.path.join(OUT, 'bezel.webp'), quality=90, method=6)

# ---------------------------------------------------------------- the holdout material, for the badge's and the drive lamp's renders: the same scene with all else held out
hold = bpy.data.materials.new('hold'); hold.use_nodes = True
for node in list(hold.node_tree.nodes): hold.node_tree.nodes.remove(node)
ho = hold.node_tree.nodes.new('ShaderNodeHoldout'); so = hold.node_tree.nodes.new('ShaderNodeOutputMaterial')
hold.node_tree.links.new(ho.outputs['Holdout'], so.inputs['Surface'])
# ---------------------------------------------------------------- the badge: its own picture, the plate and its letters at the scene's middle, the case a shadow catcher under them and everything else held out
for o in sc.objects:
    if o.type == 'MESH' and o.name not in ('case', 'lip'): o.data.materials.clear(); o.data.materials.append(hold)
for o in (bpy.data.objects['case'], bpy.data.objects['lip']): o.is_shadow_catcher = True
bpy.data.objects['glass'].is_shadow_catcher = False
plate = material('plate', (0.55, 0.57, 0.6), rough=0.3, metallic=1.0)
slab('badge', rrect(44, 13, 2, 0, fy), 7.0, 8.0, plate, bevel=0.3)
with tempfile.TemporaryDirectory() as tmp:
    ttf = os.path.join(tmp, 'face.ttf'); face = TTFont(FONT); face.flavor = None; face.save(ttf)
    badge_font = bpy.data.fonts.load(ttf); badge_font.pack()
cu = bpy.data.curves.new('t', 'FONT'); cu.font = badge_font; cu.body = 'DW-286'; cu.size = 9.5; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.extrude = 0.25
t = bpy.data.objects.new('t', cu); sc.collection.objects.link(t); t.location = (0, fy - 0.2, 8.0)
t.data.materials.append(material('ink', (0.03, 0.03, 0.035), rough=0.5))
sc.camera.location = (0, fy, 300)
badge = shoot(sc, 'badge', BADGE['w'], BADGE['h']).convert('RGBA')
badge.putalpha(badge.getchannel('A').point(lambda v: max(0, v - 40) * 255 // 215))      # the case's own faint shade at the picture's edge is already in the bezel: only the plate's shadow and the plate stay
badge.save(os.path.join(OUT, 'badge.webp'), quality=90, method=6)
for o in (bpy.data.objects['case'], bpy.data.objects['lip']): o.is_shadow_catcher = False; o.data.materials.clear(); o.data.materials.append(hold)
bpy.data.objects['glass'].is_shadow_catcher = True
bpy.data.objects.remove(bpy.data.objects['badge']); bpy.data.objects.remove(t)

# ---------------------------------------------------------------- the drive lamp lit: the lamp's material lit and everything else held out
for o in sc.objects:
    if o.type == 'MESH' and o is not drive: o.data.materials.clear(); o.data.materials.append(hold)
    elif o.type == 'CURVE': o.data.materials.clear(); o.data.materials.append(hold)
drive.data.materials.clear(); drive.data.materials.append(material('drive-on', (1.0, 0.5, 0.04), rough=0.2, emit=8.0))
sc.camera.location = (dx, dy, 300)
lamp = shoot(sc, 'drive-on', 24, 24).convert('RGBA')
glow = Image.new('L', lamp.size, 0); mid = lamp.width / 2; r = DRIVE['size'] / 2 * PX * 1.5
ImageDraw.Draw(glow).ellipse((mid - r, mid - r, mid + r, mid + r), fill=255)
glow = glow.filter(ImageFilter.GaussianBlur(PX * 3)).point(lambda v: int(v * 0.6))
halo = Image.new('RGBA', lamp.size, (255, 140, 20, 0)); halo.putalpha(glow)
Image.alpha_composite(halo, lamp).save(os.path.join(OUT, 'drive-on.webp'), quality=90, method=6)

# ---------------------------------------------------------------- the glass's shine: a domed black sheet under the same room, kept as white by its brightness
sc = reset()
bm = bmesh.new(); GW, GH, N = 160, 120, 48
vs = [[bm.verts.new(((i / N - 0.5) * GW, (j / N - 0.5) * GH, 7 * (1 - (2 * i / N - 1) ** 2) * (1 - (2 * j / N - 1) ** 2))) for i in range(N + 1)] for j in range(N + 1)]
for j in range(N):
    for i in range(N): bm.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]))
obj_from(bm, 'dome', material('tube', (0.0, 0.0, 0.0), rough=0.12, coat=1.0), smooth=True)
g = shoot(sc, 'glass', GW, GH).convert('RGB')
lum = g.convert('L').point(lambda v: max(0, min(255, int((v - 28) * 0.55))))
top = lum.getextrema()[1] or 1
lum = lum.point(lambda v: round(v * CAP / top))      # the largest alpha is CAP of 255, so the phosphor under the shine stays above 10:1
shine = Image.new('RGBA', g.size, (255, 255, 255, 0)); shine.putalpha(lum)
shine.save(os.path.join(OUT, 'glass.webp'), lossless=True, method=6)
json.dump({'edge': EDGE, 'cut': CUT, 'inset': INSET, 'radius': RADIUS, 'drive': DRIVE, 'badge': BADGE}, open(os.path.join(OUT, 'layout.json'), 'w'), indent=1)
print('done', flush=True)
