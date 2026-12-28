"""Eyewear: round wire glasses, aviators, 3D glasses, taped nerd glasses and a monocle, worn on the head at `bridge`.

`params`:
  "shape": one of round-glasses, aviators, 3d-glasses, nerd-glasses, monocle (required)
  "metal": the wire's color (round-glasses, aviators, monocle)
  "tint": the lenses' color (all but 3d-glasses, whose lenses are red and cyan)
  "alpha": how much the lenses hide, 0 to 1 (round-glasses, aviators, nerd-glasses, monocle)
  "frame": the frame's color (nerd-glasses)

Frame: the front is +X, +Y is the wearer's left, and the pivot is on the head's axis at the bridge of the nose, except
the monocle's, which is in the middle of its lens: it is worn off the axis, so a pivot there would be outside its
pictures, and turning the piece would carry it off the eye. The front of a pair of glasses is flat, in the plane
x = FRONT, clear of the face; temples run back outside the head and hook behind the ears, so the holdout head cuts the
far one out. A lens is one object, unrotated, facing +X (the lens material paints its highlight by the object's bounding
box). Outlines are (u, v) pairs for the wearer's left lens, u outward and v up from the lens's middle; the right lens
mirrors them.

Objects a color variant recolors: `lens-left` and `lens-right` (the monocle's is `lens`), and on the nerd glasses the
plastic, `rim-*`, `bridge`, `temple-*` and `hinge-*`, but not the `tape*`.
"""
import colorsys
import math

import bmesh
import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

FRONT = 1.0                             # the plane of a frame's front, just clear of the face and nose
EYE = -0.01                             # the height of a lens's middle: the eyes
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
SIDES = (('left', 1), ('right', -1))
MONOCLE = (FRONT, 0.39, EYE)            # the middle of the monocle's lens, over the wearer's left eye


# ---------------------------------------------------------------- curves and meshes

def spline(points, steps=8, closed=False):
    """Catmull-Rom through `points` (any length of tuple), `steps` to a span."""
    n = len(points)
    out = []
    for i in range(n if closed else n - 1):
        p = [points[(i + k) % n] if closed else points[min(max(i + k, 0), n - 1)] for k in (-1, 0, 1, 2)]
        for s in range(steps):
            t = s / steps
            out.append(tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t
                                    + (3 * b - a - 3 * c + d) * t ** 3) for a, b, c, d in zip(*p)))
    if not closed:
        out.append(tuple(points[-1]))
    return out


def obj(name, verts, faces, mat, smooth=True, outward=True):
    """A mesh object at the origin. `outward` turns a closed mesh's normals out."""
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    if outward:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
    me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons))
    if smooth:
        me.set_sharp_from_angle(angle=math.radians(50))
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def sweep(name, points, a, mat, b=None, ref=X, closed=False, square=2.0, segments=20):
    """A bar along `points`. Its section is a superellipse (`square` 2 is round, more is boxier): half-size `a` across
    the path and square to `ref`, `b` toward `ref`. `a` and `b` are numbers or functions of the way along, 0 to 1."""
    pts = [Vector(p) for p in points]
    n = len(pts)
    b = a if b is None else b
    verts, faces = [], []
    for i, p in enumerate(pts):
        t = (pts[(i + 1) % n if closed else min(i + 1, n - 1)] - pts[(i - 1) % n if closed else max(i - 1, 0)]).normalized()
        side = ref.cross(t).normalized()
        depth = t.cross(side)
        u = i / (n if closed else n - 1)
        ra, rb = (r(u) if callable(r) else r for r in (a, b))
        for j in range(segments):
            q = 2 * math.pi * j / segments
            c, s = math.cos(q), math.sin(q)
            k = 2 / square
            verts.append(p + side * (ra * math.copysign(abs(c) ** k, c)) + depth * (rb * math.copysign(abs(s) ** k, s)))
    for i in range(n if closed else n - 1):
        j0, j1 = i * segments, (i + 1) % n * segments
        for j in range(segments):
            faces.append((j0 + j, j1 + j, j1 + (j + 1) % segments, j0 + (j + 1) % segments))
    if not closed:
        faces.append(tuple(range(segments)))
        faces.append(tuple(range(n * segments - 1, (n - 1) * segments - 1, -1)))
    return obj(name, verts, faces, mat)


