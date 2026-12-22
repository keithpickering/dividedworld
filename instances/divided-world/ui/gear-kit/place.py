"""Placing small parts on a surface, and the guard that each still sits on it.

`on` casts a ray at a named surface from outside and sets a part where it hits, turned to the surface's normal, and
records on the part where that was. `check` is the guard the builder runs before it writes a model: each recorded part
must still touch its surface and stand along its normal. Both read the surface as it renders (the rig's `as_rendered`:
every modifier at its render settings, whatever the viewport shows), so a surface changed after a part was placed on it is judged as it is now.

The frame is the families': the front is +X, +Z is up, and `around` goes from +X toward +Y. The vertical axis of a
surface is the world's vertical line through the middle of its evaluated bounds (a lathed surface's own axis).

On a part: `on_lift` (a wrapped part's distance from the surface, in scene units), `on_surface` (the surface's name), `on_point` and `on_normal` (the hit and the outward normal, in the
surface's own space, so they travel with it), `on_offset`, and `on_flipped` (1 where the surface's faces point inward).
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.append(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'gear'))

import mannequin  # noqa: E402
from rig import as_rendered  # noqa: E402  what renders is what is placed on and checked

CONTACT = 0.005         # of the item's size: how far a part's contact may be from its surface
TILT = 5.0              # degrees: how far its +Z may be from the surface's normal
MANNEQUIN = 'mannequin:'  # a record's surface that is the mannequin's, which no model holds
LIFT = 0.003            # of the surface's height: how far a wrapped detail stands off it, so the two do not fight
TIE = 1e-4              # of the item's size: faces this near to as near as the nearest all meet at the contact


def _evaluated(surface):
    """The surface's evaluated mesh in world space, to be called inside `as_rendered`: vertices, faces (as vertex indices), face normals, vertex normals
    (empty on a flat face)."""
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


def _set_mirrored(part, at, turn, size):
    """Set a mirrored part at `at` in the frame `turn`, `size` its scale in the world, facing out and still mirrored, its
    own signed scale kept. Blender's matrix setter folds a mirroring into a negative scale on every axis, which turns the
    part's +Z inward, so the channels are set apart here."""
    own = part.scale.copy()
    signs = [math.copysign(1.0, s) for s in own]
    if part.matrix_world.determinant() * own.x * own.y * own.z < 0:        # a parent mirrors it too
        signs[1] = -signs[1]
    if signs[2] < 0:                                            # its +Z is mirrored: half a turn about its own +Y
        turn = turn @ Matrix.Diagonal((-1.0, 1.0, -1.0, 1.0))
    world = Matrix.Translation(at) @ turn @ Matrix.Diagonal((*(abs(s) * n for s, n in zip(size, signs)), 1.0))
    part.matrix_world = world                                   # for the location
    bpy.context.view_layer.update()
    part.scale = own
    basis = (part.matrix_parent_inverse.inverted_safe() @ part.parent.matrix_world.inverted_safe() @ world
             if part.parent else world).to_3x3()
    rotation = basis @ Matrix.Diagonal([1.0 / (s * d) for s, d in zip(own, part.delta_scale)])
    if part.rotation_mode == 'QUATERNION':
        part.rotation_quaternion = part.delta_rotation_quaternion.inverted() @ rotation.to_quaternion()
        return
    rotation = part.delta_rotation_euler.to_matrix().inverted() @ rotation
    if part.rotation_mode == 'AXIS_ANGLE':
        axis, angle = rotation.to_quaternion().to_axis_angle()
        part.rotation_axis_angle = (angle, *axis)
    else:
        part.rotation_euler = rotation.to_euler(part.rotation_mode)


def on(part, surface, around, up, offset=0.0, wrap=False):
    """Set `part` on `surface` at `around` degrees from the front and `up`, a fraction of the way from the surface's
    lowest point to its highest: its origin at the hit plus `offset` along the normal, its +Z the normal and its +Y
    as near the world's +Z as that allows. Its scale is kept. `wrap` adds a Shrinkwrap so a flat detail bends with the
    surface (the part must be a mesh with vertices enough to bend), which must be one the model keeps, so never the
    mannequin's. A wrapped part stands `offset` (at least `LIFT` of the surface's height) off the surface, in scene units,
    whatever its scale where that is uniform, mirrored or not; scaled unevenly it may not, and `check` refuses a lift that
    is off (scale its mesh instead). A mirrored part (a negative scale) stays mirrored, its +Z still outward. Raises ValueError where the
    ray misses."""
    if wrap and surface in mannequin.made():
        raise ValueError(f'{part.name}: wrap needs a surface the family returns, and {surface.name} is the '
                         f'mannequin\'s, which the model does not hold; place it there without wrap')
    with as_rendered():
        return _on(part, surface, around, up, offset, wrap)


