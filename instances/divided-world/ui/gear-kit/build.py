"""The builder: writes an item's model.blend from its spec.json, and built.json beside it.

    python -I build.py <key> [--force]              (from anywhere)

It reads `../gear/<key>/spec.json`, beside this folder. A spec with `"family": "<f>"` builds the item with
`families/<f>.py`; one with `"dress": {"<object>": "<kind>", ...}` gives those objects of the item's own model.blend the
library's materials, in the colors they have now, and keeps the geometry; `"opts": {"<kind>": {"<option>": n}}` beside
it changes what `materials.OPTS` gives that kind (a number from 0 to 10000, a `size` at least 0.0001). With `"worn":
"head"` or `"neck"` the model also gets the mannequin as `wearer`. Before anything is written, `place.check` holds every
placed part to its surface, judging what will be saved: a surface the model won't hold stops the build, except the
mannequin's own head and neck, which a part may be placed against and is checked against as built. The design is
docs/plans/2026-12-19-scripted-gear-design.md; the how-to is ../gear/README.md.

`built.json` records what was written: the spec's sha256 (of its text with every CRLF turned to LF), the model's
sha256 and the bpy version. A model whose bytes no longer match it was changed by hand, and the builder leaves it
alone unless it is given `--force`. Nothing is written on any failure.

A family is a module with `build(params, kit)`. `params` is the spec's `params` (or {}), and `kit` gives it
`materials`, `mannequin` and `place`. It makes its objects in the open, empty file, front toward +X, and returns the
item's own: everything the model needs, of the types the rig reads. It also adds an empty named `pivot`. What it does not return (the mannequin,
a helper) is left out of the model. A curve or text it returns is saved as a mesh, and a part named for one of the
mannequin's objects (`head`, `neck`, `crown`) keeps its name.

Two dressed objects that share a material and are given one kind share the new material (opts are by kind, so they never
split one), so a color variant's `recolor` of one still turns the other; an object the spec does not name keeps the
material it had.
"""
import hashlib
import importlib.util
import json
import os
import re
import sys
from types import SimpleNamespace

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
GEAR = os.path.join(os.path.dirname(HERE), 'gear')
sys.path[:0] = [HERE, GEAR]

import bpy  # noqa: E402

import mannequin  # noqa: E402
import materials  # noqa: E402
import place  # noqa: E402
from rig import READ_TYPES, as_rendered, item_size  # noqa: E402  the rig's own rules, not a copy of them

KEY = re.compile(r'[a-z0-9]+(-[a-z0-9]+)*')
FAMILY = re.compile(r'[a-z0-9]+([_-][a-z0-9]+)*')
VIEWS = ('front', 'three-quarter-left', 'three-quarter-right', 'side-left', 'side-right')
SAME = 1e-4             # scene units: how far a vertex may move between two evaluations of one shape
SMALLEST, LARGEST = 0.0001, 10000      # the least size and the greatest value an opt may be
USAGE = 'usage: python -I build.py <key> [--force]'


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def read_bytes(path):
    with open(path, 'rb') as f:
        return f.read()


def read_spec(key, path):
    """(spec, its hash), or exit saying what is wrong with it."""
    if not os.path.isfile(path):
        sys.exit(f'{key}: there is no {path}')
    raw = read_bytes(path)

    def bad(why):
        sys.exit(f'{key}: spec.json {why}')

    if len(raw) > 4096:
        bad('is over 4096 bytes')
    try:
        spec = json.loads(raw.decode('utf-8'))
    except ValueError as e:
        bad(f'is not JSON: {e}')
    if not isinstance(spec, dict):
        bad('is not an object')
    if ('family' in spec) == ('dress' in spec):
        bad('needs exactly one of family and dress')
    if 'family' in spec and not (isinstance(spec['family'], str) and FAMILY.fullmatch(spec['family'])):
        bad('family must be a family\'s name: lowercase words joined by hyphens or underscores')
    dress = spec.get('dress')
    if 'dress' in spec and not (isinstance(dress, dict) and dress and all(isinstance(k, str) and v for k, v in dress.items())
                                and all(isinstance(v, str) for v in dress.values())):
        bad('dress must map object names to material kinds')
    if 'opts' in spec:
        check_opts(spec, bad)
    views = spec.get('views')
    if not (isinstance(views, list) and views and all(v in VIEWS for v in views) and len(set(views)) == len(views)):
        bad(f'views must list distinct views among {", ".join(VIEWS)}')
    if spec.get('default') not in views:
        bad('default must be one of its views')
    if 'worn' in spec and spec['worn'] not in ('head', 'neck'):
        bad('worn must be "head" or "neck"')
    if not isinstance(spec.get('params', {}), dict):
        bad('params must be an object')
    return spec, sha256(raw.replace(b'\r\n', b'\n'))


