# Builds the "I Really Wish I Weren't Here Right Now!" button's model.blend: a pin-back button facing +X, its printed face a packed texture.
import bpy, bmesh, math, sys
from mathutils import Matrix
face_png, out = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
R = 1.0          # the button's radius
T = 0.16         # from the back plane to the rim's crown
DOME = 0.12      # how far the middle of the face rises above the rim's crown
TILT = 15        # degrees the button leans back, top away from the viewer, as a pin leans on a chest: the rig's light is high, so an upright face catches little of it
SEG = 192
# The profile, (radius, x), from the back's middle round the rolled edge to the face's middle.
prof = [(0.0, -T * 0.25), (0.90 * R, -T * 0.25)]
for i in range(1, 13):  # the rolled edge: a quarter-plus arc from the back round to the front
    a = -math.pi / 2 + math.pi * 0.95 * i / 12
    prof.append((0.90 * R + 0.10 * R * math.cos(a), T * 0.375 + (T * 0.625) * math.sin(a)))
r_edge, x_edge = prof[-1]
for i in range(1, 25):  # the dome, from the edge in to the middle
    r = r_edge * (1 - i / 24)
    prof.append((r, x_edge + DOME * (1 - (r / r_edge) ** 2)))
prof[-1] = (0.0, prof[-1][1])
bm = bmesh.new()
n = len(prof)
back = bm.verts.new((prof[0][1], 0, 0))
front = bm.verts.new((prof[-1][1], 0, 0))
rings = []
for k in range(SEG):
    t = 2 * math.pi * k / SEG
    rings.append([bm.verts.new((x, r * math.cos(t), r * math.sin(t))) for r, x in prof[1:-1]])
m = n - 2
for k in range(SEG):
    a, b = rings[k], rings[(k + 1) % SEG]
    bm.faces.new((back, b[0], a[0]))
    for j in range(m - 1):
        bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
    bm.faces.new((a[m - 1], b[m - 1], front))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
uv = bm.loops.layers.uv.new('UVMap')
S = 1.0 / (2 * r_edge / 0.80)  # the dome's edge lands on the texture's printable circle (0.80 of its half-width)
for f in bm.faces:
    for l in f.loops:
        co = l.vert.co
        l[uv].uv = (0.5 + co.y * S, 0.5 + co.z * S)
bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(-TILT), 3, 'Y'))
me = bpy.data.meshes.new('button')
bm.to_mesh(me)
bm.free()
for p in me.polygons:
    p.use_smooth = True
ob = bpy.data.objects.new('button', me)
bpy.context.scene.collection.objects.link(ob)
# The material: printed paper under a glossy film.
mat = bpy.data.materials.new('button face')
mat.use_nodes = True
nt = mat.node_tree
bsdf = nt.nodes['Principled BSDF']
img = bpy.data.images.load(face_png)
img.pack()
tex = nt.nodes.new('ShaderNodeTexImage')
tex.image = img
tex.interpolation = 'Cubic'
nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
bsdf.inputs['Roughness'].default_value = 0.18
bsdf.inputs['Coat Weight'].default_value = 1.0     # the film a pin's face is pressed under: a full, hard clear coat
bsdf.inputs['Coat Roughness'].default_value = 0.04
bsdf.inputs['Coat IOR'].default_value = 1.6
me.materials.append(mat)
piv = bpy.data.objects.new('pivot', None)
piv.location = (0.0, 0.0, 0.0)
bpy.context.scene.collection.objects.link(piv)
bpy.ops.wm.save_as_mainfile(filepath=out, compress=True)
