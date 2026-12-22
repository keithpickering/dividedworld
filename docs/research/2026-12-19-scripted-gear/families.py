"""Prototype gear families: Blender Python that builds a model.blend from parameters, for the rig to render.

    python -I families.py <family> <key> [json-params]

Each family builds its item with the front toward +X and an empty named `pivot` on the vertical axis at band height,
from lathed profiles (a Screw modifier on an edge loop), Solidify and Subsurf, so the saved file stays editable by hand.
Materials are procedural (Noise, Wave, Gradient, Bump) with base color from a Color Ramp, so a rig.json variant can turn
its hue.
"""
import json
import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))


# ---------------------------------------------------------------- scene and mesh helpers

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def lathe(name, profile, steps=96, thickness=0.0, subsurf=2, offset=0.0):
    """A surface of revolution about Z from (r, z) points, as an edge loop with a Screw modifier: editable by hand."""
    me = bpy.data.meshes.new(name)
    verts = [(r, 0.0, z) for r, z in profile]
    edges = [(i, i + 1) for i in range(len(verts) - 1)]
    me.from_pydata(verts, edges, [])
    ob = link(bpy.data.objects.new(name, me))
    sc = ob.modifiers.new('Screw', 'SCREW')
    sc.axis = 'Z'
    sc.steps = sc.render_steps = steps
    sc.angle = 2 * math.pi
    sc.use_merge_vertices = True
    sc.use_smooth_shade = True
    sc.use_normal_calculate = True
    if thickness:
        so = ob.modifiers.new('Solidify', 'SOLIDIFY')
        so.thickness = thickness
        so.offset = offset
        so.use_even_offset = True
    if subsurf:
        ss = ob.modifiers.new('Subdivision', 'SUBSURF')
        ss.levels = ss.render_levels = subsurf
    return ob


def tube(name, points, radius, bevel_res=6):
    """A wire through 3D points, as a bevelled curve (the rig reads curves)."""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = bevel_res
    cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(points) - 1)
    for bp, p in zip(sp.bezier_points, points):
        bp.co = p
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
    ob = link(bpy.data.objects.new(name, cu))
    # The rig sizes its camera from meshes only, so a wire is turned into a mesh (see NOTES.md).
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.shade_smooth()
    return bpy.context.active_object


def pivot(z, x=0.0):
    e = link(bpy.data.objects.new('pivot', None))
    e.empty_display_type = 'PLAIN_AXES'
    e.location = (x, 0.0, z)
    return e


def save(key):
    folder = os.path.join(HERE, 'gear', key)
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, 'model.blend')
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)
    print('SAVED', path)


# ---------------------------------------------------------------- material helpers

