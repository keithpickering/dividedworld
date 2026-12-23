"""The builder's test: what build.py saves is what it checked, whole.

    python -I test_build.py

Prints PASS or FAIL for each case and exits 1 on a failure. Each case writes a small family and spec into a throwaway
copy of the kit and the rig, builds it there, and reads the saved model back. Nothing is written into ui/gear.
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
GEAR = os.path.join(os.path.dirname(HERE), 'gear')
sys.path[:0] = [HERE, GEAR]

import bpy  # noqa: E402

FAILED = []
TMP = tempfile.mkdtemp(prefix='gear-build-test-')

PREAMBLE = '''import bpy


def link(o):
    bpy.context.scene.collection.objects.link(o)
    return o


def box(name, size=1.0, at=(0, 0, 0)):
    h = size / 2
    v = [(x, y, z) for x in (-h, h) for y in (-h, h) for z in (-h, h)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], f)
    o = link(bpy.data.objects.new(name, me))
    o.location = at
    return o


def curve(name, bevel=0.05):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions, cu.bevel_depth = '3D', bevel
    sp = cu.splines.new('POLY')
    sp.points.add(1)
    sp.points[0].co, sp.points[1].co = (0, -0.5, 0, 1), (0, 0.5, 0, 1)
    return link(bpy.data.objects.new(name, cu))


def build(params, kit):
    pivot = link(bpy.data.objects.new('pivot', None))
'''


def case(name, ok, detail=''):
    print(f'{"PASS" if ok else "FAIL"}  {name}' + (f'  [{detail}]' if detail and not ok else ''))
    if not ok:
        FAILED.append(name)


def build(key, body, worn=None):
    """Build a family whose build() is `body`: (exit code, output, the saved model's path)."""
    with open(os.path.join(TMP, 'gear-kit', 'families', f'{key}.py'), 'w') as f:
        f.write(PREAMBLE + ''.join(f'    {line}\n' for line in body.strip().splitlines()))
    folder = os.path.join(TMP, 'gear', key)
    os.makedirs(folder, exist_ok=True)
    spec = {'family': key, 'views': ['front'], 'default': 'front', **({'worn': worn} if worn else {})}
    with open(os.path.join(folder, 'spec.json'), 'w') as f:
        json.dump(spec, f)
    return (*run(key), os.path.join(folder, 'model.blend'))


def run(key, *flags):
    """Run the builder on the item as it stands: (exit code, output)."""
    done = subprocess.run([sys.executable, '-I', os.path.join(TMP, 'gear-kit', 'build.py'), key, *flags],
                          capture_output=True, text=True)
    return done.returncode, done.stdout + done.stderr


def held(key):
    """Every file in the item's folder, by name."""
    folder = os.path.join(TMP, 'gear', key)
    found = {}
    for name in sorted(os.listdir(folder)):
        with open(os.path.join(folder, name), 'rb') as f:
            found[name] = f.read()
    return found


def put(key, name, data):
    os.makedirs(os.path.join(TMP, 'gear', key), exist_ok=True)
    with open(os.path.join(TMP, 'gear', key, name), 'wb') as f:
        f.write(data)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def records(key):
    """True where built.json is the record of the spec and model beside it."""
    files = held(key)
    wrote = json.loads(files['built.json'])
    return wrote['model'] == sha(files['model.blend']) and wrote['spec'] == sha(files['spec.json'].replace(b'\r\n', b'\n'))


def saved(model):
    bpy.ops.wm.open_mainfile(filepath=model, load_ui=False)
    return bpy.data.objects


def refused(key, body, *words, **kw):
    code, out, model = build(key, body, **kw)
    return code != 0 and not os.path.exists(model) and all(w in out for w in words), out.strip()[-400:]


def guard():
    ok, out = refused('helper', '''
helper = box('helper', 1.0)
rivet = box('rivet', 0.05)
kit.place.on(rivet, helper, 0, 0.5)
return [rivet]
''', 'rivet', 'helper', 'not in the model')
    case('a part placed on a helper the family did not return stops the build', ok, out)

    body = '''
head = kit.mannequin.build()
rivet = box('rivet', 0.05)
kit.place.on(rivet, head.head, 90, 0.45, offset=0.02)
{move}return [rivet]
'''
    code, out, model = build('on-ear', body.format(move=''), worn='head')
    case("a part placed on the mannequin's own head builds", code == 0, out[-400:])
    if code == 0:
        objects = saved(model)
        case('and the model holds the part and the wearer, not the mannequin',
             sorted(o.name for o in objects) == ['pivot', 'rivet', 'wearer'], str([o.name for o in objects]))
    ok, out = refused('off-ear', body.format(move='rivet.location.y += 0.2\n'), 'rivet', 'head', 'degrees', worn='head')
    case('a part off the mannequin stops the build', ok, out)


def names():
    code, out, model = build('names', '''
kit.mannequin.build()
items = [box('head', 0.6), box('neck', 0.3, (0, 0, -1)), box('crown', 0.3, (0, 0, 1))]
rivet = box('rivet', 0.05)
kit.place.on(rivet, items[0], 0, 0.5)
return items + [rivet]
''', worn='neck')
    case('a family with parts named for the mannequin builds', code == 0, out[-400:])
    if code == 0:
        got = sorted(o.name for o in saved(model))
        case('its parts named head, neck and crown keep their names',
             got == ['crown', 'head', 'neck', 'pivot', 'rivet', 'wearer'], str(got))
        case('and a part placed on its own head records that name', bpy.data.objects['rivet']['on_surface'] == 'head',
             str(bpy.data.objects['rivet'].get('on_surface')))


CONVERT = '''
mat = kit.materials.material('plastic-gloss', '#c02020')
wire = curve('wire')
text = bpy.data.curves.new('text', 'FONT')
text.body, text.extrude = 'HI', 0.02
text = link(bpy.data.objects.new('text', text))
off = curve('off')
boxed = curve('boxed')
holder = box('holder', 0.2)
items = [wire, text, off, boxed, holder]
for o in (wire, text, off, boxed):
    o.data.materials.append(mat)
    o.parent = holder
    o.location = (0.3, 0, 0)
    o['note'] = o.name + ' kept'
grow = off.modifiers.new('Grow', 'ARRAY')
grow.count, grow.show_viewport = 3, False
aside = bpy.data.collections.new('aside')
bpy.context.scene.collection.children.link(aside)
aside.objects.link(boxed)
bpy.context.scene.collection.objects.unlink(boxed)
bpy.context.view_layer.layer_collection.children['aside'].exclude = True
wire.hide_viewport = True
text.hide_select = True
off.hide_set(True)
return items
'''


def curves():
    code, out, model = build('convert', CONVERT)
    case('hidden, unselectable and excluded curves and text build', code == 0, out[-600:])
    if code == 0:
        objects = saved(model)
        for name in ('wire', 'text', 'off', 'boxed'):
            o = objects.get(name)
            got = None if o is None else (o.type, len(o.data.polygons) if o.type == 'MESH' else 0,
                                          [s.material.name for s in o.material_slots], o.parent and o.parent.name,
                                          round(o.location.x, 3), o.get('note'))
            case(f'{name} is saved as a mesh with its material, parent, place and properties',
                 got is not None and got[0] == 'MESH' and got[1] > 0 and got[2:] == (['plastic-gloss'], 'holder', 0.3, f'{name} kept'),
                 str(got))
        o = objects.get('wire')
        case('and a hidden one stays hidden', o is not None and o.hide_viewport)
        o = objects.get('off')
        one = len(objects['boxed'].data.polygons) if 'boxed' in objects else 0
        case('a modifier that renders is in the saved mesh', o is not None and o.type == 'MESH'
             and len(o.data.polygons) == 3 * one, str(o and o.type == 'MESH' and len(o.data.polygons)))
    ok, out = refused('flat', "return [curve('thread', bevel=0.0)]", 'thread', 'no faces')
    case('a curve that would save as no surface stops the build', ok, out)
    ok, out = refused('leans', '''
path = curve('path')
bar = box('bar', 0.2)
bend = bar.modifiers.new('Bend', 'CURVE')
bend.object = path
return [path, bar]
''', 'bar', 'path')
    case('a part that leans on a curve, which is saved as a mesh, stops the build', ok, out)


# A Geometry Nodes modifier on `slab` that joins to it whatever its group reads: from the modifier's own object input, from
# an object named inside the group, or from a collection, as instances.
NODES = '''
helper = box('helper', 0.4, (0, 0, 2))
slab = box('slab', 1.0)
group = bpy.data.node_groups.new('g', 'GeometryNodeTree')
group.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
socket = group.interface.new_socket('Obj', in_out='INPUT', socket_type='NodeSocketObject')
group.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
into, out = group.nodes.new('NodeGroupInput'), group.nodes.new('NodeGroupOutput')
join = group.nodes.new('GeometryNodeJoinGeometry')
group.links.new(into.outputs['Geometry'], join.inputs[0])
group.links.new(join.outputs[0], out.inputs[0])
mod = slab.modifiers.new('GN', 'NODES')
mod.node_group = group
if {how!r} == 'collection':
    helpers = bpy.data.collections.new('helpers')
    bpy.context.scene.collection.children.link(helpers)
    helpers.objects.link(helper)
    bpy.context.scene.collection.objects.unlink(helper)
    info = group.nodes.new('GeometryNodeCollectionInfo')
    info.inputs['Collection'].default_value = helpers
    out_socket = info.outputs[0]
else:
    info = group.nodes.new('GeometryNodeObjectInfo')
    out_socket = info.outputs['Geometry']
info.transform_space = 'RELATIVE'
group.links.new(out_socket, join.inputs[0])
if {how!r} == 'input':
    group.links.new(into.outputs['Obj'], info.inputs['Object'])
    try:
        mod[socket.identifier] = helper
    except Exception:
        mod.properties.inputs[socket.identifier]['value'] = helper
elif {how!r} == 'node':
    info.inputs['Object'].default_value = helper
return [slab{also}]
'''

CUTTERS = '''
cutter = box('cutter', 0.8, (0.3, 0, 0))
cutters = bpy.data.collections.new('cutters')
bpy.context.scene.collection.children.link(cutters)
cutters.objects.link(cutter)
bpy.context.scene.collection.objects.unlink(cutter)
slab = box('slab', 1.0)
cut = slab.modifiers.new('Cut', 'BOOLEAN')
cut.operand_type, cut.collection = 'COLLECTION', cutters
return [slab{also}]
'''


def left_out():
    for how, what in (('input', 'a Geometry Nodes object input'), ('node', 'an object named inside a node group'),
                      ('collection', 'a collection a node group instances')):
        ok, out = refused(f'gn-{how}', NODES.format(how=how, also=''), 'slab', 'shape')
        case(f'a helper reached through {what} stops the build, naming the part', ok, out)
        code, out, _ = build(f'kept-{how}', NODES.format(how=how, also=', helper'))
        case(f'and through {what}, returned, it builds', code == 0, out[-600:])
    ok, out = refused('boolean', CUTTERS.format(also=''), 'slab', 'shape')
    case('a cutter reached through a Boolean\'s collection stops the build, naming the part', ok, out)
    code, out, _ = build('boolean-kept', CUTTERS.format(also=', cutter'))
    case('and returned, it builds', code == 0, out[-600:])


def unread():
    for key, kind, make in (
            ('meta', 'META', '''
data = bpy.data.metaballs.new('odd')
data.elements.new().radius = 1.5
odd = link(bpy.data.objects.new('odd', data))
'''),
            ('lamp', 'LIGHT', "odd = link(bpy.data.objects.new('odd', bpy.data.lights.new('odd', 'POINT')))\n"),
            ('nurbs', 'SURFACE', "bpy.ops.surface.primitive_nurbs_surface_sphere_add()\n"
                                 "odd = bpy.context.object\nodd.name = 'odd'\n")):
        ok, out = refused(f'unread-{key}', make + "return [box('slab'), odd]\n", 'odd', kind)
        case(f'a returned {kind} object, which the rig does not read, stops the build, naming it', ok, out)


def record():
    code, out, _ = build('plain', "return [box('slab')]")
    case('a plain family builds', code == 0, out[-400:])
    files = held('plain')
    want = {'spec': sha(files['spec.json']), 'model': sha(files['model.blend']), 'bpy': bpy.app.version_string}
    case('built.json is exactly the spec hash, the model hash and the bpy version',
         files['built.json'] == (json.dumps(want, indent=2) + '\n').encode(), files['built.json'].decode())
    case('and the build leaves nothing else', sorted(files) == ['built.json', 'model.blend', 'spec.json'], str(sorted(files)))

    lf = json.dumps({'family': 'plain', 'views': ['front'], 'default': 'front'}, indent=2).encode() + b'\n'
    crlf = lf.replace(b'\n', b'\r\n')
    put('plain', 'spec.json', crlf)
    code, out = run('plain')
    wrote = json.loads(held('plain')['built.json'])['spec']
    case('a spec saved with CRLF hashes as its LF form', code == 0 and wrote == sha(lf) != sha(crlf), f'{wrote} {out[-300:]}')


def tweaks():
    build('tweaked', "return [box('slab')]")
    put('tweaked', 'model.blend', held('tweaked')['model.blend'] + b'\0')     # Blender still opens it
    before = held('tweaked')
    code, out = run('tweaked')
    case('a tweaked model is refused, naming the item and --force',
         code != 0 and 'tweaked' in out and '--force' in out, out[-400:])
    case('and nothing is written', held('tweaked') == before, str(sorted(held('tweaked'))))
    code, out = run('tweaked', '--force')
    case('--force builds over it', code == 0 and held('tweaked')['model.blend'] != before['model.blend']
         and records('tweaked'), out[-400:])

    for what, data in (('not JSON', b'{"spec": '), ('not an object', b'[]\n'), ('without the model hash', b'{}\n'),
                       ('not UTF-8', b'\xff\xfe\x00')):
        put('tweaked', 'built.json', data)
        before = held('tweaked')
        code, out = run('tweaked')
        case(f'a built.json that is {what} is refused, and nothing is written',
             code != 0 and '--force' in out and held('tweaked') == before, out[-400:])
    code, out = run('tweaked', '--force')
    case('--force writes a good record over a corrupt one', code == 0 and records('tweaked'), out[-400:])

    os.remove(os.path.join(TMP, 'gear', 'tweaked', 'built.json'))
    put('tweaked', 'model.blend', b'not a model')
    code, out = run('tweaked')
    case('with no built.json a family item is built anew', code == 0 and records('tweaked'), out[-400:])


COLOR = (0.6, 0.05, 0.02)


def source(key, second=False, **spec):
    """A dress item as a hand would leave it: its own model, and a spec that dresses `slab`. With `second`, a `tab`
    shares the slab's material."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = bpy.data.materials.new('paint')
    if bpy.app.version < (5, 0, 0):
        mat.use_nodes = True
    shader = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*COLOR, 1.0)
    bpy.ops.mesh.primitive_cube_add(size=1.0)
    bpy.context.object.name = 'slab'
    bpy.context.object.data.materials.append(mat)
    if second:
        bpy.ops.mesh.primitive_cube_add(size=0.2, location=(0, 0, 0.6))
        bpy.context.object.name = 'tab'
        bpy.context.object.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new('pivot', None))
    folder = os.path.join(TMP, 'gear', key)
    os.makedirs(folder, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(folder, 'model.blend'))
    spec = {'dress': {'slab': 'plastic-gloss'}, 'views': ['front'], 'default': 'front', **spec}
    put(key, 'spec.json', json.dumps(spec).encode())


def color_of(key):
    """The dressed slab's color and material."""
    import materials
    slab = saved(os.path.join(TMP, 'gear', key, 'model.blend'))['slab']
    mat = slab.material_slots[0].material
    return [round(c, 4) for c in materials.base_color(mat)[:3]], mat.name


def dress():
    source('dressed')
    seen = []
    for _ in range(2):
        code, out = run('dressed')
        seen.append(color_of('dressed') if code == 0 else out[-400:])
    case('a dress build done twice keeps the base color',
         seen == [([round(c, 4) for c in COLOR], 'plastic-gloss')] * 2, str(seen))

    bpy.ops.wm.open_mainfile(filepath=os.path.join(TMP, 'gear', 'dressed', 'model.blend'), load_ui=False)
    bpy.data.objects['slab'].data.vertices[0].co.x -= 0.25
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(TMP, 'gear', 'dressed', 'model.blend'))
    code, out = run('dressed', '--force')
    least = min(v.co.x for v in saved(os.path.join(TMP, 'gear', 'dressed', 'model.blend'))['slab'].data.vertices)
    case("--force on a dressed item keeps a hand's change of geometry", code == 0 and abs(least + 0.75) < 1e-6,
         f'{least} {out[-300:]}')

    source('unnamed', dress={'slab': 'plastic-gloss', 'ghost': 'plastic-gloss'})
    before = held('unnamed')
    code, out = run('unnamed')
    case('a dress naming a missing object stops the build, naming it, and writes nothing',
         code != 0 and 'ghost' in out and 'slab' in out and held('unnamed') == before, out[-400:])