def ball(name, at, radii, mat):
    """An ellipsoid with its origin at its middle."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
    verts = [(v.co.x * radii[0], v.co.y * radii[1], v.co.z * radii[2]) for v in bm.verts]
    faces = [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    ob = obj(name, verts, faces, mat)
    ob.location = at
    return ob


def block(name, lo, hi, mat, bevel=0.01):
    """A box from `lo` to `hi` about its own origin, its edges rounded."""
    verts = [(x, y, z) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    ob = obj(name, verts, faces, mat)
    mod = ob.modifiers.new('Bevel', 'BEVEL')
    mod.width, mod.segments = bevel, 3
    return ob


def lens(name, center, outline, mat, side, dome=0.035, inset=1.0, rings=14):
    """A shallow dome filling `outline` (times `inset`), facing +X, its origin at `center`."""
    loop = [(side * u * inset, v * inset) for u, v in outline]
    if side < 0:
        loop.reverse()                  # keep the loop turning the same way, so the faces look along +X
    n = len(loop)
    cu = sum(u for u, _ in loop) / n
    cv = sum(v for _, v in loop) / n
    verts = [(dome, cu, cv)]
    for r in range(1, rings + 1):
        t = r / rings
        verts += [(dome * (1 - t * t), cu + (u - cu) * t, cv + (v - cv) * t) for u, v in loop]
    faces = [(0, 1 + j, 1 + (j + 1) % n) for j in range(n)]
    for r in range(rings - 1):
        a, b = 1 + r * n, 1 + (r + 1) * n
        faces += [(a + j, b + j, b + (j + 1) % n, a + (j + 1) % n) for j in range(n)]
    ob = obj(name, verts, faces, mat, outward=False)
    ob.data.update()
    if ob.data.polygons[0].normal.x < 0:
        ob.data.flip_normals()
    ob.location = center
    return ob


def in_front(center, outline, side, x=FRONT):
    """An outline's points in the frame's plane, about a lens's middle."""
    return [(x, center[1] + side * u, center[2] + v) for u, v in outline]


def far_point(outline, height):
    """How far out an outline reaches at a height (its u at v)."""
    return max((u for u, v in outline if abs(v - height) < 0.025), default=max(u for u, _ in outline))


def glow(mat, amount):
    """Give a material some of its own color as light. Under the rig's one small light white card renders gray and a
    saturated film dull, so this lifts both. It reads the material's Color Ramp, so a recolor turns the glow too, and
    keeps a lens's white highlight."""
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    color = bsdf.inputs['Base Color'].links[0].from_socket
    strength, emission = bsdf.inputs['Emission Strength'], bsdf.inputs['Emission Color']
    if not strength.is_linked:
        nt.links.new(color, emission)
        strength.default_value = amount
        return mat
    glint = strength.links[0].from_socket               # a lens: white where its highlight is, its own color elsewhere
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type, mix.clamp_factor = 'RGBA', True
    nt.links.new(glint, mix.inputs['Factor'])
    nt.links.new(color, mix.inputs['A'])
    mix.inputs['B'].default_value = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(mix.outputs['Result'], emission)
    more = nt.nodes.new('ShaderNodeMath')
    more.operation = 'ADD'
    more.inputs[1].default_value = amount
    nt.links.new(glint, more.inputs[0])
    nt.links.new(more.outputs[0], strength)
    return mat


def dense(kit, mat, tint, gain=0.8):
    """Let a lens hide more the deeper its color is than `tint`, the one it is made in. A color variant can only recolor,
    and a saturated film as thin as the pale one would read as no color at all at a portrait's size."""
    base = colorsys.rgb_to_hsv(*kit.materials.linear(tint))[1]
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    color, alpha = bsdf.inputs['Base Color'].links[0].from_socket, bsdf.inputs['Alpha']
    was = alpha.links[0].from_socket
    hsv = nt.nodes.new('ShaderNodeSeparateColor')
    hsv.mode = 'HSV'
    nt.links.new(color, hsv.inputs[0])

    def math_node(op, a, b):
        n = nt.nodes.new('ShaderNodeMath')
        n.operation = op
        for i, x in enumerate((a, b)):
            if isinstance(x, float):
                n.inputs[i].default_value = x
            else:
                nt.links.new(x, n.inputs[i])
        return n.outputs[0]

    deeper = math_node('MAXIMUM', math_node('SUBTRACT', hsv.outputs[1], base), 0.0)
    nt.links.new(math_node('MINIMUM', math_node('ADD', was, math_node('MULTIPLY', deeper, gain)), 0.95), alpha)
    return mat