def check_opts(spec, bad):
    """Call `bad` with what is wrong with a spec's opts."""
    opts = spec['opts']
    if 'dress' not in spec:
        bad('opts go with dress; a family takes params')
    if not (isinstance(opts, dict) and opts):
        bad('opts must map material kinds to their options')
    for kind, given in opts.items():
        if kind not in spec['dress'].values():
            bad(f'opts names {kind}, which no dressed object takes')
        if kind not in materials.OPTS:
            bad(f'opts names {kind}, which is no material kind; the kinds are {", ".join(materials.KINDS)}')
        if not (isinstance(given, dict) and given):
            bad(f'opts for {kind} must be an object of its options')
        for option, value in given.items():
            if option not in materials.OPTS[kind]:
                bad(f'opts gives {kind} the option {option}, which it does not have; its options are '
                    f'{", ".join(materials.OPTS[kind])}')
            least = SMALLEST if option == 'size' else 0
            if type(value) not in (int, float) or not least <= value <= LARGEST:
                bad(f'opts {kind} {option} must be a number from {least} to {LARGEST}')


def refuse_tweaked(key, model, built):
    """Exit if the model is not the one built.json says the builder wrote."""
    if not (os.path.exists(built) and os.path.exists(model)):
        return
    try:
        wrote = json.loads(read_bytes(built))['model']
    except (ValueError, KeyError, TypeError):
        wrote = None
    if sha256(read_bytes(model)) != wrote:
        sys.exit(f'{key}: model.blend is not the one built.json records, so it was changed by hand since its build. '
                 f'--force overwrites it.')


def pivot_of(key):
    pivot = bpy.context.scene.objects.get('pivot')
    if pivot is None or pivot.type != 'EMPTY' or pivot.parent is not None:
        sys.exit(f'{key}: the model needs an empty named pivot, with no parent')
    return pivot


def checked(key, parts, item, pivot):
    """Run the placement guard over `parts` of the item, or exit naming each problem."""
    bpy.context.view_layer.update()
    problems = place.check(parts, item_size(item, origin=tuple(pivot.matrix_world.translation)))
    if problems:
        sys.exit(f'{key}: nothing written; parts are off their surfaces:\n  ' + '\n  '.join(problems))


# What a converted curve or text keeps of the object it was (its data, its materials and its links are seen to apart).
KEPT = ('parent', 'parent_type', 'parent_bone', 'matrix_parent_inverse', 'rotation_mode', 'location', 'rotation_euler',
        'rotation_quaternion', 'rotation_axis_angle', 'scale', 'delta_location', 'delta_rotation_euler',
        'delta_rotation_quaternion', 'delta_scale', 'color', 'pass_index', 'hide_render', 'hide_viewport', 'hide_select',
        'visible_camera', 'visible_diffuse', 'visible_glossy', 'visible_shadow', 'visible_transmission')


def as_meshes(key, objects):
    """The same objects, with every curve and text among them made a mesh: the shape it renders, its modifiers applied,
    under the same name. Exits where one can't be made so."""
    flat = [o for o in objects if o.type in {'CURVE', 'FONT'}]
    for o in objects:
        for other in pointed_at(o, parent=False):
            if other in flat:
                sys.exit(f'{key}: {o.name} leans on {other.name}, a {other.type.lower()}, which is saved as a mesh and '
                         f'can\'t be leaned on so')
    names = [o.name for o in objects]
    for o in flat:
        as_mesh(key, o)
    return [bpy.data.objects[name] for name in names]


def as_mesh(key, ob):
    """Put a mesh object in the place of one curve or text. It is evaluated as data, not through an operator, which a
    hidden, unselectable or excluded object refuses, and as it renders, so what renders is what is saved."""
    name, eye = ob.name, ob.hide_get()
    with as_rendered():
        graph = bpy.context.evaluated_depsgraph_get()
        mesh = bpy.data.meshes.new_from_object(ob.evaluated_get(graph), preserve_all_data_layers=True, depsgraph=graph)
    if mesh is None or not mesh.polygons:
        sys.exit(f'{key}: {name} is a {ob.type.lower()} that makes no faces, so it can\'t be saved as a mesh (a curve '
                 f'needs a bevel or an extrude, a text some text)')

    new = bpy.data.objects.new(name, mesh)
    for prop in KEPT:
        setattr(new, prop, getattr(ob, prop))
    for holder, was in ((new, ob), (mesh, ob.data)):
        for prop in was.keys():
            holder[prop] = was[prop]
    for c in ob.constraints:
        new.constraints.copy(c)
    for slot, was in zip(new.material_slots, ob.material_slots):
        if was.link == 'OBJECT':
            slot.link, slot.material = 'OBJECT', was.material
    ob.user_remap(new)                                  # its collections and its children
    data = ob.data
    bpy.data.objects.remove(ob)
    if data.users == 0:
        bpy.data.curves.remove(data)
    new.name = mesh.name = name
    bpy.context.view_layer.update()
    if eye:
        new.hide_set(True)


