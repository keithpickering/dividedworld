# Present For You's render pipeline (2026-12-05). Design: docs/plans/2026-12-05-present-renders-design.md, sections 1 and 2.
# Run (needs `pip install bpy pillow`, Blender 5.3 as a Python module; every script runs with -I):
#   python -I present.py -- <model.blend> <out-dir> [--samples 64] [--size 192] [--only rest|shake|open|lid] [--check] [--exposure 2]
# Writes <out-dir>/<sheet>-{paper,ribbon,shine}.webp (and -inside.webp for open and lid) and <out-dir>/manifest.json. With --check it renders rest and open frame 0
# in Forest paper and Gold ribbon directly, composites the layers with the page's arithmetic and prints the difference (exit 1
# above a mean of 6/255); `--exposure 1` composites with the wrong factor, which is the check's red run.
#
# Each frame is three layers (docs/research/2026-12-05-present-renders/README.md, "What the proofs settled"):
#   paper:  the whole box, both materials white, specular 0, exposure -1 (the factor of 2 is multiplied back by the page);
#   ribbon: the ribbon alone (paper objects are holdout), white, specular 0, exposure -1;
#   shine:  both materials black, specular 0.5, exposure 0: the light the surfaces reflect, added untinted.
# The inside of the box and the lid is cardboard, lit, never tinted. A first version drew it as one exact color in the paper layer for
# the page to recognize; its antialiased edge pixels were not that color and took the tint, a dotted fringe. So the open and lid sheets
# carry a fourth layer, `inside`: the cardboard where a back face shows (coverage in its alpha), lit and in exposure -1 like the paper.
# The paper layer draws those faces as paper, so the box is whole under it. The page lays inside over the tinted paper.
# The cut ribbon, the empties' view_layer.update() and the Standard view transform are the prototype's findings.
import bpy, bmesh, sys, os, json, math, zlib, struct, time
import numpy as np
from mathutils import Vector, Matrix
from PIL import Image

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
pos = [a for a in argv if not a.startswith('--')]
def opt(name, default, cast=str):
    return cast(argv[argv.index(name) + 1]) if name in argv else default
MODEL, OUT = pos[0], pos[1]
SAMPLES = opt('--samples', 64, int)
SIZE = opt('--size', 192, int)
ONLY = opt('--only', None)
CHECK = '--check' in argv
CHECK_EXPOSURE = opt('--exposure', 2, float)
EXPOSURE = 2                      # the factor the layers are stored under (exposure -1), multiplied back by the page
CARDBOARD_HEX = '#b88a5a'
SEAM = 0.35
W, H = SIZE, SIZE * 5 // 4
os.makedirs(OUT, exist_ok=True)
TMP = os.path.join(OUT, '.frames')
os.makedirs(TMP, exist_ok=True)
T0 = time.time()

def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c] + [1]

# ---------------------------------------------------------------- scene
bpy.ops.wm.open_mainfile(filepath=MODEL)
s = bpy.context.scene
s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = SAMPLES; s.cycles.use_denoising = True
s.render.film_transparent = True
s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'
s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'; s.render.image_settings.color_depth = '16'
s.render.dither_intensity = 0.0
s.render.resolution_percentage = 100
w = s.world; w.use_nodes = True
bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.214, 0.214, 0.214, 1); bg.inputs[1].default_value = 1.0
bpy.data.objects['Light'].data.energy *= 1.6
cam = s.camera
cam.data.type = 'ORTHO'
FWD = (cam.matrix_world.to_3x3() @ Vector((0, 0, -1))).normalized()   # the model's own camera direction
RIGHT = (cam.matrix_world.to_3x3() @ Vector((1, 0, 0))).normalized()
UP = (cam.matrix_world.to_3x3() @ Vector((0, 1, 0))).normalized()
dg = bpy.context.evaluated_depsgraph_get()

