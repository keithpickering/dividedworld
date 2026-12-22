"""The gear kit's material library: `material(kind, color, **opts)` returns a Blender material of one of `KINDS`.

Every kind is procedural (Noise, Voronoi, math-built weaves and stitches, Bump), with no image texture, so a model
holds everything it needs and a family's model stays editable by hand. Each takes its base color from one Color Ramp,
whose stop at 0.5 is exactly `color`: the rig's `recolor` turns that ramp's stops for a color variant, and
`base_color` reads the color back from a material, so building a dressed model again gives the same look, and an
owner's own change to the ramp is what the next build reads. No kind holds a second ramp, which a variant would turn.

`color` is "#rrggbb" as a screen shows it, or (r, g, b) in Blender's linear space, as `base_color` returns it.

Scale. Patterns are drawn in the object's own coordinates times the object's scale, so they are the same size on a
scaled object as on an unscaled one, and they stay put as the rig turns the item. Their sizes are in scene units, on
the scale the families share: a head of radius about 1 (mannequin.py). An item far from that size wants its `opts`
changed. A knit's stitches go round the object's local Z axis, so a knit part's Z must be the axis it is shaped round.
A lens takes its highlight from the object's bounding box, facing its local +X with local +Z up, so a lens object is
modeled unrotated, one object for each lens.

A part's `opts` are its kind's entry in `OPTS`, each with its default; an unknown kind or opt raises ValueError.
"""
import math

import bpy

# kind: its opts and their defaults. Sizes are in scene units; a "bump" is the Bump node's strength, 0 to 1.
OPTS = {
    'knit': {'columns': 58, 'rows': 13.0, 'bump': 0.75},        # columns round the whole item; rows per unit of height
    'rib-knit': {'ribs': 46, 'bump': 1.0},                       # ribs round the whole item
    'fuzz': {'size': 0.045, 'bump': 0.35},                       # the size of a tuft
    'canvas': {'size': 0.024, 'bump': 0.3},                     # one thread of the weave
    'felt': {'size': 0.03, 'bump': 0.25},                        # the size of a fleck
    'twill': {'size': 0.028, 'bump': 0.4, 'sheen': 0.15},         # one diagonal wale; "sheen": the pale bloom at its edges
    'leather': {'size': 0.06, 'bump': 0.5},                    # the size of a pebble of grain
    'paper': {'size': 0.03, 'bump': 0.25},                       # the size of a fiber
    'plastic-gloss': {'bump': 0.0},
    'plastic-matte': {'size': 0.018, 'bump': 0.2},               # the molded grain
    'enamel': {'size': 0.35, 'bump': 0.08},                      # the ripple of the glaze
    'metal-gold': {'roughness': 0.24, 'shine': 1.0},             # "shine": the room a metal mirrors, from 0
    'metal-silver': {'roughness': 0.2, 'shine': 1.0},
    'metal-brushed': {'roughness': 0.38, 'shine': 0.8, 'size': 0.012},   # "size": the width of a brush line
    'lens': {'alpha': 0.34, 'glint': 1.0},                       # how much the glass hides; the highlight's strength
}
KINDS = tuple(OPTS)
MID = 0.5   # the ramp's stop that is the color itself


def linear(color):
    """(r, g, b) in linear space, from "#rrggbb" or from a linear triple."""
    if isinstance(color, str):
        h = color.lstrip('#')
        if len(h) != 6 or any(c not in '0123456789abcdefABCDEF' for c in h):
            raise ValueError(f'a color is "#rrggbb" or (r, g, b), not {color!r}')
        srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
        return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb)
    rgb = tuple(float(c) for c in color)[:3]
    if len(rgb) != 3:
        raise ValueError(f'a color is "#rrggbb" or (r, g, b), not {color!r}')
    return rgb