class Mat:
    """A Principled material built node by node; `color` is a Color Ramp the rig's recolor turns."""

    def __init__(self, name, roughness=0.7, metallic=0.0, sheen=0.0, specular=0.5):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.nt = self.m.node_tree
        self.nt.nodes.clear()
        self.out = self.N('ShaderNodeOutputMaterial')
        self.bsdf = self.N('ShaderNodeBsdfPrincipled')
        self.L(self.bsdf.outputs[0], self.out.inputs['Surface'])
        b = self.bsdf.inputs
        b['Roughness'].default_value = roughness
        b['Metallic'].default_value = metallic
        b['Sheen Weight'].default_value = sheen
        b['Specular IOR Level'].default_value = specular
        self.coord = self.N('ShaderNodeTexCoord').outputs['Object']
        self.height = None

    def N(self, t):
        return self.nt.nodes.new(t)

    def L(self, a, b):
        self.nt.links.new(a, b)

    def math(self, op, a, b=None):
        n = self.N('ShaderNodeMath')
        n.operation = op
        for i, x in enumerate((a, b)):
            if x is None:
                continue
            if isinstance(x, (int, float)):
                n.inputs[i].default_value = x
            else:
                self.L(x, n.inputs[i])
        return n.outputs[0]

    def sep(self):
        n = self.N('ShaderNodeSeparateXYZ')
        self.L(self.coord, n.inputs[0])
        return n.outputs

    def noise(self, scale, detail=4.0, rough=0.5, distortion=0.0, vec=None, stretch=None):
        n = self.N('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        n.inputs['Distortion'].default_value = distortion
        src = vec or self.coord
        if stretch:
            mp = self.N('ShaderNodeMapping')
            mp.inputs['Scale'].default_value = stretch
            self.L(src, mp.inputs['Vector'])
            src = mp.outputs[0]
        self.L(src, n.inputs['Vector'])
        return n.outputs['Fac']

    def angle(self):
        """Angle round the vertical axis, 0..1 (a radial gradient in object space)."""
        g = self.N('ShaderNodeTexGradient')
        g.gradient_type = 'RADIAL'
        self.L(self.coord, g.inputs['Vector'])
        return g.outputs['Fac']

    def radius(self):
        s = self.sep()
        return self.math('SQRT', self.math('ADD', self.math('MULTIPLY', s['X'], s['X']), self.math('MULTIPLY', s['Y'], s['Y'])))

    def ribs(self, t, count, sharp=1.0):
        """A 0..1 rib profile: count ribs across t in 0..1."""
        s = self.math('SINE', self.math('MULTIPLY', t, 2 * math.pi * count))
        s = self.math('MULTIPLY_ADD', s, 0.5, 0.5) if False else self.math('ADD', self.math('MULTIPLY', s, 0.5), 0.5)
        return self.math('POWER', s, sharp) if sharp != 1.0 else s

    def color(self, fac, stops):
        r = self.N('ShaderNodeValToRGB')
        els = r.color_ramp.elements
        while len(els) < len(stops):
            els.new(0.5)
        for e, (pos, rgb) in zip(els, stops):
            e.position = pos
            e.color = (*rgb, 1.0)
        self.L(fac, r.inputs['Fac'])
        self.L(r.outputs['Color'], self.bsdf.inputs['Base Color'])
        return r

    def bump(self, height, strength, distance=0.02):
        b = self.N('ShaderNodeBump')
        b.inputs['Strength'].default_value = strength
        b.inputs['Distance'].default_value = distance
        self.L(height, b.inputs['Height'])
        if self.height is not None:
            self.L(self.height, b.inputs['Normal'])
        self.L(b.outputs['Normal'], self.bsdf.inputs['Normal'])
        self.height = b.outputs['Normal']
        return b

    def assign(self, *objs):
        for o in objs:
            o.data.materials.append(self.m)
        return self.m


def hex_rgb(h):
    h = h.lstrip('#')
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb)


def shade(rgb, k):
    return tuple(min(1.0, c * k) for c in rgb)


# ---------------------------------------------------------------- families

