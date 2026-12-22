"""The knit family: soft hats in stockinette and rib knit. The plan is docs/plans/2026-12-19-scripted-gear-plan.md
(Task 4); the how-to is ../../gear/README.md.

`params`:

- `shape`: "beanie" (a snug, uncuffed beanie, gathered at its top), "pom-pom-beanie" (a tall crown with a zigzag band,
  a deep folded cuff and a pom-pom), "trapper-hat" (earflaps, a raised front flap and tasseled braids) or
  "propeller-beanie" (a skullcap of alternating wedges under a two-blade propeller).
- `color`: "#rrggbb", the recolorable part: the crown, or the propeller cap's `panels`.
- `trim`: "#rrggbb", the second color: the pom-pom beanie's cuff, band and pom-pom, the trapper's fuzz, the propeller
  cap's `panels alt`.

Every shape is lofted from the mannequin's own outline at the band, so it hugs a head that is longer front to back than
side to side. Its lower edge is lower at the back than at the front, and is open: the wearer cuts the head out of it.
"""
import math

import bpy
from mathutils import Vector

SEGMENTS = 192          # round the head: enough that no silhouette is faceted
ROWS = 72               # up a crown
BAND = 0.42             # the mannequin's band, where the pivot is
CLEAR = 0.022           # between the head and the hat's inside
WALL = 0.05             # a crown's thickness


# ---------------------------------------------------------------- the head

def hug(kit, angle, z, k, proud=0.0):
    """The point at `angle` and height `z` of a hat whose width is `k` times the head's at the band: never inside the
    head, whatever `k` says, and `proud` further out than its clearance."""
    bx, by = kit.mannequin.skin(BAND, angle)
    base = math.hypot(bx, by)
    ux, uy = bx / base, by / base
    hx, hy = kit.mannequin.skin(z, angle)
    r = max(base * k, math.hypot(hx, hy) if k > 0 else 0.0)
    r += (CLEAR + proud) if k > 0 else 0.0
    return (ux * r, uy * r, z)


def spline(points, u):
    """Catmull-Rom through `points` (tuples), u from 0 to 1."""
    n = len(points) - 1
    i = min(int(u * n), n - 1)
    t = u * n - i
    p = [points[max(i - 1, 0)], points[i], points[i + 1], points[min(i + 2, n)]]
    return tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
                 for a, b, c, d in zip(*p))


def outward(p):
    """Roughly the way a hat faces at a point: away from a point low on the head's axis."""
    v = (p[0], p[1], p[2] - 0.35)
    length = math.hypot(*v) or 1.0
    return tuple(c / length for c in v)


def push(p, d):
    n = outward(p)
    return tuple(a + b * d for a, b in zip(p, n))


class Crown:
    """A crown as a function of (angle, u): u runs from its lower edge (0) to its apex (1) through a profile of
    (z, k). `tilt` raises the front of the lower edge and drops its back, fading out up the crown. For a slouch, `lean`
    carries the top toward the back, `sway` toward the wearer's left, and `droop` lets it fall. `grooves` is the number
    of decrease furrows gathering the top, `depth` deep, with a swell of `gather` between them. `fold` is how deep a
    soft fold sags across the upper crown."""

    def __init__(self, kit, profile, tilt=0.0, lean=0.0, droop=0.0, sway=0.0, grooves=0, depth=0.0, gather=0.0,
                 fold=0.0):
        self.kit, self.profile, self.tilt, self.lean = kit, profile, tilt, lean
        self.droop, self.sway, self.fold = droop, sway, fold
        self.grooves, self.depth, self.gather = grooves, depth, gather

    def __call__(self, a, u, proud=0.0):
        z, k = spline(self.profile, u)
        z += self.tilt * math.cos(a) * (1 - u) ** 1.5
        k = max(k, 0.0) if u < 1 else 0.0
        x, y, z = hug(self.kit, a, z, k)
        fall = max(0.0, (u - 0.3) / 0.7)
        x -= self.lean * fall ** 1.7
        y += self.sway * fall ** 1.7
        z -= self.droop * fall ** 2.5
        p = (x, y, z)
        if self.grooves and 0.36 < u < 1:
            # Decreases: a furrow where each pair of columns is knit together, deepest just short of the apex, and a
            # soft swell between furrows, so the top reads as drawn together.
            w = min(1.0, (u - 0.36) / 0.34) * min(1.0, (1 - u) / 0.08)
            phase = (a * self.grooves / (2 * math.pi) + 0.5) % 1.0 - 0.5
            furrow = self.depth * math.exp(-(phase / 0.09) ** 2)
            p = push(p, w * (self.gather * math.cos(math.pi * phase) ** 2 - furrow))
        if self.fold:
            # One soft fold where the loose top sags onto the crown, slanting across the front of the wearer's left.
            near = max(0.0, math.cos(a - math.radians(55))) ** 0.7
            line = u - 0.68 - 0.10 * math.sin(a - math.radians(55))
            p = push(p, self.fold * near * (0.6 * math.exp(-((line - 0.11) / 0.09) ** 2) - math.exp(-(line / 0.05) ** 2)))
        return push(p, proud) if proud else p


