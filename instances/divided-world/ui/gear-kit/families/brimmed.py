"""The brimmed hats: a bucket hat, a fedora, a cowboy hat, a top hat and a sun visor.

`build(params, kit)` makes one of them. `params`:

- `shape`: "bucket-hat", "fedora", "cowboy-hat", "top-hat" or "sun-visor".
- `color`: "#rrggbb", the hat's own color (a variant turns it); each shape has a default.
- `band_color` and `bow_color`: "#rrggbb", the band and the fedora's or top hat's bow.
- `thread_color`: "#rrggbb", the stitching on the bucket hat, the cowboy hat and the sun visor.
- `trim_color` and `under_color`: "#rrggbb", the sun visor's binding and the piping on its band, and its bill's underside.

A hat is made of parts a variant recolors by name: `hat` (the crown, absent on the visor), `brim` (the visor's bill),
`stitching` (the thread on the brim), and `seam`/`seam-brim` (the bucket hat's piping). `band`, `bow`, `bow-knot`,
`buckle`, `eyelet-*`, `strap` and `binding` are the accessories.

Everything is a surface of revolution round the head's vertical axis on an oval a little longer front to back than it
is wide (the head is), with the angle's own profile: a crown is a wall, a rounded shoulder and a top that a shape
creases and dents, and a brim is a curve in (outward, up) that is integrated from the crown outward, so it can droop,
snap or roll per angle. The front is +X, and the pivot is at the band on the axis.
"""
import math

import bmesh
import bpy
from mathutils import Vector

# The crown's base, in scene units: its reach to the front, to the back and to a side. The head at the band reaches
# 0.90, 0.93 and 0.84, so this clears it, squarer at the front as the head is.
BASE_FRONT, BASE_BACK, BASE_SIDE = 0.99, 1.02, 0.93
SQUARE = 2.3                 # the front half's cross-section exponent (2 is an ellipse)
AROUND = 112                 # segments round; a Subdivision modifier smooths the crown and the brim
Z0 = 0.52                    # where the top hat's brim leaves its crown; each other shape sets its own, to clear the eyes


def rad(d):
    return math.radians(d)


