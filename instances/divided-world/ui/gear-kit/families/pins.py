"""The pin family: cloisonne-style enamel lapel pins, a domed enamel face in a raised silver rim with a flat back.

Every word and drawing is geometry laid on the face, so a new slogan is a new spec.json and no new code. The pin faces
+X and leans back 15 degrees, as a pin leans on a chest, about its `pivot` at the middle of the face.

Positions on the face are `u` (right) and `v` (up), in scene units, from the face's middle.

params:
  shape      "round", "oval", "rounded-rect" or "seal" (a scalloped round)
  size       [half width, half height] of the face
  corner     rounded-rect only: the corner's radius (0.25)
  scallops   seal only: the number of scallops (18)
  depth      seal only: how far a scallop goes in and out, as a part of the radius (0.045)
  color      the face's enamel color, "#rrggbb"
  glow       how much of its own color the face gives off, from 0 (0): white needs it under AgX
  bright     how many times over the face takes its color (1). A yellow at 1 is mustard under AgX, and glow pales it; one
             of 2 is lighter, and keeps its depth toward the edge
  dome       how far the middle of the face stands above its edge (0.12); it is flat in the middle and rolls off at the
             edge, so the glaze's highlight stays clear of the lettering
  layers     what lies on the face, each a part of its own, in a list. Every layer has:
               name    the object's name
               color   "#rrggbb"
               ink     the material kind: "enamel" (the default), "plastic-matte", "plastic-gloss" or "metal-silver"
               glow    as the face's (0)
               level   the layer's height, from 0: a higher level lies over a lower one (0)
               wire    the width of a silver cloisonne wire round the layer (none; not for "scribble")
             and one `type`:
               "text"      text, font ("Anton-Regular", "Fredoka-Bold", "Bungee-Regular" or
                           "BarlowCondensed-ExtraBold", from ../../fonts), box [u, v, width, height] the lettering is
                           fitted into keeping its shape, stretch (how much the fit may distort it, 1 is not at all),
                           bold (how much the glyphs are thickened, as a part of the type size), tracking (letter
                           spacing, 1), tilt (degrees, counterclockwise)
               "shape"     points [[u, v], ...] of a closed outline; smooth (true rounds it through the points)
               "stroke"    points [[u, v], ...] of a line, width (one number, or one for each point), smooth
               "scribble"  box [u, v, width, height], passes (how many times the marker goes across), width

What the family cannot build stops the build, naming the layer: a word it does not know, a part missing or misshapen, a
number out of its range, a character the font lacks, two parts of one name, or lettering that would run under the rim. The other layers may run under it (a strap does).
Its test is ../test_pins.py.
"""
import math
import os
import re

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.geometry import tessellate_polygon

FONTS = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'fonts')

LEAN = 15.0             # degrees the pin leans back
SEG = 360               # points round the face's outline
RINGS = 48              # rings from the face's middle to its edge
ROLL = 8                # the dome is 1 - rho ** ROLL: flat in the middle, rolled at the edge
CELL = 0.035            # the grid the lettering is cut by, so it bends with the dome
LIFT = 0.007            # how far level 0 stands off the face
STEP = 0.011            # and each level above it
INK = 0.008             # the ink's thickness
SILVER = '#c9ccd4'
NO_GLYPH = '\ue123'     # a private-use character no font here has: it draws as every character a font lacks does
# The rim's section: (distance out from the face's edge, height over it).
RIM = ((-0.052, -0.02), (-0.052, 0.040), (-0.040, 0.066), (-0.015, 0.082), (0.015, 0.084), (0.045, 0.072),
       (0.068, 0.048), (0.080, 0.012), (0.080, -0.055), (0.068, -0.082), (0.045, -0.095))