# ---------------------------------------------------------------- meshes

def mesh(name, verts, faces, mats=(), slots=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    for m in mats:
        me.materials.append(m)
    if slots:
        me.polygons.foreach_set('material_index', slots)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def solidify(ob, thickness, offset=1.0):
    so = ob.modifiers.new('Solidify', 'SOLIDIFY')
    so.thickness, so.offset, so.use_even_offset = thickness, offset, False
    return ob


def grid(name, point, nu, nv, mat, wrap=False):
    """A sheet through point(i / nu, j / nv). Its front is where i turns left of j (i to the wearer's left, j up)."""
    cols = nu if wrap else nu + 1
    verts = [point(i / nu, j / nv) for j in range(nv + 1) for i in range(cols)]
    faces = [(j * cols + i, j * cols + (i + 1) % cols, (j + 1) * cols + (i + 1) % cols, (j + 1) * cols + i)
             for j in range(nv) for i in range(nu)]
    return mesh(name, verts, faces, [mat])


def pillow(name, point, nu, nv, mat):
    """A cushion with a rounded edge: point(i / nu, j / nv, face) for its inner (face 0) and outer (face 1) sheets,
    which meet all round the edge. Its front is where i turns left of j."""
    cols = nu + 1
    index, verts = {}, []
    for face in (0, 1):
        for j in range(nv + 1):
            for i in range(cols):
                if face and (i in (0, nu) or j in (0, nv)):
                    index[face, i, j] = index[0, i, j]
                    continue
                index[face, i, j] = len(verts)
                verts.append(point(i / nu, j / nv, face))
    faces = []
    for face in (0, 1):
        for j in range(nv):
            for i in range(nu):
                quad = [index[face, i, j], index[face, i + 1, j], index[face, i + 1, j + 1], index[face, i, j + 1]]
                faces.append(quad if face else quad[::-1])
    return mesh(name, verts, faces, [mat]), index


def puff(s, t):
    """How full a cushion is at (s, t), each -1 to 1: 0 at the edges, rounding quickly up to 1."""
    return (max(0.0, 1 - s ** 4) * max(0.0, 1 - t ** 4)) ** 0.4


def domed(name, crown, mats, angles=(0.0, 2 * math.pi), thickness=WALL, rows=ROWS):
    """A crown's shell, its apex one vertex. `angles` makes a wedge of it."""
    a0, a1 = angles
    full = abs(a1 - a0 - 2 * math.pi) < 1e-6
    n = SEGMENTS if full else max(8, round(SEGMENTS * (a1 - a0) / (2 * math.pi)))
    cols = n if full else n + 1
    verts = [crown(a0 + (a1 - a0) * i / n, j / rows) for j in range(rows) for i in range(cols)]
    apex = len(verts)
    verts.append(crown(0.0, 1.0))
    faces = [(j * cols + i, j * cols + (i + 1) % cols, (j + 1) * cols + (i + 1) % cols, (j + 1) * cols + i)
             for j in range(rows - 1) for i in range(n)]
    faces += [((rows - 1) * cols + i, (rows - 1) * cols + (i + 1) % cols, apex) for i in range(n)]
    ob = mesh(name, verts, faces, mats)
    return solidify(ob, thickness)


def ring(kit, name, mat, z0, z1, k, tilt, proud, thick, ribs=0, rib_depth=0.0, round_=0.45):
    """A hem or a cuff: a rounded band round the head from z0 to z1, its inside `proud` off the head and `thick`
    through. `ribs` stands ridges on its outside, so a ribbing shows on the outline too."""
    half_z, half_r = (z1 - z0) / 2, thick / 2
    section = 40
    n = max(SEGMENTS, ribs * 8)

    def point(u, v):
        a, t = 2 * math.pi * u, 2 * math.pi * v
        c, s = math.cos(t), math.sin(t)
        out = half_r * math.copysign(abs(c) ** round_, c)
        up = half_z * math.copysign(abs(s) ** round_, s)
        ridge = rib_depth * math.cos(ribs * a) * max(c, 0.0) ** 0.3 if ribs else 0.0
        z = (z0 + z1) / 2 + up + tilt * math.cos(a)
        return hug(kit, a, z, k, proud + half_r + out + ridge)

    verts = [point(i / n, j / section) for j in range(section) for i in range(n)]
    faces = [(j * n + i, j * n + (i + 1) % n, ((j + 1) % section) * n + (i + 1) % n, ((j + 1) % section) * n + i)
             for j in range(section) for i in range(n)]
    return mesh(name, verts, faces, [mat])


def tube(name, points, radius, mat, taper=None):
    """A round cord through `points`, as a mesh. `taper`(t) scales its radius along it."""
    sides = 12
    verts, faces = [], []
    last = len(points) - 1
    pts = [Vector(p) for p in points]
    normal = None
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, last)] - pts[max(i - 1, 0)]).normalized()
        if normal is None:
            normal = t.orthogonal()
        normal = (normal - t * normal.dot(t)).normalized()
        other = t.cross(normal)
        r = radius * (taper(i / last) if taper else 1.0)
        turns = [2 * math.pi * j / sides for j in range(sides)]
        verts += [tuple(p + (normal * math.cos(t) + other * math.sin(t)) * r) for t in turns]
    for i in range(last):
        for j in range(sides):
            faces.append((i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides,
                          (i + 1) * sides + j))
    faces.append(tuple(range(sides))[::-1])
    faces.append(tuple(range(last * sides, last * sides + sides)))
    return mesh(name, verts, faces, [mat])


