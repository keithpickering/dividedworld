"""
A reference, not a piece of the plan's art: the chair as a solid (round tubes, sheet with thickness), rendered at two poses in the page's
oblique view, to show what a true mesh would look like beside the flat pieces. python -I solid.py -- <out-dir>
"""
import bpy, math, os, sys, importlib.util
from mathutils import Matrix, Vector
argv = sys.argv[sys.argv.index('--') + 1:]
here = os.path.dirname(os.path.abspath(__file__))
sys.argv = [sys.argv[0], '--', argv[0], '--only', 'none', '--samples', '96']
spec = importlib.util.spec_from_file_location('bake', os.path.join(here, 'bake.py')); B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)
sc, M = B.sc, B.M
sun = bpy.data.objects['sun']; sun.data.energy = 2.2; sun.data.angle = math.radians(12)
sun.rotation_euler = (-Vector((-0.42, 0.62, 0.66))).to_track_quat('-Z', 'Y').to_euler()

def chair(fold):
    root = bpy.data.objects.new('chair', None); sc.collection.objects.link(root)
    def own(o, parent=root): o.parent = parent; return o
    own(B.pipe('back', B.arch(43, 88.5, 6.5), 1.5, M['chrome'])).location = (0, -0.75, 0)
    for x in (-21.5, 21.5): own(B.pipe('foot', [(x, -45), (x, -40.8)], 1.75, M['rubber']))
    rest = own(B.slab('rest', B.rrect(42, 26, 5), -0.6, 0.6, M['enamel'], bevel=0.5)); rest.location = (0, 32, 1)
    hinge = bpy.data.objects.new('hinge', None); sc.collection.objects.link(hinge); own(hinge); hinge.location = (0, 13, 0)
    seat = bpy.data.objects.new('seat', None); sc.collection.objects.link(seat); own(seat, hinge); seat.rotation_euler = (math.radians(-88 * fold), 0, 0)
    s = own(B.slab('pan', B.rrect(42, 38, 5), -0.7, 0.7, M['enamel'], bevel=0.6), seat); s.location = (0, -19, 2)
    for y in (-6.5, 6.5): own(B.slab('rib', B.rrect(26, 2.2, 1.1), 0.6, 1.1, M['enamel'], bevel=0.3, at=(0, -19 + y)), seat).location.z = 2
    rear = bpy.data.objects.new('rear', None); sc.collection.objects.link(rear); own(rear, hinge); rear.rotation_euler = (math.radians(32 * fold), 0, 0)
    own(B.pipe('legs', B.arch(39, 56.5, 6.5), 1.5, M['chrome']), rear).location = (0, -29.75, -2)
    for x in (-19.5, 19.5): own(B.pipe('foot', [(x, -58), (x, -53.8), ], 1.75, M['rubber'], z=-2), rear)
    return root

cam = sc.camera
def shot(name, w, h, fold, euler, floor):
    B.clear()
    c = chair(fold); c.rotation_euler = [math.radians(a) for a in euler]
    if floor:
        bpy.context.view_layer.update()
        low = min((o.matrix_world @ Vector(p)).y for o in bpy.data.objects if o.type in ('MESH', 'CURVE') for p in o.bound_box)
        f = B.box('floor', 0, low - 1.6, 400, 1, -200, 200, bpy.data.materials.new('none')); f.is_shadow_catcher = True
    # the page's oblique view: straight on, looking a little down on the floor
    tilt = math.radians(11.5)
    cam.rotation_euler = (-tilt, 0, 0); cam.location = (0, 300 * math.sin(tilt) + (low + 14 if floor else 0), 300 * math.cos(tilt))
    B.shoot(sc, name, w, h, quality=92)

shot('solid-flight', 120, 120, 1.0, (-38, 28, -34), False)
shot('solid-rest', 150, 60, 0.0, (-90, 24, 0), True)
