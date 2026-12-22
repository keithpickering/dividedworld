"""The mannequin: one plain head with a neck, at the scale every family shares, and the places on it where things sit.

`build()` makes it in the open file and returns it: `head` and `neck` (meshes) and `places`, each an empty named for
its place: `crown`, `band`, `brow`, `bridge`, `ear-left`, `ear-right`, `neck-front`. `band` is on the head's vertical
axis, at the height a hat's band sits; `crown` is the top; the others are on the skin. `wearer(worn)` returns a copy
named `wearer`, the head for "head" and the head and neck for "neck", which the rig draws as a holdout. `skin(z, angle)`
gives a point of the head's outline, for a family that shapes something to it.

The frame: the head faces +X, +Z is up, and the vertical axis is Z through the origin. The origin is between the eyes'
height and the middle of the head. +Y is the wearer's own left, so `ear-left` is on +Y. A family that moves the head
object moves the wearer with it.
"""
import math
from types import SimpleNamespace

import bpy

# ---------------------------------------------------------------- the dimensions, in scene units (the head is about 1 round)
CROWN_Z = 1.05          # the top of the skull
BAND_Z = 0.42           # where a hat's band sits
BROW_Z = 0.20
BRIDGE_Z = 0.02         # the bridge of the nose, between the eyes
EAR_Z = -0.12           # the middle of an ear
NOSE_Z = -0.40          # the tip of the nose
CHIN_Z = -1.17          # the bottom of the chin
NECK_FRONT_Z = -1.45    # the front of the neck, where a tie's knot sits
NECK_BOTTOM_Z = -1.95

# The head's outline, a row a height: (z, reach to the front, to the back, to each side). The neck is apart.
HEAD = (
    (1.05, 0.00, 0.00, 0.00),
    (1.00, 0.34, 0.36, 0.32),
    (0.88, 0.60, 0.65, 0.57),
    (0.65, 0.80, 0.85, 0.76),
    (0.42, 0.90, 0.93, 0.84),
    (0.20, 0.92, 0.95, 0.86),
    (0.02, 0.87, 0.94, 0.85),
    (-0.30, 0.87, 0.89, 0.81),
    (-0.60, 0.83, 0.74, 0.72),
    (-0.85, 0.78, 0.54, 0.58),
    (-1.02, 0.67, 0.34, 0.41),
    (-1.12, 0.48, 0.16, 0.23),
    (-1.17, 0.22, -0.14, 0.00),
)
NOSE = ((0.06, 0.0), (BRIDGE_Z, 0.015), (-0.18, 0.07), (NOSE_Z, 0.15), (-0.47, 0.07), (-0.54, 0.0))  # (z, proud of the face)
NOSE_WIDTH = 0.10
# A face is flatter and squarer than an ellipse: the exponent of the front half's cross-section (2 is an ellipse, which
# the back half is). It keeps the temples broad, so a head hides a pair of glasses' far arm as a real one does.
FACE_SQUARE = 2.6
EAR = dict(x=-0.10, y=0.83, radii=(0.14, 0.09, 0.22))   # an ellipsoid half sunk in each side
NECK = dict(x=-0.10, radius=0.44, top=-0.55)            # a cylinder under the skull

SEGMENTS = 96
STEPS = 6               # rings between two rows of the outline

_built = None           # the mannequin of the open file, once built


def _row(z):
    """(front, back, side) at a height, smooth between the outline's rows."""
    rows = HEAD
    if z >= rows[0][0]:
        return rows[0][1:]
    for i in range(len(rows) - 1):
        hi, lo = rows[i], rows[i + 1]
        if lo[0] <= z <= hi[0]:
            t = (hi[0] - z) / (hi[0] - lo[0])
            return _spline(i, t)
    return rows[-1][1:]


def _spline(i, t):
    """Catmull-Rom between rows i and i + 1, for front, back and side."""
    p = [HEAD[max(i - 1, 0)], HEAD[i], HEAD[i + 1], HEAD[min(i + 2, len(HEAD) - 1)]]
    out = []
    for k in (1, 2, 3):
        a, b, c, d = (q[k] for q in p)
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return tuple(out)


def _nose(z):
    for (z0, v0), (z1, v1) in zip(NOSE, NOSE[1:]):
        if z1 <= z <= z0:
            t = (z0 - z) / (z0 - z1)
            return v0 + (v1 - v0) * t
    return 0.0


def _surface(z, angle, row):
    front, back, side = row
    c, s = math.cos(angle), math.sin(angle)
    k = 2 / FACE_SQUARE if c > 0 else 1.0
    x = (front if c >= 0 else back) * math.copysign(abs(c) ** k, c)
    y = max(side, 0.0) * math.copysign(abs(s) ** k, s)
    if c > 0:
        x += _nose(z) * math.exp(-(y / NOSE_WIDTH) ** 2)
    return (x, y, z)


def skin(z, angle):
    """(x, y) of the head's skin (ears apart) at a height and an angle from the front toward +Y; (0, 0) above the crown."""
    x, y, _ = _surface(z, angle, _row(z))
    return x, y


def front_of_face(z):
    """The point of the face on the head's front middle at a height."""
    return _surface(z, 0.0, _row(z))