def values(key):
    """Every number set on the dressed slab's material: its unlinked inputs and its ramp's stops."""
    mat = saved(os.path.join(TMP, 'gear', key, 'model.blend'))['slab'].material_slots[0].material

    def plain(value):
        return tuple(round(float(x), 4) for x in value) if hasattr(value, '__len__') else round(float(value), 4)

    found = {}
    for node in mat.node_tree.nodes:
        for i, socket in enumerate(node.inputs):
            if not socket.is_linked and isinstance(getattr(socket, 'default_value', None), (float, int,
                                                   bpy.types.bpy_prop_array)):
                found[node.name, i] = plain(socket.default_value)
        if node.type == 'VALTORGB':
            found[node.name, 'stops'] = [(round(e.position, 4), plain(e.color)) for e in node.color_ramp.elements]
    return found


def bumps(key):
    mat = saved(os.path.join(TMP, 'gear', key, 'model.blend'))['slab'].material_slots[0].material
    return [(round(n.inputs['Strength'].default_value, 4), round(n.inputs['Distance'].default_value, 4))
            for n in mat.node_tree.nodes if n.type == 'BUMP']


def sheen(key):
    mat = saved(os.path.join(TMP, 'gear', key, 'model.blend'))['slab'].material_slots[0].material
    shader = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    return round(shader.inputs['Sheen Weight'].default_value, 4)


