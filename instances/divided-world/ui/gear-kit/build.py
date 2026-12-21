"""The builder: writes an item's model.blend from its spec.json, and built.json beside it.

    python -I build.py <key> [--force]              (from anywhere)

It reads `../gear/<key>/spec.json`, beside this folder. A spec with `"family": "<f>"` builds the item with
`families/<f>.py`; one with `"dress": {"<object>": "<kind>", ...}` gives those objects of the item's own model.blend
the library's materials, in the colors they have now, and keeps the geometry. With `"worn": "head"` or `"neck"` the
model also gets the mannequin as `wearer`. Before anything is written, `place.check` holds every placed part to its
surface. The design is docs/plans/2026-12-19-scripted-gear-design.md; the how-to is ../gear/README.md.

`built.json` records what was written: the spec's sha256 (of its text with every CRLF turned to LF), the model's
sha256 and the bpy version. A model whose bytes no longer match it was changed by hand, and the builder leaves it
alone unless it is given `--force`. Nothing is written on any failure.

A family is a module with `build(params, kit)`. `params` is the spec's `params` (or {}), and `kit` gives it
`materials`, `mannequin` and `place`. It makes its objects in the open, empty file, front toward +X, and returns the
item's own: everything the model needs. It also adds an empty named `pivot`. What it does not return (the mannequin,
a helper) is left out of the model.

Two dressed objects that share a material and are given one kind share the new material, so a color variant's
`recolor` of one still turns the other; an object the spec does not name keeps the material it had.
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
from rig import item_size  # noqa: E402  the size the rig will measure, not a copy of its rule

KEY = re.compile(r'[a-z0-9]+(-[a-z0-9]+)*')
FAMILY = re.compile(r'[a-z0-9]+([_-][a-z0-9]+)*')
VIEWS = ('front', 'three-quarter-left', 'three-quarter-right', 'side-left', 'side-right')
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


def checked(key, parts, pivot):
    """Run the placement guard over the parts, or exit naming each problem."""
    bpy.context.view_layer.update()
    problems = place.check(parts, item_size(parts, origin=tuple(pivot.matrix_world.translation)))
    if problems:
        sys.exit(f'{key}: nothing written; parts are off their surfaces:\n  ' + '\n  '.join(problems))


def as_meshes(objects):
    """The same objects, with every curve and text among them converted to a mesh."""
    names = [o.name for o in objects]
    for name in names:
        ob = bpy.data.objects[name]
        if ob.type in {'CURVE', 'FONT'}:
            bpy.ops.object.select_all(action='DESELECT')
            ob.select_set(True)
            bpy.context.view_layer.objects.active = ob
            bpy.ops.object.convert(target='MESH')
    return [bpy.data.objects[name] for name in names]


def pointed_at(ob):
    """The objects this one leans on: its parent, and what its modifiers and constraints name."""
    found = [ob.parent] if ob.parent else []
    for holder in [*ob.modifiers, *ob.constraints]:
        for prop in holder.bl_rna.properties:
            if prop.type == 'POINTER':
                value = getattr(holder, prop.identifier, None)
                if isinstance(value, bpy.types.Object):
                    found.append(value)
    return found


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
    items = as_meshes(items)

    saved = [*items, pivot]
    for o in saved:
        lost = sorted({other.name for other in pointed_at(o) if other not in saved})
        if lost:
            sys.exit(f'{key}: {o.name} leans on {", ".join(lost)}, which the family did not return, so the model '
                     f'would lose it')
    if 'wearer' in bpy.data.objects:
        sys.exit(f'{key}: the family made an object named wearer, which is the builder\'s to add')
    give_back_names(items)
    if 'worn' in spec:
        saved.append(mannequin.wearer(spec['worn']))
    checked(key, items, pivot)

    for o in list(bpy.data.objects):
        if o not in saved:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.orphans_purge(do_recursive=True)


def give_back_names(items):
    """A part named as one of the mannequin's places ("crown") came out as "crown.001", since the place holds the name.
    No part leans on a place, so the empties go now and the part gets the family's name back, which a rig.json's recolor
    and the owner rely on."""
    for place_name in mannequin.places():
        empty = bpy.data.objects.get(place_name)
        if empty is not None and empty not in items:
            bpy.data.objects.remove(empty, do_unlink=True)
    renamed = {}
    for o in items:
        stem, dot, tail = o.name.rpartition('.')
        if dot and tail.isdigit() and stem in mannequin.places() and stem not in bpy.data.objects:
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
            new[was.name, kind] = (materials.material(kind, color), kind)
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
    checked(key, [o for o in here if o.name != 'wearer'], pivot)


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