# ---------------------------------------------------------------- cut the ribbon at the lid's seam
def split(name):
    o = bpy.data.objects[name]
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me
    top = o.copy(); top.data = me.copy(); s.collection.objects.link(top); top.name = name + '.top'
    for ob, keep_above in ((o, False), (top, True)):
        bm = bmesh.new(); bm.from_mesh(ob.data); inv = ob.matrix_world.inverted()
        co = inv @ Vector((0, 0, SEAM)); no = (inv.to_3x3() @ Vector((0, 0, 1))).normalized()
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_inner=keep_above, clear_outer=not keep_above)
        bm.to_mesh(ob.data); bm.free()
    return top
tops = [split('Cube.002'), split('Cube.003')]
lid = bpy.data.objects.new('lid', None); s.collection.objects.link(lid); lid.location = (0, 0, SEAM)
bpy.context.view_layer.update()
LID_OBJS = [bpy.data.objects[n] for n in ('Cube.004', 'Circle', 'Circle.002', 'Plane', 'Plane.001')] + tops
BODY_OBJS = [bpy.data.objects[n] for n in ('Cube', 'Cube.002', 'Cube.003')]
for o in LID_OBJS:
    mw = o.matrix_world.copy(); o.parent = lid; o.matrix_world = mw
base = bpy.data.objects.new('base', None); s.collection.objects.link(base)
bpy.context.view_layer.update()
for o in BODY_OBJS + [lid]:
    mw = o.matrix_world.copy(); o.parent = base; o.matrix_world = mw
bpy.context.view_layer.update()

# ---------------------------------------------------------------- materials: the inside is a back face
# Each pass wires the paper's and the ribbon's material output differently (route / route_rib below); Backfacing and Is Camera Ray pick the face.
paper_mat = bpy.data.materials['Material']; rib_mat = bpy.data.materials['Material.001']
paper_bsdf = paper_mat.node_tree.nodes['Principled BSDF']; rib_bsdf = rib_mat.node_tree.nodes['Principled BSDF']
def make_nodes(mat):
    n = mat.node_tree.nodes; o = {}
    o['out'] = n['Material Output']; o['geo'] = n.new('ShaderNodeNewGeometry'); o['lp'] = n.new('ShaderNodeLightPath')
    o['hold'] = n.new('ShaderNodeHoldout'); o['black'] = n.new('ShaderNodeEmission'); o['black'].inputs['Color'].default_value = (0, 0, 0, 1)
    o['mixA'] = n.new('ShaderNodeMixShader'); o['mixB'] = n.new('ShaderNodeMixShader')
    return o
PN = make_nodes(paper_mat); RN = make_nodes(rib_mat)
card_bsdf = paper_mat.node_tree.nodes.new('ShaderNodeBsdfPrincipled')
card_bsdf.inputs['Base Color'].default_value = lin(CARDBOARD_HEX); card_bsdf.inputs['Roughness'].default_value = 0.8
def link(mat, src, dst):
    nt = mat.node_tree
    for l in list(dst.links): nt.links.remove(l)
    nt.links.new(src, dst)