def opts():
    twill = {'size': 0.03, 'bump': 0.15, 'sheen': 0.05}
    source('stock', dress={'slab': 'twill'})
    source('tuned', second=True, dress={'slab': 'twill', 'tab': 'twill'}, opts={'twill': twill})
    plain, first = run('stock'), run('tuned')
    ok = plain[0] == 0 and first[0] == 0
    case("a dress spec's opts reach the saved material", ok and bumps('tuned') == [(0.15, 0.0135)] != bumps('stock'),
         f'{bumps("tuned") if ok else first[1][-400:]}')
    case("a twill's sheen is its opt, and 0.15 where none is given", ok and [sheen(k) for k in ('tuned', 'stock')] == [0.05, 0.15],
         str([sheen(k) for k in ('tuned', 'stock')]) if ok else first[1][-400:])
    slab = saved(os.path.join(TMP, 'gear', 'tuned', 'model.blend'))
    shared = [slab[n].material_slots[0].material.name for n in ('slab', 'tab')]
    case('with opts, dressed objects that shared a material still share one', ok and shared == ['twill', 'twill'],
         str(shared))
    was = values('tuned') if ok else None
    code, out = run('tuned')
    case('a second build with opts keeps the base color and every node value',
         ok and code == 0 and values('tuned') == was and color_of('tuned')[0] == [round(c, 4) for c in COLOR],
         out[-400:])

    spec = json.loads(held('tuned')['spec.json'])
    before = held('tuned')
    family = {'family': 'record', 'views': ['front'], 'default': 'front', 'opts': {'twill': twill}}
    bad = [('on a family spec', family, 'family'),
           ('that is not an object', [1], 'opts'),
           ('that is empty', {}, 'opts'),
           ('for a kind no dressed object takes', {'felt': {'bump': 0.1}}, 'felt'),
           ("whose kind's entry is not an object", {'twill': 0.1}, 'twill'),
           ("whose kind's entry is empty", {'twill': {}}, 'twill'),
           ('with an option the kind lacks', {'twill': {'ribs': 4}}, 'ribs'),
           ('with a name option', {'twill': {'name': 1}}, 'name'),
           ('with a string value', {'twill': {'bump': '1'}}, 'bump'),
           ('with a boolean value', {'twill': {'bump': True}}, 'bump'),
           ('with a negative value', {'twill': {'bump': -0.1}}, 'bump'),
           ('with a value that is not a number', {'twill': {'bump': float('nan')}}, 'bump'),
           ('with an infinite value', {'twill': {'bump': float('inf')}}, 'bump'),
           ('with a size of 0', {'twill': {'size': 0}}, 'size'),
           ('with a size too small to divide by', {'twill': {'size': 5e-324}}, 'size'),
           ('with a value too large for a float', {'twill': {'size': 10 ** 400}}, 'size'),
           ('for a kind the library lacks', {**spec, 'dress': {'slab': 'tweed'}, 'opts': {'tweed': {'color': 1}}}, 'tweed')]
    for what, value, word in bad:
        body = value if isinstance(value, dict) and 'opts' in value else {**spec, 'opts': value}
        put('tuned', 'spec.json', json.dumps(body).encode())
        code, out = run('tuned')
        now = held('tuned')
        case(f'opts {what} stop the build and write nothing',
             code != 0 and all(w in out for w in ('tuned: spec.json', 'opts', word)) and 'Traceback' not in out
             and sorted(now) == sorted(before)
             and all(now[n] == before[n] for n in ('model.blend', 'built.json')), out.strip()[-400:])


