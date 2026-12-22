"""Neckwear: a bow tie, a necktie, a bandana and a curb chain, fitted to the mannequin's neck.

`build(params, kit)` takes these params:
- `shape`: "bow-tie", "necktie", "bandana" or "chain".
- `color`: "#rrggbb", the cloth's color, or the chain's metal's; or [r, g, b] in linear light, which may pass 1. Cloth
  that hangs straight down catches little of the rig's overhead light, so a yellow or a pale pink no brighter than a hex
  color renders olive or dusty.
- `metal`: the chain's material kind, "metal-gold" (default) or "metal-silver".

The neck is a plain upright cylinder (mannequin.NECK), so everything here is computed round its axis. The pivot is at
`neck-front`'s height on the head's vertical axis.

The knots and the chain's links are set on the neck with `place.on`, which records where each touches it. Each is redrawn
about its own origin first (`set_on_neck`), so it goes where `place.on` puts it.
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

SHAPES = ('bow-tie', 'necktie', 'bandana', 'chain')


def smooth(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def spow(x, p):
    return math.copysign(abs(x) ** p, x)


def squircle(a, n=4.0):
    """(cos, sin) pushed out to a rounded square, the points kept evenly spread: a knot's cross-section."""
    c, s = math.cos(a), math.sin(a)
    r = (abs(c) ** n + abs(s) ** n) ** (-1 / n)
    return c * r, s * r


