"""The ears family: what goes on the wearer's ears. The plan is docs/plans/2026-12-19-scripted-gear-plan.md (Task 10);
the how-to is ../../gear/README.md.

`params`:

- `shape`: "headphones" (closed over-ear cups on a padded band) or "earpiece" (a wireless phone earpiece with a boom,
  worn on the wearer's right ear).
- `color`: "#rrggbb", the recolorable part: the headphones' cups (`shell-left`, `shell-right`) and `band`, or the
  earpiece's `pod`, `boom` and `mic-tip`. They share one material, `paint`, so recoloring any one turns them all.

A part that sits on an ear is made in the frame `place.on` gives it there: +Z out of the ear, +Y up, and +X toward the
back of the head on the left ear but toward the front on the right one.
"""
import math

import bpy
from mathutils import Matrix, Vector


# ---------------------------------------------------------------- the ears

def ear(kit, side):
    """The outermost point of the wearer's left (side 1) or right (side -1) ear."""
    return Vector(kit.mannequin.places()['ear-left' if side > 0 else 'ear-right'])


def on_ear(kit, part, side):
    """Set a part on an ear, facing straight out. `place.on` aims at the middle of the head's bounds, so the ear's angle
    is taken from there."""
    head = kit.mannequin.build().head
    xs, _, zs = zip(*head.bound_box)
    at = ear(kit, side)
    around = math.degrees(math.atan2(at.y, at.x - (min(xs) + max(xs)) / 2))
    return kit.place.on(part, head, around, (at.z - min(zs)) / (max(zs) - min(zs)))


# ---------------------------------------------------------------- meshes

def mesh(name, verts, faces, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(mat)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def join(name, pieces, mat):
    """One mesh from several (verts, faces), so a detail with many bits is one thing to place and to move."""
    verts, faces = [], []
    for v, f in pieces:
        start = len(verts)
        verts += v
        faces += [tuple(start + i for i in face) for face in f]
    return mesh(name, verts, faces, mat)


def rings(rows, shut=False):
    """Faces between successive closed rows of equally many points. `shut` joins the last row to the first; else each
    end is capped."""
    n = len(rows[0])
    verts = [p for row in rows for p in row]
    faces = []
    for j in range(len(rows) if shut else len(rows) - 1):
        a, b = j * n, ((j + 1) % len(rows)) * n
        faces += [(a + i, a + (i + 1) % n, b + (i + 1) % n, b + i) for i in range(n)]
    if not shut:
        faces.append(tuple(range(n))[::-1])
        faces.append(tuple(range(len(verts) - n, len(verts))))
    return verts, faces


def power(v, k):
    return math.copysign(abs(v) ** k, v)


def oval(t, hx, hy, p=2.4):
    """A rounded oval (a superellipse): 2 is an ellipse, more is squarer."""
    return hx * power(math.cos(t), 2 / p), hy * power(math.sin(t), 2 / p)


def spline(points, u):
    """Catmull-Rom through `points`, u from 0 to 1."""
    n = len(points) - 1
    i = min(int(u * n), n - 1)
    t = u * n - i
    a, b, c, d = (Vector(points[max(0, min(n, i + k))]) for k in (-1, 0, 1, 2))
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)


def smooth(points, steps):
    return [spline(points, i / steps) for i in range(steps + 1)]


def lathe(profile, hx, hy, p=2.4, segments=96, at=(0.0, 0.0)):
    """A solid turned from `profile`, rows of (scale of the oval, z), from the back's middle to the front's. Its two
    ends at scale 0 are closed by a last ring too small to see."""
    rows = []
    for s, z in profile:
        s = max(s, 0.004)
        rows.append([Vector((at[0] + x, at[1] + y, z)) for x, y in
                     (oval(2 * math.pi * i / segments, hx * s, hy * s, p) for i in range(segments))])
    return rings(rows)


def tube(path, radius, sides=16):
    """A round tube along a closed flat path (one height, any shape)."""
    up, rows = Vector((0, 0, 1)), []
    for i, c in enumerate(path):
        along = (path[(i + 1) % len(path)] - path[i - 1]).normalized()
        out = along.cross(up).normalized()
        rows.append([c + (out * math.cos(a) + up * math.sin(a)) * radius
                     for a in (2 * math.pi * j / sides for j in range(sides))])
    return rings(rows, shut=True)