def lift():
    import materials

    def stops(color):
        ramp = next(n for n in materials.material('twill', color).node_tree.nodes if n.type == 'VALTORGB')
        return [[round(c, 3) for c in e.color[:3]] for e in ramp.color_ramp.elements]

    _, middle, lifted = stops([2.1, 0.4, 0.62])
    case('the light stop of a color past 1 is lighter than its middle', all(a > b for a, b in zip(lifted, middle)),
         f'{lifted} over {middle}')
    _, _, lifted = stops([0.9, 0.4, 0.02])
    case('the light stop of any other color stops at 1', lifted == [1.0, 0.532, 0.038], str(lifted))


def gray():
    import sheet
    from rig import WORLD_GRAY
    srgb = round(255 * (1.055 * WORLD_GRAY ** (1 / 2.4) - 0.055))
    case("the sheet's gray is the rig's world gray as a screen shows it", sheet.GRAY == (srgb, srgb, srgb, 255),
         f'{sheet.GRAY} {srgb}')


def main():
    os.makedirs(os.path.join(TMP, 'gear'))
    shutil.copytree(HERE, os.path.join(TMP, 'gear-kit'), ignore=shutil.ignore_patterns('__pycache__'))
    shutil.copy(os.path.join(GEAR, 'rig.py'), os.path.join(TMP, 'gear'))
    os.makedirs(os.path.join(TMP, 'gear-kit', 'families'), exist_ok=True)
    try:
        guard()
        names()
        curves()
        left_out()
        unread()
        record()
        tweaks()
        dress()
        opts()
        lift()
        gray()
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
    print(f'{len(FAILED)} failed' if FAILED else 'all passed')
    sys.exit(1 if FAILED else 0)


if __name__ == '__main__':
    main()
