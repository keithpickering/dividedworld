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

import place  # noqa: E402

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

    print(f'{len(FAILED)} failed' if FAILED else 'all passed')
    sys.exit(1 if FAILED else 0)


main()
