"""Graffiti's spray can, rendered (Blender as a Python module: pip install bpy pillow numpy; python -I can.py <out folder> [--samples N] [--px N] [--n N]).

A sheet of n by n poses, as the sponge's is: the can held at the wall with its nozzle at the pointer, row = the pointer's height in the post, column =
its width, the can leaning away from the post's middle. The can's paint (its body and the ring under its nozzle) is rendered in a neutral gray and
split, so the page gives it any color with no blending:
  can-paint.webp  white where the paint is (alpha): the page fills its color through this as a mask
  can-over.webp   everything else, drawn over that color: the metal and the nozzle as rendered, and over the paint its shade (black, alpha) and its
                  shine (white, alpha)
A cell is CELL px square at 2x; the nozzle's tip is at the same point of every cell (printed in can.json)."""
import json, math, sys
import bpy, numpy as np
from PIL import Image

def opt(name, default):
    return type(default)(sys.argv[sys.argv.index(name) + 1]) if name in sys.argv else default
OUT = sys.argv[1]
SAMPLES, PX, N = opt('--samples', 48), opt('--px', 144), opt('--n', 5)
REF = 0.5      # the tone the paint is rendered in
TIP = (0.5, 0.12)  # where the nozzle's tip sits in a cell, as shares of it

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
    sc.render.resolution_x = sc.render.resolution_y = PX; sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.75, 0.78, 0.85, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.42
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = 7.0; cam.location = (0, -20, 0); cam.rotation_euler = (math.pi / 2, 0, 0)
    for name, energy, rot, ang in (('key', 2.1, (math.radians(50), 0, math.radians(-38)), 18), ('fill', 0.5, (math.radians(70), 0, math.radians(60)), 40)):
        l = bpy.data.objects.new(name, bpy.data.lights.new(name, 'SUN')); sc.collection.objects.link(l)
        l.data.energy = energy; l.data.angle = math.radians(ang); l.rotation_euler = rot
    return sc

def mat(name, color, metallic, rough, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Metallic'].default_value = metallic; b.inputs['Roughness'].default_value = rough
    if emit is not None:
        b.inputs['Base Color'].default_value = (0, 0, 0, 1); b.inputs['Roughness'].default_value = 1
        b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = 1
    return m

def lathe(name, profile, m, parent, seg=64):
    """A solid of revolution about z from (radius, z) pairs."""
    verts, faces = [], []
    for r, z in profile:
        for k in range(seg):
            a = 2 * math.pi * k / seg
            verts.append((r * math.cos(a), r * math.sin(a), z))
    for i in range(len(profile) - 1):
        for k in range(seg):
            a, b = i * seg + k, i * seg + (k + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); o.data.materials.append(m); o.parent = parent
    return o

def arc(r0, z0, r1, z1, n=10, bulge=1):
    """A quarter round from (r0, z0) to (r1, z1)."""
    out = []
    for i in range(n + 1):
        t = i / n * math.pi / 2
        out.append((r1 + (r0 - r1) * math.cos(t), z0 + (z1 - z0) * math.sin(t)) if bulge > 0 else (r0 + (r1 - r0) * math.sin(t), z1 + (z0 - z1) * math.cos(t)))
    return out

def build(paint, metal, plastic, dark):
    """The can, its nozzle's tip at the origin, its body hanging down -z."""
    root = bpy.data.objects.new('can', None); bpy.context.scene.collection.objects.link(root)
    top = -0.55   # the shoulder's top
    lathe('nozzle', [(0, 0.0), (0.2, 0.0), (0.24, -0.04), (0.24, -0.34), (0.2, -0.36), (0.2, top)], plastic, root)
    lathe('spout', [(0, 0), (0.05, 0), (0.05, -0.01), (0, -0.01)], dark, root).location = (0, -0.235, -0.13)
    bpy.data.objects['spout'].rotation_euler = (math.pi / 2, 0, 0)
    lathe('cup', [(0.2, top + 0.02), (0.42, top + 0.02)] + arc(0.42, top + 0.02, 0.5, top - 0.06, 6) + [(0.5, top - 0.1)], metal, root)
    lathe('ring', [(0.5, top - 0.08), (0.62, top - 0.1), (0.62, top - 0.2), (0.5, top - 0.22)], paint, root)
    lathe('dome', [(0.5, top - 0.2)] + arc(0.5, top - 0.2, 1.0, top - 0.75, 12) + [(1.03, top - 0.78), (1.03, top - 0.86), (1.0, top - 0.88)], metal, root)
    lathe('body', [(1.0, top - 0.86), (1.0, -3.3)], paint, root)
    lathe('label', [(1.0, -3.3), (1.012, -3.32), (1.012, -4.38), (1.0, -4.4)], plastic, root)
    lathe('stripe', [(1.014, -3.7), (1.02, -3.72), (1.02, -3.98), (1.014, -4.0)], dark, root)
    lathe('base', [(1.0, -4.4), (1.0, -5.35)], paint, root)
    lathe('foot', [(1.0, -5.33), (1.03, -5.36), (1.03, -5.46), (0.97, -5.5), (0.86, -5.47), (0.7, -5.3), (0, -5.16)], metal, root)
    return root

def shoot(sc, path):
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)
    return np.asarray(Image.open(path).convert('RGBA'), np.float32) / 255