def darker(mat, factor):
    """The material with its color multiplied by `factor` after its ramp."""
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    ramp = bsdf.inputs['Base Color'].links[0].from_socket
    mul = nt.nodes.new('ShaderNodeVectorMath')
    mul.operation = 'SCALE'
    nt.links.new(ramp, mul.inputs[0])
    mul.inputs['Scale'].default_value = factor
    nt.links.new(mul.outputs[0], bsdf.inputs['Base Color'])
    return mat


def dimmed(mat, factor):
    """A gloss material with its painted window turned down: in full it washes a flat face that looks up to white."""
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    strength = bsdf.inputs['Emission Strength']
    mul = nt.nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    nt.links.new(strength.links[0].from_socket, mul.inputs[0])
    mul.inputs[1].default_value = factor
    nt.links.new(mul.outputs[0], strength)
    return mat


def ragged(ob, size, strength, group=None):
    """A fuzzy outline: a Displace with a fine Clouds texture, held off where a vertex group says."""
    tex = bpy.data.textures.new(ob.name + ' tufts', 'CLOUDS')
    tex.noise_scale, tex.noise_depth = size, 1
    d = ob.modifiers.new('Tufts', 'DISPLACE')
    d.texture, d.strength, d.mid_level = tex, strength, 0.5
    if group:
        d.vertex_group = group


def plush(ob, group):
    ragged(ob, 0.17, 0.085, group=group)
    ragged(ob, 0.07, 0.045, group=group)


def label(kit, surface, z, width, height, ground, accent, name='label'):
    """A woven label: a ground cloth, a stitched border and a stripe, bent onto the surface's front at height `z`."""
    nx, ny = 36, 22
    cloth = kit.materials.material('canvas', ground, size=0.014, bump=0.4, name='label cloth')
    thread = kit.materials.material('twill', accent, size=0.012, name='label thread')
    verts = [(width * (i / nx - 0.5), height * (j / ny - 0.5), 0.0) for j in range(ny + 1) for i in range(nx + 1)]
    faces, slots = [], []
    for j in range(ny):
        for i in range(nx):
            faces.append((j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i))
            edge_x, edge_y = min(i, nx - 1 - i), min(j, ny - 1 - j)
            stitch = ((edge_y in (2, 3) and 3 <= i < nx - 3 and i % 5 < 3)
                      or (edge_x in (2, 3) and 3 <= j < ny - 3 and j % 5 < 3))
            stripe = (11 <= j < 15 and 8 <= i < nx - 8) or (7 <= j < 9 and 12 <= i < nx - 12)
            slots.append(1 if stitch or stripe else 0)
    ob = mesh(name, verts, faces, [cloth, thread], slots)
    bpy.context.view_layer.update()
    low = min((surface.matrix_world @ v.co).z for v in surface.data.vertices)
    high = max((surface.matrix_world @ v.co).z for v in surface.data.vertices)
    kit.place.on(ob, surface, 0.0, (z - low) / (high - low), offset=0.012, wrap=True)
    solidify(ob, 0.008)
    return ob