def torus(hx, hy, z, radius, p=2.4, segments=96):
    """A thin rounded ring following an oval."""
    return tube([Vector((*oval(2 * math.pi * i / segments, hx, hy, p), z)) for i in range(segments)], radius)


def sweep(path, width_axis, half_width, half_thick, p=2.6, round_ends=0.04):
    """A strap or bar along `path`: a rounded rectangle `half_width` along `width_axis` and `half_thick` across it (each
    a number or a function of 0 to 1), its ends rounded off over `round_ends` of its length."""
    last = len(path) - 1
    rows = []
    for i, c in enumerate(path):
        t = i / last
        along = (path[min(i + 1, last)] - path[max(i - 1, 0)]).normalized()
        a = Vector(width_axis)
        a = (a - along * a.dot(along)).normalized()
        b = along.cross(a)
        edge = min(1.0, min(t, 1 - t) / round_ends) if round_ends else 1.0
        fall = 0.35 + 0.65 * math.sqrt(max(0.0, 1 - (1 - edge) ** 2))
        w = (half_width(t) if callable(half_width) else half_width) * fall
        h = (half_thick(t) if callable(half_thick) else half_thick) * fall
        rows.append([c + a * u + b * v for u, v in (oval(2 * math.pi * j / 32, w, h, p) for j in range(32))])
    return rings(rows)


def arm(name, points, width_axis, half_width, half_thick, mat, steps=80, **kw):
    return mesh(name, *sweep(smooth(points, steps), width_axis, half_width, half_thick, **kw), mat)


# ---------------------------------------------------------------- headphones

CUP_X, CUP_Z = 0.32, 0.38           # a shell's half sizes
CUP_DEEP = 0.16        # straight wall added to a shell's depth: enough for the far cup to show past the head
BAND_END = (1.265, 0.50)            # (|y|, z) where the band hands over to its slider
YOKE_Y = 1.25
YOKE_X = 0.352                      # how far before and behind the cup's middle the yoke's arms pass
# The sliders and the band's ends sit a little ahead of the cups' middle, so more of their far side shows past the
# wearer's head in a three-quarter view.
SLIDER_X = -0.035


def cushion(kit, side, name, mat):
    """A fat leather ring round the ear. It reaches well inside the skull, and the wearer cuts that away, so no gap
    shows between it and the head however the head curves there."""
    sides, n = 40, 120
    rows = []
    for i in range(n):
        t = 2 * math.pi * i / n
        x, y = oval(t, 0.228, 0.305)
        ox, oy = Vector((x / 0.228 ** 2, y / 0.305 ** 2)).normalized()
        row = []
        for j in range(sides):
            a = 2 * math.pi * j / sides
            r = 0.126 * power(math.cos(a), 0.8)
            z = power(math.sin(a), 0.8)
            z = -0.035 + z * (0.125 if z > 0 else 0.15)
            row.append(Vector((x + ox * r, y + oy * r, z)))
        rows.append(row)
    ob = mesh(name, *rings(rows, shut=True), mat)
    on_ear(kit, ob, side)
    return ob