def beanie(p):
    """A knit beanie: a crown, a folded cuff, a pom-pom, and a woven label on the cuff's front."""
    R = p.get('radius', 1.0)
    H = p.get('height', 1.15)          # crown height above the cuff's top
    cuff = p.get('cuff', 0.42)         # cuff depth
    slouch = p.get('slouch', 0.0)      # 0 snug, up to ~0.3: the crown bulges past the cuff
    pom = p.get('pom', 0.3)            # pom-pom radius; 0 for none
    ribs = p.get('ribs', 56)
    col = hex_rgb(p.get('color', '#c0242b'))
    cuff_col = hex_rgb(p.get('cuff_color', p.get('color', '#c0242b')))
    pom_col = hex_rgb(p.get('pom_color', '#f2efe6'))

    crown = [(0.0, H), (0.32 * R, H - 0.03), (0.62 * R, H - 0.16), (0.86 * R + slouch * 0.5, H * 0.66),
             (0.98 * R + slouch, H * 0.36), (1.0 * R + slouch * 0.6, 0.12), (0.99 * R, 0.0)]
    body = lathe('crown', crown, thickness=0.05, offset=-1)
    band = lathe('cuff', [(0.99 * R, 0.02), (1.06 * R, 0.0), (1.075 * R, -cuff * 0.5), (1.06 * R, -cuff), (0.99 * R, -cuff - 0.02)],
                 thickness=0.05, offset=-1)

    m = Mat('knit', roughness=0.86, sheen=0.5)
    m.bsdf.inputs['Sheen Roughness'].default_value = 0.5
    # Knit columns run up the crown: ribs round the axis, broken by a stitch row up the height.
    a = m.angle()
    s = m.sep()
    # A knit column is a stack of V's: within each column, rows are tilted up toward the column's middle.
    t = m.math('MULTIPLY', a, ribs)                       # column coordinate
    across = m.math('ABSOLUTE', m.math('SUBTRACT', m.math('FRACT', t), 0.5))   # 0 mid-column, 0.5 at the purl line
    col_ribs = m.math('POWER', m.math('SUBTRACT', 1.0, m.math('MULTIPLY', across, 2.0)), 0.5)
    vrow = m.math('ADD', m.math('MULTIPLY', s['Z'], 30.0), m.math('MULTIPLY', across, 1.4))
    rows = m.math('ADD', m.math('MULTIPLY', m.math('SINE', m.math('MULTIPLY', vrow, 2 * math.pi)), 0.5), 0.5)
    stitch = m.math('MULTIPLY', col_ribs, m.math('ADD', m.math('MULTIPLY', rows, 0.3), 0.7))
    fuzz = m.noise(60.0, detail=6.0, rough=0.7)
    m.bump(stitch, 0.55, 0.03)
    m.bump(fuzz, 0.12, 0.01)
    heather = m.noise(18.0, detail=3.0)
    m.color(m.math('ADD', m.math('MULTIPLY', heather, 0.5), m.math('MULTIPLY', stitch, 0.5)),
            [(0.25, shade(col, 0.55)), (0.6, col), (0.95, shade(col, 1.25))])
    m.assign(body)

    mc = Mat('cuff knit', roughness=0.86, sheen=0.5)
    a2 = mc.angle()
    cr = mc.ribs(a2, ribs * 1.5, sharp=1.6)  # the cuff's ribbing is the 2x2 rib: deeper, closer
    mc.bump(cr, 0.9, 0.04)
    mc.bump(mc.noise(60.0, detail=6.0, rough=0.7), 0.12, 0.01)
    mc.color(mc.math('ADD', mc.math('MULTIPLY', mc.noise(18.0), 0.4), mc.math('MULTIPLY', cr, 0.6)),
             [(0.2, shade(cuff_col, 0.5)), (0.6, cuff_col), (0.95, shade(cuff_col, 1.2))])
    mc.assign(band)

    objs = [body, band]
    if pom:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5, radius=pom, location=(0, 0, H + pom * 0.75))
        pp = bpy.context.active_object
        pp.name = 'pom'
        tex = bpy.data.textures.new('pom fuzz', 'CLOUDS')
        tex.noise_scale = 0.05
        tex.noise_depth = 2
        d = pp.modifiers.new('Fuzz', 'DISPLACE')
        d.texture = tex
        d.strength = pom * 0.18
        d.mid_level = 0.5
        bpy.ops.object.shade_smooth()
        mp = Mat('pom', roughness=0.95, sheen=1.0)
        f = mp.noise(40.0, detail=8.0, rough=0.75, distortion=0.6)
        mp.bump(f, 0.8, 0.03)
        mp.color(f, [(0.3, shade(pom_col, 0.6)), (0.7, pom_col)])
        mp.assign(pp)
        objs.append(pp)

    if p.get('label', True):
        # A small woven label on the cuff's front, so the beanie has a front.
        bpy.ops.mesh.primitive_cube_add(size=1, location=(1.08 * R, 0, -cuff * 0.5))
        lb = bpy.context.active_object
        lb.name = 'label'
        lb.scale = (0.012, 0.2, 0.11)
        bev = lb.modifiers.new('Bevel', 'BEVEL')
        bev.width = 0.004
        bev.segments = 2
        ml = Mat('label', roughness=0.6)
        weave = ml.math('MULTIPLY', ml.ribs(ml.sep()['Y'], 40.0), ml.ribs(ml.sep()['Z'], 40.0))
        ml.bump(weave, 0.2, 0.005)
        ml.color(weave, [(0.0, hex_rgb('#d8d2c0')), (1.0, hex_rgb('#f5f1e6'))])
        ml.assign(lb)
    pivot(-cuff * 0.5)