def smooth(x, lo, hi):
    t = min(max((x - lo) / (hi - lo), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def gauss(x, width):
    return math.exp(-(x / width) ** 2)


def oval(theta, scale=1.0, grow=0.0):
    """(x, y) on the crown's base curve at an angle from the front toward +Y; `grow` offsets it along its normal."""
    def at(t):
        c, s = math.cos(t), math.sin(t)
        k = 2 / SQUARE if c > 0 else 1.0
        return Vector((math.copysign(abs(c) ** k, c) * (BASE_FRONT if c >= 0 else BASE_BACK) * scale,
                       math.copysign(abs(s) ** k, s) * BASE_SIDE * scale))
    p = at(theta)
    if grow:
        p = p + normal(theta) * grow
    return p


def normal(theta):
    """The base curve's outward normal in the plane."""
    e = 1e-4

    def at(t):
        c, s = math.cos(t), math.sin(t)
        k = 2 / SQUARE if c > 0 else 1.0
        return Vector((math.copysign(abs(c) ** k, c) * (BASE_FRONT if c >= 0 else BASE_BACK),
                       math.copysign(abs(s) ** k, s) * BASE_SIDE))
    d = at(theta + e) - at(theta - e)
    n = Vector((d.y, -d.x))
    if n.dot(at(theta)) < 0:
        n = -n
    return n.normalized()


def angles(n=AROUND):
    return [2 * math.pi * i / n for i in range(n)]


# ---------------------------------------------------------------- meshes

def add(name, verts, faces, materials, slots=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    for m in materials:
        me.materials.append(m)
    if slots:
        me.polygons.foreach_set('material_index', slots)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def smoothed(ob):
    """A live Subdivision, so the stored mesh stays coarse and the rendered one has no facets."""
    mod = ob.modifiers.new('Smooth', 'SUBSURF')
    mod.levels = mod.render_levels = 1
    return ob


def calm(material, dark, light):
    """Narrow a cloth's Color Ramp: its shadow and its light at these fractions of the color, which stays at the
    middle. The library's cloths are drawn for a close look; at a hat's size on a portrait they read as straw."""
    ramp = next(n for n in material.node_tree.nodes if n.type == 'VALTORGB').color_ramp
    color = tuple(ramp.evaluate(0.5))[:3]
    for stop, k in zip((ramp.elements[0], ramp.elements[-1]), (dark, light)):
        stop.color = (*(min(1.0, c * k) for c in color), 1.0)
    return material


def matte(material, sheen):
    """Take the shine off a cloth: no highlight, and no more than a little bloom at the edges."""
    bsdf = next(n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Roughness'].default_value = 1.0
    bsdf.inputs['Specular IOR Level'].default_value = 0.0
    bsdf.inputs['Sheen Weight'].default_value = sheen
    return material


def face_out(ob):
    """Turn a closed mesh's faces outward, whichever way round it was built."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()


def grid(verts, faces, rows, closed_rows=True, closed_cols=False):
    """Faces of `rows` (lists of points, one for each angle, all of one length), joined round the angle."""
    start = len(verts)
    n = len(rows[0])
    for r in rows:
        verts.extend(r)
    m = len(rows)
    for i in range(m if closed_rows else m - 1):
        a, b = start + i * n, start + ((i + 1) % m) * n
        for j in range(n if closed_cols else n - 1):
            faces.append((a + j, b + j, b + (j + 1) % n, a + (j + 1) % n))
    return start


class Crown:
    """A crown: a wall from the base up, a rounded shoulder, and a top whose height is `top(x, y)`.

    `taper(s)` scales the base oval at the fraction s of the wall's height, `pinch(theta, s)` scales it again (a
    pinch), and `radius` is the shoulder's."""

    def __init__(self, z0, top, taper=lambda s: 1.0, pinch=lambda t, s: 1.0, radius=0.14, scale=1.0, walls=18):
        self.z0, self.top, self.taper, self.pinch, self.r, self.scale, self.walls = z0, top, taper, pinch, radius, scale, walls

    def rim(self, theta):
        """(x, y) where the shoulder ends and the top begins, and the top's height there."""
        p = oval(theta, self.scale * self.taper(1.0) * self.pinch(theta, 1.0))
        p = p - normal(theta) * self.r
        return p, self.top(p.x, p.y)

    def wall(self, theta, z, grow=0.0):
        """A point on the wall at height z, `grow` outward of it."""
        _, ztop = self.rim(theta)
        s = min(max((z - self.z0) / (ztop - self.r - self.z0), 0.0), 1.0)
        p = oval(theta, self.scale * self.taper(s) * self.pinch(theta, s))
        p = p + normal(theta) * grow
        return Vector((p.x, p.y, z))

    def shoulder(self, theta, a):
        """A point on the shoulder, a from 0 (the wall) to 1 (the top)."""
        p, ztop = self.rim(theta)
        q = p + normal(theta) * self.r * math.cos(a * math.pi / 2)
        return Vector((q.x, q.y, ztop - self.r + self.r * math.sin(a * math.pi / 2)))

    def mesh(self, name, material, lip=0.07):
        rows = []
        # A lip turned in at the base, so no edge of the crown is ever seen as a sheet.
        rows.append([self.wall(t, self.z0 + 0.03, -lip) for t in angles()])
        rows.append([self.wall(t, self.z0, -0.015) for t in angles()])
        for i in range(self.walls + 1):
            s = i / self.walls
            row = []
            for t in angles():
                _, ztop = self.rim(t)
                row.append(self.wall(t, self.z0 + (ztop - self.r - self.z0) * s + 0.002 * (i == 0)))
            rows.append(row)
        for i in range(1, 6):
            rows.append([self.shoulder(t, i / 5) for t in angles()])
        for j in range(1, 18):
            k = 1 - j / 18
            row = []
            for t in angles():
                p, _ = self.rim(t)
                q = p * k
                row.append(Vector((q.x, q.y, self.top(q.x, q.y))))
            rows.append(row)
        verts, faces = [], []
        grid(verts, faces, rows, closed_rows=False, closed_cols=True)
        apex = len(verts)
        verts.append(Vector((0.0, 0.0, self.top(0.0, 0.0))))
        last = apex - AROUND
        faces += [(last + j, last + (j + 1) % AROUND, apex) for j in range(AROUND)]
        return smoothed(add(name, verts, faces, [material]))


class Brim:
    """A brim, as a curve for each angle from the crown outward: it starts `inset` inside the crown's base at z0,
    is `width(theta)` long, and its slope from level is `tilt(theta, u)` degrees at the fraction u along it, plus
    `lift(theta, u)` added to its height (a soft edge)."""

    STEPS = 14

    def __init__(self, z0, width, tilt, thick=0.05, inset=0.07, lift=lambda t, u: 0.0, scale=1.0, arc=None):
        self.z0, self.width, self.tilt, self.thick, self.inset, self.lift, self.scale = z0, width, tilt, thick, inset, lift, scale
        self.arc = arc                       # (from, to) in radians for a bill that goes only part way round
        self._curves = {}

    def curve(self, theta):
        """[(rho, z, slope)] from the inner end to the outer, rho outward from the base curve."""
        key = round(theta, 6)
        if key not in self._curves:
            w = self.width(theta) + self.inset
            rho, z = -self.inset, self.z0
            out = []
            fine = self.STEPS * 4
            for i in range(fine + 1):
                u = i / fine
                phi = rad(self.tilt(theta, max(0.0, (u * w - self.inset) / max(w - self.inset, 1e-6))))
                if i % 4 == 0:
                    out.append((rho, z + self.lift(theta, u), phi))
                rho += math.cos(phi) * w / fine
                z += math.sin(phi) * w / fine
            self._curves[key] = out
        return self._curves[key]

    def at(self, theta, u, side=1.0, above=0.0):
        """The point at the fraction u of the brim: `side` 1 on its top, -1 on its underside, `above` further out."""
        c = self.curve(theta)
        x = u * self.STEPS
        i = min(int(x), self.STEPS - 1)
        f = x - i
        rho, z, phi = (a + (b - a) * f for a, b in zip(c[i], c[i + 1]))
        h = side * (self.thick / 2 + above)
        rho, z = rho - math.sin(phi) * h, z + math.cos(phi) * h
        p = oval(theta, self.scale, rho)
        return Vector((p.x, p.y, z))

    def profile(self, theta):
        """The closed section: the top out, round the edge, the underside back."""
        c = self.curve(theta)
        t = self.thick / 2
        pts = [self._off(theta, rho, z, phi, 1) for rho, z, phi in c]
        rho, z, phi = c[-1]
        for k in range(1, 5):
            a = math.pi / 2 - math.pi * k / 5
            r = rho + math.cos(phi) * t * math.cos(a) - math.sin(phi) * t * math.sin(a)
            h = z + math.sin(phi) * t * math.cos(a) + math.cos(phi) * t * math.sin(a)
            p = oval(theta, self.scale, r)
            pts.append(Vector((p.x, p.y, h)))
        pts += [self._off(theta, rho, z, phi, -1) for rho, z, phi in reversed(c)]
        return pts

    def _off(self, theta, rho, z, phi, side):
        h = side * self.thick / 2
        p = oval(theta, self.scale, rho - math.sin(phi) * h)
        return Vector((p.x, p.y, z + math.cos(phi) * h))

    def mesh(self, name, top, under=None, segments=AROUND):
        if self.arc:
            a, b = self.arc
            ts = [a + (b - a) * i / segments for i in range(segments + 1)]
        else:
            ts = angles()
        columns = [self.profile(t) for t in ts]
        n = len(columns[0])
        rows = [[c[k] for c in columns] for k in range(n)]           # one row round the angle for each profile point
        verts, faces = [], []
        grid(verts, faces, rows, closed_rows=True, closed_cols=not self.arc)
        span = len(ts)
        if self.arc:                                                  # close the two ends
            faces.append(tuple(k * span for k in range(n)))
            faces.append(tuple(k * span + span - 1 for k in reversed(range(n))))
        faces = [tuple(reversed(f)) for f in faces]
        slots = None
        mats = [top]
        if under:
            mats.append(under)
            cols = span - 1 if self.arc else span
            slots = [1 if k >= self.STEPS + 3 else 0 for k in range(n) for _ in range(cols)]
            slots += [0] * (len(faces) - len(slots))
        ob = add(name, verts, faces, mats, slots)
        return ob if self.arc else smoothed(ob)      # a bill's closed ends would be drawn in by it


def tube(name, path, radius, material, closed=True, sides=7, squash=1.0):
    """A round (or flattened) cord along a path of points."""
    n = len(path)
    rows = []
    for k in range(sides):
        a = 2 * math.pi * k / sides
        row = []
        for i, p in enumerate(path):
            after = path[(i + 1) % n if closed else min(i + 1, n - 1)]
            before = path[(i - 1) % n if closed else max(i - 1, 0)]
            d = (after - before).normalized()
            out = Vector((p.x, p.y, 0.0))
            out = (out - d * out.dot(d)).normalized()
            up = d.cross(out).normalized()
            if up.z < 0:
                up = -up
            row.append(p + out * math.cos(a) * radius + up * math.sin(a) * radius * squash)
        rows.append(row)
    verts, faces = [], []
    grid(verts, faces, rows, closed_rows=True, closed_cols=closed)
    if not closed:
        faces.append(tuple(k * n for k in range(sides)))
        faces.append(tuple(k * n + n - 1 for k in reversed(range(sides))))
    ob = add(name, verts, faces, [material])
    # The faces may wind either way with the path; make them face out.
    face_out(ob)
    return ob


def dashes(name, paths, material, length=0.045, gap=0.028, width=0.016, height=0.01):
    """Running stitches: short raised dashes along each path (a list of (point, up) pairs)."""
    verts, faces = [], []
    for path in paths:
        along = [0.0]
        for (a, _), (b, _) in zip(path, path[1:]):
            along.append(along[-1] + (b - a).length)

        def sample(d):
            i = 0
            while i < len(along) - 2 and along[i + 1] < d:
                i += 1
            f = (d - along[i]) / max(along[i + 1] - along[i], 1e-9)
            p = path[i][0].lerp(path[i + 1][0], f)
            up = path[i][1].lerp(path[i + 1][1], f).normalized()
            return p, up

        count = int(along[-1] // (length + gap))
        step = along[-1] / max(count, 1)
        for c in range(count):
            d0 = c * step
            start = len(verts)
            for d, w in ((d0, 0.8), (d0 + length * 0.5, 1.0), (d0 + length, 0.8)):
                p, up = sample(min(d, along[-1]))
                q, _ = sample(min(d + 0.01, along[-1]))
                side = (q - p).cross(up)
                if side.length < 1e-9:
                    q, _ = sample(max(d - 0.01, 0.0))
                    side = (p - q).cross(up)
                side.normalize()
                verts += [p - side * width / 2 * w, p + up * height * w, p + side * width / 2 * w, p - up * height * 0.3]
            for s in range(2):
                for k in range(4):
                    a, b = start + s * 4 + k, start + s * 4 + (k + 1) % 4
                    faces.append((a, b, b + 4, a + 4))
            faces.append((start + 3, start + 2, start + 1, start))
            faces.append((start + 8, start + 9, start + 10, start + 11))
    return add(name, verts, faces, [material])


def ring_path(fn, n=AROUND):
    return [fn(t) for t in angles(n)]


def band(name, crown, z, height, material, thick=0.022, lean=0.004):
    """A ribbon lying on the crown's wall from z up `height`, with rounded edges."""
    section = [(lean, 0.0), (thick * 0.8, 0.004), (thick, 0.02), (thick, height - 0.02), (thick * 0.8, height - 0.004),
               (lean, height)]
    rows = [[crown.wall(t, z + dz, g) for t in angles()] for g, dz in section]
    # The inner face sits just under the wall.
    rows += [[crown.wall(t, z + dz, -0.012) for t in angles()] for dz in (height, 0.0)]
    verts, faces = [], []
    grid(verts, faces, rows, closed_rows=True, closed_cols=True)
    faces = [tuple(reversed(f)) for f in faces]
    ob = add(name, verts, faces, [material])
    face_out(ob)
    return ob


def sheet(name, outline, material, thick, nx=24, ny=10):
    """A flat shape in its own XY plane, +Z out: `outline(u)` gives (x, y_low, y_high) for u from 0 to 1."""
    verts, faces = [], []
    for i in range(nx + 1):
        x, lo, hi = outline(i / nx)
        for j in range(ny + 1):
            verts.append(Vector((x, lo + (hi - lo) * j / ny, 0.0)))
    for i in range(nx):
        for j in range(ny):
            a, b = i * (ny + 1) + j, (i + 1) * (ny + 1) + j
            faces.append((a, b, b + 1, a + 1))
    ob = add(name, verts, faces, [material])
    mod = ob.modifiers.new('Thick', 'SOLIDIFY')
    mod.thickness = thick
    mod.offset = 1.0
    bev = ob.modifiers.new('Round', 'BEVEL')
    bev.width = thick * 0.35
    bev.segments = 2
    bev.limit_method = 'ANGLE'
    return ob


def flat_bow(kit, surface, material, around, up, width, height, deep=1.0):
    """A flat grosgrain bow: two tails-to-the-knot loops and a knot over them, laid on the band."""
    def loop(u):
        x = (u - 0.5) * width
        d = abs(u - 0.5) * 2
        half = height / 2 * (0.42 + 0.58 * smooth(d, 0.05, 0.75)) * (1 - 0.12 * smooth(d, 0.85, 1.0))
        return x, -half, half

    def knot(u):
        x = (u - 0.5) * width * 0.2
        half = height / 2 * (0.62 - 0.1 * gauss((u - 0.5), 0.25))
        return x, -half, half

    bow = sheet('bow', loop, material, 0.034 * deep, nx=32)
    kit.place.on(bow, surface, around, up, offset=0.01, wrap=True)
    middle = sheet('bow-knot', knot, material, 0.045 * deep, nx=8)
    kit.place.on(middle, surface, around, up, offset=0.01 + 0.034 * deep, wrap=True)
    return [bow, middle]


# ---------------------------------------------------------------- the shapes

def bucket_hat(kit, p):
    mat = kit.materials.material
    color = p.get('color', '#b8934f')
    z0 = 0.73
    cloth = calm(mat('canvas', color, size=0.032, bump=0.45, name='canvas'), 0.78, 1.12)
    thread = mat('paper', p.get('thread_color', '#e6d5a8'), name='thread')
    cord = calm(mat('paper', color, name='piping'), 0.75, 1.0)
    metal = mat('metal-brushed', '#b9bcc2', name='eyelet-metal')
    hole = mat('plastic-matte', '#241c12', name='eyelet-hole')

    def top(x, y):
        r = math.hypot(x / 0.8, y / 0.76)
        return 1.37 + 0.035 * max(0.0, 1 - r * r) + 0.006 * math.sin(3.1 * x + 1.0) * math.sin(2.7 * y)

    def taper(s):
        return 1.0 - 0.14 * s

    crown = Crown(z0, top, taper=taper, radius=0.1, walls=12)
    hat = crown.mesh('hat', cloth)

    def width(t):
        return 0.43

    def tilt(t, u):
        return -38 - 12 * u

    def lift(t, u):
        return 0.008 * math.sin(3 * t + 1.3) * u * u

    brim = Brim(z0 + 0.005, width, tilt, thick=0.055, inset=0.07, lift=lift)
    brim_ob = brim.mesh('brim', cloth)

    rows = []
    for u in (0.34, 0.56, 0.78):
        rows.append([(brim.at(t, u, 1, 0.003), brim.at(t, u, 1, 0.1) - brim.at(t, u)) for t in angles(180)])
        rows[-1].append(rows[-1][0])
    # A row of stitching above the brim's seam, and one ring round the crown.
    z_seam = z0 + (crown.rim(0)[1] - crown.r - z0) * 0.62
    for z in (z0 + 0.09, z_seam):
        path = [(crown.wall(t, z, 0.006), crown.wall(t, z, 0.1) - crown.wall(t, z, 0.0)) for t in angles(120)]
        rows.append(path + [path[0]])
    rows = [[(a, b.normalized()) for a, b in r] for r in rows]
    stitching = dashes('stitching', rows, thread, length=0.06, gap=0.035, width=0.016, height=0.008)
    seam = tube('seam', ring_path(lambda t: crown.shoulder(t, 0.45), 120), 0.024, cord)
    join = tube('seam-brim', ring_path(lambda t: crown.wall(t, z0 + 0.02, 0.004), 120), 0.02, cord)

    parts = [hat, brim_ob, stitching, seam, join]
    for side, a in (('left', 1), ('right', -1)):
        for i, around in enumerate((77, 103)):
            ring = eyelet(f'eyelet-{side}-{i + 1}', metal, hole)
            kit.place.on(ring, hat, a * around, 0.5, offset=0.0)
            parts.append(ring)
    return parts


def eyelet(name, metal, hole):
    """A grommet about its own origin, +Z out: a fat ring and the dark hole in it."""
    n, m = 24, 8
    R, r = 0.052, 0.019
    rows = []
    for k in range(m):
        a = 2 * math.pi * k / m
        rows.append([Vector(((R + r * math.cos(a)) * math.cos(t), (R + r * math.cos(a)) * math.sin(t),
                             r * math.sin(a) * 0.75 + 0.004)) for t in angles(n)])
    verts, faces = [], []
    grid(verts, faces, rows, closed_rows=True, closed_cols=True)
    faces = [tuple(reversed(f)) for f in faces]
    slots = [0] * len(faces)
    start = len(verts)
    verts += [Vector((R * math.cos(t), R * math.sin(t), 0.008)) for t in angles(n)]
    faces.append(tuple(range(start, start + n)))
    slots.append(1)
    ob = add(name, verts, faces, [metal, hole], slots)
    face_out(ob)
    return ob


def fedora(kit, p):
    mat = kit.materials.material
    z0 = 0.62
    felt = matte(calm(mat('felt', p.get('color', '#55311d'), size=0.02, bump=0.12, name='felt'), 0.82, 1.1), 0.12)
    ribbon = calm(mat('twill', p.get('band_color', '#1f1410'), size=0.012, bump=0.15, sheen=0.0, name='ribbon'), 0.7, 1.2)
    bowed = calm(mat('twill', p.get('bow_color', '#6e4a30'), size=0.012, bump=0.15, sheen=0.0, name='bow-ribbon'), 0.7, 1.2)

    def top(x, y):
        # A teardrop: highest at the sides of the crease, lower toward the front, with a center crease that runs back
        # to front and deepens toward the front.
        front = smooth(x, -0.9, 0.7)
        crease = (0.3 - 0.08 * (1 - front)) * gauss(y, 0.25) * gauss(max(0.0, abs(x - 0.05) - 0.42), 0.3)
        ridge = 0.05 * gauss(abs(y) - 0.45, 0.2)
        return 1.74 - 0.1 * front + ridge - crease

    def taper(s):
        return 1.0 - 0.14 * s ** 1.4 - 0.02 * gauss(s - 0.1, 0.1)

    def pinch(t, s):
        # The two front pinches, dents on each side of the nose that grow toward the top.
        a = (t + math.pi) % (2 * math.pi) - math.pi
        dent = gauss(abs(a) - rad(34), rad(17))
        return 1 - 0.27 * dent * smooth(s, 0.3, 0.95) + 0.02 * gauss(a, rad(14)) * smooth(s, 0.4, 1.0)

    crown = Crown(z0, top, taper=taper, pinch=pinch, radius=0.13)
    hat = crown.mesh('hat', felt)

    def width(t):
        return 0.56 + 0.02 * math.cos(2 * t)

    def tilt(t, u):
        c = math.cos(t)
        front = max(c, 0.0) ** 2
        back = max(-c, 0.0) ** 2
        side = math.sin(t) ** 2
        # A snap brim: down at the front, turned up at the back, lifted a touch at the sides.
        return (-23 * front - 4 * (1 - front)) * (0.3 + 0.7 * u) + 75 * back * u * u + 42 * side * u ** 3

    brim = Brim(z0, width, tilt, thick=0.048, inset=0.07)
    brim_ob = brim.mesh('brim', felt)
    edge = tube('stitching', ring_path(lambda t: brim.at(t, 0.92, 1, 0.0), 160), 0.007, felt)
    ribbon_ob = band('band', crown, z0 + 0.035, 0.24, ribbon)
    parts = [hat, brim_ob, edge, ribbon_ob]
    parts += flat_bow(kit, ribbon_ob, bowed, 56, 0.5, 0.52, 0.23, deep=1.8)
    return parts


def cowboy_hat(kit, p):
    mat = kit.materials.material
    color = p.get('color', '#8a5530')
    z0 = 0.62
    hide = mat('leather', color, size=0.045, bump=0.3, name='leather')
    thread = mat('paper', p.get('thread_color', '#d3a878'), name='thread')
    strap = mat('leather', p.get('band_color', '#3a2214'), size=0.04, bump=0.4, name='band-leather')
    metal = mat('metal-silver', '#c8ccd2', name='buckle-metal')

    def top(x, y):
        # The cattleman crease: a dent down the middle and a dent to each side of it, leaving two ridges.
        along = gauss(max(0.0, abs(x) - 0.5), 0.3)
        center = 0.22 * gauss(y, 0.17) * along
        sides = 0.16 * gauss(abs(y) - 0.56, 0.17) * along
        ridge = 0.07 * gauss(abs(y) - 0.32, 0.14)
        return 1.98 - 0.05 * smooth(x, -0.6, 0.9) + ridge - center - sides - 0.05 * (x * x)

    def taper(s):
        return 1.0 - 0.14 * s + 0.045 * math.sin(math.pi * s) - 0.01 * gauss(s - 0.12, 0.08)

    def pinch(t, s):
        a = (t + math.pi) % (2 * math.pi) - math.pi
        return 1 - 0.09 * gauss(abs(a) - rad(32), rad(14)) * smooth(s, 0.45, 1.0)

    crown = Crown(z0, top, taper=taper, pinch=pinch, radius=0.17, scale=0.99)
    hat = crown.mesh('hat', hide)

    def width(t):
        return 0.86 - 0.07 * math.cos(2 * t) - 0.08 * max(math.cos(t), 0.0) ** 2

    def tilt(t, u):
        side = math.sin(t) ** 2
        ends = math.cos(t) ** 2
        # Rolled up hard at the sides, and dipping at front and back.
        up = (-4 + 116 * smooth(u, 0.0, 0.9)) * side ** 1.3
        front = max(math.cos(t), 0.0) ** 2
        down = -12 * ends ** 1.2 * (1 - 0.3 * u) + 6 * ends * u ** 3 - 13 * front * u
        return up + down

    brim = Brim(z0, width, tilt, thick=0.06, inset=0.07)
    brim_ob = brim.mesh('brim', hide)
    stitched = []
    for u, side in ((0.91, 1), (0.91, -1)):
        path = [(brim.at(t, u, side, 0.0), (brim.at(t, u, side, 0.1) - brim.at(t, u, side)).normalized())
                for t in angles(200)]
        stitched.append(path + [path[0]])
    stitching = dashes('stitching', stitched, thread, length=0.06, gap=0.035, width=0.02, height=0.012)

    band_ob = band('band', crown, z0 + 0.06, 0.16, strap, thick=0.028)
    parts = [hat, brim_ob, stitching, band_ob]
    buckle = buckle_part('buckle', metal)
    buckle.scale = (1.2, 1.2, 1.2)
    kit.place.on(buckle, band_ob, -46, 0.5, offset=0.0)
    return parts + [buckle]


def buckle_part(name, metal):
    """A small western buckle about its own origin, +Z out: a rounded frame and its tongue."""
    def rect(t, w, h):
        c, s = math.cos(t), math.sin(t)
        return Vector((math.copysign(abs(c) ** 0.5, c) * w, math.copysign(abs(s) ** 0.5, s) * h, 0.014))

    frame = tube(name, [rect(t, 0.095, 0.085) for t in angles(32)], 0.022, metal)
    pin = tube(name + '-pin', [Vector((-0.08, 0.0, 0.03)), Vector((0.06, 0.0, 0.04))], 0.014, metal, closed=False)
    bm = bmesh.new()
    bm.from_mesh(frame.data)
    bm.from_mesh(pin.data)
    bm.to_mesh(frame.data)
    bm.free()
    bpy.data.objects.remove(pin)
    return frame


def top_hat(kit, p):
    mat = kit.materials.material
    # The black's faint tint is at 90 degrees, so that one turn of 50 makes the hat green and its crimson band gold.
    silk = mat('twill', p.get('color', '#1b1d19'), size=0.012, bump=0.08, sheen=0.08, name='silk')
    crimson = calm(mat('twill', p.get('band_color', '#a5121f'), size=0.012, bump=0.15, sheen=0.08, name='crimson'), 0.75, 1.15)
    bright = calm(mat('twill', p.get('bow_color', '#d21f2c'), size=0.012, bump=0.15, sheen=0.08, name='bow-crimson'), 0.75, 1.15)

    def top(x, y):
        r = math.hypot(x / 0.95, y / 0.9)
        return 2.16 + 0.025 * max(0.0, 1 - r * r)

    def taper(s):
        return 0.97 - 0.015 * math.sin(math.pi * s) + 0.008 * s ** 3

    crown = Crown(Z0, top, taper=taper, radius=0.075)
    hat = crown.mesh('hat', silk)

    def width(t):
        return 0.39 + 0.0 * t

    def tilt(t, u):
        side = math.sin(t) ** 2
        return (-4 + 128 * smooth(u, 0.2, 1.0)) * side ** 1.2 + (-8 * u + 6 * u ** 4) * (1 - side)

    brim = Brim(Z0, width, tilt, thick=0.052, inset=0.07)
    brim_ob = brim.mesh('brim', silk)
    bound = tube('binding', ring_path(lambda t: brim.at(t, 0.985, 1, -0.026), 160), 0.036, silk)
    ribbon_ob = band('band', crown, Z0 + 0.045, 0.34, crimson, thick=0.026)
    parts = [hat, brim_ob, bound, ribbon_ob]
    parts += flat_bow(kit, ribbon_ob, bright, 52, 0.5, 0.56, 0.31, deep=1.5)
    return parts


def sun_visor(kit, p):
    mat = kit.materials.material
    color = p.get('color', '#1f63b8')
    cloth = matte(calm(mat('twill', color, size=0.012, bump=0.15, sheen=0.0, name='twill'), 0.8, 1.05), 0.0)
    under = mat('twill', p.get('under_color', '#12325e'), size=0.012, bump=0.15, sheen=0.0, name='underside')
    thread = mat('twill', p.get('thread_color', '#dbe6f5'), size=0.012, bump=0.15, sheen=0.0, name='thread')
    trim = mat('twill', p.get('trim_color', '#f1eee4'), size=0.012, bump=0.15, sheen=0.0, name='trim')
    dark = mat('plastic-matte', '#22242a', name='closure')

    # The band: an open ring round the head, taller at the front, narrower at the back, and tipped so that it sits
    # lower behind, as a visor does; the far side of the ring then hides behind the near one.
    z_mid = 0.68
    tip = math.tan(rad(6))

    def band_height(t):
        # Tallest in the middle of the forehead, so its top edge arches.
        a = abs((t + math.pi) % (2 * math.pi) - math.pi)
        return 0.21 + 0.19 * (1 - smooth(a, 0.0, rad(95)))

    def band_at(t, v, out):
        """v from 0 (bottom) to 1 (top), `out` beyond the band's middle surface."""
        h = band_height(t)
        q = oval(t, 0.93, out - 0.02 * v)
        return Vector((q.x, q.y, z_mid + q.x * tip - 0.16 + h * v))

    section = [(0.0, 0.0), (0.028, 0.02), (0.035, 0.08), (0.04, 0.5), (0.035, 0.92), (0.028, 0.98), (0.0, 1.0),
               (-0.015, 0.95), (-0.018, 0.5), (-0.015, 0.05)]
    rows = [[band_at(t, v, o) for t in angles()] for o, v in section]
    verts, faces = [], []
    grid(verts, faces, rows, closed_rows=True, closed_cols=True)
    faces = [tuple(reversed(f)) for f in faces]
    band_ob = add('band', verts, faces, [cloth])
    face_out(band_ob)

    # The bill: front only, its ends run into the band, curved across like a cap's.
    half = rad(82)

    def width(t):
        a = abs((t + math.pi) % (2 * math.pi) - math.pi)
        return 0.015 + 0.68 * max(0.0, 1 - (a / half) ** 2.6) ** 0.65

    def tilt(t, u):
        a = abs((t + math.pi) % (2 * math.pi) - math.pi)
        return -7 - 6 * u - 8 * smooth(a, 0.2, half) * u

    def lift(t, u):
        # Tipped as the band is, and curved across like a cap's bill: its sides bend down.
        return oval(t, 0.93).x * tip - 0.3 * u * math.sin(t) ** 2

    brim = Brim(0.6, width, tilt, thick=0.06, inset=0.05, lift=lift, scale=0.96, arc=(-half, half))
    brim_ob = brim.mesh('brim', cloth, under=under, segments=90)

    paths = []
    ts = [-half + 2 * half * i / 110 for i in range(111)]
    for u in (0.3, 0.47, 0.64, 0.81):
        path = [(brim.at(t, u, 1, 0.0), (brim.at(t, u, 1, 0.1) - brim.at(t, u)).normalized())
                for t in ts if width(t) > 0.3]
        paths.append(path)
    stitching = dashes('stitching', paths, thread, width=0.015, height=0.008)
    binding = tube('binding', [brim.at(t, 0.985, 1, -0.03) for t in ts], 0.042, trim, closed=False)
    top_edge = tube('seam', ring_path(lambda t: band_at(t, 0.985, 0.012), 120), 0.022, trim)

    # The closure at the back: a strap tab over the band with a clip.
    back = [math.pi + rad(-26) + rad(52) * i / 40 for i in range(41)]
    strap_rows = [[band_at(t, v, o) for t in back] for o, v in
                  ((0.03, 0.22), (0.062, 0.26), (0.066, 0.5), (0.062, 0.74), (0.03, 0.78))]
    sv, sf = [], []
    grid(sv, sf, strap_rows, closed_rows=True, closed_cols=False)
    sf.append(tuple(k * 41 for k in range(5)))
    sf.append(tuple(k * 41 + 40 for k in reversed(range(5))))
    strap = add('strap', sv, sf, [dark])
    clip = buckle_part('buckle', mat('metal-silver', '#c8ccd2', name='buckle-metal'))
    kit.place.on(clip, strap, 180, 0.5, offset=0.0)
    return [band_ob, brim_ob, stitching, binding, top_edge, strap, clip]


SHAPES = {'bucket-hat': bucket_hat, 'fedora': fedora, 'cowboy-hat': cowboy_hat, 'top-hat': top_hat,
          'sun-visor': sun_visor}


def build(params, kit):
    shape = params.get('shape')
    if shape not in SHAPES:
        raise ValueError(f'brimmed has no shape {shape!r}; its shapes are {", ".join(SHAPES)}')
    parts = SHAPES[shape](kit, params)
    pivot = bpy.data.objects.new('pivot', None)
    pivot.location = (0.0, 0.0, 0.42)
    bpy.context.scene.collection.objects.link(pivot)
    return parts
