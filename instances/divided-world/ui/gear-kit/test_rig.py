"""The rig's test: what item_size measures, what paint changes, what a preview writes, and how the wearer and the pivot render.

    python -I test_rig.py [<a rig.py to test in place of ../gear/rig.py>]

Prints PASS or FAIL for each case and exits 1 on a failure. It saves small models into a throwaway gear folder beside a
copy of the rig and renders them there as previews made smaller and with fewer samples than usual, four at a time. Nothing is written into ui/gear.
"""
import importlib.util
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
GEAR = os.path.join(os.path.dirname(HERE), 'gear')
sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix  # noqa: E402
from PIL import Image  # noqa: E402

import mannequin  # noqa: E402

SMALL = 320            # the preview size the copy under test renders at, so the test stays quick
FAILED = []
TMP = tempfile.mkdtemp(prefix='gear-rig-test-')
RIG = os.path.join(TMP, 'gear', 'rig.py')


def case(name, ok, detail=''):
    print(f'{"PASS" if ok else "FAIL"}  {name}' + (f'  [{detail}]' if detail and not ok else ''), flush=True)
    if not ok:
        FAILED.append(name)


def link(o):
    bpy.context.scene.collection.objects.link(o)
    return o


def empty():
    bpy.ops.wm.read_factory_settings(use_empty=True)


# --- item_size ----------------------------------------------------------------------------------------------------

def load():
    """The rig as an import, and whether importing it only defined things."""
    spec = importlib.util.spec_from_file_location('rig_under_test', RIG)
    rig = importlib.util.module_from_spec(spec)
    try:
        spec.loader.exec_module(rig)
    except SystemExit:
        return rig, False       # what it defined before it ran is still there to test
    return rig, True


def triangle(name, far):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(far, 0, 0), (0, far, 0), (0, 0, far)], [], [(0, 1, 2)])
    return link(bpy.data.objects.new(name, me))


def sizes():
    rig, quiet = load()
    case('importing the rig runs nothing', quiet)

    def size(name, want, objects, **kw):
        bpy.context.view_layer.update()
        try:
            got = float(rig.item_size(objects, **kw))
        except (Exception, SystemExit) as e:
            case(name, False, repr(e))
            return
        case(name, want(got), f'{got:.3f}')

    def about(x):
        return lambda got: abs(got - x) < 0.05

    empty()
    a = triangle('a', 1)
    size('item_size leaves out the object named wearer', about(1), [a, triangle('wearer', 9)])
    cu = bpy.data.curves.new('wire', 'CURVE')
    cu.dimensions, cu.bevel_depth = '3D', 0.01
    spline = cu.splines.new('POLY')
    spline.points.add(1)
    spline.points[0].co, spline.points[1].co = (0, 0, 0, 1), (3, 0, 0, 1)
    size('item_size counts a curve', about(3), [a, link(bpy.data.objects.new('wire', cu))])
    text = bpy.data.curves.new('words', 'FONT')
    text.body = 'MMMMMMMM'
    size('item_size counts a text', lambda got: got > 3, [a, link(bpy.data.objects.new('words', text))])
    size('item_size measures from the origin it is given', about(2), [a], origin=(-1, 0, 0))
    grow = a.modifiers.new('Row', 'ARRAY')
    grow.count, grow.use_relative_offset, grow.use_constant_offset = 3, False, True
    grow.constant_offset_displace = (2, 0, 0)
    size('item_size measures what a modifier makes', about(5), [a])
    grow.show_viewport = False
    size('item_size takes a modifier the viewport hides and the render shows', about(5), [a])
    grow.show_viewport, grow.show_render = True, False
    size('item_size leaves out a modifier the render hides', about(1), [a])
    a.modifiers.clear()
    a.hide_viewport = True
    size('item_size counts an object the viewport hides', about(1), [a])


# --- paint --------------------------------------------------------------------------------------------------------

