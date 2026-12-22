"""Party and novelty pieces, worn on the head: a party cone, a paper crown, a halo, devil horns and an antenna headband.

`params`:
- `shape`: "cone", "crown", "halo", "horns" or "antennae".
- `color`: "#rrggbb" for the part a color variant turns: the cone's card, the crown's card, the halo's ring, the horns,
  or the antennae's balls and band. Or [r, g, b] in linear light, which may pass 1: a yellow no brighter than a hex color
  renders as gold.
- `trim` (cone): the rim's color; `pom` (cone): the pom-pom's color.
- `band` (horns): the alice band's color.

Every piece is a mesh made here from numbers, with no curves to convert, so the owner can edit the points in Blender.
What rests on the head is measured against the mannequin's skin by ray casting. The crown and both headbands put the
pivot at `band`; the cone and the halo stand clear of it, so theirs is on the head's axis at their own height.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

FRONT_X = Vector((1.0, 0.0, 0.0))


# ---------------------------------------------------------------- meshes

def mesh_object(name, verts, faces, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def grid(columns, rows, point, closed_u=True, closed_v=False):
    """Vertices and faces over `point(u, v)`, u and v from 0 to 1. The faces look along du x dv."""
    nu, nv = columns + (not closed_u), rows + (not closed_v)
    verts = [Vector(point(i / columns, j / rows)) for j in range(nv) for i in range(nu)]
    faces = []
    for j in range(rows):
        for i in range(columns):
            a, b = i, (i + 1) % nu
            c, d = j, (j + 1) % nv
            faces.append((c * nu + a, c * nu + b, d * nu + b, d * nu + a))
    return verts, faces


def sweep(points, section, sides=24, over=None):
    """A capped tube along `points`: `section(s, angle)` gives the (across, over) offset at the fraction `s` of
    the way, in a frame carried along the path without twisting, whose `over` starts as the vector given, else as near
    to world +Z as the path allows."""
    points = [Vector(p) for p in points]
    last = len(points) - 1
    tangents = [(points[min(i + 1, last)] - points[max(i - 1, 0)]).normalized() for i in range(len(points))]
    if over is None:
        lean = Vector((0, 0, 1)) if abs(tangents[0].z) < 0.9 else Vector((0, 1, 0))
        over = lean - tangents[0] * lean.dot(tangents[0])
    verts, faces = [], []
    for i, (p, t) in enumerate(zip(points, tangents)):
        over = (over - t * over.dot(t)).normalized()
        across = over.cross(t)
        for j in range(sides):
            x, y = section(i / last, 2 * math.pi * j / sides)
            verts.append(p + across * x + over * y)
    for r in range(last):
        for j in range(sides):
            a, b = r * sides + j, r * sides + (j + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    faces.append(tuple(range(sides - 1, -1, -1)))
    faces.append(tuple(range(last * sides, (last + 1) * sides)))
    return verts, faces


def round_section(radius):
    """A circle whose radius is a number or a function of the fraction along the path."""
    def section(s, angle):
        r = radius(s) if callable(radius) else radius
        return r * math.cos(angle), r * math.sin(angle)
    return section


def patch(rx, ry, power=2.0, rings=5, sides=40):
    """A flat shape facing +Z with vertices enough to bend: power 2 is an oval, 1 a diamond, 4 a soft square."""
    def point(u, v):
        a = 2 * math.pi * u
        c, s = math.cos(a), math.sin(a)
        k = v / (abs(c) ** power + abs(s) ** power) ** (1 / power)
        return rx * k * c, ry * k * s, 0.0
    verts, faces = grid(sides, rings, lambda u, v: point(u, max(v, 0.02)))
    # u runs counterclockwise and v outward, so du x dv looks down: turn the faces over to look up.
    faces = [f[::-1] for f in faces]
    faces.append(tuple(range(sides)))
    return verts, faces


def ball(name, radius, mat, at, subdivisions=5):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    ob.location = at
    bpy.context.scene.collection.objects.link(ob)
    return ob


def solidify(ob, thickness, bevel=0.0):
    """Give a sheet its thickness outward, with its hard edges softened."""
    so = ob.modifiers.new('Solidify', 'SOLIDIFY')
    so.thickness = thickness
    so.offset = 1.0
    so.use_even_offset = True
    if bevel:
        bv = ob.modifiers.new('Bevel', 'BEVEL')
        bv.width = bevel
        bv.segments = 2
        bv.limit_method = 'ANGLE'


def pivot(z):
    e = bpy.data.objects.new('pivot', None)
    e.location = (0.0, 0.0, z)
    bpy.context.scene.collection.objects.link(e)


def brighten(mat, strength):
    """Let a material give off a little of its own color, so a bright print stays bright on a face turned from the
    light. The glow comes off the Color Ramp, so a color variant turns it too, and it is added to the white window a
    glossy plastic already mirrors."""
    tree = mat.node_tree
    bsdf = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    ramp = next(n for n in tree.nodes if n.type == 'VALTORGB')
    glow = tree.nodes.new('ShaderNodeVectorMath')
    glow.operation = 'SCALE'
    glow.inputs['Scale'].default_value = strength
    tree.links.new(ramp.outputs['Color'], glow.inputs[0])
    light = glow.outputs[0]
    power = bsdf.inputs['Emission Strength']
    if power.is_linked:                                         # the window: white, as strong as this
        both = tree.nodes.new('ShaderNodeVectorMath')
        both.operation = 'ADD'
        tree.links.new(light, both.inputs[0])
        tree.links.new(power.links[0].from_socket, both.inputs[1])
        tree.links.remove(power.links[0])
        light = both.outputs[0]
    tree.links.new(light, bsdf.inputs['Emission Color'])
    power.default_value = 1.0
    return mat


def soften(mat, share):
    """Turn down the window a glossy plastic mirrors, which on a band's long flat back reads as a white stripe."""
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    socket = bsdf.inputs['Emission Strength']
    less = mat.node_tree.nodes.new('ShaderNodeMath')
    less.operation = 'MULTIPLY'
    mat.node_tree.links.new(socket.links[0].from_socket, less.inputs[0])
    less.inputs[1].default_value = share
    mat.node_tree.links.new(less.outputs[0], socket)
    return mat