# ---------------------------------------------------------------- the shapes

def beanie(kit, p):
    color = p.get('color', '#5c5e68')
    yarn = kit.materials.material('knit', color, columns=60, rows=15.0, bump=0.9, name='crown knit')
    rib = kit.materials.material('rib-knit', color, ribs=44, name='hem rib')
    crown = Crown(kit, [(0.31, 1.025), (0.50, 1.04), (0.70, 1.015), (0.90, 0.935), (1.08, 0.795), (1.23, 0.595),
                        (1.34, 0.33), (1.38, 0.0)], tilt=0.11, lean=0.24, droop=0.05, sway=0.14, grooves=7,
                  depth=0.08, gather=0.065, fold=0.042)
    body = domed('crown', crown, [yarn])
    # The decreases: the stitches in each furrow are darkened, so the gathered top reads even where the furrow's own
    # shadow is lost. The darkening is after the color ramp, so a variant's recolor of `crown`, lifts and all, keeps it.
    body.data.materials.append(darker(kit.materials.material('knit', color, columns=60, rows=15.0, name='decrease knit'),
                                      0.55))
    for face in body.data.polygons:
        row, i = divmod(face.index, SEGMENTS)
        phase = ((i + 0.5) / SEGMENTS * 7 + 0.5) % 1.0 - 0.5
        if row >= ROWS * 0.42 and abs(phase) < 0.04 + 0.06 * (row / ROWS - 0.42):
            face.material_index = 1
    hem = ring(kit, 'hem', rib, 0.21, 0.41, 1.025, 0.11, 0.035, 0.07, ribs=44, rib_depth=0.008, round_=0.5)
    tag = label(kit, hem, 0.42, 0.34, 0.175, '#e8ddc0', '#8c2f2a')
    return [body, hem, tag]


def pom_pom_beanie(kit, p):
    color, trim = p.get('color', '#2f62b5'), p.get('trim', '#f7dda0')
    yarn = kit.materials.material('knit', color, columns=40, rows=10.0, bump=0.9, name='crown knit')
    band_yarn = kit.materials.material('knit', trim, columns=40, rows=10.0, bump=0.8, name='band knit')
    rib = kit.materials.material('rib-knit', trim, ribs=36, name='cuff rib')
    crown = Crown(kit, [(0.44, 1.025), (0.70, 1.025), (0.96, 0.93), (1.20, 0.77), (1.40, 0.55), (1.53, 0.30),
                        (1.58, 0.0)], tilt=0.07, grooves=8, depth=0.025, gather=0.012)
    body = domed('crown', crown, [yarn])

    def zigzag(name, u0, u1, amp):
        def point(i, j):
            a = 2 * math.pi * i
            teeth = abs((i * 14) % 1.0 - 0.5) * 2 - 0.5
            return crown(a, u0 + (u1 - u0) * j + amp * teeth, proud=WALL + 0.004)
        return solidify(grid(name, point, 14 * 20, 6, band_yarn, wrap=True), 0.014)

    band = zigzag('band', 0.45, 0.55, 0.11)
    stripe = zigzag('stripe', 0.66, 0.73, 0.0)
    cuff = ring(kit, 'cuff', rib, 0.27, 0.72, 1.035, 0.09, 0.03, 0.12, ribs=36, rib_depth=0.012, round_=0.55)

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=6, radius=0.29)
    pom = bpy.context.active_object
    pom.name = 'pom-pom'
    top = crown(0.0, 1.0)
    pom.location = (top[0], top[1], top[2] + 0.23)
    pom.data.materials.append(kit.materials.material('fuzz', trim, size=0.065, name='pom fuzz'))
    pom.data.polygons.foreach_set('use_smooth', [True] * len(pom.data.polygons))
    ragged(pom, 0.075, 0.09)
    tag = label(kit, cuff, 0.55, 0.36, 0.2, '#27406e', '#f0e4c4')
    return [body, band, stripe, cuff, pom, tag]


