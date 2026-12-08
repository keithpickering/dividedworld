"""Console Slog card art: no machine and no screen. One key in the card's pink, marked ANY KEY and pressed down in a field
of dark keys, and the post's characters knocked up out of it in the prompt's green. (The card has a reader mash keys to
type a post out; You Were Saying?'s picture is the old computer, so this one keeps to the key.)"""
import sys, os, math, random, tempfile
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))   # rig.py is one folder up, shared by every card
sys.dont_write_bytecode = True           # no __pycache__ beside the card folders: the art guard reads every folder there as a card's
import bpy, bmesh
import rig

OUT = sys.argv[-1]
HERE = os.path.dirname(os.path.abspath(__file__))
FACE = os.path.join(HERE, '..', '..', 'fonts', 'Silkscreen-Regular.woff2')        # the pixel face, for the legend and the characters
rnd = random.Random(int(os.environ.get('SLOG_SEED', '4')))
ELEV = float(os.environ.get('SLOG_ELEV', '26'))        # low enough that the key stands in the card's upper half, high enough that its legend reads
sc = rig.reset()
rig.backdrop(40, [(0.0, '#020403'), (0.5, '#0a1c11'), (0.62, '#06120b'), (1.0, '#010201')]).scale = (60, 50, 1)
rig.world((0.01, 0.02, 0.012), 0.5)
G = 0.2
rig.floor(G, rig.plastic('plate', rig.hexrgb('#050706'), rough=0.3), y=10)

from fontTools.ttLib import TTFont                     # Blender reads no WOFF2: unpack the face to a TTF it can
tmp = tempfile.TemporaryDirectory()
ttf = os.path.join(tmp.name, 'face.ttf'); f = TTFont(FACE); f.flavor = None; f.save(ttf)
face = bpy.data.fonts.load(ttf)
letters = []
def glyph(body, size, mat, loc, depth, rot=(0, 0, 0)):
    t = rig.text(body, size, mat, loc, depth=depth, bevel=0.004, rot=rot); t.data.font = face; letters.append(t); return t

def keycap(name, mat):
    """A key: a square foot, a smaller top set a little back, every edge rounded."""
    w0, w1, h = 3.5, 2.6, 1.15
    bm = bmesh.new()
    a = [bm.verts.new((sx * w0 / 2, sy * w0 / 2, 0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    b = [bm.verts.new((sx * w1 / 2, sy * w1 / 2 + 0.06 * w0, h)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    bm.faces.new(reversed(a)); bm.faces.new(b)
    for i in range(4): bm.faces.new((a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); me.materials.append(mat)
    md = o.modifiers.new('bevel', 'BEVEL'); md.width = 0.16; md.segments = 6
    for p in me.polygons: p.use_smooth = True
    return o

# ---- the keys: one pink and down, the rest dark and still ---------------------------------------------
pink = rig.plastic('key', rig.hexrgb('#ff3d7f'), rough=0.45, emit=0.2)           # matte, so the characters over it leave its legend alone
legend = rig.plastic('legend', rig.hexrgb('#fff4f8'), rough=0.7, emit=0.45)
dim = rig.plastic('dim', rig.hexrgb('#0e1311'), rough=0.3, coat=0.4)
SINK = 0.22                                            # how far down it is, in the keys' own measure
kb = []
hero = keycap('hero', pink); hero.location = (0, 0, -SINK); kb.append(hero)
for i, w in enumerate(('ANY', 'KEY')):
    kb.append(glyph(w, 0.78, legend, (0, 0.74 - i * 0.9, 1.17 - SINK), 0.02, rot=(math.radians(-90), 0, 0)))
for gx in range(-5, 6):
    for gy in range(-3, 9):
        if (gx, gy) != (0, 0):
            k = keycap('other', dim); k.location = (gx * 3.9 + gy * 0.9, gy * 3.9, 0); kb.append(k)      # each row set over from the last, as a keyboard's are
S, HY = 0.8, 1.2                                       # the keys' size, and how far behind the card's plane the pink one sits
rig.group(kb, loc=(0, HY, G), rot=(0, 0, -14), scale=S)

# ---- what came out: characters thrown up from under it ------------------------------------------------
GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<>/\\[]{}#$%&*+=?!:;'
green = rig.hexrgb('#33ff66')                          # the prompt's phosphor (ui/console-slog/slog.css)
mats = [rig.glow(f'g{k}', green, s) for k, s in enumerate((5.0, 3.0, 1.8, 1.0))]
hot = rig.glow('hot', rig.hexrgb('#d8ffe2'), 8.0)
TOP = G + (1.15 - SINK) * S
e = math.radians(ELEV)
placed = []
for k in range(400):
    up = rnd.uniform(0.0, 1.0); a = rnd.uniform(0, math.tau); r = rnd.uniform(0.0, 1.0) ** 0.6 * (0.7 + 2.9 * up)
    x, y, z = math.cos(a) * r, HY + 0.3 + math.sin(a) * r * 0.9, TOP + 0.25 + up * 3.3
    d = 14 + y * math.cos(e) - z * math.sin(e); sx = x * 14 / d; sz = (z * math.cos(e) + y * math.sin(e)) * 14 / d      # about where it lands on the card
    if abs(sx) > 2.45 or sz > 3.9 or (sz > 3.0 and abs(sx) > 1.5): continue    # inside the card, and its top corners stay quiet
    if up < 0.35 and y < HY + 0.5: continue                                    # none between the eye and the key's legend
    size = rnd.uniform(0.36, 0.6) * (0.85 + 0.5 * up)
    if any((sx - px) ** 2 + (sz - pz) ** 2 < (0.42 * (size + ps)) ** 2 for px, pz, ps in placed): continue   # each one read on its own
    placed.append((sx, sz, size))
    glyph(rnd.choice(GLYPHS), size, hot if rnd.random() < 0.15 else rnd.choice(mats), (x, y, z), 0.07,
          rot=(-e + rnd.uniform(-0.4, 0.4), rnd.uniform(-0.5, 0.5), rnd.uniform(-0.6, 0.6)))
    if len(placed) == 46: break
for t in letters:                                      # meshes from here: the face file goes with its folder
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = t; t.select_set(True); bpy.ops.object.convert(target='MESH')
tmp.cleanup()

# ---- lights -------------------------------------------------------------------------------------------
pl = bpy.data.lights.new('burst', 'POINT'); pl.energy = 400; pl.color = (0.4, 1.0, 0.55); pl.shadow_soft_size = 0.6
po = bpy.data.objects.new('burst', pl); sc.collection.objects.link(po); po.location = (0, HY - 0.4, TOP + 1.8); po.visible_glossy = False
rig.area('key', (-5, -8, 8), 5.0, 2600, rgb=(1.0, 0.95, 0.95), look_at=(0, HY, G + 1), glossy=False)
rig.area('sheen', (0, 6, 12), 10.0, 500, rgb=(0.8, 1.0, 0.9), look_at=(0, HY, G))
rig.area('rim', (6, 9, 5), 6.0, 5000, rgb=(1.0, 0.3, 0.6), look_at=(0, HY, G + 1), glossy=False)
rig.camera(60, elev=ELEV, target=(0, 0, 0))
rig.render(OUT)