def route(kind):
    nt = paper_mat.node_tree; N = PN; surf = N['out'].inputs['Surface']
    for k in ('mixA', 'mixB'):
        for i in N[k].inputs:
            for l in list(i.links): nt.links.remove(l)
    B = paper_bsdf.outputs['BSDF']; C = card_bsdf.outputs['BSDF']
    if kind == 'plain': link(paper_mat, B, surf)
    elif kind == 'ref':      # a direct render: the back faces are cardboard
        link(paper_mat, N['geo'].outputs['Backfacing'], N['mixA'].inputs['Fac']); link(paper_mat, B, N['mixA'].inputs[1]); link(paper_mat, C, N['mixA'].inputs[2]); link(paper_mat, N['mixA'].outputs['Shader'], surf)
    elif kind == 'shine':    # back faces reflect nothing: the inside layer is lit on its own
        link(paper_mat, N['geo'].outputs['Backfacing'], N['mixA'].inputs['Fac']); link(paper_mat, B, N['mixA'].inputs[1]); link(paper_mat, N['black'].outputs['Emission'], N['mixA'].inputs[2]); link(paper_mat, N['mixA'].outputs['Shader'], surf)
    elif kind == 'inside':   # the camera sees only the back faces (front faces are a holdout); light bouncing around the box still meets cardboard
        link(paper_mat, N['geo'].outputs['Backfacing'], N['mixA'].inputs['Fac']); link(paper_mat, N['hold'].outputs['Holdout'], N['mixA'].inputs[1]); link(paper_mat, C, N['mixA'].inputs[2])
        link(paper_mat, N['lp'].outputs['Is Camera Ray'], N['mixB'].inputs['Fac']); link(paper_mat, C, N['mixB'].inputs[1]); link(paper_mat, N['mixA'].outputs['Shader'], N['mixB'].inputs[2]); link(paper_mat, N['mixB'].outputs['Shader'], surf)
def route_rib(hidden_from_camera):
    N = RN; nt = rib_mat.node_tree; surf = N['out'].inputs['Surface']
    for i in N['mixB'].inputs:
        for l in list(i.links): nt.links.remove(l)
    if hidden_from_camera:   # the ribbon occludes the inside layer but is not part of it
        link(rib_mat, N['lp'].outputs['Is Camera Ray'], N['mixB'].inputs['Fac']); link(rib_mat, rib_bsdf.outputs['BSDF'], N['mixB'].inputs[1]); link(rib_mat, N['hold'].outputs['Holdout'], N['mixB'].inputs[2]); link(rib_mat, N['mixB'].outputs['Shader'], surf)
    else: link(rib_mat, rib_bsdf.outputs['BSDF'], surf)

paper_objs = [o for o in s.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] == paper_mat and not o.hide_render]
rib_objs = [o for o in s.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0] == rib_mat and not o.hide_render]
WHITE = (1, 1, 1, 1); BLACK = (0, 0, 0, 1)
def setp(n, col, spec):
    n.inputs['Base Color'].default_value = col
    n.inputs['Specular IOR Level'].default_value = spec
def holdout(paper):
    for o in paper_objs: o.is_holdout = paper
def pass_paper(): s.view_settings.exposure = -1; setp(paper_bsdf, WHITE, 0.0); setp(rib_bsdf, WHITE, 0.0); route('plain'); route_rib(False); holdout(False)
def pass_ribbon(): s.view_settings.exposure = -1; setp(paper_bsdf, WHITE, 0.0); setp(rib_bsdf, WHITE, 0.0); route('plain'); route_rib(False); holdout(True)
def pass_shine(): s.view_settings.exposure = 0; setp(paper_bsdf, BLACK, 0.5); setp(rib_bsdf, BLACK, 0.5); route('shine'); route_rib(False); holdout(False)
def pass_inside(): s.view_settings.exposure = -1; setp(rib_bsdf, WHITE, 0.0); route('inside'); route_rib(True); holdout(False)
def pass_ref(paper_hex, ribbon_hex):
    def f(): s.view_settings.exposure = 0; setp(paper_bsdf, lin(paper_hex), 0.5); setp(rib_bsdf, lin(ribbon_hex), 0.5); route('ref'); route_rib(False); holdout(False)
    return f
LAYERS = {'paper': pass_paper, 'ribbon': pass_ribbon, 'shine': pass_shine}
LAYERS_INSIDE = {**LAYERS, 'inside': pass_inside}
def layers_of_sheet(sheet): return LAYERS_INSIDE if sheet in ('open', 'lid') else LAYERS

