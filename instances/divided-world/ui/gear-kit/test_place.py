"""The guard's test: place.check refuses a part that floats, sinks or tilts, and passes one that sits on its surface.

    python -I test_place.py

Prints PASS or FAIL for each case and exits 1 on a failure. It builds a slanted crown (a cone frustum) in an empty
file, places a rivet on it with place.on, and then moves it.
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import mannequin  # noqa: E402
import place  # noqa: E402

sys.path.insert(1, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'gear'))
import rig  # noqa: E402

SIZE = 1.0          # the crown's size: its bottom radius, and more than its height
BOTTOM, TOP, HEIGHT = 1.0, 0.7, 0.9
FAILED = []


def case(name, ok, detail=''):
    print(f'{"PASS" if ok else "FAIL"}  {name}' + (f'  [{detail}]' if detail and not ok else ''))
    if not ok:
        FAILED.append(name)


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def mesh(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    return link(bpy.data.objects.new(name, me))


def frustum(name='crown', bottom=BOTTOM, top=TOP, height=HEIGHT, n=96, flipped=False):
    ring = lambda r, z: [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z) for i in range(n)]
    verts = ring(bottom, 0.0) + ring(top, height)
    faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    faces += [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
    if flipped:
        faces = [tuple(reversed(f)) for f in faces]
    return mesh(name, verts, faces)


def rivet(name='rivet'):
    r = 0.05
    verts = [(r, 0, 0), (0, r, 0), (-r, 0, 0), (0, -r, 0), (0, 0, r / 2)]
    faces = [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (3, 2, 1, 0)]
    return mesh(name, verts, faces)


def label(name='label'):
    n = 8
    verts = [(-0.2 + 0.4 * i / n, -0.1 + 0.2 * j / n, 0.0) for j in range(n + 1) for i in range(n + 1)]
    faces = [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i)
             for j in range(n) for i in range(n)]
    return mesh(name, verts, faces)


def fresh(**crown):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return frustum(**crown)


def update():
    bpy.context.view_layer.update()


def placed(around=90.0, up=0.7, **kw):
    crown = fresh()
    r = place.on(rivet(), crown, around, up, **kw)
    update()
    return crown, r


def axis(ob, i):
    return (ob.matrix_world.to_3x3() @ Vector([1.0 if j == i else 0.0 for j in range(3)])).normalized()


def shift(ob, by):
    ob.matrix_world = Matrix.Translation(by) @ ob.matrix_world
    update()


def tilt(ob, degrees):
    at = ob.matrix_world.translation.copy()
    ob.matrix_world = (Matrix.Translation(at) @ Matrix.Rotation(math.radians(degrees), 4, axis(ob, 0))
                       @ Matrix.Translation(-at) @ ob.matrix_world)
    update()


def refused(problems, *words):
    return len(problems) == 1 and all(w in problems[0] for w in words)


def expected_hit(around, up):
    """Where the frustum's side is, by its own geometry: the point and the outward normal."""
    a, z = math.radians(around), up * HEIGHT
    r = BOTTOM + (TOP - BOTTOM) * up
    n = Vector((HEIGHT * math.cos(a), HEIGHT * math.sin(a), BOTTOM - TOP)).normalized()
    return Vector((r * math.cos(a), r * math.sin(a), z)), n


def near(a, b, limit=0.005):
    return (a - b).length < limit