def cloth(name, *grays):
    """A material with a Color Ramp of these grays, spread evenly."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    ramp = mat.node_tree.nodes.new('ShaderNodeValToRGB').color_ramp
    while len(ramp.elements) < len(grays):
        ramp.elements.new(0.5)
    for i, g in enumerate(grays):
        ramp.elements[i].position = i / (len(grays) - 1)
        ramp.elements[i].color = (g, g * 0.5, g * 0.25, 1.0)
    return mat


def stops(o):
    node = next(n for n in o.data.materials[0].node_tree.nodes if n.type == 'VALTORGB')
    return [tuple(round(c, 4) for c in e.color[:3]) for e in node.color_ramp.elements]


def paints():
    rig, _ = load()

    def pieces():
        empty()
        hat, bow, knot = (triangle(n, 1.0) for n in ('hat', 'bow', 'knot'))
        felt, ribbon = cloth('felt', 0.2, 0.4, 0.6), cloth('ribbon', 0.2, 0.4, 0.6)
        for o, mat in ((hat, felt), (bow, ribbon), (knot, ribbon)):
            o.data.materials.append(mat)
        return hat, bow, knot, triangle('plain', 1.0)

    def refused(name, paint, why):
        try:
            rig.paint(pieces(), {'paint': paint})
        except SystemExit as e:
            return case(name, why in str(e), str(e))
        except Exception as e:
            return case(name, False, repr(e))
        case(name, False, 'accepted')

    hat, bow, knot, _ = pieces()
    before = stops(hat)
    try:
        rig.paint((hat, bow, knot), {'paint': {'bow': '#808080', 'knot': '#808080'}})
    except Exception as e:
        case('paint runs', False, repr(e))
    want = [(round(0.21586 * k, 4),) * 3 for k in (0.5, 1.0, 1.5)]
    got = stops(bow)
    case('paint gives a part its color at the middle of its ramp, and keeps the shading round it',
         all(abs(g - w) < 0.001 for p, q in zip(got, want) for g, w in zip(p, q)), got)
    case('and leaves every other part as it was', stops(hat) == before, stops(hat))
    hat, bow, knot, _ = pieces()
    try:
        rig.paint((hat, bow, knot), {})
    except Exception as e:
        case('no paint runs', False, repr(e))
    case('a rig.json with no paint changes nothing', stops(bow) == stops(hat) == before, stops(bow))
    refused('paint on a part that is not there is refused', {'bwo': '#808080'}, 'bwo')
    refused('paint that would spread to a part not named is refused', {'bow': '#808080'}, 'knot')
    refused('two colors on one shared material are refused', {'bow': '#808080', 'knot': '#101010'}, 'share')
    refused('paint on a part with no material is refused', {'plain': '#808080'}, 'plain')
    refused('a paint that is not #rrggbb is refused', {'bow': 'black', 'knot': 'black'}, '#rrggbb')


# --- renders ------------------------------------------------------------------------------------------------------

def material(name, rgb, alpha=1.0):
    mat = bpy.data.materials.new(name)
    if bpy.app.version < (5, 0, 0):
        mat.use_nodes = True
    shader = mat.node_tree.nodes['Principled BSDF']
    shader.inputs['Base Color'].default_value = (*rgb, 1)
    shader.inputs['Alpha'].default_value = alpha
    if alpha < 1:
        mat.surface_render_method = 'BLENDED'
    return mat


def take(name, mat):
    o = bpy.context.object
    o.name = name
    o.data.materials.append(mat)
    return o


def save(key, views):
    folder = os.path.join(TMP, 'gear', key)
    os.makedirs(folder)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(folder, 'model.blend'))
    with open(os.path.join(folder, 'spec.json'), 'w') as f:
        json.dump({'views': views, 'default': views[0]}, f)


def lens_model():
    """A tinted lens in a ring before a head named wearer, and a red bar behind the head."""
    empty()
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1.0, segments=64, ring_count=32)
    take('wearer', material('skin', (0.8, 0.5, 0.4)))
    side = (0, math.pi / 2, 0)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.5, minor_radius=0.06, location=(1.2, 0, 0), rotation=side)
    take('ring', material('frame', (0.05, 0.05, 0.05)))
    bpy.ops.mesh.primitive_circle_add(radius=0.48, vertices=64, fill_type='NGON', location=(1.2, 0, 0), rotation=side)
    take('lens', material('tint', (0.05, 0.4, 0.8), 0.4))
    bpy.ops.mesh.primitive_cube_add(location=(-1.3, 0, 0))
    take('bar', material('red', (0.8, 0.02, 0.02))).data.transform(Matrix.Diagonal((0.05, 1.4, 0.08, 1.0)))
    link(bpy.data.objects.new('pivot', None))
    save('lens', ['front'])


def turn_model(key):
    """One bar in one place: by itself (free), parented to the pivot (child), parented keeping its place (kept), or held to
    it by a Child Of constraint (held)."""
    empty()
    pivot = link(bpy.data.objects.new('pivot', None))
    pivot.location, pivot.rotation_euler = (0.4, 0.1, 0.3), (0, 0, 0.5)
    bpy.context.view_layer.update()
    at = pivot.matrix_world @ Matrix.Translation((0.2, 0, 0))
    bpy.ops.mesh.primitive_cube_add(size=1.0)
    bar = take('bar', material('red', (0.8, 0.02, 0.02)))
    bar.data.transform(Matrix.Diagonal((0.2, 2.0, 0.2, 1.0)))
    if key == 'turn-free':
        bar.matrix_world = at
    elif key == 'turn-child':
        bar.parent = pivot
        bar.location = (0.2, 0, 0)
    elif key == 'turn-held':
        bar.matrix_world = at
        hold = bar.constraints.new('CHILD_OF')
        hold.target = pivot
        hold.inverse_matrix = pivot.matrix_world.inverted()
    else:
        bar.parent = pivot
        bar.matrix_parent_inverse = pivot.matrix_world.inverted()
        bar.matrix_basis = at
    save(key, ['front', 'side-left'])


def shade_model(worn):
    """A block in front of the neck, under the chin, and the mannequin's own wearer for `worn`, or none."""
    empty()
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.37, 0, -1.4))
    take('block', material('red', (0.8, 0.02, 0.02))).data.transform(Matrix.Diagonal((0.1, 1.3, 0.35, 1.0)))
    link(bpy.data.objects.new('pivot', None)).location = (0, 0, -1.45)
    if worn:
        ob = mannequin.wearer(worn)
        for other in mannequin.made():
            bpy.data.objects.remove(other)
        ob.name = 'wearer'
    save(f'shade-{worn}', ['front'])


