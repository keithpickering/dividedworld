"""
It's Curtains, rendered: the two halves' velvet as light and shade to lay over a fabric's color, the swags the same way, and their gold.

  python -I drape.py -- <out-dir> [--samples 64] [--px 2]

1 unit is 1 CSS px at the size the pictures are drawn for (a pleat 100 px wide, a swag 200 by 64); x is right, y is up, z is toward the reader.
The cloth is rendered in a neutral gray and split into two pictures, each alpha alone: `-shade` (black, how much darker than the cloth's flat
tone) and `-light` (white, how much lighter). The page lays them over a fabric's mid color with plain alpha, so one set serves every fabric.
Needs bpy (Blender as a module), numpy and pillow.
"""
import bpy, math, os, sys, tempfile, json
import numpy as np
from PIL import Image

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def opt(name, default):
    return argv[argv.index(name) + 1] if name in argv else default
OUT = argv[0] if argv and not argv[0].startswith('--') else 'out'
SAMPLES = int(opt('--samples', '64'))
PX = float(opt('--px', '2'))
ONLY = set(opt('--only', 'drape,swag,bead,tassel').split(','))
SHADE, LIGHT = float(opt('--shade', '0.85')), float(opt('--light', '0.8'))   # how much of the render's shade and light the pictures keep
TMP = tempfile.mkdtemp()
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(11)

PLEAT, PLEATS = 100, 12
TOP, BODY, HEM, FLOOR = 170, 60, 120, 14     # heights, px: the heading's fan, the run that stretches, the hem, and the floor under it
TILT = math.radians(8)                       # the reader looks a little down, so the hem's wave and a lip of floor show

def reset(transparent):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
    sc.render.film_transparent = transparent
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '16'
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
    w = bpy.data.worlds.new('house'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (1, 0.97, 0.93, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.16
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.clip_end = 3000
    return sc

def lamp(sc, name, energy, rot, angle=20):
    o = bpy.data.objects.new(name, bpy.data.lights.new(name, 'SUN'))
    o.data.energy = energy; o.data.angle = math.radians(angle); o.rotation_euler = [math.radians(a) for a in rot]
    sc.collection.objects.link(o); return o

def velvet(name='velvet'):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.2, 0.2, 0.2, 1); b.inputs['Roughness'].default_value = 0.85
    b.inputs['Sheen Weight'].default_value = 1.0; b.inputs['Sheen Roughness'].default_value = 0.35
    b.inputs['Specular IOR Level'].default_value = 0.15
    return m

def gold(name='gold', bump=0.0, scale=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.95, 0.66, 0.16, 1); b.inputs['Metallic'].default_value = 1.0; b.inputs['Roughness'].default_value = 0.28
    if bump:
        tc = n.new('ShaderNodeTexCoord'); wv = n.new('ShaderNodeTexWave'); wv.inputs['Scale'].default_value = scale; wv.inputs['Distortion'].default_value = 0.0
        wv.bands_direction = 'DIAGONAL'
        l.new(tc.outputs['UV'], wv.inputs['Vector'])
        bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = 1.0
        l.new(wv.outputs['Fac'], bp.inputs['Height']); l.new(bp.outputs['Normal'], b.inputs['Normal'])
    return m

def grid(name, X, Y, Z, mat, sc, uv=None):
    """A smooth-shaded sheet from three arrays of one shape (rows, columns)."""
    r, c = X.shape
    verts = np.stack([X, Y, Z], -1).reshape(-1, 3)
    i = np.arange(r * c).reshape(r, c)
    faces = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new(name); me.from_pydata(verts.tolist(), [], faces.tolist())
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if uv is not None:
        layer = me.uv_layers.new(name='uv'); U, V = uv
        loops = np.zeros(len(me.loops), dtype=np.int32); me.loops.foreach_get('vertex_index', loops)
        flat = np.stack([U.reshape(-1)[loops], V.reshape(-1)[loops]], -1).reshape(-1)
        layer.data.foreach_set('uv', flat)
    me.materials.append(mat); me.update()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o

def shoot(sc, name, w, h, cx, cy, tilt=0.0):
    cam = sc.camera; cam.data.ortho_scale = max(w, h)
    cam.rotation_euler = (-tilt, 0, 0); cam.location = (cx, cy + 800 * math.sin(tilt), 800 * math.cos(tilt))
    sc.render.resolution_x, sc.render.resolution_y = round(w * PX), round(h * PX)
    png = os.path.join(TMP, name + '.png'); sc.render.filepath = png
    bpy.ops.render.render(write_still=True)
    print('rendered', name, flush=True)
    return np.asarray(Image.open(png).convert('RGBA'), dtype=np.float32) / (65535.0 if Image.open(png).mode.startswith('I') else 255.0)

def lum(a):
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]

