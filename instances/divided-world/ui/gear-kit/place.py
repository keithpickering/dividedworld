"""Placing small parts on a surface, and the guard that each still sits on it.

`on` casts a ray at a named surface from outside and sets a part where it hits, turned to the surface's normal, and
records on the part where that was. `check` is the guard the builder runs before it writes a model: each recorded part
must still touch its surface and stand along its normal. Both read the surface as Blender evaluates it, with every
modifier, so a surface changed after a part was placed on it is judged as it is now.

The frame is the families': the front is +X, +Z is up, and `around` goes from +X toward +Y. The vertical axis of a
surface is the world's vertical line through the middle of its evaluated bounds (a lathed surface's own axis).

On a part: `on_surface` (the surface's name), `on_point` and `on_normal` (the hit and the outward normal, in the
surface's own space, so they travel with it), `on_offset`, and `on_flipped` (1 where the surface's faces point inward).
"""
import math

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

CONTACT = 0.005         # of the item's size: how far a part's contact may be from its surface
TILT = 5.0              # degrees: how far its +Z may be from the surface's normal
MANNEQUIN = 'mannequin:'  # a record's surface that is the mannequin's, which no model holds
LIFT = 0.003            # of the surface's height: how far a wrapped detail stands off it, so the two do not fight


def _evaluated(surface):
    """The surface's evaluated mesh in world space: vertices, faces (as vertex indices), face normals, vertex normals
    (empty on a flat face)."""
    bpy.context.view_layer.update()
    ev = surface.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    m = surface.matrix_world
    turn = m.to_3x3().inverted_safe().transposed()      # normals turn by the inverse transpose
    mirrored = -1.0 if m.to_3x3().determinant() < 0 else 1.0
    verts = [m @ v.co for v in me.vertices]
    faces = [tuple(p.vertices) for p in me.polygons]
    normals = [(turn @ p.normal).normalized() * mirrored for p in me.polygons]
    corner = [(turn @ v.vector).normalized() * mirrored for v in me.vertex_normals]
    smooth = [p.use_smooth for p in me.polygons]
    ev.to_mesh_clear()
    return verts, faces, normals, [[corner[i] for i in f] if s else [] for f, s in zip(faces, smooth)]


def _normal_at(point, index, verts, faces, normals, corners):
    """The surface's normal at a point of face `index`: blended from the face's corners where it is smooth."""
    if not corners[index]:
        return normals[index]
    f = faces[index]
    total = Vector()
    for i, vi in enumerate(f):
        total += corners[index][i] * (1.0 / ((verts[vi] - point).length + 1e-9))
    return total.normalized()


def on(part, surface, around, up, offset=0.0, wrap=False):
    """Set `part` on `surface` at `around` degrees from the front and `up`, a fraction of the way from the surface's
    lowest point to its highest: its origin at the hit plus `offset` along the normal, its +Z the normal and its +Y
    as near the world's +Z as that allows. Its scale is kept. `wrap` adds a Shrinkwrap so a flat detail bends with the
    surface (the part must be a mesh with vertices enough to bend). Raises ValueError where the ray misses."""
    if wrap and part.type != 'MESH':
        raise ValueError(f'{part.name}: wrap needs a mesh, so convert this {part.type.lower()} first')
    verts, faces, normals, corners = _evaluated(surface)
    if not faces:
        raise ValueError(f'{surface.name} has no faces to place {part.name} on')
    lo = Vector([min(v[i] for v in verts) for i in range(3)])
    hi = Vector([max(v[i] for v in verts) for i in range(3)])
    height = lo.z + up * (hi.z - lo.z)
    a = math.radians(around)
    out = Vector((math.cos(a), math.sin(a), 0.0))
    reach = (hi - lo).length + 1.0
    start = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, height)) + out * reach
    hit, _, index, _ = BVHTree.FromPolygons(verts, faces).ray_cast(start, -out, reach * 2)
    if hit is None:
        raise ValueError(f'{part.name}: no {surface.name} at around {around:g}, up {up:g}; the ray missed')
    normal = _normal_at(hit, index, verts, faces, normals, corners)
    flipped = normals[index].dot(out) < 0          # the ray came from outside, so the outward normal looks back along it
    if flipped:
        normal = -normal

    z = normal
    lean = Vector((0.0, 0.0, 1.0))
    if abs(z.dot(lean)) > 0.999:                   # facing straight up or down, "up" on the part is toward the back
        lean = Vector((-1.0, 0.0, 0.0))
    y = (lean - z * lean.dot(z)).normalized()
    x = y.cross(z)
    bpy.context.view_layer.update()
    scale = part.matrix_world.to_scale()
    turn = Matrix((x, y, z)).transposed().to_4x4()
    part.matrix_world = Matrix.Translation(hit + normal * offset) @ turn @ Matrix.Diagonal((*scale, 1.0))

    back = surface.matrix_world.inverted()
    part['on_surface'] = surface.name
    part['on_point'] = list(back @ hit)
    part['on_normal'] = list((surface.matrix_world.to_3x3().transposed() @ normal).normalized())
    part['on_offset'] = float(offset)
    part['on_flipped'] = int(flipped)
    if wrap:
        _wrap(part, surface, max(offset, LIFT * (hi.z - lo.z)))
    bpy.context.view_layer.update()
    return part


