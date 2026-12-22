"""The gear rig: renders one item's views from its model.

    blender -b -P rig.py -- <key> [--views a,b,c --default b] [--preview <dir>]        (run from ui/gear/, or anywhere)
    python -I rig.py -- <key> [...]        (the same arguments, with the venv's python that has bpy)

It reads `<key>/model.blend` (or, for a color variant, the `model.blend` of the base item named in `<key>/rig.json`),
builds the scene from nothing so every item is lit alike, turns the item about its vertical axis for each view,
and writes `<key>/<view>.webp` and `<key>/views.json` (or both into the `--preview` folder). The design is docs/plans/2026-11-23-rendered-gear-design.md
(sections 4 and 5); the instance's README is README.md beside this file; the engine's contract is specs/gear-art.md.

The views come from `--views` and `--default` if given, else the item's `spec.json` (a scripted item's `views` and
`default`), else the item's own `views.json`, else (a variant with neither) the base item's `views.json`. An item with
none of these must be given them.

`--preview <dir>` is for looking at a model while working on it. It renders at 768 pixels in place of 2048, much
faster, and writes the views and `views.json` into `<dir>`, which it creates, and nothing into the item's folder. A
preview is never scaled up, so its longest side is what the render holds, at most 768. It refuses a `<dir>` that is the
item's folder or anywhere in ui/gear/. A preview's `views.json` does not feed a later run.

An object named `wearer` in a model is what the item is worn on: a copy of the mannequin's head, or head and neck. The
rig draws it as a holdout: it gives every one of its material slots a Holdout shader, so wherever it is the nearest
surface the picture is transparent. The far temple behind a lens and the inside of a hat's back are cut out, and a
tinted lens in front of it tints what will be behind the picture. It is never counted in the item's size, and it takes
no recolor and no studio. A model without one (a pin) is drawn whole.

An item's `rig.json` is optional, and holds any of three things. `"pitch": <degrees>` is how far below the
horizon the camera looks, from 0 to 60; without it the camera looks 6 degrees down, as in hat.blend. A pitch other than
6 swings the camera, and nothing else, up round the horizontal axis through the pivot, so the item is seen from higher
while the light stays where it is and the item is lit as every other item is. A variant takes its base item's pitch
unless its own `rig.json` gives one.

`"reflections": <strength>`, from 0 to 4, gives a glossy item a studio to reflect. The rig's world is flat gray and
its one light is small, so a gloss finish has almost nothing to mirror and renders dull. Eevee bakes one world probe
for diffuse light and reflections alike (a world shown only to glossy rays lights the whole item), so the studio is not
put in the world: the rig adds it to the item's materials, as light added on top of each material's own shader. Its
amount is the studio's brightness in the reflected direction, times the surface's Fresnel reflectance (IOR 1.5), times
the strength. The studio is three soft-edged softboxes (`STUDIO` below), fixed to the camera as the light is, so every
view sees the same studio. Diffuse lighting is untouched, so the item is lit as every other item is. Only its
reflections change. Without the field, an item has no studio. A variant takes its base item's unless its own
`rig.json` gives one.

A variant's `rig.json` is `{ "model": "<base key>", "hue": <degrees>, "recolor": ["<object>", ...] }`: the rig loads the
base's model, then turns the hue of every color stop of every Color Ramp node in the materials of the named objects by
`hue` degrees (HSV hue). Two optional fields lift the same stops toward 1, each a factor from 0 (no change) to 1 (full):
`"value": f` makes a stop's HSV value v become 1 - (1 - v) * (1 - f), and `"saturation": f` does the same to its
saturation. The lift keeps the order of the stops (a darker stop stays darker than a lighter one), so the shading is
kept while the color brightens; a yellow, which a plain turn of a red ramp leaves mustard, uses it. A material the
objects share, such as a cap's button and body, turns together; a material only other objects use is left as it is.

A variant may also have `"paint": { "<object>": "#rrggbb" }`, for a part whose color the one turn cannot give, such as a
darker one. The object's Color Ramps take that color at their middle, and every stop keeps its brightness beside the
middle's, so the shading is kept. Objects that share a material are named together, with one color.

The numbers below were measured from the research cap, docs/research/2026-11-23-gear-renders/hat.blend (the owner's
revised Baseball Cap): its camera (Camera: 50 mm lens, 36 mm sensor, at (4.08, -2.88, 0.02), pitched 6 degrees below the
horizon) and its one point light (Light: 725.63 W, exposure 1.3793, radius 0.1, at (3.2228, -1.7645, 5.9039)), both
taken relative to the cap's pivot (0.0893, 0, -0.7725) in that file's units. The camera stands 35.82 degrees round the
cap from its brim; swinging camera and light together about the vertical axis through the pivot until the camera is on
+X leaves the camera at (4.9214, 0, 0.7925) and the light at (3.5735, 0.4029, 6.6764): the cap is lit exactly as in
`hat.blend`, and the brim faces the camera. The cap's size, `SIZE0`, is its farthest vertex from the vertical axis
through the pivot (1.4175) or its height (0.9799), whichever is larger. An item's size is measured the same way from the
model as appended (after any recolor and paint), over the evaluated geometry of its meshes, curves and text that render, as they
render (`as_rendered`: render levels, not the viewport's), without `wearer`; distances scale with item size over `SIZE0` and the light's energy with its
square, so every item is lit alike in proportion. The world is flat gray 0.154232 (hat.blend's), strength 1; the view
transform is AgX, as in hat.blend; Eevee's other settings are Blender's defaults, which hat.blend also has.

Each view is rendered square at 2048 pixels, cropped to the alpha's bounds plus two pixels, and all of an item's views
are scaled by one factor so that the longest side of the largest view is 1024. `views.json` records each view's width,
height and pivot (the pivot's pixel from the picture's top left corner, rounded to whole pixels).
"""
import colorsys
import contextlib
import json
import math
import os
import re
import sys
import tempfile

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))