def split(L, ref, hi):
    """Light and shade against the flat tone `ref`: shade is how far below it, light how far above, up to `hi` times it."""
    shade = np.clip(1 - L / ref, 0, 1) * SHADE
    light = np.clip((L / ref - 1) / (hi - 1), 0, 1) * LIGHT
    return shade, light

def alpha_png(a, rgb, path, mask=None):
    h, w = a.shape
    out = np.zeros((h, w, 4), dtype=np.uint8); out[..., :3] = rgb
    out[..., 3] = np.round(np.clip(a if mask is None else a * mask, 0, 1) * 255)
    Image.fromarray(out, 'RGBA').save(path, quality=88, method=6, exact=False)
    print('wrote', os.path.basename(path), os.path.getsize(path), flush=True)

sizes = {}

# ---------------------------------------------------------------- the halves
def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

if 'drape' in ONLY:
    sc = reset(False)
    lamp(sc, 'key', 4.0, (-30, -46, 0), 34)       # from above and well to the left of the house, so each fold has a lit side and a dark one
    lamp(sc, 'fill', 0.5, (-10, 40, 0), 60)
    sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.1
    H = TOP + BODY + HEM
    W = PLEAT * PLEATS
    xs = np.linspace(-PLEAT, W + PLEAT, (W + 2 * PLEAT) * 2 + 1); ys = np.linspace(0, H, H + 1)       # y = 0 is the hem's edge
    X, Y = np.meshgrid(xs, ys)
    q = np.floor(X / PLEAT).astype(int); q = np.where(X >= W + PLEAT, q - 1, q); t = X / PLEAT - q; p = q % PLEATS
    amp = rng.uniform(30, 44, PLEATS)[p]; skew = rng.uniform(0.78, 1.3, PLEATS)[p]
    w2 = rng.uniform(1.0, 5.5, PLEATS)[p]; f2 = rng.integers(2, 4, PLEATS)[p]; ph = rng.uniform(0, 6.28, PLEATS)[p]
    sway = rng.uniform(-1, 1, PLEATS)[p]
    e = Y; d = H - Y                                                       # px above the hem's edge, px below the heading
    flare = 1 - ss(0, HEM, e)                                              # 1 at the hem's edge, 0 where the run begins
    tt = np.clip(t + 0.05 * sway * flare * np.sin(np.pi * t), 0, 1) ** skew
    body = amp * (1 + 0.22 * flare) * (0.5 - 0.5 * np.cos(2 * np.pi * tt)) + w2 * np.sin(2 * np.pi * f2 * tt + ph) * np.sin(np.pi * tt)
    head = 9 * np.abs(np.sin(np.pi * t * 3)) ** 0.7 + 3
    k = ss(10, TOP - 10, d)
    Z = head * (1 - k) + body * k
    Z += np.where(e < 20, 1.2, 0) - 1.6 * np.exp(-((e - 20) / 1.6) ** 2)     # the hem's turn-up and its stitch line
    grid('cloth', X, Y, Z, velvet(), sc)
    fm = bpy.data.materials.new('floor'); fm.use_nodes = True
    fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.012, 0.01, 0.009, 1)
    fm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.5
    FX, FZ = np.meshgrid(np.array([-200.0, W + 200]), np.array([-80.0, 400]))
    grid('floor', FX, np.full_like(FX, -0.5), FZ, fm, sc)
    full_h = H + FLOOR
    a = shoot(sc, 'drape', W, full_h, W / 2, (H - FLOOR) / 2 * math.cos(TILT), TILT)
    L = lum(a)
    hpx = L.shape[0]
    # rows of the picture, from its top: the heading's fan, the run, the hem with the floor
    cut = lambda px: round(px * PX * math.cos(TILT))
    r_top = cut(TOP); r_body = cut(TOP + BODY)
    ref = float(np.median(L[cut(TOP + 10):cut(TOP + BODY - 10)]))
    hi = float(np.percentile(L, 99.7)) / ref
    shade, light = split(L, ref, hi)
    print('drape ref', ref, 'hi', hi, 'rows', hpx, r_top, r_body, flush=True)
    run = slice(cut(TOP + 20), cut(TOP + 40))
    parts = {'top': (slice(0, r_top), None), 'run': (None, None), 'hem': (slice(r_body, hpx), None)}
    for nm, (rows, _) in parts.items():
        if nm == 'run':
            s = np.repeat(shade[run].mean(0, keepdims=True), 4, 0); l = np.repeat(light[run].mean(0, keepdims=True), 4, 0)
        else:
            s, l = shade[rows].copy(), light[rows].copy()
            prof_s, prof_l = shade[run].mean(0), light[run].mean(0)
            n = s.shape[0]; ramp = round(28 * PX)
            if nm == 'top':      # its last rows meet the run exactly
                wgt = np.clip((np.arange(n) - (n - ramp)) / ramp, 0, 1)[:, None]
            else:                # its first rows meet the run exactly
                wgt = np.clip(1 - np.arange(n) / ramp, 0, 1)[:, None]
            s = s * (1 - wgt) + prof_s[None] * wgt; l = l * (1 - wgt) + prof_l[None] * wgt
        alpha_png(s, (0, 0, 0), os.path.join(OUT, f'drape-{nm}-shade.webp'))
        alpha_png(l, (255, 255, 255), os.path.join(OUT, f'drape-{nm}-light.webp'))
        sizes[f'drape-{nm}'] = [W, s.shape[0] / PX]
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), 'RGBA').save(os.path.join(OUT, 'drape-gray.png'))