SHAPES = ('round', 'oval', 'rounded-rect', 'seal')
FACES = ('Anton-Regular', 'Fredoka-Bold', 'Bungee-Regular', 'BarlowCondensed-ExtraBold')
PARAMS = {'shape', 'size', 'corner', 'scallops', 'depth', 'color', 'glow', 'bright', 'dome', 'layers'}
EVERY = {'name', 'type', 'color', 'ink', 'glow', 'level', 'wire'}
LAYERS = {
    'text': {'text', 'font', 'box', 'stretch', 'bold', 'tracking', 'tilt'},
    'shape': {'points', 'smooth'},
    'stroke': {'points', 'width', 'smooth'},
    'scribble': {'box', 'passes', 'width'},
}


def number(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def numbers(x, count):
    return isinstance(x, (list, tuple)) and len(x) == count and all(number(n) for n in x)


def over(x, least):
    return number(x) and x > least


def points(x, least):
    return isinstance(x, (list, tuple)) and len(x) >= least and all(numbers(p, 2) for p in x)


# What each of these must be: (the words for it, its test). A stroke's points and widths are held to each other below.
MUST = {
    'size': ('two numbers over 0', lambda v: numbers(v, 2) and min(v) > 0),
    'box': ('[u, v, width, height], the last two over 0', lambda v: numbers(v, 4) and min(v[2:]) > 0),
    'text': ('words', lambda v: isinstance(v, str) and v.strip()),
    'font': (f'one of {", ".join(FACES)}', lambda v: v in FACES),
    'passes': ('a whole number from 3', lambda v: isinstance(v, int) and v >= 3),
    'scallops': ('a whole number from 3', lambda v: isinstance(v, int) and v >= 3),
    'color': ('"#rrggbb"', lambda v: isinstance(v, str) and re.fullmatch('#[0-9a-fA-F]{6}', v)),
    'smooth': ('true or false', lambda v: isinstance(v, bool)),
    'depth': ('a number from 0 and under 1', lambda v: number(v) and 0 <= v < 1),
    'stretch': ('a number from 1', lambda v: number(v) and v >= 1),
    **{key: ('a number over 0', lambda v: over(v, 0)) for key in ('tracking', 'bright')},
    'tilt': ('a number', number),
    **{key: ('a number from 0', lambda v: number(v) and v >= 0) for key in ('corner', 'glow', 'dome', 'level', 'wire', 'bold')},
}
NEEDS = {'text': ('text', 'font', 'box'), 'shape': ('points',), 'stroke': ('points', 'width'), 'scribble': ('box',)}


def read(params, inks):
    """Refuse what the family cannot build, by name: a misspelled word would else come out as some other pin."""
    def held(what, given, allowed, needs):
        extra = sorted(set(given) - set(allowed))
        if extra:
            raise ValueError(f'{what} has no {", ".join(extra)}; it may have {", ".join(sorted(allowed))}')
        for key in needs:
            if key not in given:
                raise ValueError(f'{what} needs a {key}')
        for key, value in given.items():
            if key in MUST and not MUST[key][1](value):
                raise ValueError(f'{what}: {key} must be {MUST[key][0]}, not {value!r}')

    held('a pin', params, PARAMS, ('shape', 'size', 'color'))
    if params['shape'] not in SHAPES:
        raise ValueError(f'a pin\'s shape is one of {", ".join(SHAPES)}, not {params["shape"]!r}')
    if params['shape'] == 'rounded-rect' and params.get('corner', 0.25) > min(params['size']):
        raise ValueError(f'a pin\'s corner must be no more than its smaller size, {min(params["size"])}')
    if not isinstance(params.get('layers', []), list):
        raise ValueError(f'a pin\'s layers must be a list, not {params["layers"]!r}')
    names = {'face', 'rim', 'pivot'}
    for layer in params.get('layers', []):
        if not isinstance(layer, dict):
            raise ValueError(f'every layer must be an object, not {layer!r}')
        for key in ('name', 'type'):
            if not isinstance(layer.get(key), str):
                raise ValueError(f'every layer needs a {key}, and {layer!r} has none')
        name, kind = layer['name'], layer['type']
        if kind not in LAYERS:
            raise ValueError(f'{name}: a layer\'s type is one of {", ".join(LAYERS)}, not {kind!r}')
        held(name, layer, (EVERY | LAYERS[kind]) - ({'wire'} if kind == 'scribble' else set()), ('color', *NEEDS[kind]))
        for made in (name, f'{name}-wire') if layer.get('wire') else (name,):
            if made in names:
                raise ValueError(f'two parts of the pin are named {made}')
            names.add(made)
        if layer.get('ink', 'enamel') not in inks:
            raise ValueError(f'{name}: an ink is one of {", ".join(inks)}, not {layer["ink"]!r}')
        if kind in ('shape', 'stroke'):
            least = 3 if kind == 'shape' else 2
            if not points(layer['points'], least):
                raise ValueError(f'{name}: points must be {least} or more [u, v], not {layer["points"]!r}')
            after = layer['points'][1:] + (layer['points'][:1] if kind == 'shape' else [])
            if any(p == q for p, q in zip(layer['points'], after)):
                raise ValueError(f'{name}: points must each differ from the next, and a shape\'s last from its first')
        if kind == 'scribble':
            width, room = layer.get('width', 0.085), min(layer['box'][2:])
            if not over(width, 0) or width >= room:
                raise ValueError(f'{name}: width must be a number over 0 and under its box\'s smaller side, {room}, not {width!r}')
        if kind == 'stroke':
            width, count = layer['width'], len(layer['points'])
            if not over(width, 0) and not (numbers(width, count) and min(width) > 0):
                raise ValueError(f'{name}: width must be one number over 0, or one for each of its {count} points')


def clear_of_rim(name, bm, edge):
    """Refuse lettering, or its wire, that reaches the rim, which would cover its ends."""
    pts = [Vector(p) for p in edge]
    for v in bm.verts:
        p = v.co.to_2d()
        inside = False
        for a, b in zip(pts, pts[1:] + pts[:1]):
            if (a.y > p.y) != (b.y > p.y) and p.x < a.x + (b.x - a.x) * (p.y - a.y) / (b.y - a.y):
                inside = not inside
        if not inside or min((p - q).length for q in pts) < -RIM[0][0]:
            raise ValueError(f'{name}: its lettering runs under the rim at ({p.x:.2f}, {p.y:.2f}); make its box smaller')


def outline(params):
    """SEG points of the face's edge, counterclockwise as seen from the front."""
    shape = params['shape']
    a, b = params['size']
    pts = []
    if shape == 'rounded-rect':
        r = params.get('corner', 0.25)
        quarter = SEG // 4
        # A quarter of the outline: up the right side, round the corner, along the top to the middle.
        path = [(a, 0.0), (a, b - r)]
        path += [(a - r + r * math.cos(t), b - r + r * math.sin(t)) for t in (math.pi / 2 * i / 30 for i in range(1, 31))]
        path += [(0.0, b)]
        first = resample(path, quarter + 1, closed=False)[:-1]
        second = [(-x, y) for x, y in resample(path, quarter + 1, closed=False)[::-1]][:-1]
        pts = first + second
        pts += [(-x, -y) for x, y in pts]
        return pts
    for i in range(SEG):
        t = 2 * math.pi * i / SEG
        k = 1.0
        if shape == 'seal':
            k = 1.0 + params.get('depth', 0.045) * math.cos(params.get('scallops', 18) * (t - math.pi / 2))
        pts.append((a * k * math.cos(t), b * k * math.sin(t)))
    return pts


def resample(path, count, closed):
    """`count` points spread evenly by length along a polyline."""
    pts = [Vector(p) for p in path]
    if closed:
        pts.append(pts[0])
    lengths = [0.0]
    for p, q in zip(pts, pts[1:]):
        lengths.append(lengths[-1] + (q - p).length)
    total = lengths[-1]
    out, j = [], 0
    for i in range(count):
        s = total * i / (count if closed else count - 1)
        while j < len(pts) - 2 and lengths[j + 1] < s:
            j += 1
        span = lengths[j + 1] - lengths[j]
        p = pts[j].lerp(pts[j + 1], (s - lengths[j]) / span if span else 0.0)
        out.append((p.x, p.y))
    return out


def spline(points, closed, per=14):
    """A Catmull-Rom curve through the points."""
    pts = [Vector(p) for p in points]
    n = len(pts)
    out = []
    for i in range(n if closed else n - 1):
        p0, p1, p2, p3 = (pts[(i + k) % n] if closed else pts[min(max(i + k, 0), n - 1)] for k in (-1, 0, 1, 2))
        for s in range(per):
            t = s / per
            q = 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                       + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)
            out.append((q.x, q.y))
    if not closed:
        out.append((pts[-1].x, pts[-1].y))
    return out