# --- measured from hat.blend (see the header) --------------------------------------------------------------------
SIZE0 = 1.4175                   # the research cap's size: max(radius from the axis, height), in its units
CAMERA = (4.9214, 0.0, 0.7925)   # relative to the pivot, on +X, looking along -X
PITCH = 6.0                      # degrees below the horizon; an item's rig.json may give its own (see the header)
LENS, SENSOR = 50.0, 36.0
LIGHT = (3.5735, 0.4029, 6.6764)  # relative to the pivot, with the camera on +X
LIGHT_ENERGY, LIGHT_EXPOSURE, LIGHT_RADIUS = 725.63, 1.3793106, 0.1
WORLD_GRAY = 0.15423208
# --- the rig's own ------------------------------------------------------------------------------------------------
RENDER_PX = 2048
PREVIEW_PX = 768
LONGEST = 1024
PAD = 2
QUALITY = 90
READ_TYPES = ('MESH', 'EMPTY', 'CURVE', 'FONT')   # what the rig reads of a model; build.py refuses to save any other
ANGLE = 35.5
# The studio an item with "reflections" mirrors: softboxes as (direction toward the box, half-width, half-height, radiance),
# the direction relative to a camera on +X (+Y is the picture's right, +Z up), the half-sizes in the plane one unit
# along the direction. A key high above and a strip behind each side, as in a product shot. They stand far enough round
# that a face turned as much as a three-quarter view turns it mirrors none of them, so they show on an item's curves
# and edges, never as a band across a flat face and whatever is printed on it.
STUDIO = (
    ((0.18, -0.10, 0.98), 0.70, 0.40, 24.0),
    ((-0.36, 0.92, 0.15), 0.08, 0.60, 14.0),
    ((-0.40, -0.91, -0.05), 0.06, 0.45, 8.0),
)
STUDIO_SOFT = 0.35   # how much of each box's half-size is its soft edge
# The five views in the order the dress-up page lists them, with the turn each takes about the vertical axis.
YAWS = {'side-left': -90.0, 'three-quarter-left': -ANGLE, 'front': 0.0, 'three-quarter-right': ANGLE, 'side-right': 90.0}