def pointed_at(ob, parent=True):
    """The objects this one leans on: its parent, and what its modifiers and constraints name."""
    found = [ob.parent] if parent and ob.parent else []
    for holder in [*ob.modifiers, *ob.constraints]:
        for prop in holder.bl_rna.properties:
            if prop.type == 'POINTER':
                value = getattr(holder, prop.identifier, None)
                if isinstance(value, bpy.types.Object):
                    found.append(value)
    return found


def shapes(names):
    """The geometry each named object renders, as points in the world: its own evaluated mesh and whatever it instances."""
    found = {name: [] for name in names}
    with as_rendered():
        for name in names:
            bpy.data.objects[name].update_tag()
        bpy.context.view_layer.update()
        for inst in bpy.context.evaluated_depsgraph_get().object_instances:
            owner = (inst.parent if inst.is_instance else inst.object).original.name
            ob = inst.object
            if owner not in found or ob.type not in {'MESH', 'CURVE', 'FONT', 'SURFACE', 'META'}:
                continue
            if not inst.is_instance and ob.type in {'CURVE', 'FONT'}:
                continue                    # its faces are listed again, as an instance of itself
            world = inst.matrix_world.copy()
            me = ob.to_mesh()
            if me is not None:
                found[owner].extend(world @ v.co for v in me.vertices)
                ob.to_mesh_clear()
    return found


def refuse_changed(key, before, after):
    """Exit, naming each part, if saving the model changed what a part renders. This catches what `pointed_at` can't see:
    a helper reached through a collection, or through a Geometry Nodes input or node."""
    changed = [name for name, was in before.items()
               if len(was) != len(after[name]) or any((a - b).length > SAME for a, b in zip(was, after[name]))]
    if changed:
        sys.exit(f'{key}: nothing written; the shape of {", ".join(changed)} changes as it is saved. Return everything it '
                 f'is made with (a collection\'s objects, what a Geometry Nodes modifier reads), or apply the modifier; a '
                 f'curve or text it reads is saved as a mesh.')


def build_family(key, spec):
    path = os.path.join(HERE, 'families', spec['family'] + '.py')
    if not os.path.isfile(path):
        sys.exit(f'{key}: there is no family {spec["family"]} (families/{spec["family"]}.py)')
    loader = importlib.util.spec_from_file_location('family_' + spec['family'].replace('-', '_'), path)
    family = importlib.util.module_from_spec(loader)
    loader.loader.exec_module(family)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit = SimpleNamespace(materials=materials, mannequin=mannequin, place=place)
    items = list(family.build(spec.get('params', {}), kit) or [])
    items = [o for o in items if o.name not in ('pivot', 'wearer')]
    if not items:
        sys.exit(f'{key}: the family returned no objects')
    for o in items:
        if o.name not in bpy.context.scene.objects:
            bpy.context.scene.collection.objects.link(o)
    pivot = pivot_of(key)
    for o in items:
        if o.type not in READ_TYPES:
            sys.exit(f'{key}: {o.name} is a {o.type} object, which the rig does not read, so it would be in no picture. '
                     f'Return only meshes, curves, text and empties.')
    names = [o.name for o in items]
    whole = shapes(names)                   # with everything the family made still here
    items = as_meshes(key, items)

    saved = [*items, pivot]
    for o in saved:
        lost = sorted({other.name for other in pointed_at(o) if other not in saved})
        if lost:
            sys.exit(f'{key}: {o.name} leans on {", ".join(lost)}, which the family did not return, so the model '
                     f'would lose it')
    if 'wearer' in bpy.data.objects:
        sys.exit(f'{key}: the family made an object named wearer, which is the builder\'s to add')
    if 'worn' in spec:
        saved.append(mannequin.wearer(spec['worn']))

    # The guard judges what will be saved. One surface is not saved and still counts: the mannequin's own head and
    # neck, which a part may be placed against. Such parts are checked first, against the mannequin as it was built,
    # and their record says whose surface it was, so it is never read as an item's object of that name.
    theirs = {o.name for o in mannequin.made() if o not in items}
    on_mannequin = [o for o in items if o.get('on_surface') in theirs]
    checked(key, on_mannequin, items, pivot)
    for o in on_mannequin:
        o['on_surface'] = place.MANNEQUIN + o['on_surface']
    for o in list(bpy.data.objects):
        if o not in saved:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.orphans_purge(do_recursive=True)
    refuse_changed(key, whole, shapes(names))
    give_back_names(items)
    checked(key, items, items, pivot)