def _on(part, surface, around, up, offset, wrap):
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
    at = hit + normal * offset
    if min(part.scale) < 0 or part.matrix_world.determinant() < 0:
        _set_mirrored(part, at, turn, scale)
    else:
        part.matrix_world = Matrix.Translation(at) @ turn @ Matrix.Diagonal((*scale, 1.0))

    back = surface.matrix_world.inverted()
    part['on_surface'] = surface.name
    part['on_point'] = list(back @ hit)
    part['on_normal'] = list((surface.matrix_world.to_3x3().transposed() @ normal).normalized())
    part['on_offset'] = float(offset)
    part['on_flipped'] = int(flipped)
    if wrap:
        lift = max(offset, LIFT * (hi.z - lo.z))
        part['on_lift'] = float(lift)
        bpy.context.view_layer.update()
        # A Shrinkwrap's offset is in the part's own units and along the surface's normal as stored, which may point in.
        # `flipped` is judged in the world, where a mirrored surface's normals were turned round, so that is undone.
        stretch = (part.matrix_world.to_3x3() @ Vector((0.0, 0.0, 1.0))).length
        inward = flipped != (surface.matrix_world.determinant() < 0)
        _wrap(part, surface, (-lift if inward else lift) / stretch)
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
    look the way the recorded normal did count, so a part sunk through a thin shell is not passed by its inner face.
    Where faces meet (an edge or a corner of a flat-shaded surface) the part may stand along any of them. A wrapped part
    is judged also by the vertices its Shrinkwrap lays down: each within `CONTACT` of its lift from the surface. Once a
    hand has applied the Shrinkwrap those can no longer be told from its thickness, and its origin alone is judged."""
    with as_rendered():
        return _check(objects, size)


def _check(objects, size):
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
        facing = [i for i, n in enumerate(normals) if n.dot(was) > 1e-4]       # a face at right angles does not
        matrix = part.matrix_world
        z = (matrix.to_3x3() @ Vector((0.0, 0.0, 1.0))).normalized()
        contact = matrix.translation - z * part.get('on_offset', 0.0)
        tree = BVHTree.FromPolygons(verts, [faces[i] for i in facing]) if facing else None
        found = tree.find_nearest(contact) if tree else None
        if found is None or found[0] is None:
            problems.append(f'{part.name}: {name} has no face left on the side the part was placed on')
            continue
        distance = found[3]
        tilt = min(math.degrees(z.angle(_normal_at(point, facing[i], verts, faces, normals, corners)))
                   for point, _, i, _ in [found, *tree.find_nearest_range(contact, distance + TIE * size)])
        if 'on_lift' in part and any(m.type == 'SHRINKWRAP' for m in part.modifiers):
            tree = BVHTree.FromPolygons(verts, faces)
            worst = _worst_lift(part, tree, normals, part['on_lift'])
            if abs(worst - part['on_lift']) > CONTACT * size:
                problems.append(f'{part.name}: wrapped, its lift from {name} is {worst:.4f} where it should be '
                                f'{part["on_lift"]:.4f}; give it an even scale (scale its mesh), or check its Wrap')
                continue
        if distance > CONTACT * size or tilt > TILT:
            problems.append(f'{part.name}: off {name} by {100 * distance / size:.1f}% of the item\'s size '
                            f'(at most {100 * CONTACT:g}%) and {tilt:.1f} degrees from its normal (at most {TILT:g})')
    return problems


def _worst_lift(part, tree, normals, lift):
    """Of the vertices as the part's Shrinkwrap leaves them, before what gives them thickness, the distance from the
    surface (negative under it) that is farthest from `lift`. To be called inside `as_rendered`."""
    wraps = [i for i, m in enumerate(part.modifiers) if m.type == 'SHRINKWRAP']
    later = [m for m in part.modifiers[wraps[-1] + 1:] if m.show_viewport]
    for m in later:
        m.show_viewport = False
    try:
        bpy.context.view_layer.update()
        ev = part.evaluated_get(bpy.context.evaluated_depsgraph_get())
        me = ev.to_mesh()
        points = [part.matrix_world @ v.co for v in me.vertices]
        ev.to_mesh_clear()
    finally:
        for m in later:
            m.show_viewport = True
        bpy.context.view_layer.update()
    seen = []
    for point in points:
        near, _, index, distance = tree.find_nearest(point)
        seen.append(math.copysign(distance, (point - near).dot(normals[index])))
    return max(seen, key=lambda d: abs(d - lift), default=lift)