# ---------------------------------------------------------------- the swags
SW, SH, SWAGS, RAIL = 200.0, 64.0, 6, 4.5

def cubic(c, t):
    m = 1 - t
    return (m ** 3)[:, None] * c[0] + (3 * m * m * t)[:, None] * c[1] + (3 * m * t * t)[:, None] * c[2] + (t ** 3)[:, None] * c[3]

def edge(n=400):
    """A swag's lower edge, drawing.ts's two cubics of the 100 by 60 box, as points (x 0 to 1, depth 0 to 1 of the swag's height)."""
    P = lambda X, Y: np.array([X / 100, Y / 60])
    a = [P(0, 12), P(1, 34), P(18, 58), P(50, 58)]; b = [P(50, 58), P(82, 58), P(99, 34), P(100, 12)]
    t = np.linspace(0, 1, n)
    return np.concatenate([cubic(a, t), cubic(b, t)[1:]])

if 'swag' in ONLY:
    sc = reset(True)
    lamp(sc, 'key', 3.2, (-38, -16, 0), 14)
    lamp(sc, 'fill', 0.5, (-10, 40, 0), 60)
    E = edge()
    vm, gm, rope = velvet(), gold('gold'), gold('rope', bump=0.9, scale=26.0)
    golds = []; fringes = []
    for i in range(SWAGS):
        x0 = i * SW
        u = np.linspace(0, 1, 201); v = np.linspace(0, 1, 60)
        U, V = np.meshgrid(u, v)
        depth = np.interp(U, E[:, 0], E[:, 1]) * SH
        env = np.sin(np.pi * U) ** 0.6
        folds = rng.uniform(2.6, 3.6); phz = rng.uniform(0, 6.28); lean = rng.uniform(-0.25, 0.25)
        Y = -V * depth
        Z = 10 + 9 * np.sin(np.pi * U) * V + (4.2 * np.sin(2 * np.pi * folds * V ** 0.85 + phz + lean * (U - 0.5) * 6) + 1.3 * np.sin(2 * np.pi * folds * 2.3 * V + phz * 2)) * env * (0.35 + 0.65 * V)
        grid(f'swag{i}', x0 + U * SW, Y, Z, vm, sc)
        # the braid along the lower edge: a tube swept along the same curve
        pts = np.stack([x0 + E[:, 0] * SW, -E[:, 1] * SH], -1)[::4]
        zc = 10 + 9 * np.sin(np.pi * E[::4, 0]) + 1.5
        ang = np.linspace(0, 2 * np.pi, 13)
        tan = np.gradient(pts, axis=0); tan /= np.linalg.norm(tan, axis=1, keepdims=True); nor = np.stack([-tan[:, 1], tan[:, 0]], -1)
        R = 2.4
        TX = pts[:, None, 0] + nor[:, None, 0] * R * np.cos(ang)[None]; TY = pts[:, None, 1] + nor[:, None, 1] * R * np.cos(ang)[None]
        TZ = zc[:, None] + R * np.sin(ang)[None]
        arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        golds.append(grid(f'braid{i}', TX, TY, TZ, rope, sc, uv=(np.repeat(arc[:, None] / 60, 13, 1), np.repeat(ang[None] / 6.28 * 0.2, len(pts), 0))))
        s_arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        fine = np.linspace(0, s_arc[-1], 700)
        fx = np.interp(fine, s_arc, pts[:, 0]); fy = np.interp(fine, s_arc, pts[:, 1]); fz = np.interp(fine, s_arc, zc)
        drop = np.linspace(0, 1, 6)
        ln = 9.5 + rng.uniform(-0.8, 0.8, len(fine))
        FXg = np.repeat(fx[:, None], 6, 1); FYg = fy[:, None] - 1.5 - ln[:, None] * drop[None]
        FZg = fz[:, None] - 1 + 1.1 * np.sin(2 * np.pi * fine / 2.3)[:, None] + 0 * drop[None]
        fringes.append(grid(f'fringe{i}', FXg, FYg, FZg, gm, sc))
    W = SW * SWAGS
    RX, RA = np.meshgrid(np.array([0.0, W]), np.linspace(0, np.pi, 9))
    golds.append(grid('rail', RX, -RAIL / 2 + RAIL / 2 * np.cos(RA), 12 + RAIL * 0.8 * np.sin(RA), gm, sc))
    art_h = SH + 14
    for o in fringes: o.hide_render = True
    def take(name, cloth_seen, gold_seen):
        for o in bpy.data.objects:
            if o.type != 'MESH': continue
            is_gold = o in golds
            o.visible_camera = gold_seen if is_gold else cloth_seen
        return shoot(sc, name, W, art_h, W / 2, -art_h / 2)
    a = take('swag-cloth', True, False)
    L = lum(a) / np.maximum(a[..., 3], 1e-4)
    inside = a[..., 3] > 0.5
    ref = float(np.median(L[inside])); hi = float(np.percentile(L[inside], 99.7)) / ref
    shade, light = split(L, ref, hi)
    print('swag ref', ref, 'hi', hi, flush=True)
    alpha_png(a[..., 3], (255, 255, 255), os.path.join(OUT, 'swag-shape.webp'))
    alpha_png(shade, (0, 0, 0), os.path.join(OUT, 'swag-shade.webp'), a[..., 3])
    alpha_png(light, (255, 255, 255), os.path.join(OUT, 'swag-light.webp'), a[..., 3])
    g = take('swag-gold', False, True)
    Image.fromarray((np.clip(g, 0, 1) * 255).astype(np.uint8), 'RGBA').save(os.path.join(OUT, 'swag-gold.webp'), quality=90, method=6)
    for o in bpy.data.objects:
        if o.type == 'MESH': o.hide_render = o not in fringes; o.visible_camera = True
    f = shoot(sc, 'swag-fringe', W, art_h, W / 2, -art_h / 2)
    Image.fromarray((np.clip(f, 0, 1) * 255).astype(np.uint8), 'RGBA').save(os.path.join(OUT, 'swag-fringe.webp'), quality=90, method=6)
    sizes['swag'] = [W, art_h]