# ---------------------------------------------------------------- the head

class Skin:
    """The mannequin's head, asked where its skin is."""

    def __init__(self, kit):
        head = kit.mannequin.build().head
        verts = [head.matrix_world @ v.co for v in head.data.vertices]
        self.tree = BVHTree.FromPolygons(verts, [tuple(p.vertices) for p in head.data.polygons])

    def hit(self, center, direction):
        """The outermost skin on the ray that runs from `center` toward `direction`."""
        d = Vector(direction).normalized()
        found = self.tree.ray_cast(Vector(center) + d * 4.0, -d)[0]
        return Vector(center) if found is None else found

    def radius(self, angle, z):
        p = self.hit((0, 0, z), (math.cos(angle), math.sin(angle), 0))
        return math.hypot(p.x, p.y)


# ---------------------------------------------------------------- the party cone

CONE_RIM, CONE_SEAT, CONE_APEX = 0.50, 0.92, 2.02      # the card's radius where it meets the skull, and its point
DOTS = (  # (degrees round, fraction up the card, radius)
    (8, 0.20, 0.070), (78, 0.17, 0.060), (146, 0.22, 0.066), (214, 0.18, 0.070), (288, 0.21, 0.064),
    (43, 0.40, 0.058), (112, 0.43, 0.056), (250, 0.41, 0.058), (322, 0.39, 0.060), (181, 0.45, 0.050),
    (2, 0.58, 0.050), (75, 0.62, 0.044), (146, 0.63, 0.044), (218, 0.61, 0.046), (290, 0.60, 0.048),
    (38, 0.76, 0.034), (130, 0.79, 0.030), (240, 0.78, 0.030), (325, 0.77, 0.032),
)


def cone_radius(z):
    return CONE_RIM * (CONE_APEX - z) / (CONE_APEX - CONE_SEAT)


def seat(skin, angle):
    """The height where the card meets the skull at one angle round."""
    lo, hi = 0.5, 1.049
    for _ in range(30):
        z = (lo + hi) / 2
        lo, hi = (z, hi) if cone_radius(z) < skin.radius(angle, z) else (lo, z)
    return lo


def level(heights):
    """The nearest tilted oval to heights measured round the head: their mean and first harmonic, so the rim is a
    clean curve and does not copy every turn of the skull."""
    n = len(heights)
    mean = sum(heights) / n
    c = 2 / n * sum(h * math.cos(2 * math.pi * i / n) for i, h in enumerate(heights))
    d = 2 / n * sum(h * math.sin(2 * math.pi * i / n) for i, h in enumerate(heights))
    return [mean + c * math.cos(2 * math.pi * i / n) + d * math.sin(2 * math.pi * i / n) for i in range(n)]