def headphones(kit, p):
    m = kit.materials.material
    paint = dimmed(m('plastic-gloss', p.get('color', '#c81e28'), name='paint'), 0.15)
    leather = m('leather', '#201d20', size=0.05, bump=0.45, name='cushion leather')
    silver = m('metal-silver', '#c4cad2', shine=0.9, name='silver')
    face = m('metal-silver', '#aab2bd', roughness=0.34, shine=0.7, name='plate silver')
    dark = m('plastic-matte', '#17181c', name='dark plastic')
    # The library leather's waxy coat puts one hard white patch on the fat of a ring; a cushion is softer than that.
    skin = next(n for n in leather.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    skin.inputs['Coat Weight'].default_value = 0.0
    skin.inputs['Specular IOR Level'].default_value = 0.35
    parts = []

    for side, name in ((1, 'left'), (-1, 'right')):
        parts.append(cushion(kit, side, f'cushion-{name}', leather))

        # Steep, boxy walls: in a three-quarter view the far cup's wall is what shows past the wearer, as a crescent.
        wall = [(0, 0.055), (0.90, 0.058), (0.96, 0.07), (0.985, 0.092), (1.0, 0.125), (1.03, 0.19), (1.03, 0.24)]
        front = [(1.0, 0.132), (0.98, 0.17), (0.945, 0.201), (0.875, 0.226), (0.79, 0.238), (0.73, 0.238),
                 (0.70, 0.228), (0.675, 0.202), (0.65, 0.194), (0.35, 0.194), (0, 0.194)]
        shell = mesh(f'shell-{name}', *lathe(wall + [(s, z + CUP_DEEP) for s, z in front], CUP_X, CUP_Z, p=3.0), paint)
        on_ear(kit, shell, side)
        # A silver seam where the shell meets the cushion, and a band round the wall that breaks up its depth and gives
        # the far cup's crescent an edge of metal.
        seam = join(f'seam-{name}', [torus(CUP_X * 0.965, CUP_Z * 0.965, 0.072, 0.015, p=3.0),
                                     torus(CUP_X * 1.03, CUP_Z * 1.03, 0.215, 0.014, p=3.0)], silver)
        on_ear(kit, seam, side)

        plate = mesh(f'plate-{name}', *lathe(
            [(0, -0.006), (0.97, -0.006), (1.0, 0.008), (0.99, 0.024), (0.93, 0.034), (0.7, 0.043), (0.4, 0.049),
             (0, 0.052)], CUP_X * 0.55, CUP_Z * 0.55), face)
        kit.place.on(plate, shell, side * 90, 0.5)
        ring = mesh(f'ring-{name}', *torus(CUP_X * 0.615, CUP_Z * 0.615, 0.022, 0.022), silver)
        kit.place.on(ring, shell, side * 90, 0.5)
        # A ring of small holes and one boss in the middle: enough to read as machined, and no mark of anyone's.
        bits = [lathe([(0, -0.012), (1.0, -0.012), (0.95, -0.004), (0.6, 0.0), (0, 0.001)], 0.017, 0.017, p=2,
                      segments=20, at=(0.098 * math.cos(2 * math.pi * k / 10), 0.12 * math.sin(2 * math.pi * k / 10)))
                for k in range(10)]
        holes = join(f'holes-{name}', bits, dark)
        kit.place.on(holes, plate, side * 90, 0.5)
        boss = mesh(f'boss-{name}', *lathe([(0, -0.005), (1.0, -0.002), (0.93, 0.01), (0.65, 0.018), (0, 0.022)],
                                           0.045, 0.052, p=2, segments=48), silver)
        kit.place.on(boss, plate, side * 90, 0.5)
        parts += [shell, seam, plate, ring, holes, boss]

        # The yoke: a fork over the cup's top, pinned to its front and back, hung from the band by a slider.
        x, _, z = ear(kit, side)
        y = side * YOKE_Y
        # Square-shouldered and reaching nearly to the band: the far fork's front arm then shows past the wearer's head
        # as high as the band's far end, and the two read as one piece.
        half = [(YOKE_X, -0.01), (YOKE_X, 0.27), (YOKE_X - 0.025, 0.46), (0.23, 0.545), (0.10, 0.57)]
        fork = ([(x - dx, y, z + dz) for dx, dz in half] + [(SLIDER_X, y, z + 0.575)]
                + [(x + dx, y, z + dz) for dx, dz in reversed(half)])
        parts.append(arm(f'yoke-{name}', fork, (0, 1, 0), 0.040, 0.032, silver, steps=96))
        for where, way in (('back', -1), ('front', 1)):
            # A pin from the arm into the shell's side, under a round cap.
            pin = lathe([(0, -0.11), (0.55, -0.11), (0.55, -0.012), (1.0, 0.0), (1.0, 0.034), (0.85, 0.05),
                         (0.45, 0.058), (0, 0.06)], 0.062, 0.062, p=2, segments=40)
            turn = Matrix.Rotation(way * math.pi / 2, 3, 'Y')
            at = Vector((x + way * (YOKE_X + 0.002), y, z))
            parts.append(mesh(f'pin-{where}-{name}', [turn @ v + at for v in pin[0]], pin[1], silver))

        end_y, end_z = BAND_END
        top = z + 0.575
        parts.append(arm(f'slider-{name}', [(SLIDER_X, side * YOKE_Y, top - 0.02),
                                             (SLIDER_X, side * (end_y + 0.002), end_z + 0.05)],
                         (1, 0, 0), 0.10, 0.036, silver, steps=12))
        parts.append(arm(f'collar-{name}', [(SLIDER_X, side * (end_y + 0.015), end_z - 0.035),
                                             (SLIDER_X, side * (end_y - 0.018), end_z + 0.085)],
                         (1, 0, 0), 0.155, 0.068, dark, steps=16, p=3.2, round_ends=0.25))

    # The band: one arc from slider to slider, from the sliders' x to -0.05 at its top.
    half = [(0.0, 1.19), (0.34, 1.164), (0.66, 1.07), (0.97, 0.915), (1.175, 0.725), (BAND_END[0] - 0.01, BAND_END[1])]
    points = ([(SLIDER_X - (SLIDER_X + 0.05) * (1 - (y / BAND_END[0]) ** 2), -y, z) for y, z in reversed(half[1:])]
              + [(SLIDER_X - (SLIDER_X + 0.05) * (1 - (y / BAND_END[0]) ** 2), y, z) for y, z in half])
    band = arm('band', points, (1, 0, 0), lambda t: 0.135 + 0.025 * math.sin(math.pi * t), 0.056, paint, steps=160,
               p=2.0, round_ends=0.025)
    parts.append(band)
    # The padding hangs just under the middle of the band and rests on the crown.
    path = smooth(points, 200)[48:153]
    under = []
    for i, c in enumerate(path):
        along = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        down = along.cross(Vector((1, 0, 0))).normalized()
        down = down if down.z < 0 else -down
        under.append(c + down * 0.080)
    parts.append(mesh('band-pad', *sweep(under, (1, 0, 0), 0.138, 0.047, p=2.4, round_ends=0.16), leather))
    return parts, (0.0, 0.0, kit.mannequin.BAND_Z)


# ---------------------------------------------------------------- the earpiece

POD = (0.205, 0.150, 0.085)         # the pod's half sizes
POD_Z, POD_TURN = 0.05, -24.0       # its middle's height off the ear, and the lean of its long axis toward the mouth


def pebble(rx, ry, rz, z0=0.0, turn=0.0, n=64, m=96):
    """A smooth pebble: a squarish ellipsoid about (0, 0, z0), its long axis turned `turn` degrees."""
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    rows = []
    for j in range(n + 1):
        v = -math.pi / 2 + math.pi * j / n
        ring = max(abs(math.cos(v)) ** 0.9, 0.004)
        row = []
        for i in range(m):
            x, y = oval(2 * math.pi * i / m, rx * ring, ry * ring)
            row.append(Vector((x * c - y * s, x * s + y * c, z0 + rz * power(math.sin(v), 0.9))))
        rows.append(row)
    return rings(rows)


def dimmed(mat, factor):
    """A gloss material with its painted window turned down: in full it washes a face that looks up to pink or white,
    and the color no longer reads."""
    nt = mat.node_tree
    strength = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Emission Strength']
    mul = nt.nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    nt.links.new(strength.links[0].from_socket, mul.inputs[0])
    mul.inputs[1].default_value = factor
    nt.links.new(mul.outputs[0], strength)
    return mat


def lit(mat, strength):
    """The material glowing in its own color."""
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    nt.links.new(bsdf.inputs['Base Color'].links[0].from_socket, bsdf.inputs['Emission Color'])
    for link in list(bsdf.inputs['Emission Strength'].links):
        nt.links.remove(link)
    bsdf.inputs['Emission Strength'].default_value = strength
    return mat


def earpiece(kit, p):
    m = kit.materials.material
    paint = m('plastic-gloss', p.get('color', '#aebccb'), name='paint')
    silver = m('metal-silver', '#d8dde4', name='silver')
    dark = m('plastic-matte', '#1b1d22', name='dark plastic')
    cap = m('plastic-gloss', '#22252c', name='button plastic')
    led = lit(m('plastic-gloss', '#0057ff', name='light plastic'), 1.1)

    pod = mesh('pod', *pebble(*POD, z0=POD_Z, turn=POD_TURN), paint)
    on_ear(kit, pod, -1)
    # A chrome seam round the pod's face.
    lean = Matrix.Rotation(math.radians(POD_TURN), 3, 'Z')
    trim = [lean @ Vector((*oval(2 * math.pi * i / 96, POD[0] * 0.79, POD[1] * 0.79), POD_Z + POD[2] * 0.76))
            for i in range(96)]
    seam = mesh('pod-seam', *tube(trim, 0.011, sides=14), silver)
    on_ear(kit, seam, -1)

    button = mesh('button', *lathe([(0, -0.012), (1.0, -0.008), (0.96, 0.012), (0.75, 0.022), (0, 0.027)],
                                   0.052, 0.052, p=2, segments=48), cap)
    kit.place.on(button, pod, -90, 0.47)
    button_ring = mesh('button-ring', *torus(0.064, 0.064, 0.006, 0.014, p=2, segments=64), silver)
    kit.place.on(button_ring, pod, -90, 0.47)
    light = mesh('light', *lathe([(0, -0.012), (1.0, -0.004), (0.9, 0.01), (0.6, 0.02), (0, 0.025)],
                                 0.033, 0.033, p=2, segments=32), led)
    kit.place.on(light, pod, -104, 0.79)

    # The boom: out of the pod's lower front, along the cheek toward the mouth, a finger's breadth off the face.
    points = [(0.0, -0.965, -0.17), (0.17, -0.945, -0.255), (0.36, -0.875, -0.365), (0.55, -0.785, -0.465)]
    boom = arm('boom', points, (0, 0, 1), lambda t: 0.066 - 0.026 * t, lambda t: 0.050 - 0.019 * t, paint, p=2.2)
    collar = arm('boom-collar', [spline(points, 0.20), spline(points, 0.27)], (0, 0, 1), 0.066, 0.052, silver,
                 steps=8, p=2.2, round_ends=0.2)
    way = (Vector(points[-1]) - Vector(points[-2])).normalized()
    tip_at = Vector(points[-1]) + way * 0.03
    tip = mesh('mic-tip', *pebble(0.092, 0.060, 0.052, n=40, m=64), paint)
    tip.matrix_world = (Matrix.Translation(tip_at)
                        @ Matrix((way, way.cross(Vector((0, 0, 1))).normalized().cross(way),
                                  way.cross(Vector((0, 0, 1))).normalized())).transposed().to_4x4())
    bpy.context.view_layer.update()
    # The mic: a dark slotted face on the tip's outer side.
    mic = mesh('mic', *lathe([(0, -0.016), (1.0, -0.006), (0.92, 0.004), (0, 0.006)], 0.048, 0.033, p=2.6, segments=40),
               dark)
    kit.place.on(mic, tip, -90, 0.5)
    slots = join('mic-slots', [lathe([(0, -0.006), (1.0, 0.0), (0.7, 0.006), (0, 0.007)], 0.006, 0.020, p=3,
                                     segments=16, at=(x, 0.0)) for x in (-0.022, 0.0, 0.022)], silver)
    kit.place.on(slots, mic, -90, 0.5)

    # The hook: over the top of the ear and down behind it.
    hook = arm('ear-hook', [(-0.09, -0.945, 0.0), (-0.075, -0.925, 0.12), (-0.15, -0.885, 0.175),
                            (-0.25, -0.87, 0.10), (-0.305, -0.865, -0.08), (-0.29, -0.865, -0.27),
                            (-0.19, -0.875, -0.385)], (0, 1, 0), 0.028, 0.036, dark, steps=96, p=2.2, round_ends=0.08)

    # The pivot is at the ear, not on the head's axis: the engine needs it inside every picture, and the front picture
    # of an earpiece does not reach the axis.
    return [pod, seam, button, button_ring, light, boom, collar, tip, mic, slots, hook], tuple(ear(kit, -1))


SHAPES = {'headphones': headphones, 'earpiece': earpiece}


def build(params, kit):
    shape = params.get('shape')
    if shape not in SHAPES:
        raise ValueError(f'ears has no shape {shape!r}; its shapes are {", ".join(SHAPES)}')
    parts, at = SHAPES[shape](kit, params)
    pivot = bpy.data.objects.new('pivot', None)
    pivot.location = at
    bpy.context.scene.collection.objects.link(pivot)
    return parts