def give_back_names(items):
    """A part named as one of the mannequin's objects ("head", "crown") came out as "head.001", since the mannequin held
    the name. The mannequin is gone by now, so the part gets the family's name back, which a rig.json's recolor and the
    owner rely on."""
    taken = ('head', 'neck', *mannequin.places())
    renamed = {}
    for o in items:
        stem, dot, tail = o.name.rpartition('.')
        if dot and tail.isdigit() and stem in taken and stem not in bpy.data.objects:
            renamed[o.name] = stem
            o.name = stem
    for o in items:
        if o.get('on_surface') in renamed:
            o['on_surface'] = renamed[o['on_surface']]


def build_dress(key, spec, model):
    if not os.path.isfile(model):
        sys.exit(f'{key}: a dress spec needs the item\'s own model.blend')
    bpy.ops.wm.open_mainfile(filepath=model, load_ui=False)
    pivot = pivot_of(key)
    here = bpy.context.scene.objects

    # Every color is read before any material changes, since objects may share one.
    wanted = []
    for name, kind in spec['dress'].items():
        ob = here.get(name)
        if ob is None:
            sys.exit(f'{key}: the model has no object named {name}; it has {", ".join(sorted(o.name for o in here))}')
        if not any(slot.material for slot in ob.material_slots):
            sys.exit(f'{key}: {name} has no material to read a color from')
        for slot in ob.material_slots:
            if slot.material:
                wanted.append((slot, slot.material, kind, materials.base_color(slot.material)))
    new, old = {}, set()
    for slot, was, kind, color in wanted:
        if (was.name, kind) not in new:
            new[was.name, kind] = (materials.material(kind, color, **spec.get('opts', {}).get(kind, {})), kind)
        old.add(was)
    for slot, was, kind, _ in wanted:
        slot.material = new[was.name, kind][0]
    for mat in old:
        sharers = sorted(o.name for o in here if o.name not in spec['dress']
                         and any(s.material == mat for s in o.material_slots))
        if sharers:
            print(f'NOTE {key}: {", ".join(sharers)} shares a material that was dressed, and keeps the old one; a '
                  f'recolor of the dressed object no longer turns it')
    for mat in old:
        if mat.users == 0:
            bpy.data.materials.remove(mat)
    for mat, kind in new.values():
        mat.name = kind

    if 'worn' in spec and 'wearer' not in here:
        made = mannequin.build()
        mannequin.wearer(spec['worn'])
        for o in [*made.places.values(), made.neck, made.head]:
            bpy.data.objects.remove(o, do_unlink=True)
    parts = [o for o in here if o.name != 'wearer']
    checked(key, parts, parts, pivot)


def write(key, folder, spec_hash):
    """Save the model and built.json, each to a file beside its own and then moved into place."""
    model, built = os.path.join(folder, 'model.blend'), os.path.join(folder, 'built.json')
    temp_model = os.path.join(folder, f'.build-{os.getpid()}.blend')
    temp_built = temp_model + '.json'
    bpy.context.preferences.filepaths.save_version = 0       # no model.blend1 left behind
    try:
        bpy.ops.wm.save_as_mainfile(filepath=temp_model, compress=True)
        record = {'spec': spec_hash, 'model': sha256(read_bytes(temp_model)), 'bpy': bpy.app.version_string}
        with open(temp_built, 'w', newline='\n') as f:
            json.dump(record, f, indent=2)
            f.write('\n')
        os.replace(temp_model, model)
        os.replace(temp_built, built)
    finally:
        for path in (temp_model, temp_built):
            if os.path.exists(path):
                os.remove(path)
    print(f'BUILT {key}: {model}')


def main(argv):
    flags = [a for a in argv if a.startswith('-')]
    keys = [a for a in argv if not a.startswith('-')]
    if len(keys) != 1 or any(f != '--force' for f in flags):
        sys.exit(USAGE)
    key = keys[0]
    if not KEY.fullmatch(key):
        sys.exit(f'{key}: an item\'s key is lowercase words joined by hyphens')
    folder = os.path.join(GEAR, key)
    spec, spec_hash = read_spec(key, os.path.join(folder, 'spec.json'))
    model = os.path.join(folder, 'model.blend')
    if not flags:
        refuse_tweaked(key, model, os.path.join(folder, 'built.json'))
    try:
        if 'family' in spec:
            build_family(key, spec)
        else:
            build_dress(key, spec, model)
    except ValueError as e:      # the kit's own refusals: an unknown kind or opt, a ray that missed, no color
        sys.exit(f'{key}: {e}')
    write(key, folder, spec_hash)


if __name__ == '__main__':
    main(sys.argv[1:])