def base_color(mat):
    """The color a material is now: its Color Ramp at the middle, else the plain color of its shader."""
    if mat is None or mat.node_tree is None:
        raise ValueError(f'material {getattr(mat, "name", None)!r} has no nodes to read a color from')
    nodes = mat.node_tree.nodes
    out = next((n for n in nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output), None)
    shader = next((n for n in nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if out is None or shader is None:
        raise ValueError(f'material {mat.name} has no Principled shader to read a color from')
    socket = shader.inputs['Base Color']
    if not socket.is_linked:
        return tuple(socket.default_value)[:3]
    # Walk back from the base color to the nearest Color Ramp (a cap's ramp feeds it directly).
    seen, queue = set(), [socket.links[0].from_node]
    while queue:
        node = queue.pop(0)
        if node.name in seen:
            continue
        seen.add(node.name)
        if node.type == 'VALTORGB':
            return tuple(node.color_ramp.evaluate(MID))[:3]
        queue += [link.from_node for i in node.inputs for link in i.links]
    raise ValueError(f'material {mat.name}: its base color comes from no Color Ramp (an image, say)')


class Nodes:
    """A Principled material built node by node. Values are sockets or plain numbers."""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.nt = self.m.node_tree
        self.nt.nodes.clear()
        out = self.new('ShaderNodeOutputMaterial')
        self.bsdf = self.new('ShaderNodeBsdfPrincipled')
        self.link(self.bsdf.outputs[0], out.inputs['Surface'])
        self._coord = self._normal = None

    def new(self, kind):
        return self.nt.nodes.new(kind)

    def link(self, a, b):
        self.nt.links.new(a, b)

    def feed(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.link(value, socket)
        else:
            socket.default_value = value

    def set(self, **inputs):
        for name, value in inputs.items():
            self.feed(self.bsdf.inputs[name.replace('_', ' ')], value)

    # --- arithmetic
    def math(self, op, a, b=None, c=None):
        n = self.new('ShaderNodeMath')
        n.operation = op
        for i, x in enumerate((a, b, c)):
            if x is not None:
                self.feed(n.inputs[i], x)
        return n.outputs[0]

    def add(self, a, b):
        return self.math('ADD', a, b)

    def sub(self, a, b):
        return self.math('SUBTRACT', a, b)

    def mul(self, a, b):
        return self.math('MULTIPLY', a, b)

    def total(self, *values):
        t = values[0]
        for v in values[1:]:
            t = self.add(t, v)
        return t

    def step(self, x, lo, hi):
        """0 below lo, 1 above hi, smooth between."""
        n = self.new('ShaderNodeMapRange')
        n.interpolation_type = 'SMOOTHSTEP'
        self.feed(n.inputs['Value'], x)
        n.inputs['From Min'].default_value, n.inputs['From Max'].default_value = lo, hi
        return n.outputs['Result']

    def wave(self, x):
        """0..1, one period per unit of x."""
        return self.add(self.mul(self.math('SINE', self.mul(x, 2 * math.pi)), 0.5), 0.5)

    def vector(self, op, a, b=None):
        n = self.new('ShaderNodeVectorMath')
        n.operation = op
        self.feed(n.inputs[0], a)
        if b is not None:
            self.feed(n.inputs[1], b)
        return n.outputs['Value' if op in ('LENGTH', 'DOT_PRODUCT') else 'Vector']

    def split(self, v):
        n = self.new('ShaderNodeSeparateXYZ')
        self.link(v, n.inputs[0])
        return n.outputs['X'], n.outputs['Y'], n.outputs['Z']

    # --- where on the object
    def coord(self):
        """The object's own coordinates, times its scale."""
        if self._coord is None:
            local = self.new('ShaderNodeTexCoord').outputs['Object']
            scales = []
            for axis in ((1, 0, 0), (0, 1, 0), (0, 0, 1)):
                t = self.new('ShaderNodeVectorTransform')
                t.vector_type, t.convert_from, t.convert_to = 'VECTOR', 'OBJECT', 'WORLD'
                t.inputs['Vector'].default_value = axis
                scales.append(self.vector('LENGTH', t.outputs[0]))
            join = self.new('ShaderNodeCombineXYZ')
            for i, s in enumerate(scales):
                self.link(s, join.inputs[i])
            self._coord = self.vector('MULTIPLY', local, join.outputs[0])
        return self._coord

    def around(self):
        """(turns, radius, height): the angle round the local Z axis from 0 to 1, the distance from it, and Z."""
        x, y, z = self.split(self.coord())
        turns = self.add(self.mul(self.math('ARCTAN2', y, x), 1 / (2 * math.pi)), 0.5)
        radius = self.math('SQRT', self.add(self.mul(x, x), self.mul(y, y)))
        return turns, radius, z

    def planar(self, pattern, sharp=6.0):
        """pattern(u, v) laid on the three planes and blended by which way the surface faces, so a flat weave covers
        any shape without smearing. The higher `sharp`, the narrower the join between two planes."""
        if self._normal is None:
            self._normal = self.new('ShaderNodeTexCoord').outputs['Normal']
        x, y, z = self.split(self.coord())
        weights = [self.math('POWER', self.math('ABSOLUTE', n), sharp) for n in self.split(self._normal)]
        sheets = [pattern(y, z), pattern(x, z), pattern(x, y)]
        mixed = self.total(*[self.mul(w, s) for w, s in zip(weights, sheets)])
        return self.math('DIVIDE', mixed, self.add(self.total(*weights), 1e-6))

    def noise(self, size, detail=3.0, rough=0.6, stretch=None, distortion=0.0):
        """Fractal noise whose features are `size` across. Its value centers on 0.5."""
        n = self.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = 1 / size
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        n.inputs['Distortion'].default_value = distortion
        src = self.coord()
        if stretch:
            src = self.vector('MULTIPLY', src, stretch)
        self.link(src, n.inputs['Vector'])
        return n.outputs['Fac']

    def voronoi(self, size, feature='F1'):
        n = self.new('ShaderNodeTexVoronoi')
        n.feature = feature
        n.inputs['Scale'].default_value = 1 / size
        self.link(self.coord(), n.inputs['Vector'])
        return n.outputs['Distance']

    # --- what it does
    def bump(self, height, strength, distance):
        if strength <= 0:
            return
        b = self.new('ShaderNodeBump')
        b.inputs['Strength'].default_value = min(strength, 1.0)
        b.inputs['Distance'].default_value = distance
        self.feed(b.inputs['Height'], height)
        if self.bsdf.inputs['Normal'].is_linked:
            self.link(self.bsdf.inputs['Normal'].links[0].from_socket, b.inputs['Normal'])
        self.link(b.outputs['Normal'], self.bsdf.inputs['Normal'])

    def ramp(self, fac, color, dark=0.45, light=1.3):
        """The one Color Ramp: shadowed at 0, `color` at the middle, lifted at 1. The lift stops at 1, unless `color`
        itself passes 1: a cap there would make the light stop darker than the middle, and turn its hue."""
        n = self.new('ShaderNodeValToRGB')
        els = n.color_ramp.elements
        els.new(MID)
        cap = 1.0 if max(color) <= 1 else math.inf
        lifted = tuple(min(cap, c * light + (light - 1) * 0.04) for c in color)
        for stop, pos, rgb in zip(els, (0.0, MID, 1.0), (tuple(c * dark for c in color), color, lifted)):
            stop.position = pos
            stop.color = (*rgb, 1.0)
        self.feed(n.inputs['Fac'], fac)
        self.link(n.outputs['Color'], self.bsdf.inputs['Base Color'])
        return n.outputs['Color']

    def tone(self, *parts):
        """A ramp factor about the middle: (value centered on `mean`, mean, weight) for each part."""
        t = MID
        for value, mean, weight in parts:
            t = self.add(t, self.mul(self.sub(value, mean), weight))
        return t


# ---------------------------------------------------------------- the kinds

def knit(n, color, o):
    """Stockinette: columns of V stitches, a furrow between columns."""
    turns, radius, z = n.around()
    column = n.mul(turns, float(o['columns']))
    d = n.math('ABSOLUTE', n.sub(n.math('FRACT', column), 0.5))      # 0 mid-column, 0.5 at the furrow
    # Each leg of a V is a slanted strand: rows run down toward the column's middle.
    rows = n.add(n.mul(n.sub(z, radius), float(o['rows'])), n.mul(d, -1.9))
    leg = n.math('SQRT', n.math('MAXIMUM', n.sub(1.0, n.math('POWER', n.math('DIVIDE', n.sub(d, 0.23), 0.27), 2.0)), 0.0))
    lobe = n.math('POWER', n.math('ABSOLUTE', n.math('SINE', n.mul(rows, math.pi))), 0.5)
    stitch = n.mul(leg, n.add(n.mul(lobe, 0.75), 0.25))
    yarn = n.noise(0.02, detail=4.0, rough=0.7)
    n.bump(stitch, o['bump'], 0.05)
    n.bump(yarn, 0.35, 0.01)
    n.ramp(n.tone((stitch, 0.62, 0.75), (n.noise(0.07), 0.5, 0.5)), color, dark=0.4, light=1.3)
    n.set(Roughness=0.9, Sheen_Weight=0.4, Sheen_Roughness=0.5, Specular_IOR_Level=0.2)


def rib_knit(n, color, o):
    """A deep ribbing: rounded wales with a narrow furrow, each crossed by stitches."""
    turns, radius, z = n.around()
    wale = n.math('ABSOLUTE', n.math('SINE', n.mul(turns, float(o['ribs']) * math.pi)))
    wale = n.math('POWER', wale, 0.55)
    # Each wale's stitches are a faint chevron: a ring straight across would make a waffle of it.
    lean = n.math('ABSOLUTE', n.sub(n.math('FRACT', n.mul(turns, float(o['ribs']))), 0.5))
    cross = n.wave(n.add(n.mul(n.sub(z, radius), 15.0), n.mul(lean, -1.6)))
    n.bump(n.add(wale, n.mul(cross, 0.05)), o['bump'], 0.09)
    n.bump(n.noise(0.02, detail=4.0, rough=0.7), 0.3, 0.01)
    n.ramp(n.tone((wale, 0.78, 0.85), (cross, 0.5, 0.05), (n.noise(0.07), 0.5, 0.4)), color, dark=0.35, light=1.25)
    n.set(Roughness=0.9, Sheen_Weight=0.4, Sheen_Roughness=0.5, Specular_IOR_Level=0.2)


def fuzz(n, color, o):
    """A yarn pom-pom: fine strands, soft all over. It is shaded as much by the ball it is as by its own lumps, so the
    light falls off softly and no tuft turns into a black pit at the terminator. So it wants a roundish object with its
    origin at its middle. It reads soft on a plain sphere; for a ragged outline a family adds a Displace modifier with
    a fine Clouds texture (noise scale and strength each about a fifth of the radius)."""
    size = o['size']
    tuft = n.noise(size * 1.6, detail=2.0, distortion=0.8)
    # Strands: the thin curling lines where a distorted noise crosses its middle, at two sizes.
    fine, coarse = (n.sub(1.0, n.step(n.math('ABSOLUTE', n.sub(n.noise(size * k, detail=1.0, distortion=2.5), 0.5)),
                                      0.0, 0.09)) for k in (0.55, 0.9))
    strand = n.math('MAXIMUM', fine, coarse)

    # The ball's own normal: out from the object's origin, in the world.
    out = n.new('ShaderNodeVectorTransform')
    out.vector_type, out.convert_from, out.convert_to = 'VECTOR', 'OBJECT', 'WORLD'
    n.link(n.new('ShaderNodeTexCoord').outputs['Object'], out.inputs['Vector'])
    ball = n.vector('NORMALIZE', out.outputs[0])
    surface = n.new('ShaderNodeNewGeometry').outputs['Normal']
    soft = n.vector('NORMALIZE', n.vector('ADD', n.vector('MULTIPLY', ball, (0.8, 0.8, 0.8)),
                                          n.vector('MULTIPLY', surface, (0.2, 0.2, 0.2))))
    b = n.new('ShaderNodeBump')
    b.inputs['Strength'].default_value = min(o['bump'], 1.0)
    b.inputs['Distance'].default_value = size * 0.3
    n.link(n.add(strand, n.mul(tuft, 0.5)), b.inputs['Height'])
    n.link(soft, b.inputs['Normal'])
    n.link(b.outputs['Normal'], n.bsdf.inputs['Normal'])

    shade = n.ramp(n.tone((strand, 0.4, 0.55), (tuft, 0.5, 1.0)), color, dark=0.6, light=1.3)
    # A tuft's shadow on its neighbor is mostly let through, or a ragged outline's shaded side fills with hard pits.
    output = n.bsdf.outputs[0].links[0].to_socket
    mix = n.new('ShaderNodeMixShader')
    n.link(n.mul(n.new('ShaderNodeLightPath').outputs['Is Shadow Ray'], 0.85), mix.inputs['Fac'])
    n.link(n.bsdf.outputs[0], mix.inputs[1])
    n.link(n.new('ShaderNodeBsdfTransparent').outputs[0], mix.inputs[2])
    n.link(mix.outputs[0], output)
    n.m.use_transparent_shadow = True
    # Light gets about inside loose yarn, so its shaded side is never as dark as a solid's.
    n.link(shade, n.bsdf.inputs['Emission Color'])
    n.set(Roughness=1.0, Sheen_Weight=0.5, Sheen_Roughness=0.6, Specular_IOR_Level=0.0, Emission_Strength=0.12)


def canvas(n, color, o):
    """A plain weave, square and even: warp and weft of one width, crossing over and under. The weave is drawn mostly
    in the color, and only lightly in relief, since relief shows the threads lying across the light and not those
    lying along it, which reads as courses on a steep surface."""
    size = o['size']

    def weave(u, v):
        s, t = n.mul(u, 1 / size), n.mul(v, 1 / size)
        # Each square of the grid shows the thread on top: the warp and the weft by turns.
        warp_up = n.step(n.mul(n.math('SINE', n.mul(s, math.pi)), n.math('SINE', n.mul(t, math.pi))), -0.08, 0.08)
        du, dv = (n.math('ABSOLUTE', n.sub(n.math('FRACT', x), 0.5)) for x in (s, t))    # 0 mid-square, 0.5 at its edge
        round_u, round_v = (n.math('SQRT', n.math('MAXIMUM', n.sub(1.0, n.math('POWER', n.mul(d, 1.8), 2.0)), 0.0))
                            for d in (du, dv))
        warp = n.mul(round_u, n.add(n.mul(round_v, 0.3), 0.7))
        weft = n.mul(round_v, n.add(n.mul(round_u, 0.3), 0.7))
        return n.add(n.mul(warp_up, warp), n.mul(n.sub(1.0, warp_up), n.mul(weft, 0.82)))  # the weft a shade darker

    # One plane's weave at a time, but for a narrow join: two blended weaves beat into stripes.
    height = n.planar(weave, sharp=24.0)
    n.bump(height, o['bump'], size * 0.3)
    n.ramp(n.tone((height, 0.7, 0.45), (n.noise(size * 1.5, detail=2.0), 0.5, 0.45), (n.noise(0.35), 0.5, 0.35)),
           color, dark=0.55, light=1.25)
    n.set(Roughness=0.9, Sheen_Weight=0.2, Specular_IOR_Level=0.15)


def felt(n, color, o):
    """Pressed wool: no grain, a soft mottle and a bloom at the edges."""
    fleck = n.noise(o['size'], detail=5.0, rough=0.7)
    n.bump(fleck, o['bump'], 0.015)
    n.ramp(n.tone((fleck, 0.5, 0.9), (n.noise(0.25, detail=2.0), 0.5, 0.7)), color, dark=0.55, light=1.3)
    n.set(Roughness=0.98, Sheen_Weight=0.8, Sheen_Roughness=0.35, Specular_IOR_Level=0.08)


def twill(n, color, o):
    """A twill: fine diagonal wales."""
    f = 1 / o['size']

    def wale(u, v):
        ridge = n.wave(n.mul(n.add(u, v), f * 0.7071))
        pick = n.wave(n.mul(n.sub(u, v), f * 1.2))
        return n.mul(ridge, n.add(n.mul(pick, 0.12), 0.88))

    height = n.planar(wale)
    n.bump(height, o['bump'], o['size'] * 0.45)
    n.ramp(n.tone((height, 0.47, 0.3), (n.noise(0.02, detail=2.0), 0.5, 0.6), (n.noise(0.3), 0.5, 0.45)),
           color, dark=0.55, light=1.3)
    n.set(Roughness=0.72, Sheen_Weight=o['sheen'], Specular_IOR_Level=0.3)


def leather(n, color, o):
    """Pebbled leather: creases between the pebbles and a waxy shine."""
    crease = n.step(n.voronoi(o['size'], 'DISTANCE_TO_EDGE'), 0.0, 0.35)
    pore = n.noise(o['size'] * 0.3, detail=3.0)
    n.bump(n.add(crease, n.mul(pore, 0.9)), o['bump'], o['size'] * 0.2)
    n.ramp(n.tone((crease, 0.7, 0.22), (n.noise(0.3, detail=4.0), 0.5, 1.0)), color, dark=0.5, light=1.3)
    n.set(Roughness=0.42, Specular_IOR_Level=0.6, Coat_Weight=0.15, Coat_Roughness=0.3)


def paper(n, color, o):
    """Matte card stock: a faint fiber and nothing else."""
    size = o['size']
    fiber = n.noise(size, detail=4.0, rough=0.7, stretch=(1.0, 0.35, 1.0))
    n.bump(fiber, o['bump'], size * 0.3)
    n.ramp(n.tone((fiber, 0.5, 0.8), (n.noise(0.4, detail=2.0), 0.5, 0.25)), color, dark=0.6, light=1.2)
    n.set(Roughness=1.0, Specular_IOR_Level=0.05)


def window(n, strength):
    """A soft window high up, mirrored: the rig's one small light leaves a smooth finish with almost nothing to
    catch. (An item that wants a whole studio asks for "reflections" in its rig.json.)"""
    up = n.split(n.new('ShaderNodeTexCoord').outputs['Reflection'])[2]
    fresnel = n.new('ShaderNodeFresnel')
    fresnel.inputs['IOR'].default_value = 1.5
    n.set(Emission_Color=(1.0, 1.0, 1.0, 1.0),
          Emission_Strength=n.mul(n.mul(n.step(up, 0.35, 0.8), n.add(fresnel.outputs['Fac'], 0.06)), strength))


def plastic_gloss(n, color, o):
    """Glossy molded plastic: smooth, a sharp highlight."""
    n.ramp(n.tone((n.noise(0.5, detail=1.0), 0.5, 0.15)), color)
    n.bump(n.noise(0.2), o['bump'], 0.01)
    n.set(Roughness=0.16, Specular_IOR_Level=0.6)
    window(n, 1.6)


def plastic_matte(n, color, o):
    """Matte molded plastic: a fine even grain, a broad dull highlight."""
    grain = n.noise(o['size'], detail=2.0)
    n.bump(grain, o['bump'], o['size'] * 0.35)
    n.ramp(n.tone((grain, 0.5, 0.35)), color)
    n.set(Roughness=0.55, Specular_IOR_Level=0.45)


def enamel(n, color, o):
    """Fired enamel: deep color under a hard glaze with a slight ripple."""
    ripple = n.noise(o['size'], detail=1.0, rough=0.4)
    n.ramp(n.tone((ripple, 0.5, 0.5)), color, dark=0.6, light=1.25)
    n.bump(ripple, o['bump'], 0.12)
    n.set(Roughness=0.32, Specular_IOR_Level=0.35, Coat_Weight=1.0, Coat_Roughness=0.03, Coat_IOR=1.6)
    window(n, 2.2)


def metal(n, color, o, tone):
    """A metal mirrors its surroundings, and the rig's are flat gray. So the metal carries its own room: a bright
    ceiling, a dim floor and a lit strip to each side, mirrored in the metal's own color (the ramp's)."""
    ramp = n.ramp(tone, color, dark=0.65, light=1.25)
    ray = n.new('ShaderNodeTexCoord').outputs['Reflection']
    x, y, z = n.split(ray)
    room = n.total(
        n.mul(n.step(z, 0.1, 0.75), 0.9),                                         # the ceiling
        n.mul(n.mul(n.step(z, -0.28, -0.02), n.sub(1.0, n.step(z, 0.02, 0.28))), 0.35),   # a horizon line
        n.mul(n.step(n.math('ABSOLUTE', y), 0.72, 0.95), 0.7))                    # the side strips
    n.link(ramp, n.bsdf.inputs['Emission Color'])
    n.set(Metallic=1.0, Roughness=o['roughness'], Emission_Strength=n.mul(room, o['shine'] * 0.75))


def metal_gold(n, color, o):
    metal(n, color, o, n.tone((n.noise(0.3, detail=2.0), 0.5, 0.5)))


def metal_silver(n, color, o):
    metal(n, color, o, n.tone((n.noise(0.3, detail=2.0), 0.5, 0.5)))


def metal_brushed(n, color, o):
    """Brushed metal: fine lines drawn round the local Z axis."""
    lines = n.noise(o['size'], detail=2.0, rough=0.4, stretch=(0.02, 0.02, 1.0))
    metal(n, color, o, n.tone((lines, 0.5, 0.9)))
    n.bump(lines, 0.3, o['size'] * 0.4)


def lens(n, color, o):
    """Tinted glass: see-through, darker toward the top, with a bright key highlight painted on it, up and toward the
    key light, so it shows from every view and the lens never reads as a flat disc."""
    _, y, z = n.split(n.new('ShaderNodeTexCoord').outputs['Generated'])

    def spot(cy, cz, along, across, turn):
        """An ellipse in the lens's face, `turn` radians from level, soft at its edge."""
        c, s = math.cos(turn), math.sin(turn)
        dy, dz = n.sub(y, cy), n.sub(z, cz)
        u = n.add(n.mul(dy, c), n.mul(dz, s))
        v = n.sub(n.mul(dz, c), n.mul(dy, s))
        r = n.add(n.math('POWER', n.math('DIVIDE', u, along), 2.0), n.math('POWER', n.math('DIVIDE', v, across), 2.0))
        return n.sub(1.0, n.step(r, 0.45, 1.3))

    key = n.add(spot(0.71, 0.76, 0.13, 0.055, -0.75), spot(0.82, 0.61, 0.03, 0.03, 0.0))
    streak = n.mul(spot(0.34, 0.27, 0.2, 0.035, -0.75), 0.25)
    glint = n.math('MINIMUM', n.mul(n.add(key, streak), o['glint']), 1.0)
    n.ramp(n.sub(1.0, z), color, dark=1.6, light=0.55)     # fac 0 is the bottom, lighter; 1 the top, darker
    n.set(Roughness=0.08, Specular_IOR_Level=0.5,
          Alpha=n.add(o['alpha'], n.mul(glint, 0.95 - o['alpha'])),
          Emission_Color=(1.0, 1.0, 1.0, 1.0), Emission_Strength=n.mul(glint, 1.6))
    n.m.surface_render_method = 'BLENDED'
    n.m.use_backface_culling = True             # one layer of glass, so its alpha is the alpha given
    n.m.use_transparency_overlap = False


BUILDERS = {
    'knit': knit, 'rib-knit': rib_knit, 'fuzz': fuzz, 'canvas': canvas, 'felt': felt, 'twill': twill,
    'leather': leather, 'paper': paper, 'plastic-gloss': plastic_gloss, 'plastic-matte': plastic_matte,
    'enamel': enamel, 'metal-gold': metal_gold, 'metal-silver': metal_silver, 'metal-brushed': metal_brushed,
    'lens': lens,
}
assert set(BUILDERS) == set(OPTS)


def material(kind, color, **opts):
    """A new material of `kind` in `color` (see the header). `name` in opts names it; else it is named for the kind."""
    name = opts.pop('name', kind)
    if kind not in OPTS:
        raise ValueError(f'no material kind {kind!r}; the kinds are {", ".join(KINDS)}')
    unknown = sorted(set(opts) - set(OPTS[kind]))
    if unknown:
        raise ValueError(f'{kind} has no opt {", ".join(unknown)}; its opts are {", ".join(OPTS[kind])}')
    rgb = linear(color)
    n = Nodes(name)
    BUILDERS[kind](n, rgb, {**OPTS[kind], **opts})
    return n.m