# ---------------------------------------------------------------- a bead
if 'bead' in ONLY:
    sc = reset(True)
    lamp(sc, 'key', 3.2, (-38, -16, 0), 14)
    lamp(sc, 'fill', 0.8, (-10, 40, 0), 60)
    sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.5
    bpy.ops.mesh.primitive_uv_sphere_add(radius=10, segments=48, ring_count=24, location=(0, 0, 0))
    o = bpy.context.object; o.data.materials.append(gold('bead')); bpy.ops.object.shade_smooth()
    old = PX; PX = 2.0
    b = shoot(sc, 'bead', 24, 24, 0, 0); PX = old
    Image.fromarray((np.clip(b, 0, 1) * 255).astype(np.uint8), 'RGBA').save(os.path.join(OUT, 'bead.webp'), quality=92, method=6)
    sizes['bead'] = [24, 24]

if 'tassel' in ONLY:
    sc = reset(True)
    lamp(sc, 'key', 3.2, (-38, -16, 0), 14)
    lamp(sc, 'fill', 0.8, (-10, 40, 0), 60)
    sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.5
    # a lathe: a ball, a neck, a flared skirt of cords; y down from 0 to -30
    prof = [(0.01, 0), (2.6, -0.8), (4.2, -3), (4.6, -5), (4.0, -7.4), (2.4, -9), (2.2, -10.5), (3.4, -11.5), (3.6, -13), (4.4, -20), (5.6, -29), (0.01, -29.2)]
    py = np.array([p[1] for p in prof], float); pr = np.array([p[0] for p in prof], float)
    yy = np.linspace(0, -29.2, 120); rr = np.interp(-yy, -py, pr)
    th = np.linspace(0, 2 * np.pi, 97)
    cords = np.where(yy[:, None] < -12.5, 1 + 0.09 * np.sin(th[None] * 16), 1)
    grid('tassel', (rr[:, None] * cords) * np.cos(th)[None], np.repeat(yy[:, None], 97, 1), (rr[:, None] * cords) * np.sin(th)[None], gold('tg'), sc)
    old = PX; PX = 3.0
    b = shoot(sc, 'tassel', 16, 32, 0, -15); PX = old
    Image.fromarray((np.clip(b, 0, 1) * 255).astype(np.uint8), 'RGBA').save(os.path.join(OUT, 'tassel.webp'), quality=92, method=6)
    sizes['tassel'] = [16, 32]

json.dump(sizes, open(os.path.join(OUT, 'sizes.json'), 'w'), indent=1)