def cube(name='crown', size=2.0):
    h = size / 2
    v = [(x, y, z) for x in (-h, h) for y in (-h, h) for z in (-h, h)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return mesh(name, v, f)


def round_after(setup):
    """A rivet placed on a bare cube, which `setup` then rounds in a way only a render shows."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    c = cube()
    update()
    r = place.on(rivet(), c, 0, 0.5)
    update()
    setup(c)
    update()
    return c, r


def subsurf(ob, **set_):
    m = ob.modifiers.new('Round', 'SUBSURF')
    m.levels, m.render_levels = 0, 3
    for k, v in set_.items():
        setattr(m, k, v)
    return m


def state(ob):
    return (ob.hide_viewport, ob.hide_get(), [(m.show_viewport, m.levels, m.render_levels) for m in ob.modifiers],
            sorted(c.name for c in ob.users_collection))


def aside(ob):
    """Put `ob` in a collection of its own that the view layer excludes."""
    c = bpy.data.collections.new('aside')
    bpy.context.scene.collection.children.link(c)
    c.objects.link(ob)
    bpy.context.scene.collection.objects.unlink(ob)
    bpy.context.view_layer.layer_collection.children['aside'].exclude = True


def as_rendered():
    """What the guard and the rig's size judge is what renders, whatever the viewport shows."""
    for name, setup in (
            ('Subsurf levels', subsurf),
            ('a modifier hidden in the viewport', lambda c: subsurf(c, levels=3, show_viewport=False)),
            ('a surface hidden in the viewport', lambda c: (subsurf(c, levels=3), setattr(c, 'hide_viewport', True))),
            ('a surface hidden with the eye', lambda c: (subsurf(c), c.hide_set(True))),
            ('a surface in an excluded collection', lambda c: (subsurf(c), aside(c)))):
        c, r = round_after(setup)
        before = state(c)
        case(f'the guard sees what renders: {name}', refused(place.check([r], 2.0), 'rivet', 'crown'),
             str(place.check([r], 2.0)))
        case(f'and leaves the scene as it was: {name}', state(c) == before, f'{before} {state(c)}')

        c, _ = round_after(setup)
        r = place.on(rivet('second'), c, 0, 0.5)
        update()
        # The rounded cube's face, at the middle of its side, is well inside the bare cube's.
        case(f'a part is placed on what renders: {name}', r.matrix_world.translation.x < 0.9 and place.check([r], 2.0) == [],
             f'{r.matrix_world.translation} {place.check([r], 2.0)}')

    bpy.ops.wm.read_factory_settings(use_empty=True)
    c = cube()
    plain = rig.item_size([c])
    subsurf(c)
    update()
    round_ = rig.item_size([c])
    case("the item's size is that of what renders", round_ < 0.9 * plain, f'{plain} {round_}')

    profile = mesh('turned', [(1, 0, 0), (1, 0, 1)], [])
    profile.data.from_pydata([], [(0, 1)], [])
    screw = profile.modifiers.new('Turn', 'SCREW')
    screw.screw_offset, screw.steps, screw.render_steps = 0.0, 4, 64
    update()
    r = place.on(rivet(), profile, 45, 0.5)
    update()
    case("a Screw's render steps are what is placed on", r.matrix_world.translation.xy.length > 0.99,
         str(r.matrix_world.translation))

    cu = bpy.data.curves.new('ring', 'CURVE')
    cu.dimensions, cu.bevel_depth, cu.resolution_u, cu.render_resolution_u = '3D', 0.05, 1, 24
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(1)
    for pt, co in zip(sp.bezier_points, ((0, -1, 0), (0, 1, 0))):
        pt.co, pt.handle_left, pt.handle_right = co, Vector(co) + Vector((1.5, 0, 0)), Vector(co) + Vector((1.5, 0, 0))
    ring = link(bpy.data.objects.new('ring', cu))
    update()
    sized = rig.item_size([ring])
    cu.resolution_u = 24
    update()
    case("a curve's render resolution is what is sized", abs(rig.item_size([ring]) - sized) < 1e-5 and sized > 1.1,
         f'{sized} {rig.item_size([ring])}')

    c = cube('broken')
    c.hide_viewport = True
    subsurf(c)
    try:
        with rig.as_rendered():
            raise KeyError('boom')
    except KeyError:
        pass
    case('an exception inside leaves the scene as it was', state(c) == (True, False, [(True, 0, 3)], ['Scene Collection']),
         str(state(c)))


def mirrored():
    for scale in ((1.0, -1.0, 1.0), (-1.0, 1.0, 1.0), (1.0, 1.0, -0.5), (-1.0, -1.0, -1.0)):
        for parented in (False, True):
            crown = fresh()
            r = rivet()
            if parented:
                r.parent = link(bpy.data.objects.new('holder', None))
            r.scale = scale
            update()
            place.on(r, crown, 90, 0.7)
            update()
            name = f'a part scaled {scale}{" under a parent" if parented else ""}'
            point, normal = expected_hit(90, 0.7)
            # The rivet's apex is its modeled outward side, at +Z of its mesh.
            apex = r.matrix_world @ r.data.vertices[4].co
            case(f'{name} faces out', (apex - point).dot(normal) > 0.5 * abs(scale[2]) * 0.025
                 and near(r.matrix_world.translation, point), f'{apex} {point} {normal}')
            case(f'{name} keeps its signed scale', near(r.scale, Vector(scale), 1e-5), str(tuple(r.scale)))
            case(f'{name} passes', place.check([r], SIZE) == [], str(place.check([r], SIZE)))


def ties():
    """A part placed where flat faces meet is judged against any of them."""
    refusals, tried = [], 0
    for build, arounds, ups in (
            (lambda: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1), range(0, 360, 18), (0.5, 0.2764, 0.7236)),
            (lambda: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2), range(0, 360, 18), (0.5, 0.2, 0.8)),
            (lambda: bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=4), range(0, 360, 45), (0.5, 0.8536, 0.3)),
            (lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=8), range(0, 360, 45), (0.5, 0.25))):
        for around in arounds:
            for up in ups:
                for offset in (0.0, 0.05):
                    bpy.ops.wm.read_factory_settings(use_empty=True)
                    build()
                    crown = bpy.context.object
                    crown.name = 'crown'
                    r = place.on(rivet(), crown, around, up, offset=offset)
                    update()
                    tried += 1
                    found = place.check([r], 2.0)
                    if found:
                        refusals.append((len(crown.data.polygons), around, up, offset, found[0]))
    case('a part just placed on a flat-shaded edge or vertex passes', not refusals,
         f'{len(refusals)} of {tried}: {refusals[:2]}')

    for around, what in ((0.0, 'a face'), (45.0, 'an edge')):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.mesh.primitive_cylinder_add(vertices=8)
        crown = bpy.context.object
        crown.name = 'crown'
        r = place.on(rivet(), crown, around + (22.5 if what == 'a face' else 0.0), 0.5)
        update()
        at = r.matrix_world.translation.copy()
        r.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(math.radians(70), 4, 'Z') @ Matrix.Translation(-at) @ r.matrix_world
        update()
        case(f'a part on {what}, turned far from every face there, is still refused',
             refused(place.check([r], 2.0), 'rivet', 'degrees'), str(place.check([r], 2.0)))