def bucket(p):
    """A bucket hat: a flat-topped crown, a sloping brim with concentric stitch rows, a band, and two eyelets each side."""
    R = p.get('radius', 0.92)
    H = p.get('height', 0.95)
    brim = p.get('brim', 0.55)         # brim width past the crown
    droop = p.get('droop', 0.32)       # how far the brim's edge falls
    col = hex_rgb(p.get('color', '#c9b27c'))
    band_col = hex_rgb(p.get('band_color', '#5a4632'))

    prof = [(0.0, H), (0.55 * R, H), (0.8 * R, H - 0.02), (0.88 * R, H - 0.1), (0.95 * R, H * 0.55), (R, 0.08), (R + 0.03, 0.0),
            (R + brim * 0.45, -droop * 0.35), (R + brim, -droop)]
    hat = lathe('hat', prof, thickness=0.045, offset=-1, subsurf=2)
    hat.modifiers['Subdivision'].levels = 2

    m = Mat('canvas', roughness=0.82, sheen=0.25)
    s = m.sep()
    # Canvas weave: fine warp and weft in object space.
    warp = m.ribs(m.math('ADD', s['X'], s['Y']), 70.0)
    weft = m.ribs(m.math('SUBTRACT', s['X'], s['Y']), 70.0)
    weave = m.math('MULTIPLY', m.math('ADD', warp, weft), 0.5)
    # Stitch rows: concentric rings on the brim, rings up the crown; each a dashed line.
    r = m.radius()
    dash = m.ribs(m.angle(), 260.0, sharp=3.0)
    on_brim = m.math('GREATER_THAN', r, R + 0.06)
    ring_brim = m.math('POWER', m.ribs(m.math('SUBTRACT', r, R), 1 / 0.09), 40.0)
    ring_crown = m.math('POWER', m.ribs(s['Z'], 1 / 0.16), 40.0)
    rings = m.math('ADD', m.math('MULTIPLY', on_brim, ring_brim), m.math('MULTIPLY', m.math('SUBTRACT', 1.0, on_brim), ring_crown))
    stitches = m.math('MULTIPLY', rings, dash)
    m.bump(weave, 0.25, 0.008)
    m.bump(m.math('SUBTRACT', 0.0, rings), 0.4, 0.02)   # the seam sinks
    m.bump(stitches, 0.3, 0.01)                         # the thread stands up
    tone = m.math('ADD', m.math('MULTIPLY', m.noise(6.0, detail=3.0), 0.5), m.math('MULTIPLY', weave, 0.3))
    tone = m.math('SUBTRACT', tone, m.math('MULTIPLY', rings, 0.25))
    m.color(tone, [(0.1, shade(col, 0.6)), (0.45, col), (0.8, shade(col, 1.15))])
    m.assign(hat)

    band = lathe('band', [(R * 1.005 + 0.012, 0.06), (R * 0.99 + 0.025, 0.2), (R * 0.985 + 0.02, 0.24)], thickness=0.03, offset=1, subsurf=1)
    mb = Mat('band', roughness=0.55)
    rib = mb.ribs(mb.sep()['Z'], 60.0)
    mb.bump(rib, 0.3, 0.006)
    mb.color(mb.math('ADD', mb.math('MULTIPLY', rib, 0.3), 0.4), [(0.0, shade(band_col, 0.7)), (1.0, band_col)])
    mb.assign(band)

    me = Mat('eyelet', roughness=0.28, metallic=1.0)
    me.color(me.noise(30.0), [(0.0, hex_rgb('#8d8f93')), (1.0, hex_rgb('#c9ccd1'))])
    eyelets = []
    for side in (1, -1):
        for dz in (0.0, 0.18):
            z = H * 0.55 + dz
            # place on the crown's flank, which leans in slightly
            rr = 0.95 * R + (R - 0.95 * R) * 0  # close enough for a prototype
            bpy.ops.mesh.primitive_torus_add(major_radius=0.045, minor_radius=0.014, location=(0, side * (0.955 * R), z),
                                             rotation=(math.pi / 2, 0, 0))
            e = bpy.context.active_object
            e.name = f'eyelet {len(eyelets)}'
            bpy.ops.object.shade_smooth()
            me.assign(e)
            eyelets.append(e)
    pivot(0.12)