def args():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if not a or a[0].startswith('--'):
        sys.exit('usage: blender -b -P rig.py -- <key> [--views a,b,c --default b] [--preview <dir>]')
    out = {'key': a[0], 'views': None, 'default': None, 'preview': None}
    i = 1
    while i < len(a):
        if a[i] in ('--views', '--default', '--preview') and i + 1 < len(a):
            out[a[i][2:]] = a[i + 1]
            i += 2
        else:
            sys.exit('unknown argument ' + a[i])
    if out['views']:
        out['views'] = out['views'].split(',')
    return out


def read_json(path):
    with open(path) as f:
        return json.load(f)


def pitch_of(key, rig, base):
    """The camera's pitch for this item: its own rig.json's, else its base item's, else hat.blend's."""
    for where, data in ((key, rig), (rig.get('model') if rig else None, base)):
        if data and 'pitch' in data:
            p = data['pitch']
            if isinstance(p, bool) or not isinstance(p, (int, float)) or not 0 <= p <= 60:
                sys.exit(f'{where}/rig.json: pitch must be a number of degrees from 0 to 60, not {p!r}')
            return float(p)
    return PITCH


def reflections_of(key, rig, base):
    """The studio's strength for this item: its own rig.json's, else its base item's, else none (0)."""
    for where, data in ((key, rig), (rig.get('model') if rig else None, base)):
        if data and 'reflections' in data:
            r = data['reflections']
            if isinstance(r, bool) or not isinstance(r, (int, float)) or not 0 <= r <= 4:
                sys.exit(f'{where}/rig.json: reflections must be a strength from 0 to 4, not {r!r}')
            return float(r)
    return 0.0