def _head_mesh():
    verts, faces = [], []
    top, bottom = HEAD[0], HEAD[-1]
    rings = []
    for i in range(len(HEAD) - 1):
        for k in range(STEPS):
            t = k / STEPS
            z = HEAD[i][0] + (HEAD[i + 1][0] - HEAD[i][0]) * t
            if (i, k) != (0, 0):
                rings.append((z, _spline(i, t)))
    for z, row in rings:
        verts += [_surface(z, 2 * math.pi * j / SEGMENTS, row) for j in range(SEGMENTS)]
    n = SEGMENTS
    for r in range(len(rings) - 1):
        for j in range(n):
            faces.append((r * n + j, (r + 1) * n + j, (r + 1) * n + (j + 1) % n, r * n + (j + 1) % n))
    apex, chin = len(verts), len(verts) + 1
    verts += [(0.0, 0.0, top[0]), ((bottom[1] - bottom[2]) / 2, 0.0, bottom[0])]
    last = (len(rings) - 1) * n
    for j in range(n):
        faces.append((apex, j, (j + 1) % n))
        faces.append((chin, last + (j + 1) % n, last + j))
    for side in (1, -1):                        # the ears
        _ellipsoid(verts, faces, (EAR['x'], side * EAR['y'], EAR_Z), EAR['radii'])
    return verts, faces


def _ellipsoid(verts, faces, center, radii, lat=16, lon=32):
    start = len(verts)
    for i in range(1, lat):
        a = math.pi * i / lat
        for j in range(lon):
            b = 2 * math.pi * j / lon
            verts.append((center[0] + radii[0] * math.sin(a) * math.cos(b),
                          center[1] + radii[1] * math.sin(a) * math.sin(b), center[2] + radii[2] * math.cos(a)))
    north, south = len(verts), len(verts) + 1
    verts += [(center[0], center[1], center[2] + radii[2]), (center[0], center[1], center[2] - radii[2])]
    for i in range(lat - 2):
        for j in range(lon):
            a, b = start + i * lon, start + (i + 1) * lon
            faces.append((a + j, b + j, b + (j + 1) % lon, a + (j + 1) % lon))
    for j in range(lon):
        faces.append((north, start + j, start + (j + 1) % lon))
        faces.append((south, start + (lat - 2) * lon + (j + 1) % lon, start + (lat - 2) * lon + j))


def _neck_mesh(segments=256):
    r, x = NECK['radius'], NECK['x']
    verts = [(x + r * math.cos(2 * math.pi * j / segments), r * math.sin(2 * math.pi * j / segments), z)
             for z in (NECK['top'], NECK_BOTTOM_Z) for j in range(segments)]
    faces = [(j, segments + j, segments + (j + 1) % segments, (j + 1) % segments) for j in range(segments)]
    # Many sides, so a normal is within a degree of straight out. The caps have their own corners, so smooth shading does
    # not lean the sides' normals toward them.
    faces.append(tuple(range(2 * segments, 3 * segments)))
    faces.append(tuple(range(4 * segments - 1, 3 * segments - 1, -1)))
    return verts + verts, faces


def _object(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update()
    mat = bpy.data.materials.get('mannequin')
    if mat is None:
        mat = bpy.data.materials.new('mannequin')
        mat.diffuse_color = (0.5, 0.5, 0.5, 1.0)
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def half_width(z):
    """How far the head reaches to each side at a height: its outline seen from the front."""
    return max(_row(z)[2], 0.0)


def places():
    """Where each named place is, from the table."""
    ear = EAR['y'] + EAR['radii'][1]
    return {
        'crown': (0.0, 0.0, CROWN_Z),
        'band': (0.0, 0.0, BAND_Z),
        'brow': front_of_face(BROW_Z),
        'bridge': front_of_face(BRIDGE_Z),
        'ear-left': (EAR['x'], ear, EAR_Z),
        'ear-right': (EAR['x'], -ear, EAR_Z),
        'neck-front': (NECK['x'] + NECK['radius'], 0.0, NECK_FRONT_Z),
    }


def build():
    """The mannequin in the open file (the one already built, if it is still there)."""
    global _built
    if _built is not None:
        try:
            if _built.head.name in bpy.context.scene.objects:
                return _built
        except ReferenceError:      # the file it was built in is gone
            pass
    head = _object('head', *_head_mesh())
    neck = _object('neck', *_neck_mesh())
    neck.parent = head
    empties = {}
    for name, where in places().items():
        e = bpy.data.objects.new(name, None)
        e.empty_display_size = 0.08
        e.location = where
        bpy.context.scene.collection.objects.link(e)
        e.parent = head
        empties[name] = e
    bpy.context.view_layer.update()
    _built = SimpleNamespace(head=head, neck=neck, places=empties)
    return _built


def made():
    """The head, neck and places `build` made that are still in the open file."""
    if _built is None:
        return []
    found = []
    for ob in (_built.head, _built.neck, *_built.places.values()):
        try:
            if bpy.context.scene.objects.get(ob.name) == ob:
                found.append(ob)
        except ReferenceError:
            pass
    return found


def wearer(worn):
    """A copy of the mannequin named `wearer`, placed as the head is: "head", or "neck" for the head and neck, which casts no
    shadow (the head would darken all that is worn under it)."""
    if worn not in ('head', 'neck'):
        raise ValueError(f'worn is "head" or "neck", not {worn!r}')
    made = build()
    bpy.context.view_layer.update()
    verts, faces = _head_mesh()
    if worn == 'neck':
        nv, nf = _neck_mesh()
        faces += [tuple(i + len(verts) for i in f) for f in nf]
        verts += nv
    ob = _object('wearer', verts, faces)
    ob.matrix_world = made.head.matrix_world.copy()
    # The rig's light is overhead, and a portrait's own chin throws no shadow: neckwear is lit as every other item is.
    ob.visible_shadow = worn != 'neck'
    return ob