def round_glasses(p):
    """Round wire glasses: two rims, a keyhole bridge, temples that hook down, tinted lenses."""
    r = p.get('lens', 0.42)            # lens radius
    gap = p.get('bridge', 0.2)         # gap between the rims
    wire = p.get('wire', 0.022)
    depth = p.get('temple', 1.9)       # temple length back
    metal = hex_rgb(p.get('metal', '#e8bf55'))
    tint = hex_rgb(p.get('tint', '#3d5a6c'))
    tint_a = p.get('tint_alpha', 0.28)
    cy = r + gap / 2

    mm = Mat('metal', roughness=0.32, metallic=1.0)
    # Brushed: noise stretched along the wire's length reads as fine lines on the rims.
    brush = mm.noise(120.0, detail=2.0, stretch=(1.0, 1.0, 20.0))
    mm.bump(brush, 0.15, 0.004)
    mm.color(mm.math('ADD', mm.math('MULTIPLY', brush, 0.5), 0.25), [(0.0, shade(metal, 0.85)), (0.6, metal), (1.0, shade(metal, 1.15))])

    parts = []
    for side in (1, -1):
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=wire, major_segments=96, minor_segments=12,
                                         location=(0, side * cy, 0), rotation=(0, math.pi / 2, 0))
        rim = bpy.context.active_object
        rim.name = f'rim {"left" if side > 0 else "right"}'
        bpy.ops.object.shade_smooth()
        mm.assign(rim)
        parts.append(rim)
        # temple: from the rim's outer edge, back along -X, hooking down behind the ear
        y = side * (cy + r * 0.98)
        t = tube(f'temple {side}', [(0.0, y, r * 0.15), (-0.12, y * 1.04, r * 0.18), (-depth * 0.75, y * 1.06, r * 0.1),
                                    (-depth, y * 1.06, -r * 0.45)], wire * 0.85)
        t.data.materials.append(mm.m)
        parts.append(t)
        # hinge block
        bpy.ops.mesh.primitive_cube_add(size=1, location=(-0.02, side * (cy + r * 0.98), r * 0.15))
        h = bpy.context.active_object
        h.name = f'hinge {side}'
        h.scale = (0.09, 0.04, 0.05)
        bev = h.modifiers.new('Bevel', 'BEVEL')
        bev.width = 0.012
        bev.segments = 3
        bpy.ops.object.shade_smooth()
        mm.assign(h)
        # lens
        # A lens is a shallow dome, so it catches small highlights rather than mirroring a whole softbox.
        bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=r - wire * 0.4, location=(0.0, side * cy, 0))
        ln = bpy.context.active_object
        ln.scale = (0.1, 1.0, 1.0)
        ln.name = f'lens {side}'
        bpy.ops.object.shade_smooth()
        parts.append(ln)
    # keyhole bridge: an arch over the nose
    br = tube('bridge', [(0.0, gap / 2 + 0.02, r * 0.25), (0.02, gap / 4, r * 0.42), (0.03, 0.0, r * 0.46),
                         (0.02, -gap / 4, r * 0.42), (0.0, -gap / 2 - 0.02, r * 0.25)], wire * 0.9)
    br.data.materials.append(mm.m)

    ml = Mat('lens', roughness=0.1, specular=1.0)
    ml.m.surface_render_method = 'BLENDED'
    ml.m.use_backface_culling = False
    ml.bsdf.inputs['Alpha'].default_value = tint_a
    s = ml.sep()
    ml.color(ml.math('ADD', ml.math('MULTIPLY', s['Z'], 0.5), 0.5), [(0.2, tint), (0.9, shade(tint, 1.6))])
    for o in parts:
        if o.name.startswith('lens'):
            ml.assign(o)
    pivot(0.0)


FAMILIES = {'beanie': beanie, 'bucket': bucket, 'round-glasses': round_glasses}

if __name__ == '__main__':
    fam, key = sys.argv[1], sys.argv[2]
    params = json.loads(sys.argv[3]) if len(sys.argv) > 3 else {}
    reset()
    FAMILIES[fam](params)
    save(key)