# ---------------------------------------------------------------- the pin itself

def leaned(me):
    me.transform(Matrix.Rotation(math.radians(-LEAN), 4, 'Y'))
    for p in me.polygons:
        p.use_smooth = True
    me.update()


def add_object(name, me, mat):
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.clear()
    me.materials.append(mat)
    return ob


def glowing(mat, strength):
    """Add the material's own color, given off, to its shader. It is read from the Color Ramp, so a recolor turns it."""
    nt = mat.node_tree
    ramp = next(n for n in nt.nodes if n.type == 'VALTORGB')
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    emit, add = nt.nodes.new('ShaderNodeEmission'), nt.nodes.new('ShaderNodeAddShader')
    nt.links.new(ramp.outputs['Color'], emit.inputs['Color'])
    emit.inputs['Strength'].default_value = strength
    nt.links.new(out.inputs['Surface'].links[0].from_socket, add.inputs[0])
    nt.links.new(emit.outputs[0], add.inputs[1])
    nt.links.new(add.outputs[0], out.inputs['Surface'])
    return mat


def make_face(edge, dome, mat, smooth=None):
    """Rings of the outline drawn in toward the middle; the dome's height goes by the ring."""
    smooth = smooth or edge
    bm = bmesh.new()
    middle = bm.verts.new((dome, 0.0, 0.0))
    rings = []
    for i in range(1, RINGS + 1):
        rho = i / RINGS
        x = dome * (1 - rho ** ROLL)
        # Toward the middle the rings lose a seal's scallops, which would else run across the face as pleats.
        rings.append([bm.verts.new((x, *(rho * (c + (p - c) * rho ** 8) for p, c in zip(point, plain))))
                      for point, plain in zip(edge, smooth)])
    n = len(edge)
    for k in range(n):
        j = (k + 1) % n
        bm.faces.new((middle, rings[0][k], rings[0][j]))
        for i in range(RINGS - 1):
            bm.faces.new((rings[i][k], rings[i + 1][k], rings[i + 1][j], rings[i][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('face')
    bm.to_mesh(me)
    bm.free()
    leaned(me)
    return add_object('face', me, mat)


def make_rim(edge, mat):
    """The bead round the face, and the flat back."""
    n = len(edge)
    out = []
    for k in range(n):
        t = Vector(edge[(k + 1) % n]) - Vector(edge[k - 1])
        out.append(Vector((t.y, -t.x)).normalized())
    bm = bmesh.new()
    loops = [[bm.verts.new((x, edge[k][0] + out[k].x * d, edge[k][1] + out[k].y * d)) for k in range(n)]
             for d, x in RIM]
    for a, b in zip(loops, loops[1:]):
        for k in range(n):
            j = (k + 1) % n
            bm.faces.new((a[k], a[j], b[j], b[k]))
    back = bm.verts.new((RIM[-1][1], 0.0, 0.0))
    for k in range(n):
        bm.faces.new((loops[-1][k], loops[-1][(k + 1) % n], back))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('rim')
    bm.to_mesh(me)
    bm.free()
    leaned(me)
    return add_object('rim', me, mat)


# ---------------------------------------------------------------- what lies on the face, as flat meshes in (u, v)

def cut(bm):
    """Cut a flat mesh by a grid, so no edge is too long to follow the dome."""
    if not bm.verts:
        return
    for axis in (0, 1):
        lo = min(v.co[axis] for v in bm.verts)
        hi = max(v.co[axis] for v in bm.verts)
        normal = Vector((1, 0, 0)) if axis == 0 else Vector((0, 1, 0))
        for i in range(math.floor(lo / CELL) + 1, math.ceil(hi / CELL)):
            geom = [*bm.verts, *bm.edges, *bm.faces]
            bmesh.ops.bisect_plane(bm, geom=geom, plane_co=normal * (i * CELL), plane_no=normal, dist=1e-6)


def upward(bm):
    bm.normal_update()
    down = [f for f in bm.faces if f.normal.z < 0]
    if down:
        bmesh.ops.reverse_faces(bm, faces=down)


def polygon(points, smooth, grow=0.0):
    """A filled closed outline; `grow` pushes it out by that far all round (the wire's footprint)."""
    pts = [Vector(p) for p in (spline(points, True) if smooth else points)]
    if grow:
        n = len(pts)
        area = sum(pts[i - 1].x * pts[i].y - pts[i].x * pts[i - 1].y for i in range(n))
        side = 1.0 if area > 0 else -1.0
        grown = []
        for i in range(n):
            a, b = (pts[i] - pts[i - 1]).normalized(), (pts[(i + 1) % n] - pts[i]).normalized()
            na, nb = Vector((a.y, -a.x)) * side, Vector((b.y, -b.x)) * side
            m = (na + nb).normalized()
            grown.append(pts[i] + m * (grow / max(m.dot(na), 0.4)))
        pts = grown
    flat = [Vector((p.x, p.y, 0.0)) for p in pts]
    bm = bmesh.new()
    verts = [bm.verts.new(p) for p in flat]
    for tri in tessellate_polygon([flat]):
        try:
            bm.faces.new([verts[i] for i in tri])
        except ValueError:          # a triangle twice over
            pass
    return bm


def ribbon(points, widths, bm=None, sides=10):
    """A line of the given widths with round ends and joints: a quad for each span, a disc at each point, the later
    spans a hair higher so the overlaps do not fight."""
    bm = bm or bmesh.new()
    pts = [Vector(p) for p in points]
    for i, (p, w) in enumerate(zip(pts, widths)):
        z = (i % 7) * 4e-5
        if i + 1 < len(pts):
            q, x = pts[i + 1], widths[i + 1]
            d = (q - p).normalized()
            s = Vector((-d.y, d.x))
            quad = [p + s * w / 2, p - s * w / 2, q - s * x / 2, q + s * x / 2]
            bm.faces.new([bm.verts.new((c.x, c.y, z)) for c in quad])
        turns = i in (0, len(pts) - 1) or (p - pts[i - 1]).normalized().dot((pts[i + 1] - p).normalized()) < 0.995
        if turns:
            bm.faces.new([bm.verts.new((p.x + w / 2 * math.cos(2 * math.pi * k / sides),
                                        p.y + w / 2 * math.sin(2 * math.pi * k / sides), z + 2e-5))
                          for k in range(sides)])
    return bm


def stroke(layer, grow=0.0):
    """One outline round the line, with round ends, so nothing in it overlaps."""
    points = [Vector(p) for p in layer['points']]
    widths = layer['width']
    widths = widths if isinstance(widths, list) else [widths] * len(points)
    per = 14 if layer.get('smooth', True) else 1
    curve = [Vector(p) for p in spline(points, False, per)] if per > 1 else points
    half = []
    for i in range(len(curve)):
        at, t = min(i // per, len(widths) - 2), (i % per) / per
        if i == len(curve) - 1:
            at, t = len(widths) - 2, 1.0
        t = t * t * (3 - 2 * t)             # eased, or the line has a corner at each point
        half.append((widths[at] * (1 - t) + widths[at + 1] * t) / 2 + grow)
    sides = []
    for i, p in enumerate(curve):
        d = (curve[min(i + 1, len(curve) - 1)] - curve[max(i - 1, 0)]).normalized()
        sides.append(Vector((-d.y, d.x)))

    def cap(p, side, r):
        """Half a circle from `side` round to its opposite, going clockwise."""
        a = math.atan2(side.y, side.x)
        return [p + Vector((math.cos(a - math.pi * k / 12), math.sin(a - math.pi * k / 12))) * r for k in range(1, 12)]

    ring = [p + s * h for p, s, h in zip(curve, sides, half)]
    ring += cap(curve[-1], sides[-1], half[-1])
    ring += [p - s * h for p, s, h in zip(curve, sides, half)][::-1]
    ring += cap(curve[0], -sides[0], half[0])
    return polygon([(p.x, p.y) for p in ring], False)


def scribble(layer):
    """A marker struck to and fro over a box, twice, so nothing under it could be read. The wobble is a sum of sines,
    so a build is the same every time."""
    u, v, w, h = layer['box']
    passes, width = layer.get('passes', 9), layer.get('width', 0.085)
    half = width / 2
    bm = bmesh.new()
    for row, (phase, lean) in enumerate(((0.0, 1.0), (2.3, -1.0))):
        count = passes * 2 - row * 5
        pts = []
        for i in range(count + 1):
            x = u - w / 2 + half + (w - width) * i / count + 0.06 * math.sin(i * 2.7 + phase)
            top = i % 2 == (row % 2)
            reach = 0.72 + 0.28 * math.sin(i * 1.9 + phase * 2) * math.sin(i * 0.77 + 1.0)
            y = v + (h / 2 - half) * (1 if top else -1) * reach
            tip = x + lean * (0.07 if top else -0.07) * (1 + 0.5 * math.sin(i * 1.3))
            pts.append((min(max(tip, u - w / 2), u + w / 2), y))
        ribbon(pts, [width * (0.85 + 0.25 * math.sin(i * 1.1 + phase)) for i in range(len(pts))], bm)
    wave = [(u - w / 2 + half + (w - width) * i / 8, v + h * 0.12 * math.sin(i * 2.2)) for i in range(9)]
    ribbon(wave, [width * 1.4] * len(wave), bm)
    return bm


def drawn_as(font, char):
    """What the font draws for one character: its corners."""
    curve = bpy.data.curves.new('glyph', 'FONT')
    curve.font, curve.body = font, char
    ob = bpy.data.objects.new('glyph', curve)
    corners = [tuple(v.co) for v in ob.to_mesh().vertices]
    ob.to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(curve)
    return corners


def lettering(layer, grow=0.0):
    """The text as a flat mesh, fitted into its box."""
    name = layer['font']
    font = bpy.data.fonts.load(os.path.join(FONTS, name + '.woff2'), check_existing=True)
    missing = drawn_as(font, NO_GLYPH)
    lacks = [c for c in sorted(set(layer['text'])) if not c.isspace() and drawn_as(font, c) == missing]
    if lacks:
        raise ValueError(f'{layer["name"]}: {name} has no {" ".join(lacks)}')
    curve = bpy.data.curves.new('type', 'FONT')
    curve.font = font
    curve.body = layer['text']
    curve.size = 1.0
    curve.resolution_u = 16
    curve.align_x, curve.align_y = 'CENTER', 'CENTER'
    curve.space_character = layer.get('tracking', 1.0)
    curve.offset = layer.get('bold', 0.0)
    ob = bpy.data.objects.new('type', curve)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(curve)

    xs, ys = [p.co.x for p in me.vertices], [p.co.y for p in me.vertices]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    u, v, w, h = layer['box']
    sx, sy = w / (max(xs) - min(xs)), h / (max(ys) - min(ys))
    most = layer.get('stretch', 1.0)
    sx, sy = min(sx, sy * most), min(sy, sx * most)
    turn = Matrix.Rotation(math.radians(layer.get('tilt', 0.0)), 4, 'Z')
    me.transform(Matrix.Translation((u, v, 0)) @ turn @ Matrix.Diagonal((sx, sy, 1, 1))
                 @ Matrix.Translation((-cx, -cy, 0)))
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    if grow:                        # the wire: every open edge of the glyphs, widened
        for e in [e for e in bm.edges if e.is_boundary]:
            a, b = (p.co.copy() for p in e.verts)
            ribbon([(a.x, a.y), (b.x, b.y)], [2 * grow, 2 * grow], bm, sides=8)
    return bm


def footprint(layer, grow):
    kind = layer['type']
    if kind == 'text':
        return lettering(layer, grow)
    if kind == 'shape':
        return polygon(layer['points'], layer.get('smooth', True), grow)
    if kind == 'stroke':
        return stroke(layer, grow)
    return scribble(layer)


def lay(kit, face, name, bm, mat, lift):
    """Lay a flat mesh in (u, v) on the face, bent with it."""
    upward(bm)
    cut(bm)
    # Shaded smooth over the dome, else every cell of the grid shows as a facet in the glaze; creased at the outline.
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = not e.is_boundary
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = add_object(name, me, mat)
    solid = ob.modifiers.new('Ink', 'SOLIDIFY')
    solid.thickness, solid.offset = INK, 1.0
    bpy.context.view_layer.update()
    kit.place.on(ob, face, around=0, up=0.5, offset=lift, wrap=True)
    # The part stands where the ray hit, near the face's middle and not on it; the drawing is moved back by as much.
    m = ob.matrix_world
    at = m.translation
    me.transform(Matrix.Translation((-at.dot(m.col[0].to_3d()), -at.dot(m.col[1].to_3d()), 0.0)))
    bpy.context.view_layer.update()
    return ob


def build(params, kit):
    read(params, kit.materials.KINDS)
    edge = outline(params)
    made = {}

    def mat(kind, color, glow=0.0):
        if (kind, color, glow) not in made:
            m = kit.materials.material(kind, color, name=f'{kind} {color}')
            made[kind, color, glow] = glowing(m, glow) if glow else m
        return made[kind, color, glow]

    skin = kit.materials.material('enamel', params['color'], name='face')
    for stop in next(n for n in skin.node_tree.nodes if n.type == 'VALTORGB').color_ramp.elements:
        stop.color = (*(c * params.get('bright', 1) for c in stop.color[:3]), 1.0)
    if params.get('glow'):
        glowing(skin, params['glow'])
    plain = outline({**params, 'depth': 0.0}) if params['shape'] == 'seal' else None
    face = make_face(edge, params.get('dome', 0.12), skin, plain)
    parts = [face, make_rim(edge, kit.materials.material('metal-silver', SILVER, name='rim'))]
    bpy.context.view_layer.update()
    for layer in params.get('layers', []):
        drawn = footprint(layer, 0.0)
        if layer['type'] == 'text':
            clear_of_rim(layer['name'], drawn, edge)
        lift = LIFT + STEP * layer.get('level', 0)
        if layer.get('wire'):
            wire = footprint(layer, layer['wire'])
            if layer['type'] == 'text':
                clear_of_rim(layer['name'], wire, edge)
            parts.append(lay(kit, face, layer['name'] + '-wire', wire,
                             mat('metal-silver', SILVER), lift))
            lift += STEP
        parts.append(lay(kit, face, layer['name'], drawn,
                         mat(layer.get('ink', 'enamel'), layer['color'], layer.get('glow', 0.0)), lift))

    pivot = bpy.data.objects.new('pivot', None)
    bpy.context.scene.collection.objects.link(pivot)
    return [*parts, pivot]