# ---------------------------------------------------------------- geometry: world vertices, the camera, the frame
def world_verts(objs):
    dgl = bpy.context.evaluated_depsgraph_get(); pts = []
    for o in objs:
        eo = o.evaluated_get(dgl); me = eo.to_mesh()
        a = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', a)
        m = np.array(eo.matrix_world); v = a.reshape(-1, 3)
        pts.append(v @ m[:3, :3].T + m[:3, 3]); eo.to_mesh_clear()
    return np.concatenate(pts)
bpy.context.view_layer.update()
V_body = world_verts(BODY_OBJS); V_lid = world_verts(LID_OBJS)
ZMIN = float(V_body[:, 2].min())
RIGHT_N = np.array(RIGHT); UP_N = np.array(UP)
def proj(v): return np.stack([v @ RIGHT_N, v @ UP_N], -1)

def body_matrix(sq, tilt_deg):
    """Squash by sq (volume kept) anchored at the box's bottom, rolled in the screen plane by tilt_deg about the bottom's middle."""
    p = Vector((0, 0, ZMIN))
    return Matrix.Translation(p) @ Matrix.Rotation(math.radians(tilt_deg), 4, FWD) @ Matrix.Diagonal((1 / math.sqrt(sq), 1 / math.sqrt(sq), sq, 1)) @ Matrix.Translation(-p)

# shake: a loop of 6, two squash-stretch beats and one sideways wobble per loop; the lid stays seated. Frame 6 would be frame 0.
SHAKE = [(1 + 0.05 * math.cos(4 * math.pi * i / 6), 4.0 * math.sin(2 * math.pi * i / 6 + 0.6)) for i in range(6)]
# open: the pop squashes the body, it overshoots and settles to rest on the last frame (the lid is gone)
OPEN = [(0.86, 0.0), (1.07, 0.0), (0.96, 0.0), (1.02, 0.0), (1.0, 0.0)]
LID_FRAMES = 12
LID_AXIS_TILT = 30.0     # degrees off the lid's horizontal: it turns end over end about a tilted axis, so the bow and the inside both show

def np_mat(m): return np.array(m)
def apply(m, v): m = np_mat(m); return v @ m[:3, :3].T + m[:3, 3]
poses = [apply(body_matrix(sq, t), np.concatenate([V_body, V_lid])) for sq, t in SHAKE]
poses += [apply(body_matrix(sq, t), V_body) for sq, t in OPEN] + [np.concatenate([V_body, V_lid])]
P = proj(np.concatenate(poses)); lo, hi = P.min(0), P.max(0)
MARGIN = 4
PPU = min((W - 2 * MARGIN) / (hi[0] - lo[0]), (H - 2 * MARGIN) / (hi[1] - lo[1]))   # pixels per world unit
CENTER = (lo + hi) / 2

def aim(center2d, width, height):
    """Camera looks along its own direction at the world point whose screen coordinates are center2d; the frame is width x height px at PPU."""
    pt = Vector(RIGHT) * center2d[0] + Vector(UP) * center2d[1]   # a point on the view plane through the origin
    cam.location = pt - Vector(FWD) * 40
    s.render.resolution_x = width; s.render.resolution_y = height
    cam.data.ortho_scale = max(width, height) / PPU
def px(v3, center2d, width, height):
    p = proj(np.array(v3, dtype=float).reshape(-1, 3)); return np.stack([width / 2 + (p[:, 0] - center2d[0]) * PPU, height / 2 - (p[:, 1] - center2d[1]) * PPU], -1)