# ---------------------------------------------------------------- the parts glasses share

def hinge(kit, name, rim, center, v, side, mat, size=(0.075, 0.033, 0.05)):
    """A hinge block on the rim's outer edge, `v` above the lens's middle: `size` is back, half-height, outward."""
    back, half, out = size
    lo, hi = sorted((side * -0.025, side * back))       # the block's +X is backward on the left, forward on the right
    ob = block(name, (lo, -half, -0.012), (hi, half, out), mat, bevel=0.012)
    zs = [(rim.matrix_world @ p.co).z for p in rim.data.vertices]
    kit.place.on(ob, rim, side * 90, (center[2] + v - min(zs)) / (max(zs) - min(zs)))
    return ob


def temple_path(start, side):
    """From the hinge back over the ear, then down behind it: outside the head the whole way."""
    x, y, z = start
    return spline([(x, side * y, z), (x - 0.11, side * min(y + 0.055, max(y, 0.945) + 0.005), z + 0.004),
                   (0.55, side * 0.945, (z + 0.125) / 2), (0.10, side * 0.95, 0.125), (-0.17, side * 0.945, 0.11),
                   (-0.31, side * 0.915, -0.02), (-0.37, side * 0.88, -0.20), (-0.39, side * 0.85, -0.34)], steps=10)


def nose_pads(kit, mat, wire, rims_at, height=-0.075, around=7.6):
    """A pad on each side of the nose, held off the rim by a bent wire."""
    head = kit.mannequin.build().head
    low, high = kit.mannequin.HEAD[-1][0], kit.mannequin.HEAD[0][0]
    pad_mat = kit.materials.material('plastic-gloss', '#e4e2d8', name='pad')
    out = []
    for word, side in SIDES:
        pad = ball(f'pad-{word}', (0, 0, 0), (0.028, 0.06, 0.012), pad_mat)
        kit.place.on(pad, head, side * around, (height - low) / (high - low), offset=0.011)
        bpy.context.view_layer.update()
        at = pad.matrix_world.translation
        u, v, w = rims_at
        arm = sweep(f'pad-arm-{word}', spline([(FRONT - 0.005, side * u, w), (FRONT - 0.03, side * v, w - 0.04),
                                               (at.x + 0.008, at.y, at.z)], steps=8), wire, mat, segments=10)
        out += [pad, arm]
    return out


# ---------------------------------------------------------------- the shapes