def mesh(name, verts, faces, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def tube(name, point, nu, nv, mat, closed_u=False):
    """A surface of rings: `point(u, a)` for u from 0 to 1 and the angle a round each ring. Open ends are capped."""
    rings = nu if closed_u else nu + 1
    verts = [point(i / nu, 2 * math.pi * j / nv) for i in range(rings) for j in range(nv)]
    faces = []
    for i in range(nu):
        k = (i + 1) % rings
        for j in range(nv):
            faces.append((i * nv + j, k * nv + j, k * nv + (j + 1) % nv, i * nv + (j + 1) % nv))
    if not closed_u:
        faces.append(tuple(range(nv)))
        faces.append(tuple(range((rings - 1) * nv, rings * nv)))
    return mesh(name, verts, faces, mat)


def join(name, parts):
    """Several meshes of one material as one object."""
    bm = bmesh.new()
    for p in parts:
        bm.from_mesh(p.data)
    first = parts[0]
    bm.to_mesh(first.data)
    bm.free()
    for p in parts[1:]:
        bpy.data.objects.remove(p)
    first.name = first.data.name = name
    return first


def set_on_neck(kit, ob, neck, around, z, offset):
    """Place `ob`, drawn where it should lie in the world, on the neck at `around` degrees and height `z`, standing
    `offset` off it. Its mesh is first redrawn about its own origin, outward +Z and upward +Y, so where it ends up is
    `place.on`'s doing: on a neck that is not where the drawing took it to be, the part follows the neck."""
    n = kit.mannequin.NECK
    out = Vector((math.cos(math.radians(around)), math.sin(math.radians(around)), 0.0))
    up = Vector((0.0, 0.0, 1.0))
    origin = Vector((n['x'], 0.0, z)) + out * (n['radius'] + offset)
    frame = Matrix((up.cross(out), up, out)).transposed().to_4x4()
    frame.translation = origin
    ob.data.transform(frame.inverted())
    bottom = kit.mannequin.NECK_BOTTOM_Z
    kit.place.on(ob, neck, around, (z - bottom) / (n['top'] - bottom), offset=offset)


def at(kit, theta, r, z):
    """A point round the neck's axis: `theta` from the front toward +Y, `r` from the axis."""
    return Vector((kit.mannequin.NECK['x'] + r * math.cos(theta), r * math.sin(theta), z))


def ribbon(kit, name, zc, height, thick, mat):
    """A flat band round the neck, its middle at height `zc(theta)`, with rounded edges."""
    r0 = kit.mannequin.NECK['radius'] + thick / 2 + 0.004

    def point(u, a):
        t = 2 * math.pi * u
        return at(kit, t, r0 + thick / 2 * spow(math.sin(a), 0.5), zc(t) + height / 2 * spow(math.cos(a), 0.6))
    return tube(name, point, 128, 24, mat, closed_u=True)


# ---------------------------------------------------------------- the bow tie

def bow_wing(kit, side, mat, back=False):
    """One wing: a soft flat loop, pinched at the knot, pleated, its end rounded and bent back round the neck."""
    def point(u, a):
        u = math.sin(u * math.pi / 2)                       # rings gather toward the end, where it closes
        v = spow(math.cos(a), 0.8)                          # across, gathered at the two edges
        s = math.sin(a)
        length = (0.60 if back else 0.585) * (1 - 0.075 * abs(v) ** 4 - 0.035 * (1 - v * v) ** 2)
        y = 0.04 + u * length
        h = 0.085 + (0.200 if back else 0.215) * math.sin(u * math.pi / 2) ** 1.35
        z = v * h
        # pleats that fan from the knot, deepest there
        fade = (1 - u) ** 0.9 * 0.85 + 0.15 * (1 - u * u)
        pleat = 0.046 * fade * (math.cos(2.6 * math.pi * v) - 0.25 * math.cos(5.2 * math.pi * v))
        loop = 0.045 * math.sin(math.pi * u ** 0.85) * (1 - v * v)
        t = (0.040 if back else 0.062) * max(1 - u ** 14, 0.0) ** 0.5
        t *= 1 - 0.3 * math.sin(math.pi * min(u * 1.2, 1.0))          # the middle of a loop lies flatter than its edges
        t *= 1 + 0.35 * abs(v) ** 6
        x = 0.455 - 0.50 * y * y + (0 if back else pleat + loop) + t / 2 * spow(s, 0.55)
        if back:
            x -= 0.062
            tilt = math.radians(8.5)                        # the back layer's ends sit a little askew, so they show
            y, z = y * math.cos(tilt) - z * math.sin(tilt) * 0.3, z + (y - 0.04) * math.sin(tilt)
        return Vector((x, side * y, -1.45 + z))
    return tube(('under-' if back else 'wing-') + ('left' if side > 0 else 'right'), point, 64, 96, mat)


def bow_knot(kit, mat):
    def point(u, a):
        k = math.sin((u - 0.5) * math.pi)
        ring = max(1 - abs(k) ** 5, 0.0) ** 0.4
        c, s = squircle(a, 3.0)
        z = k * 0.128
        wide = 0.086 + 0.024 * k * k + 0.008 * k            # pinched at its middle, a little wider at the top
        y = wide * ring * s
        x = 0.078 * ring * c
        if c > 0:                                           # two soft creases down its face
            x -= 0.013 * sum(math.exp(-((y - at_y * (0.7 + 0.5 * k * k)) / 0.015) ** 2) for at_y in (-0.032, 0.036)) * ring
        return Vector((0.485 + x, y, -1.45 + z))
    return tube('knot', point, 64, 96, mat)


def bow_tie(kit, neck, color):
    cloth = kit.materials.material('twill', color, size=0.012, bump=0.15, sheen=0.12, name='cloth')
    wings = join('wings', [bow_wing(kit, s, cloth) for s in (1, -1)])
    under = join('under-wings', [bow_wing(kit, s, cloth, back=True) for s in (1, -1)])
    band = ribbon(kit, 'band', lambda t: -1.45, 0.155, 0.032, cloth)
    knot = bow_knot(kit, cloth)
    set_on_neck(kit, knot, neck, 0, -1.45, 0.145)
    return [wings, under, band, knot]


# ---------------------------------------------------------------- the necktie

def tie_knot(kit, mat):
    """A four-in-hand: a wedge wider at the top, one wrap crossing its face on a slant."""
    top, bottom = -1.29, -1.69

    def point(u, a):
        k = math.sin((u - 0.5) * math.pi)                   # -1 bottom to 1 top
        ring = max(1 - abs(k) ** 6, 0.0) ** 0.33
        c, s = squircle(a, 3.2)
        t = (k + 1) / 2
        half = 0.112 + 0.118 * t ** 0.9 + 0.012 * math.sin(math.pi * t)
        y = half * ring * s * (1.05 if s > 0 else 0.97) + 0.012 * (t - 0.5)
        x = (0.072 + 0.026 * t) * ring * c
        z = (top + bottom) / 2 + k * (top - bottom) / 2 + 0.16 * y * max(k, 0.0)   # its top edge slants
        if c > 0:
            # the wrap: the last turn lies over the face, its lower edge a step running down across it
            d = z - (-1.49 - 0.50 * y)
            front = smooth(c / 0.6) * ring
            x += (0.026 * smooth((d + 0.016) / 0.032) - 0.010 * math.exp(-((d + 0.022) / 0.024) ** 2)) * front
            x -= 0.020 * math.exp(-(y / 0.04) ** 2) * smooth((0.35 - t) / 0.35)   # the dimple starts in the knot
        return Vector((0.487 + x, y, z))
    return tube('knot', point, 120, 128, mat)


def blade(kit, name, mat, top, tip, narrow, wide, x0, y0, lean, thick, dimple):
    """A tie's blade from height `top` down to the point at `tip`: convex, softly bowed, its edges rounded."""
    widest = tip + wide * 0.95

    def point(u, a):
        z = top + (tip - top) * u
        if z > widest:
            half = narrow + (wide - narrow) * ((top - z) / (top - widest)) ** 1.1
        else:
            half = wide * max((z - tip) / (widest - tip), 0.012) ** 0.92
        v = spow(math.cos(a), 0.7)
        y = y0 + lean * u + half * v
        below = max(top - z, 0.0)
        x = x0 + 0.075 * math.sin(math.pi * u * 0.9) - 0.02 * u - 0.30 * half * v * v
        x -= dimple * math.exp(-(half * v / 0.04) ** 2) * math.exp(-below / 0.42)
        x += dimple * 0.45 * math.exp(-((abs(half * v) - 0.07) / 0.035) ** 2) * math.exp(-below / 0.42)
        x += thick / 2 * spow(math.sin(a), 0.45)
        return Vector((x, y, z))
    return tube(name, point, 120, 72, mat)


def necktie(kit, neck, color):
    cloth = kit.materials.material('twill', color, size=0.015, bump=0.25, sheen=0, name='cloth')
    band = ribbon(kit, 'band', lambda t: -1.34 - 0.15 * ((1 + math.cos(t)) / 2) ** 3, 0.17, 0.034, cloth)
    front = blade(kit, 'blade', cloth, -1.63, -3.12, 0.105, 0.35, 0.485, 0.0, 0.0, 0.050, 0.038)
    knot = tie_knot(kit, cloth)
    set_on_neck(kit, knot, neck, 0, -1.49, 0.147)
    return [band, front, knot]


# ---------------------------------------------------------------- the bandana

SIDE = math.radians(112)        # how far round the neck the drape's sides reach


def roll_z(t):
    return -1.36 - 0.085 * (1 + math.cos(t)) / 2


def drape(kit, q, w):
    """The drape's outer face: q from -1 (the wearer's right) to 1, w from 0 (under the roll) to 1 (the lower edge)."""
    point_z = -2.50
    edge = min(math.hypot(q, 0.05) - 0.05 * (1 - abs(q)), 1.0)      # rounded at the middle, so the cloth has no crease there
    side_top = roll_z(q * SIDE)
    hem = side_top - (side_top - point_z) * (1 - edge) + 0.055 * math.sin(math.pi * edge)     # edges drawn in a little
    z = side_top + (hem - side_top) * w
    theta = q * SIDE
    deep = max(side_top - hem, 0.0)
    front = max(math.cos(q * math.pi / 2), 0.0)
    r = kit.mannequin.NECK['radius'] + 0.052 + 0.05 * smooth(edge)     # the sides open out to meet the roll
    r += 0.125 * math.sin(min(w * 1.25, 1.0) * math.pi / 2) * front ** 1.4 * min(deep / 0.5, 1.0)   # stands off
    # cowl folds: curves that sag from side to side, deepest in the middle of the cloth
    phase = (side_top - z) - 0.50 * (1 - q * q)
    cowl = math.sin(2 * math.pi * (phase / 0.40 + 0.37))
    cowl = math.copysign(abs(cowl) ** 1.3, cowl)
    r += 0.027 * cowl * smooth(deep * w / 0.18) * (1 - 0.55 * w ** 3) * smooth((1 - edge) / 0.35)
    # gentle waves that run down toward the point
    r += 0.022 * math.sin(q * 13.0 + 1.3 * w) * w ** 2 * smooth((1 - edge) / 0.25)
    r = max(r, kit.mannequin.NECK['radius'] + 0.035)
    return at(kit, theta, r, z)


def drape_normal(kit, q, w):
    e = 1e-3
    a = drape(kit, q + e, w) - drape(kit, q - e, w)
    b = drape(kit, q, min(w + e, 1.0)) - drape(kit, q, max(w - e, 0.0))
    n = a.cross(b).normalized()
    out = drape(kit, q, w) - Vector((kit.mannequin.NECK['x'], 0.0, drape(kit, q, w).z))
    return n if n.dot(out) > 0 else -n


def bandana_cloth(kit, mat):
    nq, nw = 160, 110
    verts = [drape(kit, 2 * i / nq - 1, k / nw) for i in range(nq + 1) for k in range(nw + 1)]
    n = nw + 1
    faces = [(i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k) for i in range(nq) for k in range(nw)]
    ob = mesh('cloth', verts, faces, mat)
    probe = ob.data.polygons[len(ob.data.polygons) // 2]
    if probe.normal.dot(probe.center - Vector((kit.mannequin.NECK['x'], 0, probe.center.z))) < 0:
        ob.data.flip_normals()
    solid = ob.modifiers.new('Thickness', 'SOLIDIFY')
    solid.thickness = 0.026
    solid.offset = -1.0             # the drawn surface stays the outer face, which the dots lie on
    solid.use_even_offset = True
    bevel = ob.modifiers.new('Soft edge', 'BEVEL')
    bevel.width, bevel.segments, bevel.limit_method = 0.009, 2, 'ANGLE'
    return ob


def bandana_roll(kit, mat):
    """The folded band round the neck: thick, with creases that wind round it, fuller at the front."""
    def point(u, a):
        t = 2 * math.pi * u
        front = (1 + math.cos(t)) / 2
        crease = (0.010 * math.sin(2 * a + 7 * t) + 0.007 * math.sin(3 * a - 11 * t + 1.0)
                  + 0.006 * math.sin(a + 5 * t + 2.0))
        hr = 0.056 + 0.012 * front + crease
        hz = 0.085 + 0.012 * front + crease
        r = kit.mannequin.NECK['radius'] + 0.064 + hr * spow(math.cos(a), 0.9)
        return at(kit, t, r, roll_z(t) + 0.012 * math.sin(5 * t + 0.5) + hz * spow(math.sin(a), 0.9))
    return tube('band', point, 220, 36, mat, closed_u=True)


def dots(kit, mat):
    """Printed spots: thin discs lying on the drape, a border row along the two lower edges and a few inside."""
    def along(q0, q1, w, steps=600):
        pts = [drape(kit, q0 + (q1 - q0) * i / steps, w) for i in range(steps + 1)]
        run = [0.0]
        for a, b in zip(pts, pts[1:]):
            run.append(run[-1] + (b - a).length)
        return run

    spots = []
    for sign in (1, -1):
        run = along(0.0, sign * 0.86, 0.855)
        count = int(run[-1] / 0.155)
        for i in range(count + 1):
            if sign < 0 and i == 0:
                continue
            want = i * 0.155
            k = next(k for k, d in enumerate(run) if d >= want - 1e-9)
            spots.append((sign * 0.86 * k / 600, 0.855, 0.033))
    spots += [(0.0, 0.62, 0.030), (0.24, 0.47, 0.030), (-0.24, 0.47, 0.030), (0.47, 0.34, 0.028), (-0.47, 0.34, 0.028),
              (0.0, 0.30, 0.030), (0.24, 0.66, 0.026), (-0.24, 0.66, 0.026)]
    verts, faces = [], []
    rings, seg = 3, 24
    for q, w, radius in spots:
        e = 1e-3
        du = (drape(kit, q + e, w) - drape(kit, q - e, w)) / (2 * e)
        dv = (drape(kit, q, w + e) - drape(kit, q, w - e)) / (2 * e)
        ex = du.normalized()
        ey = (dv - ex * dv.dot(ex)).normalized()
        # the (q, w) step that moves a unit along ex and along ey
        a11, a12, a22 = du.dot(ex), dv.dot(ex), dv.dot(ey)
        start = len(verts)

        def put(x, y):
            sw = y / a22
            sq = (x - a12 * sw) / a11
            verts.append(drape(kit, q + sq, w + sw) + drape_normal(kit, q + sq, w + sw) * 0.0055)
        put(0.0, 0.0)
        for i in range(1, rings + 1):
            for j in range(seg):
                a = 2 * math.pi * j / seg
                put(radius * i / rings * math.cos(a), radius * i / rings * math.sin(a))
        for j in range(seg):
            faces.append((start, start + 1 + j, start + 1 + (j + 1) % seg))
        for i in range(rings - 1):
            lo, hi = start + 1 + i * seg, start + 1 + (i + 1) * seg
            for j in range(seg):
                faces.append((lo + j, hi + j, hi + (j + 1) % seg, lo + (j + 1) % seg))
    ob = mesh('dots', verts, faces, mat)
    probe = ob.data.polygons[0]
    if probe.normal.dot(probe.center - Vector((kit.mannequin.NECK['x'], 0, probe.center.z))) < 0:
        ob.data.flip_normals()
    return ob


def bandana(kit, neck, color):
    cloth = kit.materials.material('canvas', color, size=0.016, bump=0.22, name='cloth')
    white = kit.materials.material('canvas', '#ece6d6', size=0.016, bump=0.15, name='print')
    return [bandana_cloth(kit, cloth), bandana_roll(kit, cloth), dots(kit, white)]


# ---------------------------------------------------------------- the curb chain

# A link: a stadium of wire, half-length and half-width to the wire's middle, and the wire's radius. It is twisted from
# +TWIST at one end to -TWIST at the other, so each end stands at right angles to the end of the link it holds.
HALF_LONG, HALF_WIDE, WIRE, TWIST = 0.118, 0.080, 0.036, math.radians(45)
SHINE = {'metal-gold': 2.0, 'metal-silver': 1.2}       # gold needs the brighter room, or its shadows go brown


def stadium(s):
    """The link's middle line at s from 0 to 1: (along, across)."""
    straight = HALF_LONG - HALF_WIDE
    parts = (2 * straight, math.pi * HALF_WIDE, 2 * straight, math.pi * HALF_WIDE)
    d = s * sum(parts)
    if d <= parts[0]:
        return -straight + d, -HALF_WIDE
    d -= parts[0]
    if d <= parts[1]:
        a = -math.pi / 2 + d / HALF_WIDE
        return straight + HALF_WIDE * math.cos(a), HALF_WIDE * math.sin(a)
    d -= parts[1]
    if d <= parts[2]:
        return straight - d, HALF_WIDE
    a = math.pi / 2 + (d - parts[2]) / HALF_WIDE
    return -straight + HALF_WIDE * math.cos(a), HALF_WIDE * math.sin(a)


def chain_z(t):
    return -1.33 - 0.45 * ((1 + math.cos(t)) / 2) ** 1.5


class Path:
    """The chain's loop round the neck at radius `r`, by arc length."""

    def __init__(self, kit, r, steps=1440):
        self.pts = [at(kit, 2 * math.pi * i / steps, r, chain_z(2 * math.pi * i / steps)) for i in range(steps + 1)]
        self.run = [0.0]
        for a, b in zip(self.pts, self.pts[1:]):
            self.run.append(self.run[-1] + (b - a).length)
        self.length, self.steps, self.kit, self.r = self.run[-1], steps, kit, r

    def theta(self, s):
        s %= self.length
        lo, hi = 0, self.steps
        while hi - lo > 1:
            mid = (lo + hi) // 2
            lo, hi = (mid, hi) if self.run[mid] <= s else (lo, mid)
        f = (s - self.run[lo]) / (self.run[hi] - self.run[lo])
        return 2 * math.pi * (lo + f) / self.steps

    def frame(self, s):
        """(point, tangent, across, outward) at arc length s."""
        t = self.theta(s)
        r = self.r
        p = at(self.kit, t, r, chain_z(t))
        e = 1e-3
        tangent = (at(self.kit, t + e, r, chain_z(t + e)) - at(self.kit, t - e, r, chain_z(t - e))).normalized()
        out = Vector((math.cos(t), math.sin(t), 0.0))
        out = (out - tangent * out.dot(tangent)).normalized()
        return p, tangent, out.cross(tangent), out


def link_line(path, center, s):
    """The middle line of the link centered at arc length `center`, bent along the loop and twisted."""
    a, c = stadium(s)
    p, _, across, out = path.frame(center + a)
    twist = TWIST * min(max(-a / (HALF_LONG - WIRE), -1.0), 1.0)
    return p + across * (c * math.cos(twist)) + out * (c * math.sin(twist))


def chain(kit, neck, color, metal):
    wire = kit.materials.material(metal, color, roughness=0.3, shine=SHINE[metal], name=metal)
    radius = kit.mannequin.NECK['radius'] + HALF_WIDE * math.sin(TWIST) + WIRE + 0.004
    path = Path(kit, radius)
    # the ends of two linked links overlap by the wire's thickness twice, so they touch and do not cut
    count = round(path.length / (2 * HALF_LONG - 2 * WIRE - 0.006))
    pitch = path.length / count
    links = []
    for i in range(count):
        center = i * pitch

        def point(u, a, center=center):
            p = link_line(path, center, u % 1.0)
            tangent = (link_line(path, center, (u + 0.004) % 1.0) - link_line(path, center, (u - 0.004) % 1.0)).normalized()
            _, t_path, _, out = path.frame(center + stadium(u % 1.0)[0])
            e1 = (out - tangent * out.dot(tangent)).normalized()
            e2 = tangent.cross(e1)
            return p + e1 * (WIRE * math.cos(a)) + e2 * (WIRE * math.sin(a))
        link = tube(f'link-{i:02d}', point, 48, 14, wire, closed_u=True)
        link.modifiers.new('Round', 'SUBSURF').render_levels = 1
        theta = path.theta(center)
        set_on_neck(kit, link, neck, math.degrees(theta), chain_z(theta), radius - kit.mannequin.NECK['radius'])
        links.append(link)
    return links


def build(params, kit):
    shape = params.get('shape')
    if shape not in SHAPES:
        raise ValueError(f'neckwear has no shape {shape!r}; its shapes are {", ".join(SHAPES)}')
    neck = kit.mannequin.build().neck
    color = params['color']
    if shape == 'chain':
        items = chain(kit, neck, color, params.get('metal', 'metal-gold'))
    else:
        items = {'bow-tie': bow_tie, 'necktie': necktie, 'bandana': bandana}[shape](kit, neck, color)
    pivot = bpy.data.objects.new('pivot', None)
    pivot.location = (0.0, 0.0, kit.mannequin.NECK_FRONT_Z)
    bpy.context.scene.collection.objects.link(pivot)
    return items