# ---------------------------------------------------------------- rendering and the PNG reader
def read_png16(path):
    """A Blender RGBA PNG (8 or 16 bit) as a float array in 0..1, decoded here so the rounding to 8 bits is a rounding."""
    d = open(path, 'rb').read(); i = 8; idat = b''
    while i < len(d):
        n, t = struct.unpack('>I4s', d[i:i + 8]); body = d[i + 8:i + 8 + n]
        if t == b'IHDR': w, h, depth, ctype = struct.unpack('>IIBB', body[:10])
        elif t == b'IDAT': idat += body
        i += 12 + n
    assert ctype == 6, 'expected RGBA'
    bpp = 4 * depth // 8; stride = w * bpp
    raw = np.frombuffer(zlib.decompress(idat), np.uint8).reshape(h, stride + 1)
    rows = np.zeros((h, stride), np.int32)
    for y in range(h):
        f = raw[y, 0]; line = raw[y, 1:].astype(np.int32); prev = rows[y - 1] if y else np.zeros(stride, np.int32)
        if f == 0: cur = line
        elif f == 2: cur = (line + prev) & 255
        else:
            cur = np.zeros(stride, np.int32)
            for x in range(stride):
                a = cur[x - bpp] if x >= bpp else 0; b = prev[x]; c = prev[x - bpp] if x >= bpp else 0
                if f == 1: p = a
                elif f == 3: p = (a + b) // 2
                else:
                    pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                    p = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                cur[x] = (line[x] + p) & 255
        rows[y] = cur
    a = rows.astype(np.uint8)
    if depth == 16: a = a.reshape(h, w, 4, 2); v = (a[..., 0].astype(np.float64) * 256 + a[..., 1]) / 65535
    else: v = a.reshape(h, w, 4) / 255
    return v

def render(passfn, name):
    passfn(); path = os.path.join(TMP, name + '.png'); s.render.filepath = path
    bpy.ops.render.render(write_still=True); return read_png16(path)
def to8(f): return np.clip(np.rint(f * 255), 0, 255).astype(np.uint8)

def pose_body(sq, tilt): base.matrix_world = body_matrix(sq, tilt)
def show_lid(on):
    for o in LID_OBJS: o.hide_render = not on
def show_body(on):
    for o in BODY_OBJS: o.hide_render = not on