def _wrap(part, surface, lift):
    """A Shrinkwrap that lays the part's vertices on the surface along the part's own Z. It goes before the part's
    Solidify or Bevel, so a sheet is laid down first and given its thickness after."""
    mod = part.modifiers.new('Wrap', 'SHRINKWRAP')
    mod.target = surface
    mod.wrap_method = 'PROJECT'
    mod.wrap_mode = 'ABOVE_SURFACE'
    mod.use_project_x = mod.use_project_y = False
    mod.use_project_z = True
    mod.use_positive_direction = mod.use_negative_direction = True
    mod.offset = lift
    first = next((i for i, m in enumerate(part.modifiers) if m.type in {'SOLIDIFY', 'BEVEL'}), None)
    if first is not None:
        part.modifiers.move(len(part.modifiers) - 1, first)


def check(objects, size):
    """One problem for each recorded part among `objects` that is off its surface; `size` is the item's, as the rig
    measures it. A part is off where its contact point (its origin, less its offset along its own +Z) is more than
    `CONTACT` of the size from the surface, or its +Z more than `TILT` degrees from the normal there. Only faces that
    look the way the recorded normal did count, so a part sunk through a thin shell is not passed by its inner face."""
    problems = []
    surfaces = {}
    for part in objects:
        name = part.get('on_surface')
        if name is None or name.startswith(MANNEQUIN):      # the builder checked those while it had the mannequin
            continue
        surface = bpy.context.scene.objects.get(name)
        if surface is None:
            problems.append(f'{part.name}: its surface {name} is not in the model')
            continue
        if name not in surfaces:
            surfaces[name] = _evaluated(surface)
        verts, faces, normals, corners = surfaces[name]
        if part.get('on_flipped'):
            normals = [-n for n in normals]
            corners = [[-n for n in c] for c in corners]
        was = surface.matrix_world.to_3x3().inverted_safe().transposed() @ Vector(part['on_normal'])
        was.normalize()
        facing = [i for i, n in enumerate(normals) if n.dot(was) > 0]
        matrix = part.matrix_world
        z = (matrix.to_3x3() @ Vector((0.0, 0.0, 1.0))).normalized()
        contact = matrix.translation - z * part.get('on_offset', 0.0)
        found = BVHTree.FromPolygons(verts, [faces[i] for i in facing]).find_nearest(contact) if facing else None
        if found is None or found[0] is None:
            problems.append(f'{part.name}: {name} has no face left on the side the part was placed on')
            continue
        point, _, index, distance = found
        index = facing[index]
        tilt = math.degrees(z.angle(_normal_at(point, index, verts, faces, normals, corners)))
        if distance > CONTACT * size or tilt > TILT:
            problems.append(f'{part.name}: off {name} by {100 * distance / size:.1f}% of the item\'s size '
                            f'(at most {100 * CONTACT:g}%) and {tilt:.1f} degrees from its normal (at most {TILT:g})')
    return problems