def studio_reflections(objects, strength):
    """Add the studio's reflection to every material of the item, as light on top of the material's own shader."""
    mats = {slot.material.name: slot.material for o in objects for slot in o.material_slots
            if slot.material and slot.material.node_tree}
    if not mats:
        sys.exit('reflections: the item has no material with nodes to add a studio to')
    for mat in mats.values():
        nt = mat.node_tree
        out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output), None)
        if out is None or not out.inputs['Surface'].links:
            sys.exit(f'reflections: material {mat.name} has no shader on its output')
        N = nt.nodes.new
        def vmath(op, a, b=None):
            n = N('ShaderNodeVectorMath'); n.operation = op
            nt.links.new(a, n.inputs[0])
            if b is not None:
                if isinstance(b, tuple): n.inputs[1].default_value = b
                else: nt.links.new(b, n.inputs[1])
            return n.outputs['Value'] if op in ('DOT_PRODUCT', 'LENGTH') else n.outputs['Vector']
        def math(op, a, b=None, clamp=False):
            n = N('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
            for i, x in enumerate((a, b)):
                if x is None: continue
                if isinstance(x, (int, float)): n.inputs[i].default_value = x
                else: nt.links.new(x, n.inputs[i])
            return n.outputs[0]
        def edge(x, half):
            """1 inside |x| < half, falling smoothly to 0 across the box's soft edge."""
            n = N('ShaderNodeMapRange'); n.interpolation_type = 'SMOOTHSTEP'; n.clamp = True
            nt.links.new(math('ABSOLUTE', x), n.inputs['Value'])
            n.inputs['From Min'].default_value, n.inputs['From Max'].default_value = half * (1 - STUDIO_SOFT), half
            n.inputs['To Min'].default_value, n.inputs['To Max'].default_value = 1.0, 0.0
            return n.outputs['Result']
        geo = N('ShaderNodeNewGeometry')
        toward = N('ShaderNodeVectorMath'); toward.operation = 'SCALE'; toward.inputs['Scale'].default_value = -1.0
        nt.links.new(geo.outputs['Incoming'], toward.inputs[0])   # Incoming points to the camera; the ray runs from it
        r = vmath('REFLECT', toward.outputs['Vector'], geo.outputs['Normal'])  # the direction the surface mirrors
        total = None
        for d, hw, hh, radiance in STUDIO:
            d = Vector(d).normalized()
            e1 = d.cross(Vector((0, 0, 1))).normalized()
            e2 = e1.cross(d)
            along = vmath('DOT_PRODUCT', r, tuple(d))
            ahead = math('GREATER_THAN', along, 0.05)
            u = math('DIVIDE', vmath('DOT_PRODUCT', r, tuple(e1)), math('MAXIMUM', along, 0.05))
            v = math('DIVIDE', vmath('DOT_PRODUCT', r, tuple(e2)), math('MAXIMUM', along, 0.05))
            box = math('MULTIPLY', math('MULTIPLY', edge(u, hw), edge(v, hh)), math('MULTIPLY', ahead, radiance))
            total = box if total is None else math('ADD', total, box)
        fres = N('ShaderNodeFresnel'); fres.inputs['IOR'].default_value = 1.5
        amount = math('MULTIPLY', math('MULTIPLY', total, fres.outputs['Fac']), strength)
        em = N('ShaderNodeEmission')
        nt.links.new(amount, em.inputs['Strength'])
        add = N('ShaderNodeAddShader')
        src = out.inputs['Surface'].links[0].from_socket
        nt.links.new(src, add.inputs[0])
        nt.links.new(em.outputs['Emission'], add.inputs[1])
        nt.links.new(add.outputs['Shader'], out.inputs['Surface'])


def views_wanted(a, rig):
    """(views, default): the arguments, else the item's spec.json, else its views.json, else the base item's."""
    key = a['key']
    views, default = a['views'], a['default']
    paths = [os.path.join(HERE, key, 'spec.json'), os.path.join(HERE, key, 'views.json')]
    if rig:
        paths.append(os.path.join(HERE, rig['model'], 'views.json'))
    for path in paths:
        if views is None and os.path.exists(path):
            data = read_json(path)
            if 'views' in data:   # a list in spec.json, an object keyed by view in views.json
                views, default = list(data['views']), default or data.get('default')
    if views is None:
        sys.exit(f'{key}: no views; give --views a,b,c --default b, or a spec.json or views.json')
    for v in views:
        if v not in YAWS:
            sys.exit(f'{v} is not one of the five views: {", ".join(YAWS)}')
    default = default or views[0]
    if default not in views:
        sys.exit(f'default {default} is not one of the views {views}')
    return [v for v in YAWS if v in views], default


def build_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    ids = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    sc.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in ids else 'BLENDER_EEVEE'
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'None'
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = RENDER_PX
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '16'
    world = bpy.data.worlds.new('World')
    if bpy.app.version < (5, 0, 0):   # a 5.x world uses its nodes already, and Blender 6 removes the setting
        world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (WORLD_GRAY, WORLD_GRAY, WORLD_GRAY, 1.0)
    bg.inputs['Strength'].default_value = 1.0
    sc.world = world
    cam_data = bpy.data.cameras.new('Camera')
    cam_data.lens, cam_data.sensor_width, cam_data.clip_end = LENS, SENSOR, 1000.0
    cam = bpy.data.objects.new('Camera', cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam
    light_data = bpy.data.lights.new('Light', 'POINT')
    light = bpy.data.objects.new('Light', light_data)
    sc.collection.objects.link(light)
    return sc, cam, cam_data, light, light_data


def append_model(sc, path):
    """Append every object of the model; put its `pivot` at the origin. Returns the objects to turn (those with no
    parent, the pivot among them, but for one a Child Of constraint holds to another object) and the model's objects but
    for the pivot."""
    with bpy.data.libraries.load(path, link=False) as (src, dst):
        dst.objects = list(src.objects)
    objs = [o for o in dst.objects if o is not None]
    pivot = next((o for o in objs if o.name == 'pivot'), None)
    if pivot is None:
        sys.exit(f'{path} has no empty named pivot')
    where = pivot.location.copy()  # the pivot has no parent, so this is where it is
    # Only the mesh and its helpers are the model: a camera or light left in model.blend is not appended, so the rig's own light is the only light.
    objs = [o for o in objs if o is pivot or o.type in READ_TYPES]
    roots = []
    for o in objs:
        sc.collection.objects.link(o)
        # The pivot stays, as an empty that renders nothing: what is parented to it then moves and turns with it, its
        # place under the pivot kept, and so does a modifier or constraint that names it.
        # A Child Of constraint carries its object as a parent does, so to move or turn that object too would do it twice.
        held = any(c.type == 'CHILD_OF' and c.target in objs and not c.mute and c.influence > 0 for c in o.constraints)
        if o.parent is None and not held:
            o.location = o.location - where
            roots.append(o)
    bpy.context.view_layer.update()
    return roots, [o for o in objs if o is not pivot]


def hold_out(o):
    """Give every material slot of `o` a Holdout shader, so `o` renders as a hole in the picture."""
    mat = bpy.data.materials.new('holdout')
    if bpy.app.version < (5, 0, 0):
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(nt.nodes.new('ShaderNodeHoldout').outputs['Holdout'], out.inputs['Surface'])
    o.data = o.data.copy()   # another object may share the data, and must keep its materials
    if not o.material_slots:
        o.data.materials.append(mat)
    for i, slot in enumerate(o.material_slots):
        slot.link = 'DATA'   # a slot linked to the object would override the data's
        o.data.materials[i] = mat


def recolor(objects, rig):
    """Turn the hue of every color stop of every Color Ramp in the materials of the named objects."""
    names = set(rig.get('recolor', []))
    hue = float(rig['hue']) / 360.0
    lift_v, lift_s = float(rig.get('value', 0.0)), float(rig.get('saturation', 0.0))
    if not (0.0 <= lift_v <= 1.0 and 0.0 <= lift_s <= 1.0):
        sys.exit('recolor: "value" and "saturation" are factors from 0 to 1')
    mats = {}
    for o in objects:
        if o.name in names:
            for slot in o.material_slots:
                if slot.material and slot.material.node_tree:
                    mats[slot.material.name] = slot.material
    missing = names - {o.name for o in objects}
    if missing or not mats:
        sys.exit(f'recolor: no object {sorted(missing)} or no material with nodes among {sorted(names)}')
    turned = 0
    for mat in mats.values():
        for node in mat.node_tree.nodes:
            if node.type == 'VALTORGB':
                for stop in node.color_ramp.elements:
                    r, g, b, alpha = stop.color
                    h, s, v = colorsys.rgb_to_hsv(r, g, b)
                    s, v = 1.0 - (1.0 - s) * (1.0 - lift_s), 1.0 - (1.0 - v) * (1.0 - lift_v)
                    stop.color = (*colorsys.hsv_to_rgb((h + hue) % 1.0, s, v), alpha)
                    turned += 1
    if turned == 0:
        sys.exit(f'recolor: the materials of {sorted(names)} hold no Color Ramp, so the variant would render as its base')


def paint(objects, rig):
    """Give the named objects a color of their own: `paint` maps an object to a "#rrggbb"."""
    colors = rig.get('paint', {})
    missing = set(colors) - {o.name for o in objects}
    if missing:
        sys.exit(f'paint: no object {sorted(missing)}')
    mats = {}
    for name, color in colors.items():
        if not (isinstance(color, str) and re.fullmatch('#[0-9a-fA-F]{6}', color)):
            sys.exit(f'paint: {name} is {color!r}; a color is "#rrggbb"')
        o = next(o for o in objects if o.name == name)
        own = {slot.material for slot in o.material_slots if slot.material and slot.material.node_tree}
        if not own:
            sys.exit(f'paint: {name} has no material with nodes, so it would render as its base')
        for mat in own:
            if mats.setdefault(mat, color.lower()) != color.lower():
                sys.exit(f'paint: {name} and another named object share a material, so they take one color')
    for o in objects:
        if o.name not in colors and any(slot.material in mats for slot in o.material_slots):
            sys.exit(f'paint: {o.name} shares a painted material; name it too')
    for mat, color in mats.items():
        srgb = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        want = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]       # a stop is linear
        ramps = [n.color_ramp for n in mat.node_tree.nodes if n.type == 'VALTORGB']
        if not ramps:
            sys.exit(f'paint: the material {mat.name} holds no Color Ramp, so it would render as its base')
        for ramp in ramps:
            middle = max(ramp.evaluate(0.5)[:3])
            if middle == 0:
                sys.exit(f'paint: the material {mat.name} is black at the middle of its ramp, so its shading has no scale')
            for stop in ramp.elements:
                k = max(stop.color[:3]) / middle
                stop.color = (*(min(1.0, c * k) for c in want), stop.color[3])


@contextlib.contextmanager
def as_rendered():
    """While inside, the open file evaluates as this rig renders it, so that what is measured is what the pictures show,
    whatever the viewport is set to: every object is shown, one in a hidden or excluded collection too (the rig appends
    them all into the scene's own), and every modifier, subdivision level, Screw step, Ocean and curve resolution takes
    its render setting, with no Simplify. Everything is put back on the way out. Not reachable from here: a Geometry
    Nodes "Is Viewport" switch, which stays on the viewport's side."""
    scene, view = bpy.context.scene, bpy.context.view_layer
    undo = []   # run backwards

    def lend(owner, attr, value):
        old = getattr(owner, attr)
        if old != value:
            setattr(owner, attr, value)
            undo.append(lambda: setattr(owner, attr, old))

    try:
        lend(scene.render, 'use_simplify', False)
        objects = list(scene.objects)
        for o in objects:
            if o.name not in scene.collection.objects:
                scene.collection.objects.link(o)
                undo.append(lambda o=o: scene.collection.objects.unlink(o))
        view.update()
        for o in objects:
            lend(o, 'hide_viewport', False)
            if o.hide_get():
                o.hide_set(False)
                undo.append(lambda o=o: o.hide_set(True))
            for m in o.modifiers:
                lend(m, 'show_viewport', m.show_render)
                if m.type in {'SUBSURF', 'MULTIRES'}:
                    lend(m, 'levels', m.render_levels)
                elif m.type == 'SCREW':
                    lend(m, 'steps', m.render_steps)
                elif m.type == 'OCEAN':
                    lend(m, 'viewport_resolution', m.resolution)
            if o.type in {'CURVE', 'FONT', 'SURFACE'}:
                for axis in ('u', 'v'):
                    if getattr(o.data, 'render_resolution_' + axis):    # 0 is "as the viewport"
                        lend(o.data, 'resolution_' + axis, getattr(o.data, 'render_resolution_' + axis))
        view.update()
        yield
    finally:
        for step in reversed(undo):
            step()
        view.update()


def item_size(objects, origin=(0, 0, 0)):
    """max(radius from the vertical axis through `origin`, height range) of the evaluated geometry of the
    render-visible meshes, curves and text, as they render, leaving out the object named `wearer`."""
    pts = []
    with as_rendered():
        dg = bpy.context.evaluated_depsgraph_get()
        for o in objects:
            if o.type in {'MESH', 'CURVE', 'FONT'} and not o.hide_render and o.name != 'wearer':
                e = o.evaluated_get(dg)
                me = e.to_mesh()
                if me is not None:
                    pts.extend(e.matrix_world @ v.co for v in me.vertices)
                    e.to_mesh_clear()
    if not pts:
        sys.exit('the item has no geometry to size: no mesh, curve or text that renders, besides wearer')
    p = np.array(pts) - np.array(origin, float)
    return max(float(np.hypot(p[:, 0], p[:, 1]).max()), float(p[:, 2].max() - p[:, 2].min()))


def weights(n_in, n_out):
    """A resampling matrix (n_out by n_in): box (area) averaging when shrinking, linear when growing."""
    w = np.zeros((n_out, n_in), np.float32)
    s = n_in / n_out
    for i in range(n_out):
        if s >= 1:
            lo, hi = i * s, (i + 1) * s
            a, b = int(math.floor(lo)), min(n_in, int(math.ceil(hi)))
            for j in range(a, b):
                w[i, j] = min(hi, j + 1) - max(lo, j)
            w[i] /= w[i].sum()
        else:
            c = (i + 0.5) * s - 0.5
            a = int(math.floor(c))
            t = c - a
            w[i, min(max(a, 0), n_in - 1)] += 1 - t
            w[i, min(max(a + 1, 0), n_in - 1)] += t
    return w


def resize(img, w2, h2):
    """img is (h, w, 4) float, alpha last, color premultiplied."""
    h, w = img.shape[:2]
    tmp = np.tensordot(weights(h, h2), img, axes=(1, 0))
    return np.tensordot(tmp, weights(w, w2), axes=(1, 1)).transpose(0, 2, 1)


def render_view(sc, tmp, name):
    sc.render.filepath = os.path.join(tmp, name + '.png')
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(sc.render.filepath)
    img.colorspace_settings.name = 'Non-Color'
    img.alpha_mode = 'STRAIGHT'
    arr = np.empty(RENDER_PX * RENDER_PX * 4, np.float32)
    img.pixels.foreach_get(arr)
    bpy.data.images.remove(img)
    return arr.reshape(RENDER_PX, RENDER_PX, 4)  # rows run bottom to top, as Blender's do


def write_webp(path, img):
    """img is (h, w, 4) float, straight alpha, rows bottom to top; saved as the values stand."""
    h, w = img.shape[:2]
    out = bpy.data.images.new('out', w, h, alpha=True)
    out.colorspace_settings.name = 'Non-Color'
    out.alpha_mode = 'STRAIGHT'
    out.pixels.foreach_set(np.ascontiguousarray(img, np.float32).ravel())
    out.file_format = 'WEBP'
    out.save(filepath=path, quality=QUALITY)
    bpy.data.images.remove(out)


def preview_dir(path, item):
    """The `--preview` folder, resolved and made; never the item's folder, nor anywhere in ui/gear."""
    out, here = os.path.realpath(path), os.path.realpath(HERE)
    if out == os.path.realpath(item) or os.path.commonpath([out, here]) == here:
        sys.exit(f'--preview {path}: a preview is never written into ui/gear; give a scratch folder')
    os.makedirs(out, exist_ok=True)
    return out


def main():
    global RENDER_PX
    a = args()
    key = a['key']
    item = os.path.join(HERE, key)
    rig_path = os.path.join(item, 'rig.json')
    own = read_json(rig_path) if os.path.exists(rig_path) else None
    rig = own if own and 'model' in own else None   # a variant: its model is another item's
    base_path = os.path.join(HERE, rig['model'], 'rig.json') if rig else None
    base = read_json(base_path) if base_path and os.path.exists(base_path) else None
    pitch = pitch_of(key, own, base)
    views, default = views_wanted(a, rig)
    model = os.path.join(HERE, rig['model'] if rig else key, 'model.blend')
    if not os.path.exists(model):
        sys.exit(f'{model} is missing')

    dest = item
    if a['preview']:
        dest = preview_dir(a['preview'], item)
        RENDER_PX = PREVIEW_PX

    sc, cam, cam_data, light, light_data = build_scene()
    roots, objects = append_model(sc, model)
    wearer = next((o for o in objects if o.name == 'wearer' and o.type == 'MESH'), None)
    if wearer:
        hold_out(wearer)
        objects = [o for o in objects if o is not wearer]   # no recolor or studio touches it; its root still turns
    if rig:
        recolor(objects, rig)
        paint(objects, rig)
    studio = reflections_of(key, own, base)
    if studio:
        studio_reflections(objects, studio)
    k = item_size(objects) / SIZE0
    cam.location = Vector(CAMERA) * k
    cam.rotation_euler = (math.radians(90 - PITCH), 0.0, math.radians(90))
    bpy.context.view_layer.update()
    # A pitch of its own swings the camera up round the horizontal axis through the pivot (the origin); the light stays.
    cam.matrix_world = Matrix.Rotation(math.radians(-(pitch - PITCH)), 4, 'Y') @ cam.matrix_world
    light.location = Vector(LIGHT) * k
    light_data.energy, light_data.exposure, light_data.shadow_soft_size = LIGHT_ENERGY * k * k, LIGHT_EXPOSURE, LIGHT_RADIUS * k
    bpy.context.view_layer.update()
    print(f'RIG {key}: pitch {pitch:g}, reflections {studio:g}, size scale {k:.4f}, camera {tuple(round(x, 3) for x in cam.location)}, '
          f'light {tuple(round(x, 3) for x in light.location)}, energy {light_data.energy:.1f}')
    px = world_to_camera_view(sc, cam, Vector((0.0, 0.0, 0.0)))
    pivot_px = (px.x * RENDER_PX, px.y * RENDER_PX)  # from the bottom left of the full render

    base = {o: o.matrix_world.copy() for o in roots}
    tmp = tempfile.mkdtemp(prefix='gear-rig-')
    crops = {}
    for view in views:
        for o in roots:
            o.matrix_world = Matrix.Rotation(math.radians(YAWS[view]), 4, 'Z') @ base[o]
        bpy.context.view_layer.update()
        raw = render_view(sc, tmp, view)
        ys, xs = np.nonzero(raw[..., 3] > 1.0 / 255.0)
        if len(xs) == 0:
            sys.exit(f'{view}: rendered nothing')
        x0, x1 = max(xs.min() - PAD, 0), min(xs.max() + 1 + PAD, RENDER_PX)
        y0, y1 = max(ys.min() - PAD, 0), min(ys.max() + 1 + PAD, RENDER_PX)
        if x0 == 0 or y0 == 0 or x1 == RENDER_PX or y1 == RENDER_PX:
            sys.exit(f'{view}: the item touches the edge of the frame; it is cut off')
        crop = raw[y0:y1, x0:x1].copy()
        crop[..., :3] *= crop[..., 3:4]  # premultiply for the resampling
        crops[view] = (crop, pivot_px[0] - x0, (y1 - y0) - (pivot_px[1] - y0))  # the pivot from the crop's top left

    f = LONGEST / max(max(c.shape[:2]) for c, _, _ in crops.values())
    if a['preview']:
        f = min(f, 1.0)   # a preview's crops are small, and scaling them up adds nothing to see
    data = {'default': default, 'views': {}}
    for view in views:
        crop, pxx, pyy = crops[view]
        h, w = crop.shape[:2]
        w2, h2 = max(1, round(w * f)), max(1, round(h * f))
        small = resize(crop, w2, h2)
        al = np.clip(small[..., 3:4], 0.0, 1.0)
        rgb = np.where(al > 0, small[..., :3] / np.maximum(al, 1e-6), 0.0)
        write_webp(os.path.join(dest, view + '.webp'), np.concatenate([np.clip(rgb, 0, 1), al], axis=2))
        data['views'][view] = {
            'width': w2, 'height': h2,
            'pivot': {'x': int(min(max(round(pxx * w2 / w), 0), w2)), 'y': int(min(max(round(pyy * h2 / h), 0), h2))},
        }
        print(f'WROTE {os.path.join(dest, view + ".webp") if a["preview"] else key + "/" + view + ".webp"} {w2}x{h2} pivot {data["views"][view]["pivot"]}')
    with open(os.path.join(dest, 'views.json'), 'w') as fh:
        json.dump(data, fh, indent=2)
        fh.write('\n')


if __name__ == '__main__':   # true under `blender -P` and `python -I`; gear-kit/build.py imports this file
    main()