def neck_normals():
    """A part placed on the mannequin's neck stands straight out from it anywhere: the neck is an upright cylinder."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    neck = mannequin.build().neck
    worst = 0.0
    for up in (0.1, 0.357, 0.9):
        for around in (0, 77, 180):
            r = place.on(rivet(), neck, around, up)
            update()
            a = math.radians(around)
            worst = max(worst, math.degrees(axis(r, 2).angle(Vector((math.cos(a), math.sin(a), 0.0)))))
    case('a part on the neck stands straight out from it', worst < 1.0, f'{worst:.1f} degrees off')


def mannequin_wrap():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    head = mannequin.build()
    for surface in (head.head, head.neck):
        lb = label(f'on-{surface.name}')
        try:
            place.on(lb, surface, 0, 0.5, wrap=True)
            case(f"wrap onto the mannequin's {surface.name} is refused when placing", False, 'no error')
        except ValueError as e:
            case(f"wrap onto the mannequin's {surface.name} is refused when placing",
                 'mannequin' in str(e) and 'returns' in str(e) and not lb.modifiers, str(e))


def lifts(part):
    """How far each vertex of a wrapped part's evaluated mesh stands off the frustum's side, outward."""
    ev = part.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    cos = HEIGHT / math.hypot(HEIGHT, BOTTOM - TOP)
    found = []
    for v in me.vertices:
        w = part.matrix_world @ v.co
        found.append((math.hypot(w.x, w.y) - (BOTTOM + (TOP - BOTTOM) * w.z / HEIGHT)) * cos)
    ev.to_mesh_clear()
    return found


def wrapped(scale, offset=0.02, flipped=False, mirror=(1, 1, 1)):
    """A label of one size in the world, at `scale`, wrapped onto the frustum (scaled by `mirror`) `offset` off it."""
    crown = fresh(n=2048, flipped=flipped)
    crown.scale = mirror
    lb = label()
    for v in lb.data.vertices:
        v.co.x /= abs(scale[0])
        v.co.y /= abs(scale[1])
    lb.scale = scale
    update()
    place.on(lb, crown, 0, 0.5, offset=offset, wrap=True)
    update()
    return crown, lb


def wrap_lift():
    for mirror in ((1, -1, 1), (-1, 1, 1)):
        for flipped in (False, True):
            crown, lb = wrapped((1, 1, 1), flipped=flipped, mirror=mirror)
            d = lifts(lb)
            what = f'a surface scaled {mirror}' + (' with inward normals' if flipped else '')
            case(f'on {what} a wrapped label stands outward', min(d) > 0.017 and max(d) < 0.021,
                 f'{min(d):.4f} {max(d):.4f}')
            case(f'on {what} it passes', place.check([lb], SIZE) == [], str(place.check([lb], SIZE)))
    crown, lb = wrapped((1, 1, 1))
    thick = lb.modifiers.new('Solidify', 'SOLIDIFY')
    thick.thickness, thick.offset = 0.05, 1
    with bpy.context.temp_override(object=lb, active_object=lb):
        bpy.ops.object.modifier_apply(modifier='Wrap')
        update()
        case('a wrapped label whose Wrap was applied passes, thickness and all', place.check([lb], SIZE) == [],
             str(place.check([lb], SIZE)))
    lb.location.x += 0.1
    update()
    case('and is refused once it is moved off', refused(place.check([lb], SIZE), 'label'), str(place.check([lb], SIZE)))
    for scale in ((1, 1, 1), (4, 4, 4), (0.25, 0.25, 0.25), (-4, 4, 4), (4, 4, -4), (1, 1, 4)):
        crown, lb = wrapped(scale)
        d = lifts(lb)
        case(f'a label scaled {scale} is wrapped at its offset', min(d) > 0.017 and max(d) < 0.021,
             f'{min(d):.4f} {max(d):.4f}')
        case(f'and passes, scaled {scale}', place.check([lb], SIZE) == [], str(place.check([lb], SIZE)))
    for scale in ((4, 1, 1), (1, 1, 0.25)):
        crown, lb = wrapped(scale)
        d = lifts(lb)
        off = max(abs(x - 0.02) for x in d)
        problems = place.check([lb], SIZE)
        case(f'a label scaled {scale} is at its offset or is refused', off <= 0.005 * SIZE or refused(problems, 'label', 'lift'),
             f'{min(d):.4f} {max(d):.4f} {problems}')

    crown, lb = wrapped((1, 1, 1), flipped=True)
    d = lifts(lb)
    case('on a surface with inward normals a wrapped label stands outward', min(d) > 0.017 and max(d) < 0.021,
         f'{min(d):.4f} {max(d):.4f}')
    case('and passes', place.check([lb], SIZE) == [], str(place.check([lb], SIZE)))

    for what, factor in (('lifted too far', 4.0), ('sunk under the surface', -1.0)):
        crown, lb = wrapped((1, 1, 1))
        lb.modifiers['Wrap'].offset *= factor
        lb.update_tag()
        update()
        problems = place.check([lb], SIZE)
        case(f'a wrapped label {what}, its origin still in place, is refused', refused(problems, 'label', 'lift'),
             str(problems))
    crown, lb = wrapped((1, 1, 1))
    so = lb.modifiers.new('Solidify', 'SOLIDIFY')
    so.thickness, so.offset = 0.05, 1.0
    update()
    case('a wrapped label given thickness afterward passes', place.check([lb], SIZE) == [], str(place.check([lb], SIZE)))


def main():
    crown, r = placed()
    point, normal = expected_hit(90, 0.7)
    case('the placed rivet sits where the frustum is at 90 degrees and 70% up', near(r.matrix_world.translation, point),
         f'{r.matrix_world.translation} {point}')
    case('its +Z is the surface normal', axis(r, 2).angle(normal) < math.radians(2.5))
    case('its +Y leans toward world +Z', axis(r, 1).z > 0.9, str(axis(r, 1)))
    case('the placed rivet passes', place.check([r], SIZE) == [], str(place.check([r], SIZE)))

    crown, r = placed()
    shift(r, axis(r, 2) * 0.02 * SIZE)
    case('a rivet moved out by 2% of the size is refused, naming it', refused(place.check([r], SIZE), 'rivet', 'crown', '2.0%'),
         str(place.check([r], SIZE)))

    crown, r = placed()
    shift(r, axis(r, 2) * -0.02 * SIZE)
    case('a rivet sunk by 2% of the size is refused', refused(place.check([r], SIZE), 'rivet', 'crown', '2.0%'),
         str(place.check([r], SIZE)))

    crown, r = placed()
    tilt(r, 15)
    case('a rivet turned 15 degrees off the normal is refused', refused(place.check([r], SIZE), 'rivet', 'crown', '15'),
         str(place.check([r], SIZE)))
    crown, r = placed()
    tilt(r, 4)
    case('a rivet 4 degrees off the normal passes', place.check([r], SIZE) == [], str(place.check([r], SIZE)))
    crown, r = placed()
    tilt(r, 180)
    case('a rivet turned over is refused', refused(place.check([r], SIZE), 'rivet'), str(place.check([r], SIZE)))

    crown = fresh()
    lb = place.on(label(), crown, 0, 0.5, wrap=True)
    update()
    wraps = [m for m in lb.modifiers if m.type == 'SHRINKWRAP' and m.target == crown]
    case('wrap adds a Shrinkwrap to the surface', len(wraps) == 1)
    case('a wrapped label passes', place.check([lb], SIZE) == [], str(place.check([lb], SIZE)))
    ev = lb.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    radii = []
    for v in me.vertices:
        w = lb.matrix_world @ v.co
        radii.append(math.hypot(w.x, w.y) - (BOTTOM + (TOP - BOTTOM) * w.z / HEIGHT))
    ev.to_mesh_clear()
    case('the wrapped label bends with the surface', max(abs(d) for d in radii) < 0.015, f'{min(radii):.3f} {max(radii):.3f}')

    crown, r = placed(offset=0.05)
    case('an offset lifts the part and is honored', near(r.matrix_world.translation, expected_hit(90, 0.7)[0] + expected_hit(90, 0.7)[1] * 0.05)
         and place.check([r], SIZE) == [], str(place.check([r], SIZE)))
    crown, r = placed(offset=0.05)
    shift(r, axis(r, 2) * -0.05)
    case('a part with an offset, moved onto the skin, is refused', refused(place.check([r], SIZE), 'rivet'))

    crown = fresh()
    r = rivet()
    r.scale = (2.0, 2.0, 0.5)
    update()
    place.on(r, crown, 30, 0.4)
    update()
    case('the part keeps its scale', near(r.matrix_world.to_scale(), Vector((2.0, 2.0, 0.5))), str(r.matrix_world.to_scale()))

    crown = fresh()
    crown.location = (0.4, -0.3, 2.0)
    crown.rotation_euler = (0.0, 0.0, 0.7)
    crown.scale = (1.5, 1.5, 1.5)
    update()
    r = place.on(rivet(), crown, 0, 0.5)
    update()
    p, _ = expected_hit(0, 0.5)     # the frustum is round, so its turn does not move the point
    case('on a moved, turned and scaled surface the part is on it', near(r.matrix_world.translation, p * 1.5 + Vector((0.4, -0.3, 2.0))),
         str(r.matrix_world.translation))
    case('and passes', place.check([r], SIZE * 1.5) == [], str(place.check([r], SIZE * 1.5)))

    crown, r = placed()
    shift(crown, Vector((0.0, 0.05, 0.0)))
    case('a surface moved after placement is refused', refused(place.check([r], SIZE), 'rivet', 'crown'), str(place.check([r], SIZE)))

    crown, r = placed()
    move = Matrix.Translation((1.0, 2.0, 0.3)) @ Matrix.Rotation(1.1, 4, 'Z') @ Matrix.Rotation(0.4, 4, 'X')
    crown.matrix_world, r.matrix_world = move @ crown.matrix_world, move @ r.matrix_world
    update()
    case('a surface and its part moved together pass', place.check([r], SIZE) == [], str(place.check([r], SIZE)))

    crown, r = placed()
    bpy.data.objects.remove(crown)
    update()
    case('a part whose surface is gone is refused', refused(place.check([r], SIZE), 'rivet', 'crown'), str(place.check([r], SIZE)))

    crown, r = placed()
    crown.name = 'renamed'
    case('a part whose surface was renamed is refused', refused(place.check([r], SIZE), 'rivet', 'crown'))

    crown, r = placed()
    grow = crown.modifiers.new('Displace', 'DISPLACE')
    grow.strength, grow.mid_level = 0.04, 0.0
    update()
    case('a modifier added to the surface after placement is seen', refused(place.check([r], SIZE), 'rivet'), str(place.check([r], SIZE)))

    # A thin shell: its inner face is nearer a sunk rivet than its outer one, and faces the other way.
    crown = fresh()
    crown.data.clear_geometry()
    n = 96
    verts = [(rad * math.cos(2 * math.pi * i / n), rad * math.sin(2 * math.pi * i / n), z)
             for rad, z in ((BOTTOM, 0), (TOP, HEIGHT)) for i in range(n)]
    crown.data.from_pydata(verts, [], [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)])
    solid = crown.modifiers.new('Solidify', 'SOLIDIFY')
    solid.thickness, solid.offset = 0.02, -1.0
    update()
    r = place.on(rivet(), crown, 45, 0.5)
    update()
    case('a rivet on a solidified shell passes', place.check([r], SIZE) == [], str(place.check([r], SIZE)))
    shift(r, axis(r, 2) * -0.02)
    case('a rivet sunk to the shell\'s inner face is refused', refused(place.check([r], SIZE), 'rivet'), str(place.check([r], SIZE)))

    crown = fresh(flipped=True)
    r = place.on(rivet(), crown, 90, 0.7)
    update()
    case('on a surface with inward normals the part still faces out', axis(r, 2).angle(expected_hit(90, 0.7)[1]) < math.radians(2.5))
    case('and passes', place.check([r], SIZE) == [], str(place.check([r], SIZE)))

    crown = fresh()
    r = place.on(rivet(), crown, 0, 1.0 - 1e-4)
    update()
    case('a part near the top passes', place.check([r], SIZE) == [], str(place.check([r], SIZE)))

    crown = fresh()
    for up in (1.5, -0.5):
        try:
            place.on(rivet(), crown, 0, up)
            case(f'a ray that misses (up={up}) raises, naming the surface', False, 'no error')
        except ValueError as e:
            case(f'a ray that misses (up={up}) raises, naming the surface', 'crown' in str(e), str(e))

    case('an object with no recorded surface is no problem', place.check([crown], SIZE) == [])

    as_rendered()
    mirrored()
    ties()
    neck_normals()
    mannequin_wrap()
    wrap_lift()

    print(f'{len(FAILED)} failed' if FAILED else 'all passed')
    sys.exit(1 if FAILED else 0)


main()