def cone(params, kit):
    skin = Skin(kit)
    around = 96
    seats = level([seat(skin, 2 * math.pi * i / around) for i in range(around)])

    def card_point(u, v, lift=0.0):
        a = 2 * math.pi * u
        low = seats[round(u * around) % around]
        z = low + (CONE_APEX - 0.03 - low) * v
        r = cone_radius(z) + lift
        return r * math.cos(a), r * math.sin(a), z

    card = kit.materials.material('plastic-matte', params.get('color', '#e0101c'), name='card', size=0.012, bump=0.08)
    brighten(card, 0.08)
    body = mesh_object('cone', *grid(around, 32, card_point), card)

    # The card's overlap, glued down the back: one more layer of the same card.
    width = math.radians(9)
    lap = grid(3, 32, lambda u, v: card_point(0.5 + (u - 0.5) * width / (2 * math.pi), v * 0.97, 0.007), closed_u=False)
    seam = mesh_object('seam', *lap, card)

    foil = kit.materials.material('metal-gold', params.get('trim', '#ffc93a'), name='rim foil', shine=1.2)

    def rim_point(u, v):
        i, t = round(u * around) % around, 2 * math.pi * v
        a, z = 2 * math.pi * u, seats[i] + 0.022
        r = cone_radius(z) + 0.012 + 0.032 * math.cos(t)
        return r * math.cos(a), r * math.sin(a), z + 0.032 * math.sin(t)

    rim = mesh_object('rim', *grid(around, 14, rim_point, closed_v=True), foil)

    objects = [body, seam, rim]
    white = brighten(kit.materials.material('plastic-matte', '#fffaea', name='dots', size=0.012, bump=0.05), 0.5)
    low, high = min(seats), CONE_APEX - 0.03
    for n, (degrees, up, radius) in enumerate(DOTS):
        dot = mesh_object(f'dot {n + 1}', *patch(radius, radius), white)
        kit.place.on(dot, body, degrees, (seats[0] - low + up * (high - seats[0])) / (high - low), wrap=True)
        objects.append(dot)

    yarn = kit.materials.material('fuzz', params.get('pom', '#ffd000'), name='pom yarn', size=0.04)
    bsdf = next(n for n in yarn.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Emission Strength'].default_value = 0.42    # more of its own color, and no pale sheen, or the yellow
    bsdf.inputs['Sheen Weight'].default_value = 0.0          # reads as cream
    pom = ball('pom', 0.175, yarn, (0.0, 0.0, CONE_APEX + 0.02))
    tufts = bpy.data.textures.new('pom tufts', 'CLOUDS')
    tufts.noise_scale = 0.042
    tufts.noise_depth = 2
    ragged = pom.modifiers.new('Ragged', 'DISPLACE')
    ragged.texture = tufts
    ragged.strength = 0.092
    ragged.mid_level = 0.5

    pivot(sum(seats) / around)
    return [*objects, pom]


# ---------------------------------------------------------------- the paper crown

CROWN_BASE, CROWN_VALLEY, CROWN_PEAK = 0.43, 0.89, 1.39
POINTS = 8          # peaks round the crown, the first at the front
FLARE = 0.10        # how much wider the card is at a peak's height than at its foot
# (name, degrees round, height, half width, half height, the shape's power, color)
JEWELS = (
    ('front jewel', 0, 0.75, 0.105, 0.135, 2.0, '#e01022'),
    ('left jewel', 45, 0.74, 0.085, 0.115, 1.15, '#1450e0'),
    ('right jewel', -45, 0.74, 0.085, 0.115, 1.15, '#1450e0'),
    ('left side jewel', 90, 0.74, 0.085, 0.105, 2.0, '#0c9c3c'),
    ('right side jewel', -90, 0.74, 0.085, 0.105, 2.0, '#0c9c3c'),
    ('left back jewel', 135, 0.74, 0.085, 0.115, 1.15, '#e01022'),
    ('right back jewel', -135, 0.74, 0.085, 0.115, 1.15, '#e01022'),
)
SPOTS = tuple((22.5 + 45 * i, ('#1450e0', '#0c9c3c', '#e01022')[min(i, 7 - i) % 3]) for i in range(8))


def crown_top(u):
    """The height of the card's cut edge a fraction `u` round: straight up to each peak and straight down again."""
    from_peak = abs((u * POINTS + 0.5) % 1.0 - 0.5) * 2      # 0 at a peak, 1 at a valley
    return CROWN_PEAK + (CROWN_VALLEY - CROWN_PEAK) * from_peak


def crown(params, kit):
    skin = Skin(kit)
    around = POINTS * 16
    foot = [max(skin.radius(2 * math.pi * i / around, z) for z in (CROWN_BASE, 0.5, 0.56)) + 0.012
            for i in range(around)]

    def on_card(u, z, lift=0.0):
        a = 2 * math.pi * u
        i = u * around
        r0 = foot[int(math.floor(i)) % around] * (1 - i % 1) + foot[int(math.ceil(i)) % around] * (i % 1)
        r = r0 * (1 + FLARE * (z - CROWN_BASE) / (CROWN_PEAK - CROWN_BASE)) + lift
        return r * math.cos(a), r * math.sin(a), z

    color = params.get('color', '#ffcc00')
    card_mat = kit.materials.material('paper', color, name='crown card', size=0.02, bump=0.18)
    brighten(card_mat, 0.38)
    card = mesh_object('card', *grid(around, 14, lambda u, v: on_card(u, CROWN_BASE + (crown_top(u) - CROWN_BASE) * v)),
                       card_mat)
    solidify(card, 0.026, bevel=0.007)

    ink = kit.materials.material('paper', '#e8a20a', name='crown ink', size=0.02, bump=0.1)
    brighten(ink, 0.12)
    objects = [card]
    for n, (low, high) in enumerate(((0.465, 0.525), (0.548, 0.568))):
        stripe = grid(around, 2, lambda u, v: on_card(u, low + (high - low) * v, 0.029))
        objects.append(mesh_object(f'stripe {n + 1}', *stripe, ink))

    # The glued overlap at the back: a second thickness of card from the foot to near the valley.
    width = 0.045
    tab = grid(6, 10, lambda u, v: on_card(0.5625 + (u - 0.5) * width,
                                           CROWN_BASE + (0.92 - CROWN_BASE) * v, 0.031), closed_u=False)
    lap = mesh_object('tab', *tab, card_mat)
    solidify(lap, 0.016, bevel=0.005)
    objects.append(lap)

    height = CROWN_PEAK - CROWN_BASE

    def printed(name, degrees, z, rx, ry, power, mat, offset=0.0):
        part = mesh_object(name, *patch(rx, ry, power), mat)
        kit.place.on(part, card, degrees, (z - CROWN_BASE) / height, offset=offset, wrap=True)
        objects.append(part)

    inks = {}
    for shade in sorted({jewel[-1] for jewel in JEWELS}):
        inks[shade] = brighten(kit.materials.material('plastic-gloss', shade, name=f'jewel {shade}'), 0.2)
    shine = kit.materials.material('plastic-gloss', '#ffffff', name='jewel shine')
    setting = kit.materials.material('paper', '#fff3c4', name='jewel setting', size=0.02, bump=0.05)
    brighten(setting, 0.2)
    for name, degrees, z, rx, ry, power, shade in JEWELS:
        grow = 1.36 if power < 1.5 else 1.26
        printed(f'{name} setting', degrees, z, rx * grow, ry * grow, power, setting)
        printed(name, degrees, z, rx, ry, power, inks[shade], offset=0.007)
        side = math.degrees(rx * 0.36 / foot[0])
        printed(f'{name} shine', degrees - side, z + ry * 0.34, rx * 0.2, ry * 0.17, 2.0, shine, offset=0.012)
    for n, (degrees, shade) in enumerate(SPOTS):
        printed(f'spot {n + 1}', degrees, 0.69, 0.035, 0.035, 2.0, inks[shade])

    pivot(kit.mannequin.places()['band'][2])
    return objects


# ---------------------------------------------------------------- the halo

HALO_Z_ABOVE_CROWN, HALO_RADIUS, HALO_TUBE = 0.44, 0.60, 0.066


def light_up(mat, edge, middle):
    """Light a material from within, in its ramp's own color: `middle` strong where it faces the viewer, falling to
    `edge` where it turns away, as a lit tube looks. The ring then keeps a deep outline round a bright heart."""
    tree = mat.node_tree
    bsdf = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    facing = tree.nodes.new('ShaderNodeLayerWeight')            # 0 facing the viewer, 1 edge on
    facing.inputs['Blend'].default_value = 0.5
    strength = tree.nodes.new('ShaderNodeMapRange')
    strength.interpolation_type = 'SMOOTHSTEP'
    strength.inputs['From Min'].default_value, strength.inputs['From Max'].default_value = 0.0, 0.75
    strength.inputs['To Min'].default_value, strength.inputs['To Max'].default_value = middle, edge
    tree.links.new(facing.outputs['Facing'], strength.inputs['Value'])
    tree.links.new(strength.outputs['Result'], bsdf.inputs['Emission Strength'])


def torus(radius, tube, z):
    def point(u, v):
        a, b = 2 * math.pi * u, 2 * math.pi * v
        r = radius + tube * math.cos(b)
        return r * math.cos(a), r * math.sin(a), z + tube * math.sin(b)
    return grid(128, 32, point, closed_v=True)


def halo(params, kit):
    z = kit.mannequin.places()['crown'][2] + HALO_Z_ABOVE_CROWN
    color = params.get('color', '#ffd400')
    gold = kit.materials.material('metal-gold', color, name='halo gold', roughness=0.2)
    light_up(gold, edge=0.28, middle=5.0)
    ring = mesh_object('ring', *torus(HALO_RADIUS, HALO_TUBE, z), gold)
    pivot(z)
    return [ring]


# ---------------------------------------------------------------- the headbands

BAND_X = -0.02                  # how far forward of the ears' line the band arcs over
BAND_HALF_WIDTH, BAND_HALF_THICK = 0.072, 0.038
BAND_FROM = math.radians(-7)    # where an end sits, just above the ear, seen from the middle of the head


def alice_band(skin, mat):
    """A band over the head from ear to ear, resting on the skin, its ends rounded off."""
    center = Vector((BAND_X, 0.0, 0.26))
    steps = 120
    angles = [BAND_FROM + (math.pi - 2 * BAND_FROM) * i / steps for i in range(steps + 1)]
    skins = [skin.hit(center, (0, math.cos(a), math.sin(a))) for a in angles]
    # The skull is faceted, and a band laid point by point on it kinks. So its reach is fitted with a few slow waves,
    # then pushed out until no point of the skull stands above it.
    reach = [(p - center).length for p in skins]
    waves = np.array([[math.cos(2 * k * a) for k in range(4)] for a in angles])
    smooth = waves @ np.linalg.lstsq(waves, np.array(reach), rcond=None)[0]
    smooth += max(0.0, float(np.max(np.array(reach) - smooth)))
    skins = [center + Vector((0, math.cos(a), math.sin(a))) * float(r) for a, r in zip(angles, smooth)]
    path = []
    for i, p in enumerate(skins):
        t = (skins[min(i + 1, steps)] - skins[max(i - 1, 0)]).normalized()
        out = FRONT_X.cross(t).normalized()
        if out.dot(p - center) < 0:
            out = -out
        path.append(p + out * (BAND_HALF_THICK + 0.004))

    def section(s, angle):
        end = min(s, 1 - s) / 0.05
        k = 1.0 if end >= 1 else max(math.sqrt(1 - (1 - end) ** 2), 0.12)
        c, n = math.cos(angle), math.sin(angle)
        # A soft rectangle: `over` is +X, the band's width, all the way along.
        x = math.copysign(abs(c) ** 0.6, c) * BAND_HALF_THICK * k
        y = math.copysign(abs(n) ** 0.6, n) * BAND_HALF_WIDTH * k
        return x, y

    return mesh_object('band', *sweep(path, section, sides=28, over=FRONT_X), mat)


def bezier(p0, p1, p2, p3, steps):
    p0, p1, p2, p3 = map(Vector, (p0, p1, p2, p3))
    out = []
    for i in range(steps + 1):
        t = i / steps
        u = 1 - t
        out.append(p0 * u ** 3 + p1 * 3 * u * u * t + p2 * 3 * u * t * t + p3 * t ** 3)
    return out


def horn(name, forward, mat):
    """One horn about its own origin, +Z out of the band, +Y up toward the middle of the head, `forward` the sign of
    local X that faces the front. It swells from a rounded foot, carries a few faint ridges and hooks in to a point."""
    path = bezier((0, 0, -0.012), (0, -0.02, 0.25), (forward * 0.05, 0.05, 0.43), (forward * 0.10, 0.25, 0.56), 72)

    def radius(s):
        r = 0.142 * (1 - s) ** 0.85 + 0.006
        if s < 0.09:
            r *= 0.80 + 0.20 * math.sin(s / 0.09 * math.pi / 2)        # the foot rounds under
        if 0.08 < s < 0.42:
            r *= 1 + 0.045 * math.sin((s - 0.08) * 2 * math.pi / 0.085) * (1 - (s - 0.08) / 0.34)
        return r

    return mesh_object(name, *sweep(path, round_section(radius), sides=36), mat)


def horns(params, kit):
    skin = Skin(kit)
    red = kit.materials.material('plastic-gloss', params.get('color', '#d60d18'), name='horn red')
    black = kit.materials.material('plastic-gloss', params.get('band', '#1d1620'), name='band black')
    soften(black, 0.2)
    band = alice_band(skin, black)
    objects = [band]
    for name, degrees, forward in (('left horn', 90, -1), ('right horn', -90, 1)):
        part = horn(name, forward, red)
        kit.place.on(part, band, degrees, 0.83)
        objects.append(part)
    pivot(kit.mannequin.places()['band'][2])
    return objects


SPRING_LENGTH, COIL, WIRE, TURNS, BALL = 0.56, 0.052, 0.019, 9, 0.19


def spring(name, forward, mat):
    """A coil spring about its own origin, standing along +Z and bowing a little away from the head's middle, with a
    short straight stub at each end. Returns it and where its far end is, in its own space."""
    def axis(t):
        return Vector((forward * 0.02 * t, -0.11 * t * t, SPRING_LENGTH * t))

    steps = TURNS * 24
    path = [axis(0.0), axis(0.05)]
    for i in range(steps + 1):
        s = i / steps
        a = 2 * math.pi * TURNS * s
        fade = min(1.0, s * TURNS, (1 - s) * TURNS)          # the first and last turns close in on the axis
        path.append(axis(0.07 + 0.86 * s) + Vector((math.cos(a), math.sin(a), 0)) * COIL * fade)
    path += [axis(0.97), axis(1.04)]
    return mesh_object(name, *sweep(path, round_section(WIRE), sides=10), mat), axis(1.0)


def antennae(params, kit):
    skin = Skin(kit)
    color = params.get('color', '#22c21e')
    plastic = kit.materials.material('plastic-gloss', color, name='antenna plastic')
    brighten(plastic, 0.22)
    band_plastic = brighten(soften(kit.materials.material('plastic-gloss', color, name='band plastic'), 0.2), 0.22)
    steel = kit.materials.material('metal-silver', '#d9dde6', name='spring steel', shine=1.2)
    band = alice_band(skin, band_plastic)
    objects = [band]
    for side, degrees, forward in (('left', 90, -1), ('right', -90, 1)):
        coil, tip = spring(f'{side} spring', forward, steel)
        kit.place.on(coil, band, degrees, 0.86)
        bpy.context.view_layer.update()
        socket = mesh_object(f'{side} socket', *sweep(
            [(0, 0, -0.01), (0, 0, 0.02), (0, 0, 0.05), (0, 0, 0.072)],
            round_section(lambda s: (0.082, 0.082, 0.070, 0.045)[round(s * 3)]), sides=28), plastic)
        kit.place.on(socket, band, degrees, 0.86)
        bpy.context.view_layer.update()
        at = coil.matrix_world @ (tip + Vector((0, -0.02, BALL * 0.82)))
        objects += [coil, socket, ball(f'{side} ball', BALL, plastic, at)]
    for ob in objects[1:]:
        ob.visible_shadow = False       # the light is overhead: a ball's hard shadow would cut the band's side in two
    pivot(kit.mannequin.places()['band'][2])
    return objects


SHAPES = {'cone': cone, 'crown': crown, 'halo': halo, 'horns': horns, 'antennae': antennae}


def build(params, kit):
    shape = params.get('shape')
    if shape not in SHAPES:
        raise ValueError(f'party: shape is one of {", ".join(SHAPES)}, not {shape!r}')
    return SHAPES[shape](params, kit)