def rig_run(key, *args):
    return subprocess.run([sys.executable, '-I', RIG, '--', key, *args], capture_output=True, text=True)


def last(result):
    said = [line for line in (result.stdout + result.stderr).splitlines() if line.strip() and 'EGL' not in line]
    return (said or ['?'])[-1][-300:]


def picture(key, view):
    path = os.path.join(TMP, 'out', key, view + '.webp')
    if not os.path.isfile(path):
        return None
    return np.asarray(Image.open(path).convert('RGBA'), np.float32)


def same(a, b):
    return a is not None and b is not None and a.shape == b.shape and float(np.abs(a - b).mean()) < 2.0


def paint_model():
    """A red bar whose color comes from a Color Ramp, and a variant of it painted green."""
    empty()
    link(bpy.data.objects.new('pivot', None))
    bpy.ops.mesh.primitive_cube_add(size=1.0)
    mat = cloth('cloth', 0.2, 0.4, 0.6)
    tree = mat.node_tree
    ramp = next(n for n in tree.nodes if n.type == 'VALTORGB')
    tree.links.new(ramp.outputs['Color'], tree.nodes['Principled BSDF'].inputs['Base Color'])
    take('bar', mat)
    save('paint-base', ['front'])
    folder = os.path.join(TMP, 'gear', 'paint-green')
    os.makedirs(folder)
    with open(os.path.join(folder, 'rig.json'), 'w') as f:
        json.dump({'model': 'paint-base', 'hue': 0, 'recolor': ['bar'], 'paint': {'bar': '#10a020'}}, f)