def trapper_hat(kit, p):
    color, trim = p.get('color', '#7a4a2b'), p.get('trim', '#f8e6bc')
    yarn = kit.materials.material('knit', color, columns=40, rows=10.0, bump=0.9, name='crown knit')
    fur = kit.materials.material('fuzz', trim, size=0.12, bump=0.45, name='lining fuzz')
    cord = kit.materials.material('rib-knit', color, ribs=5, bump=0.6, name='braid yarn')
    tassel_yarn = kit.materials.material('knit', trim, columns=16, rows=16.0, name='tassel yarn')
    crown = Crown(kit, [(0.22, 1.06), (0.45, 1.075), (0.72, 1.05), (0.98, 0.93), (1.17, 0.72), (1.28, 0.45),
                        (1.33, 0.0)], tilt=0.15, grooves=6, depth=0.02, gather=0.008)
    body = domed('crown', crown, [yarn])

    # The front flap: a thick panel turned up across the forehead, its corners rounded and its top leaning out a little.
    nu, nv = 96, 44
    half = math.radians(52)

    def front(i, j, face):
        s, t = 2 * i - 1, 2 * j - 1
        round_u = 1 - 0.30 * abs(t) ** 6 * abs(s) ** 2
        round_v = 1 - 0.28 * abs(s) ** 6
        a = half * s * round_u
        # Its top edge rises in the middle, higher than the crown is there, so it reads as a flap turned up.
        z = 0.72 + 0.29 * t * round_v + max(t, 0.0) * 0.14 * (1 - s * s)
        k = 1.075 - 0.10 * j
        return hug(kit, a, z, k, 0.05 + 0.08 * j + 0.15 * face * puff(s, t))

    flap, index = pillow('front flap', front, nu, nv, fur)
    # Two sizes of soft tufts, held off under the label, so it has a smooth place to lie.
    smooth = flap.vertex_groups.new(name='tufts')
    for (face, i, j), v in index.items():
        s, t = 2 * i / nu - 1, 2 * j / nv - 1
        weight = min(1.0, max(0.0, max((abs(s) - 0.40) / 0.14, (abs(t) - 0.52) / 0.22))) if face else 1.0
        smooth.add([v], weight, 'REPLACE')
    plush(flap, group='tufts')

    # An ear flap: angle and height as a function of (i across, j down), wider at the top than at its round end.
    def ear(side, grow=0.0, proud=0.07):
        def point(i, j):
            s = 2 * i - 1
            u = 1 - j                      # j up the sheet, u down the flap
            width = math.radians(35 + grow * 60) * (1 - 0.55 * u ** 2.6)
            a = side * (math.radians(101) + s * width)
            z_top, z_end = 0.45, -0.46 - grow
            z = z_top + (z_end - z_top) * u
            z += 0.2 * s * s * u ** 3 + 0.10 * math.cos(a) * (1 - u)     # a round end, and the top on the crown's line
            # They swing out from the head as they fall, so a player sees their faces from the front.
            k = 1.085 + 0.27 * u ** 1.4
            x, y, z = hug(kit, a, z, k, proud + 0.03 * math.sin(math.pi * u))
            return (x + 0.10 * u * max(s * -side * side, 0.0), y, z)
        if side > 0:
            return point
        return lambda i, j: point(1 - i, j)     # mirrored, so the front of the sheet still faces out

    flaps, linings, cords, tassels = [], [], [], []
    for side, name in ((1, 'left'), (-1, 'right')):
        outer = grid(f'ear flap {name}', ear(side), 40, 60, yarn)
        flaps.append(solidify(outer, 0.04))
        under = ear(side, grow=0.085, proud=0.035)

        def cushion(i, j, face, under=under):
            # Full at its rim, where it shows past the knit, and thin under the middle, so it never comes through.
            s, t = 2 * i - 1, 2 * j - 1
            rim = min(1.0, max(0.0, max(abs(s), abs(t)) - 0.55) / 0.25)
            x, y, z = under(i, j)
            n = outward((x, y, 0.35))
            d = puff(s, t) * ((0.015 + 0.04 * rim) if face else -(0.015 + 0.075 * rim))
            return (x + n[0] * d, y + n[1] * d, z)

        lining, index = pillow(f'lining {name}', cushion, 70, 100, fur)
        rim = lining.vertex_groups.new(name='tufts')
        for (face, i, j), v in index.items():
            edge = max(abs(2 * i / 70 - 1), abs(2 * j / 100 - 1))
            rim.add([v], min(1.0, max(0.0, edge - 0.62) / 0.2) if face else 1.0, 'REPLACE')
        plush(lining, group='tufts')
        linings.append(lining)

        end = ear(side)(0.5, 0.0)
        steps = 60

        def path(t, phase):
            # The braid drifts back and in as it falls, so the far one hides wholly behind the head in a three-quarter view.
            x = end[0] - 0.09 * t
            y = end[1] + side * (0.03 * math.sin(math.pi * t) + 0.02 - 0.08 * t)
            z = end[2] + 0.06 - 0.22 * t
            w = 2 * math.pi * 4.0 * t + phase
            return (x + 0.03 * math.cos(w), y + 0.03 * math.sin(w), z)

        for n, phase in enumerate((0.0, 2 * math.pi / 3, 4 * math.pi / 3)):
            cords.append(tube(f'braid {name} {n + 1}', [path(i / steps, phase) for i in range(steps + 1)], 0.033, cord))
        tip = path(1.0, 0.0)
        tip = (tip[0] - 0.03, tip[1], tip[2])
        knot = tube(f'tassel knot {name}', [(tip[0], tip[1], tip[2] + 0.04), (tip[0], tip[1], tip[2] - 0.05)], 0.075,
                    cord)
        tassels.append(knot)
        for n in range(11):
            a = 2 * math.pi * n / 11
            points = [(tip[0] + math.cos(a) * (0.035 + 0.075 * (i / 8) ** 0.7),
                       tip[1] + math.sin(a) * (0.035 + 0.075 * (i / 8) ** 0.7),
                       tip[2] - 0.02 - 0.19 * i / 8 - (0.02 if n % 2 else 0.0) * i / 8) for i in range(9)]
            tassels.append(tube(f'tassel {name} {n + 1}', points, 0.03, tassel_yarn, taper=lambda t: 1 - 0.4 * t ** 3))

    tag = label(kit, flap, 0.70, 0.40, 0.22, '#7c2f24', '#f0e0bc')
    tag.visible_shadow = False      # its shadow on the deep fleece below reads as a stain the label's own width
    return [body, flap, *flaps, *linings, *cords, *tassels, tag]