def lum(a):
    return a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722

def main():
    sheets = {'paint': np.zeros((N * PX, N * PX, 4), np.float32), 'over': np.zeros((N * PX, N * PX, 4), np.float32)}
    for kind in ('beauty', 'mask'):
        sc = reset()
        if kind == 'beauty':
            paint, metal = mat('paint', (REF, REF, REF), 0.0, 0.28), mat('metal', (0.82, 0.84, 0.88), 1.0, 0.22)
            plastic, dark = mat('plastic', (0.92, 0.92, 0.9), 0.0, 0.4), mat('dark', (0.03, 0.03, 0.03), 0.0, 0.6)
        else:
            paint = mat('paint', (0, 0, 0), 0, 1, emit=(1, 1, 1)); metal = plastic = dark = mat('off', (0, 0, 0), 0, 1, emit=(0, 0, 0))
            sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0
            for o in list(sc.objects):
                if o.type == 'LIGHT': bpy.data.objects.remove(o)
            sc.cycles.samples = 16; sc.cycles.use_denoising = False
        can = build(paint, metal, plastic, dark)
        # The tip sits at TIP in every cell: the camera looks along +y at the origin's plane, so shift the camera.
        s = sc.camera.data.ortho_scale
        sc.camera.location = ((0.5 - TIP[0]) * s, -20, -(0.5 - TIP[1]) * s)
        for row in range(N):
            for col in range(N):
                u, v = (col / (N - 1) - 0.5) * 2, (row / (N - 1) - 0.5) * 2
                # Held at the wall: its foot toward the reader and a little down, leaning away from the post's middle.
                lean_out = math.radians(-26 * u)          # roll in the screen's plane: the foot swings left at the left of the post
                toward = math.radians(-26 + 8 * v)       # pitch: the foot toward the reader, more at the top of the post; small enough that the body always shows
                turn = math.radians(-22 * u)              # the nozzle turned to face the wall's middle
                can.rotation_euler = (toward, lean_out, turn)
                a = shoot(sc, f'{OUT}/_{kind}.png')
                y0, x0 = row * PX, col * PX
                if kind == 'beauty': sheets['beauty_%d_%d' % (row, col)] = a
                else:
                    b = sheets.pop('beauty_%d_%d' % (row, col)); m = a[..., 0] * a[..., 3]
                    sheets['paint'][y0:y0 + PX, x0:x0 + PX] = np.dstack([np.ones_like(m)] * 3 + [m * b[..., 3]])
                    # Over the paint: darker than REF is black at that alpha, lighter is white. Elsewhere: the render itself.
                    L = lum(b); ref = REF ** (1 / 2.2)
                    shade = np.clip((ref - L) / ref, 0, 1) * 0.92; shine = np.clip((L - ref) / (1 - ref), 0, 1)
                    pa = np.where(L < ref, shade, shine); pc = np.where(L < ref, 0.0, 1.0)
                    alpha = b[..., 3] * ((1 - m) + m * pa)
                    rgb = (b[..., :3] * (1 - m)[..., None] + pc[..., None] * (m * pa)[..., None]) / np.maximum(1e-6, ((1 - m) + m * pa))[..., None]
                    sheets['over'][y0:y0 + PX, x0:x0 + PX] = np.dstack([np.clip(rgb, 0, 1), alpha])
        if kind == 'beauty':
            continue
    for name in ('paint', 'over'):
        Image.fromarray((np.clip(sheets[name], 0, 1) * 255).astype(np.uint8), 'RGBA').save(f'{OUT}/can-{name}.webp', quality=90, method=6)
    json.dump({'cell': PX, 'n': N, 'tip': TIP}, open(f'{OUT}/can.json', 'w'))
    print('can.json:', json.dumps({'cell': PX, 'n': N, 'tip': {'x': TIP[0], 'y': TIP[1]}}))

main()