def circle(r, n=72):
    return [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def round_glasses(p, kit):
    """Thin gold wire: round rims, an arched bridge, temples that hook, nose pads and pale lenses."""
    gold = kit.materials.material('metal-gold', p.get('metal', '#e3b04a'), name='wire')
    tint = p.get('tint', '#a8d6fa')
    glass = kit.materials.material('lens', tint, alpha=p.get('alpha', 0.36), name='glass')
    dense(kit, glow(glass, 0.8), tint)
    sleeve = kit.materials.material('plastic-gloss', '#3a2416', name='sleeve')
    r, wire = 0.325, 0.029
    cy = 0.425
    shape = circle(r)
    parts = []
    for word, side in SIDES:
        center = (FRONT, side * cy, EYE)
        rim = sweep(f'rim-{word}', in_front(center, shape, side), wire, gold, closed=True)
        parts += [rim, lens(f'lens-{word}', center, shape, glass, side, dome=0.045)]
        v = 0.09
        parts.append(hinge(kit, f'hinge-{word}', rim, center, v, side, gold))
        start = (FRONT - 0.035, cy + math.sqrt(r * r - v * v) + 0.045, EYE + v)
        path = temple_path(start, side)
        parts.append(sweep(f'temple-{word}', path, 0.022, gold, ref=Y, segments=12))
        parts.append(sweep(f'sleeve-{word}', path[-30:], 0.034, sleeve, ref=Y, segments=12))
    inner = cy - r * math.cos(math.radians(32))
    top = EYE + r * math.sin(math.radians(32))
    parts.append(sweep('bridge', spline([(FRONT, inner + 0.01, top), (FRONT + 0.012, 0.09, top + 0.075),
                                         (FRONT + 0.018, 0.0, top + 0.095), (FRONT + 0.012, -0.09, top + 0.075),
                                         (FRONT, -inner - 0.01, top)], steps=10), 0.025, gold, segments=14))
    parts += nose_pads(kit, gold, 0.011, (cy - r * 0.93, 0.13, EYE - 0.06))
    return parts


# The aviator's teardrop, the wearer's left: a flat brow, the inner edge falling away from the nose and the deepest
# point low on the outer side.
TEARDROP = spline([(-0.33, 0.185), (-0.14, 0.225), (0.12, 0.23), (0.33, 0.205), (0.425, 0.08), (0.405, -0.13),
                   (0.28, -0.32), (0.06, -0.40), (-0.14, -0.33), (-0.29, -0.15), (-0.385, 0.05)], steps=8, closed=True)


def aviators(p, kit):
    """Silver wire teardrops, a double bridge and dark lenses."""
    silver = kit.materials.material('metal-silver', p.get('metal', '#c9d0d8'), name='wire')
    glass = kit.materials.material('lens', p.get('tint', '#39443f'), alpha=p.get('alpha', 0.74), glint=0.85,
                                   name='glass')
    glow(glass, 0.2)
    sleeve = kit.materials.material('plastic-gloss', '#17181a', name='sleeve')
    wire, cy = 0.031, 0.45
    parts = []
    for word, side in SIDES:
        center = (FRONT, side * cy, EYE)
        rim = sweep(f'rim-{word}', in_front(center, TEARDROP, side), wire, silver, closed=True)
        parts += [rim, lens(f'lens-{word}', center, TEARDROP, glass, side, dome=0.055)]
        v = 0.14
        parts.append(hinge(kit, f'hinge-{word}', rim, center, v, side, silver))
        start = (FRONT - 0.035, cy + far_point(TEARDROP, v) + 0.045, EYE + v)
        path = temple_path(start, side)
        parts.append(sweep(f'temple-{word}', path, 0.023, silver, ref=Y, segments=12))
        parts.append(sweep(f'sleeve-{word}', path[-32:], 0.037, sleeve, ref=Y, segments=12))
    parts.append(sweep('brow-bar', spline([(FRONT, cy - 0.27, EYE + 0.205), (FRONT + 0.008, 0.08, EYE + 0.25),
                                           (FRONT + 0.012, 0.0, EYE + 0.255), (FRONT + 0.008, -0.08, EYE + 0.25),
                                           (FRONT, -(cy - 0.27), EYE + 0.205)], steps=10), 0.026, silver, segments=14))
    parts.append(sweep('bridge', spline([(FRONT, cy - 0.375, EYE + 0.055), (FRONT + 0.015, 0.05, EYE + 0.11),
                                         (FRONT + 0.02, 0.0, EYE + 0.118), (FRONT + 0.015, -0.05, EYE + 0.11),
                                         (FRONT, -(cy - 0.375), EYE + 0.055)], steps=10), 0.024, silver, segments=14))
    parts += nose_pads(kit, silver, 0.011, (cy - 0.36, 0.13, EYE - 0.04))
    return parts


def rounded_box(w, h, r, n=10):
    """A rounded rectangle's outline, `w` by `h` half-sizes, corners of radius `r`."""
    out = []
    for k, (su, sv) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for i in range(n + 1):
            a = math.pi / 2 * (k + i / n)
            out.append((su * (w - r) + r * math.cos(a), sv * (h - r) + r * math.sin(a)))
        # and along the edge to the next corner, so a section swept round it stays even
        nu, nv = ((-1, 1), (-1, -1), (1, -1), (1, 1))[k]
        here, there = out[-1], (nu * (w - r) + r * math.cos(math.pi / 2 * (k + 1)),
                                nv * (h - r) + r * math.sin(math.pi / 2 * (k + 1)))
        out += [(here[0] + (there[0] - here[0]) * i / 8, here[1] + (there[1] - here[1]) * i / 8) for i in range(1, 8)]
    return out


def nerd_glasses(p, kit):
    """A thick black frame, broken at the bridge and held with tape."""
    frame = kit.materials.material('plastic-gloss', p.get('frame', '#17171b'), name='frame')
    glass = kit.materials.material('lens', p.get('tint', '#cfe2ee'), alpha=p.get('alpha', 0.13), name='glass')
    tape = glow(kit.materials.material('paper', '#f7f4e8', size=0.02, name='tape'), 0.28)
    older = glow(kit.materials.material('paper', '#dcd6c0', size=0.02, name='tape-under'), 0.12)
    w, h, cy = 0.335, 0.245, 0.45
    shape = rounded_box(w, h, 0.13)
    parts = []
    for word, side in SIDES:
        center = (FRONT, side * cy, EYE)
        ring = in_front(center, shape, side)
        # Heavier along the brow than below, easing the whole way up so the sides show no step.
        rise = [(v + h) / (2 * h) for _, v in shape]
        thick = [0.049 + 0.024 * t * t * (3 - 2 * t) for t in rise]

        def across(t, thick=thick):
            return thick[int(round(t * len(thick))) % len(thick)]

        rim = sweep(f'rim-{word}', ring, across, frame, b=0.052, closed=True, square=3.5, segments=28)
        parts += [rim, lens(f'lens-{word}', center, shape, glass, side, dome=0.03)]
        v = 0.12
        parts.append(hinge(kit, f'hinge-{word}', rim, center, v, side, frame, size=(0.10, 0.058, 0.07)))
        start = (FRONT - 0.04, cy + w + 0.085, EYE + v)
        parts.append(sweep(f'temple-{word}', temple_path(start, side), lambda t: 0.062 - 0.022 * t, frame,
                           b=0.03, ref=Y, square=3.5, segments=20))
    z = EYE + 0.12
    half = cy - w
    parts.append(sweep('bridge', spline([(FRONT, half + 0.02, z - 0.01), (FRONT + 0.004, 0.0, z + 0.035),
                                         (FRONT, -half - 0.02, z - 0.01)], steps=14), 0.066, frame, b=0.054, square=3.0))

    # The tape: turns wound side by side round the break, each a little wider or narrower, shifted and tilted, so
    # their edges show, and one end left hanging.
    turns = ((-0.088, 0.076, 0.062, -0.16, 0.0), (-0.054, 0.098, 0.074, 0.18, 0.008), (-0.02, 0.078, 0.064, -0.08, 0.0),
             (0.016, 0.106, 0.080, 0.09, 0.008), (0.052, 0.080, 0.066, -0.16, 0.0), (0.088, 0.074, 0.062, 0.12, 0.0))
    for i, (y, tall, deep, tilt, lift) in enumerate(turns):
        mid = Vector((FRONT, y, z + 0.035 - 2.0 * y * y + lift))
        loop = []
        for k in range(48):
            a = 2 * math.pi * k / 48
            c, s = math.cos(a), math.sin(a)
            u = math.copysign(abs(c) ** 0.6, c)
            t = math.copysign(abs(s) ** 0.6, s)
            loop.append(mid + Vector((deep * u, tilt * tall * t + 0.003 * math.sin(3 * a + i), tall * t)))
        # across the path is the tape's thickness, toward Y its width
        parts.append(sweep(f'tape-{i}' if i != 3 else 'tape', loop, 0.007, older if i % 2 == 0 else tape, b=0.03,
                           ref=Y, closed=True, square=6.0, segments=16))
    # The loose end, stuck down across the front of the turns and lifting off at the bottom.
    wound = next(o for o in parts if o.name == 'tape')
    zs = [p_.co.z for p_ in wound.data.vertices]
    xs = [p_.co.x for p_ in wound.data.vertices]
    end = Vector((max(xs), 0.028, min(zs) + 0.03))
    tail = sweep('tape-tail', spline([(end.x - 0.004, end.y, end.z + 0.05), (end.x + 0.006, end.y + 0.01, end.z - 0.035),
                                      (end.x + 0.026, end.y + 0.032, end.z - 0.095)], steps=8),
                 0.04, tape, b=0.007, ref=X, square=6.0, segments=16)
    parts.append(tail)
    return parts


def filleted(corners, steps=8):
    """A closed outline through `corners`, each (y, z, radius), its corner rounded from `radius` along each side."""
    out = []
    for i, (y, z, r) in enumerate(corners):
        at = Vector((y, z))
        a, b = (at + (Vector(corners[(i + k) % len(corners)][:2]) - at).normalized() * r for k in (-1, 1))
        for s in range(steps + 1):
            t = s / steps
            out.append(tuple(a * (1 - t) ** 2 + at * (2 * t * (1 - t)) + b * t * t))
    return out


def card(name, outer, holes, x, thickness, mat):
    """A flat piece of card in the plane x: an outline in (y, z) with holes cut in it, given thickness."""
    loops = [outer, *holes]
    flat = [p for loop in loops for p in loop]
    tris = tessellate_polygon([[Vector((y, z, 0)) for y, z in loop] for loop in loops])
    n = len(flat)
    verts = [(x + thickness / 2, y, z) for y, z in flat] + [(x - thickness / 2, y, z) for y, z in flat]
    faces = [tuple(t) for t in tris] + [tuple(i + n for i in reversed(t)) for t in tris]
    start = 0
    for loop in loops:
        m = len(loop)
        faces += [(start + i, start + n + i, start + n + (i + 1) % m, start + (i + 1) % m) for i in range(m)]
        start += m
    return obj(name, verts, faces, mat, smooth=False)


def strip(name, path, tall, thick, mat):
    """A strip of card standing on edge along `path`, `tall(t)` half-high."""
    return sweep(name, path, tall, mat, b=thick / 2, ref=Y, square=12.0, segments=32)


WINDOW = spline([(-0.27, 0.13), (-0.05, 0.14), (0.20, 0.14), (0.28, 0.11), (0.285, -0.02), (0.25, -0.13),
                 (0.08, -0.15), (-0.12, -0.145), (-0.20, -0.09), (-0.27, 0.01)], steps=5, closed=True)


def glasses_3d(p, kit):
    """A white card frame with a red lens over the left eye and a cyan one over the right."""
    white = glow(kit.materials.material('paper', '#fbf9f2', name='card'), 0.9)
    fold = glow(kit.materials.material('paper', '#c9c4b4', name='fold'), 0.5)
    red = kit.materials.material('lens', '#e81420', alpha=0.66, glint=0.75, name='red')
    cyan = kit.materials.material('lens', '#00d4f5', alpha=0.62, glint=0.75, name='cyan')
    glow(red, 1.0)
    glow(cyan, 1.0)
    cy, thick = 0.43, 0.034
    # The front, the wearer's left half from the top middle round to the nose notch; the right half mirrors it.
    half = [(0.87, EYE + 0.26, 0.035), (0.855, EYE - 0.265, 0.17), (0.235, EYE - 0.265, 0.13),
            (0.105, EYE - 0.03, 0.09)]
    outer = filleted(half + [(-y, z, r) for y, z, r in reversed(half)])
    holes = [[(side * (cy + u), EYE + v) for u, v in WINDOW] for _, side in SIDES]
    parts = [card('frame', outer, holes, FRONT, thick, white)]
    for (word, side), mat in zip(SIDES, (red, cyan)):
        parts.append(lens(f'lens-{word}', (FRONT - thick / 2 - 0.004, side * cy, EYE), WINDOW, mat, side,
                          dome=0.008, inset=1.07))
        z = EYE + 0.15
        path = spline([(FRONT, side * 0.855, z), (FRONT - 0.045, side * 0.90, z), (0.55, side * 0.945, 0.13),
                       (0.05, side * 0.955, 0.14), (-0.20, side * 0.945, 0.115), (-0.32, side * 0.915, 0.0),
                       (-0.39, side * 0.885, -0.16)], steps=10)
        count = len(path)

        def tall(t, count=count):
            # wide where it leaves the front, narrowing to the arm, and a broader tongue behind the ear
            i = t * (count - 1)
            if i < 20:
                return 0.094 - 0.034 * i / 20
            return 0.06 + 0.018 * max(0.0, (i - 40) / (count - 41))

        parts.append(strip(f'temple-{word}', path, tall, thick * 0.85, white))
        parts.append(sweep(f'crease-{word}', [(FRONT + 0.015, side * 0.83, z - 0.095),
                                              (FRONT + 0.015, side * 0.83, z + 0.092)], 0.007, fold, segments=8))
    return parts


def monocle(p, kit):
    """A gold rim round the left eye, its gallery behind, and a chain of links from an eyelet on the rim's edge."""
    gold = kit.materials.material('metal-gold', p.get('metal', '#e3b04a'), name='gold')
    tint = p.get('tint', '#a8d6fa')
    glass = kit.materials.material('lens', tint, alpha=p.get('alpha', 0.38), name='glass')
    dense(kit, glow(glass, 0.8), tint)
    r, cy, center = 0.29, MONOCLE[1], MONOCLE
    rim = sweep('rim', in_front(center, circle(r), 1), 0.04, gold, b=0.034, closed=True, square=2.6, segments=24)
    parts = [rim, lens('lens', center, circle(r), glass, 1, dome=0.05)]
    # The gallery: a second, finer ring stood off behind the rim on little posts, which the eye socket grips.
    back = FRONT - 0.085
    parts.append(sweep('gallery', in_front(center, circle(r - 0.012), 1, x=back), 0.015, gold, closed=True, segments=12))
    for i in range(8):
        a = 2 * math.pi * (i + 0.5) / 8
        at = (cy + (r - 0.008) * math.cos(a), EYE + (r - 0.008) * math.sin(a))
        parts.append(sweep(f'post-{i}', [(FRONT - 0.01, *at), (back, *at)], 0.012, gold, ref=Z, segments=8))

    loop_r = 0.05
    ring = [(0.0, loop_r * math.cos(a), loop_r * math.sin(a))
            for a in (2 * math.pi * i / 32 for i in range(32))]
    eyelet = sweep('eyelet', ring, 0.016, gold, closed=True, segments=10)     # in its own Y-Z: up and outward
    zs = [(rim.matrix_world @ v.co).z for v in rim.data.vertices]
    kit.place.on(eyelet, rim, 90, (EYE - 0.07 - min(zs)) / (max(zs) - min(zs)), offset=loop_r - 0.012)
    parts.append(eyelet)
    bpy.context.view_layer.update()
    hang = eyelet.matrix_world.translation

    # The chain: it falls from the eyelet, swings out past the cheek and is taken up to a clip below the jaw.
    path = [Vector(q) for q in spline([(hang.x, hang.y + 0.035, hang.z - 0.035), (0.95, 0.80, -0.36),
                                       (0.88, 0.89, -0.68), (0.76, 0.90, -0.97), (0.64, 0.83, -1.13),
                                       (0.55, 0.70, -1.17)], steps=60)]
    pitch = 0.066
    at, travelled, k = path[0], 0.0, 0
    for a, b in zip(path, path[1:]):
        travelled += (b - a).length
        if travelled < pitch:
            continue
        travelled -= pitch
        t = (b - a).normalized()
        u = t.cross(X).normalized()
        v = t.cross(u)
        w = u if k % 2 == 0 else v                      # each link a quarter turn from the last
        link = [b + t * (0.047 * math.cos(q)) + w * (0.029 * math.sin(q))
                for q in (2 * math.pi * i / 20 for i in range(20))]
        parts.append(sweep(f'link-{k}', link, 0.0125, gold, ref=t.cross(w), closed=True, segments=8))
        k += 1
    end, along = path[-1], (path[-1] - path[-2]).normalized()
    parts.append(sweep('clip', [end + along * 0.01, end + along * 0.13], 0.032, gold, ref=X, segments=14))
    parts.append(ball('clip-knob', end + along * 0.15, (0.038, 0.038, 0.038), gold))
    return parts


SHAPES = {'round-glasses': round_glasses, 'aviators': aviators, '3d-glasses': glasses_3d,
          'nerd-glasses': nerd_glasses, 'monocle': monocle}


def build(params, kit):
    shape = params.get('shape')
    if shape not in SHAPES:
        raise ValueError(f'eyewear has no shape {shape!r}; its shapes are {", ".join(SHAPES)}')
    parts = SHAPES[shape](params, kit)
    pivot = bpy.data.objects.new('pivot', None)
    pivot.location = MONOCLE if shape == 'monocle' else (0.0, 0.0, kit.mannequin.BRIDGE_Z)
    bpy.context.scene.collection.objects.link(pivot)
    return parts