def renders():
    lens_model()
    turns = ('turn-free', 'turn-child', 'turn-kept', 'turn-held')
    for key in turns:
        turn_model(key)
    for worn in ('neck', None):
        shade_model(worn)
    paint_model()
    keys = ('lens', *turns, 'shade-neck', 'shade-None')
    with ThreadPoolExecutor(max_workers=4) as pool:
        ran = dict(zip(keys, pool.map(lambda k: rig_run(k, '--preview', os.path.join(TMP, 'out', k, '')), keys)))

    painted = rig_run('paint-green', '--views', 'front', '--default', 'front', '--preview',
                      os.path.join(TMP, 'out', 'paint-green', ''))
    im = picture('paint-green', 'front')
    red, green = (0, 0) if im is None else im[im.shape[0] // 2, im.shape[1] // 2, :2]
    case('a variant renders in the paint its rig.json gives', green > red + 40, f'{red} {green} {last(painted)}')

    case('a preview renders, taking its views from spec.json', ran['lens'].returncode == 0, last(ran['lens']))
    folder = os.path.join(TMP, 'gear', 'lens')
    case('and writes nothing into the item\'s folder', sorted(os.listdir(folder)) == ['model.blend', 'spec.json'],
         str(sorted(os.listdir(folder))))
    for what, path in (('the item\'s folder', folder), ('another folder in ui/gear', os.path.join(TMP, 'gear', 'x')),
                       ('ui/gear itself', os.path.join(TMP, 'gear')),
                       ('the item\'s folder spelled round about', os.path.join(folder, 'y', '..'))):
        r = rig_run('lens', '--preview', path)
        case(f'--preview refuses {what}', r.returncode != 0 and 'never written into ui/gear' in r.stderr, last(r))

    im = picture('lens', 'front')
    if im is None:
        case('the wearer renders as a holdout', False, 'no picture')
    else:
        h, w = im.shape[:2]

        def at(fx, fy):
            return [int(c) for c in im[int(fy * (h - 1)), int(fx * (w - 1))]]

        lens, head, behind, end = at(0.5, 0.5), at(0.84, 0.69), at(0.84, 0.21), at(0.95, 0.21)
        case('a tinted lens over the wearer is partly transparent and tinted',
             30 < lens[3] < 225 and lens[2] > lens[0] + 30, str(lens))
        case('the wearer alone is transparent', head[3] == 0, str(head))
        case('what is behind the wearer is cut out', behind[3] == 0, str(behind))
        case('what reaches past the wearer is drawn', end[3] > 250 and end[0] > end[2], str(end))
        case('a preview is never scaled up', max(h, w) <= SMALL * 0.9, f'{w}x{h}')

    under, alone = picture('shade-neck', 'front'), picture('shade-None', 'front')
    light = [0.0 if im is None else float(im[im[..., 3] > 250][:, :3].mean()) for im in (under, alone)]
    case('the head casts no shadow on what the neck wears', light[1] > 0 and light[0] > 0.95 * light[1],
         f'{light} {[im is not None and im.shape for im in (under, alone)]} {last(ran["shade-neck"])}')

    for key, how in (('turn-child', 'parented to the pivot'), ('turn-kept', 'parented to it keeping its place'),
                     ('turn-held', 'held to it by a Child Of constraint')):
        front, side = picture(key, 'front'), picture(key, 'side-left')
        case(f'a part {how} turns with the view', front is not None and side is not None
             and abs(front.shape[1] - side.shape[1]) > 0.15 * front.shape[1], last(ran[key]))
        case(f'and a part {how} renders as the same part unparented',
             same(front, picture('turn-free', 'front')) and same(side, picture('turn-free', 'side-left')), last(ran[key]))


def main(argv):
    os.makedirs(os.path.join(TMP, 'gear'))
    with open(argv[0] if argv else os.path.join(GEAR, 'rig.py')) as f:
        text = f.read()
    with open(RIG, 'w') as f:
        # Eevee's time here goes on samples, which no case needs many of.
        clear = '    sc.render.film_transparent = True\n'
        f.write(text.replace('PREVIEW_PX = 768', f'PREVIEW_PX = {SMALL}')
                    .replace(clear, clear + '    sc.eevee.taa_render_samples = 4\n'))
    try:
        sizes()
        paints()
        renders()
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
    print(f'{len(FAILED)} failed' if FAILED else 'all passed')
    sys.exit(1 if FAILED else 0)


if __name__ == '__main__':
    main(sys.argv[1:])