def sheet_frames(sheet):
    """(layers-name -> list of frames) for one sheet; also returns the frame size."""
    LY = layers_of_sheet(sheet)
    frames = {k: [] for k in LY}
    if sheet == 'lid':
        c = (V_lid.min(0) + V_lid.max(0)) / 2
        r = float(np.linalg.norm(V_lid - c, axis=1).max())
        fw = int(math.ceil(2 * r * PPU + 2 * MARGIN) // 2 * 2)
        c2 = proj(c.reshape(1, 3))[0]; aim(c2, fw, fw)
        show_body(False); base.matrix_world = Matrix.Identity(4); rest = lid.matrix_world.copy(); bpy.context.view_layer.update()
        ax = (Vector(RIGHT) * math.cos(math.radians(LID_AXIS_TILT)) + Vector((0, 0, 1)) * math.sin(math.radians(LID_AXIS_TILT))).normalized()
        cv = Vector(c)
        for i in range(LID_FRAMES):
            lid.matrix_world = Matrix.Translation(cv) @ Matrix.Rotation(2 * math.pi * i / LID_FRAMES, 4, ax) @ Matrix.Translation(-cv) @ rest
            bpy.context.view_layer.update()
            for k, f in LY.items(): frames[k].append(to8(render(f, f'{sheet}-{k}-{i}')))
        lid.matrix_world = rest; show_body(True)
        return frames, (fw, fw)
    aim(CENTER, W, H)
    if sheet == 'rest': seq = [(1.0, 0.0)]
    elif sheet == 'shake': seq = SHAKE
    else: seq = OPEN
    if sheet == 'open': show_lid(False)
    for i, (sq, t) in enumerate(seq):
        pose_body(sq, t); bpy.context.view_layer.update()
        for k, f in LY.items(): frames[k].append(to8(render(f, f'{sheet}-{k}-{i}')))
    show_lid(True); base.matrix_world = Matrix.Identity(4)
    return frames, (W, H)

# What a layer is stored as. The sheets must fit 400 KB (art.test.ts); lossless 8-bit layers of this many frames are about 1 MB, so every
# layer is lossy WebP (RGB at LOSSY_QUALITY) with a lossless alpha: the alpha is the layers' edge, and nothing here needs an exact color
# now that the inside is a layer of its own. --check composites the decoded files, so what the page will see is what is measured.
LOSSY_QUALITY = {'paper': 96, 'ribbon': 92, 'shine': 90, 'inside': 92}
def encode(layer, arr):
    """WebP bytes of an 8-bit RGBA array, as the layer is stored."""
    import io
    b = io.BytesIO()
    Image.fromarray(arr, 'RGBA').save(b, 'WEBP', lossless=False, quality=LOSSY_QUALITY[layer], alpha_quality=100, method=6)
    return b.getvalue()
def decode(data):
    import io
    return np.asarray(Image.open(io.BytesIO(data)).convert('RGBA'))

def write_sheet(sheet, frames, size):
    for k, fr in frames.items():
        with open(os.path.join(OUT, f'{sheet}-{k}.webp'), 'wb') as f: f.write(encode(k, np.concatenate(fr, axis=1)))

# ---------------------------------------------------------------- the composite (the page's arithmetic: Task 3's tintPixels)
def lin_np(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def srgb_np(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
def composite(paper, ribbon, shine, inside, paper_hex, ribbon_hex, exposure):
    """Layers are 8-bit RGBA arrays (inside may be None). Linear light, premultiplied:
    paper color x exposure x paper, the cardboard inside over it (untinted, exposure alike), the ribbon over that, plus shine."""
    P = paper.astype(np.float64) / 255; R = ribbon.astype(np.float64) / 255; G = shine.astype(np.float64) / 255
    cw = np.array(lin(paper_hex)[:3]) * exposure * lin_np(P[..., :3]) * P[..., 3:]
    if inside is not None:
        I = inside.astype(np.float64) / 255
        cw = cw * (1 - I[..., 3:]) + exposure * lin_np(I[..., :3]) * I[..., 3:]
    cr = np.array(lin(ribbon_hex)[:3]) * exposure * lin_np(R[..., :3]) * R[..., 3:]
    a = R[..., 3:] + (1 - R[..., 3:]) * P[..., 3:]
    p = cr + (1 - R[..., 3:]) * cw + lin_np(G[..., :3]) * G[..., 3:]
    return np.concatenate([srgb_np(p / np.maximum(a, 1e-6)), a], -1)

if CHECK:
    aim(CENTER, W, H)
    results = {}
    for name in ('rest', 'open'):
        show_lid(name == 'rest'); pose_body(*((1.0, 0.0) if name == 'rest' else OPEN[0])); bpy.context.view_layer.update()
        LY = layers_of_sheet(name)
        layers = {k: decode(encode(k, to8(render(f, f'check-{name}-{k}')))) for k, f in LY.items()}
        ref = render(pass_ref('#1f8a3c', '#ffd23f'), f'check-{name}-ref')
        c = composite(layers['paper'], layers['ribbon'], layers['shine'], layers.get('inside'), '#1f8a3c', '#ffd23f', CHECK_EXPOSURE)
        m = ref[..., 3] > 0.99
        d = np.abs(c[..., :3] - ref[..., :3])[m] * 255
        results[name] = (float(d.mean()), float(np.percentile(d, 99)))
        print(f'{name} frame 0: mean {d.mean():.2f}/255, p99 {np.percentile(d, 99):.1f}, over {int(m.sum())} opaque pixels (composited with exposure {CHECK_EXPOSURE:g})')
    if any(v[0] > 6 for v in results.values()): print('CHECK FAILED: a mean above 6/255'); sys.exit(1)
    print('CHECK OK: both means at or below 6/255'); sys.exit(0)

# ---------------------------------------------------------------- the sheets and the manifest
manifest_path = os.path.join(OUT, 'manifest.json')
manifest = json.load(open(manifest_path)) if os.path.exists(manifest_path) and ONLY else {}
manifest.setdefault('sheets', {})
sheet_names = [ONLY] if ONLY else ['rest', 'shake', 'open', 'lid']
for name in sheet_names:
    t = time.time(); frames, (fw, fh) = sheet_frames(name); write_sheet(name, frames, (fw, fh))
    entry = {'rest': {'frames': 1}, 'shake': {'frames': len(SHAKE), 'fps': 24}, 'open': {'frames': len(OPEN), 'fps': 24}, 'lid': {'frames': LID_FRAMES, 'fps': 24, 'frame': {'w': fw, 'h': fh}}}[name]
    entry['layers'] = list(frames)
    manifest['sheets'][name] = entry
    print(f'{name}: {entry["frames"]} frames of {fw}x{fh} in {time.time() - t:.0f}s')
aim(CENTER, W, H)
lid_mid = (V_lid.min(0) + V_lid.max(0)) / 2
rim = V_body[V_body[:, 2] > V_body[:, 2].max() - 0.03]
rp = px(rim, CENTER, W, H)
manifest['frame'] = {'w': W, 'h': H}; manifest['exposure'] = EXPOSURE
manifest['lidFrom'] = {'x': round(float(px(lid_mid, CENTER, W, H)[0, 0]), 1), 'y': round(float(px(lid_mid, CENTER, W, H)[0, 1]), 1)}
manifest['mouth'] = {'x': round(float((rp[:, 0].min() + rp[:, 0].max()) / 2), 1), 'y': round(float((rp[:, 1].min() + rp[:, 1].max()) / 2), 1), 'w': round(float(rp[:, 0].max() - rp[:, 0].min()), 1), 'h': round(float(rp[:, 1].max() - rp[:, 1].min()), 1)}
manifest['cardboard'] = CARDBOARD_HEX   # the inside's base color, which the inside layer is lit from (the page does not read it)
order = ['frame', 'exposure', 'sheets', 'lidFrom', 'mouth', 'cardboard']
json.dump({k: manifest[k] for k in order if k in manifest}, open(manifest_path, 'w'), indent=2); open(manifest_path, 'a').write('\n')
import shutil; shutil.rmtree(TMP, ignore_errors=True)

# ---------------------------------------------------------------- preview.png (never committed): each sheet's frames in three pairs, on a light and a dark board
if not ONLY:
    PAIRS = [('#1f8a3c', '#f4f1e8'), ('#6a2fb8', '#ffd23f'), ('#ff6fae', '#2fb8d8')]
    BOARDS = [(240, 240, 236), (22, 22, 26)]
    def layers_of(sh): return {k: np.asarray(Image.open(os.path.join(OUT, f'{sh}-{k}.webp')).convert('RGBA')) for k in layers_of_sheet(sh)}
    def on_board(c, b): return np.concatenate([c[..., :3] * c[..., 3:] + (np.array(b) / 255) * (1 - c[..., 3:]), np.ones_like(c[..., 3:])], -1)[..., :3]
    bands = []
    for sh in ('rest', 'shake', 'open', 'lid'):
        L = layers_of(sh)
        for pc, rc in PAIRS:
            c = composite(L['paper'], L['ribbon'], L['shine'], L.get('inside'), pc, rc, EXPOSURE)
            row = [on_board(c, b) for b in BOARDS]
            bands += [row[0], row[1]] if sh == 'lid' else [np.concatenate(row, 1)]
    Wp = max(b.shape[1] for b in bands)
    def pad(b): o = np.ones((b.shape[0], Wp, 3)) * 0.5; o[:, :b.shape[1]] = b; return o
    Image.fromarray((np.concatenate([pad(b) for b in bands], 0) * 255).astype(np.uint8)).save(os.path.join(OUT, 'preview.png'))
print(f'done in {time.time() - T0:.0f}s')