def propeller_beanie(kit, p):
    color, trim = p.get('color', '#d22f27'), p.get('trim', '#f5c21b')
    red = kit.materials.material('knit', color, columns=64, rows=17.0, bump=0.6, name='panel knit')
    yellow = kit.materials.material('knit', trim, columns=64, rows=17.0, bump=0.6, name='panel alt knit')
    piping = kit.materials.material('plastic-matte', '#22336b', name='piping cord')
    rib = kit.materials.material('rib-knit', '#2b418c', ribs=60, name='band rib')
    metal = kit.materials.material('metal-silver', '#c9ced6', name='post metal')
    blue = dimmed(kit.materials.material('plastic-gloss', '#1150c4', name='propeller plastic'), 0.25)
    # An elliptical dome on a short upright side: it curves smoothly all the way over and is level at its apex, where
    # the post stands.
    profile = [(0.36, 1.035), (0.50, 1.035)]
    profile += [(0.50 + 0.70 * math.sin(t), 1.035 * math.cos(t)) for t in (math.pi / 2 * i / 10 for i in range(1, 10))]
    profile += [(1.20, 0.075), (1.20, 0.0)]     # level at the very top, which the spline alone would leave a cone
    crown = Crown(kit, profile, tilt=0.09)
    wedges = 6

    def wedge(name, mat, which):
        parts = []
        for w in which:
            mid = 2 * math.pi * w / wedges
            part = domed(f'wedge {w}', crown, [mat], angles=(mid - math.pi / wedges, mid + math.pi / wedges))
            parts.append(part)
        # The three of a color are one object, so a variant names one thing for it.
        verts, faces = [], []
        for part in parts:
            start = len(verts)
            verts += [tuple(v.co) for v in part.data.vertices]
            faces += [tuple(start + i for i in f.vertices) for f in part.data.polygons]
            bpy.data.objects.remove(part)
        return solidify(mesh(name, verts, faces, [mat]), WALL)

    panels = wedge('panels', red, (0, 2, 4))
    alt = wedge('panels alt', yellow, (1, 3, 5))
    seams = []
    for w in range(wedges):
        a = 2 * math.pi * (w + 0.5) / wedges
        points = [crown(a, i / 40 * 0.985, proud=WALL + 0.002) for i in range(41)]
        seams.append(tube(f'piping {w + 1}', points, 0.022, piping))
    band = ring(kit, 'band', rib, 0.26, 0.44, 1.03, 0.09, 0.03, 0.07, ribs=60, rib_depth=0.006, round_=0.4)

    def lathed(name, profile, mat, sides=64):
        def point(i, j):
            r, z = profile[round(j * (len(profile) - 1))]
            a = 2 * math.pi * i
            return (r * math.cos(a), r * math.sin(a), z)
        return grid(name, point, sides, len(profile) - 1, mat, wrap=True)

    # The button at the top and the post on it, one part about its own foot.
    post = lathed('post', [(0.001, -0.03), (0.15, -0.03), (0.15, 0.03), (0.12, 0.07), (0.055, 0.09), (0.045, 0.12),
                           (0.045, 0.32), (0.001, 0.32)], metal)
    bpy.context.view_layer.update()
    # Just under the very top of the dome, which is level there, so the post stands upright.
    zs = [v[2] for v in (panels.matrix_world @ v.co for v in panels.evaluated_get(
        bpy.context.evaluated_depsgraph_get()).data.vertices)]
    kit.place.on(post, panels, 0.0, 1 - 0.00006 / (max(zs) - min(zs)))
    bpy.context.view_layer.update()
    print('post tilt, degrees:', math.degrees((post.matrix_world.to_3x3() @ Vector((0, 0, 1))).angle(Vector((0, 0, 1)))),
          'at', tuple(round(c, 3) for c in post.matrix_world.translation))
    bpy.context.view_layer.update()
    head = post.matrix_world @ Vector((0.0, 0.0, 0.30))

    # Two blades, each a paddle twisted about its own length, turned so a player sees both from the front.
    turn = math.radians(68)

    def blade(sign):
        def point(i, j):
            r = 0.05 + 0.66 * j
            half = 0.045 + 0.155 * math.sin(math.pi * min(1.0, j * 0.90 + 0.02)) ** 0.7 * min(1.0, j * 2.5 + 0.2)
            if j > 0.8:
                half *= math.sqrt(max(0.0, 1 - ((j - 0.8) / 0.2) ** 2)) * 0.96 + 0.04
            across = (2 * i - 1) * half
            twist = math.radians(34)
            x, y, z = sign * r, sign * across * math.cos(twist), across * math.sin(twist) + 0.04 * j
            return (head.x + x * math.cos(turn) - y * math.sin(turn), head.y + x * math.sin(turn) + y * math.cos(turn),
                    head.z + z)
        return point

    blades = []
    for sign in (1, -1):
        b = grid(f'blade {"a" if sign > 0 else "b"}', blade(sign), 16, 48, blue)
        solidify(b, 0.04, offset=0.0)
        bevel = b.modifiers.new('Bevel', 'BEVEL')
        bevel.width, bevel.segments = 0.015, 3
        blades.append(b)
    hub = lathed('hub', [(0.001, -0.075), (0.09, -0.07), (0.105, -0.02), (0.105, 0.04), (0.085, 0.085), (0.045, 0.11),
                         (0.001, 0.118)], kit.materials.material('plastic-gloss', trim, name='hub plastic'))
    hub.location = head
    tag = label(kit, band, 0.44, 0.30, 0.15, '#f3ead2', '#c02a24')
    return [panels, alt, *seams, band, post, *blades, hub, tag]


SHAPES = {'beanie': beanie, 'pom-pom-beanie': pom_pom_beanie, 'trapper-hat': trapper_hat,
          'propeller-beanie': propeller_beanie}


def build(params, kit):
    shape = params.get('shape')
    if shape not in SHAPES:
        raise ValueError(f'knit has no shape {shape!r}; its shapes are {", ".join(SHAPES)}')
    pivot = bpy.data.objects.new('pivot', None)
    pivot.location = (0.0, 0.0, BAND)
    bpy.context.scene.collection.objects.link(pivot)
    return SHAPES[shape](kit, params)
