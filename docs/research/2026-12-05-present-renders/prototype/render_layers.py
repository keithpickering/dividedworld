# Prototype (2026-12-05), a record: renders frames 0 and 4 of the unwrap as a direct reference and as the three layers (paper, ribbon, shine).
# Run: python -I render_layers.py -- ../present.blend <out-dir>   (with `pip install bpy`, Blender 5.3)
import bpy, bmesh, sys, math
from mathutils import Vector
args=sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.open_mainfile(filepath=args[0]); out=args[1]
s=bpy.context.scene
s.render.engine='CYCLES'; s.cycles.device='CPU'; s.cycles.samples=24; s.cycles.use_denoising=True
s.render.film_transparent=True; s.view_settings.view_transform='Standard'; s.view_settings.look='None'; s.render.image_settings.color_depth='16'; s.render.resolution_x=256; s.render.resolution_y=320
w=s.world; w.use_nodes=True; bg=w.node_tree.nodes['Background']; bg.inputs[0].default_value=(0.214,0.214,0.214,1); bg.inputs[1].default_value=1.0
L=bpy.data.objects['Light']; print("light",L.data.type,L.data.energy); L.data.energy*=1.6
cam=s.camera; cam.data.type='ORTHO'; cam.data.ortho_scale=5.2
tgt=Vector((0,0,1.0)); d=(cam.location-Vector((0,0,0.45))).normalized(); cam.location=tgt+d*14
cam.rotation_euler=(tgt-cam.location).to_track_quat('-Z','Y').to_euler()
dg=bpy.context.evaluated_depsgraph_get()
SEAM=0.35
def split(name):
    o=bpy.data.objects[name]
    me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data=me
    top=o.copy(); top.data=me.copy(); s.collection.objects.link(top); top.name=name+'.top'
    for ob,keep_above in ((o,False),(top,True)):
        bm=bmesh.new(); bm.from_mesh(ob.data); mw=ob.matrix_world; inv=mw.inverted()
        co=inv@Vector((0,0,SEAM)); no=(inv.to_3x3()@Vector((0,0,1))).normalized()
        bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=co,plane_no=no,clear_inner=keep_above,clear_outer=not keep_above)
        bm.to_mesh(ob.data); bm.free()
    return top
tops=[split('Cube.002'),split('Cube.003')]
lid=bpy.data.objects.new('lid',None); s.collection.objects.link(lid); lid.location=(0,0,SEAM)
bpy.context.view_layer.update()
for o in [bpy.data.objects[n] for n in ('Cube.004','Circle','Circle.002','Plane','Plane.001')]+tops:
    mw=o.matrix_world.copy(); o.parent=lid; o.matrix_world=mw
wrap=bpy.data.materials['Material'].node_tree.nodes['Principled BSDF']; rib=bpy.data.materials['Material.001'].node_tree.nodes['Principled BSDF']
def lin(h):
    c=[int(h[i:i+2],16)/255 for i in (1,3,5)]; return [(x/12.92 if x<=0.04045 else ((x+0.055)/1.055)**2.4) for x in c]+[1]
wrap.inputs['Base Color'].default_value=lin('#1f8a3c'); rib.inputs['Base Color'].default_value=lin('#f4f1e8')
# frames: (lid z offset, lid tilt deg, body squash)
F=[(0,0,1),(0,0,0.9),(0.15,-6,1.04),(0,4,0.95),(0.6,-10,1.06),(1.4,-18,1.0),(2.3,-28,1.0),(3.2,-40,1.0)]
body=[bpy.data.objects[n] for n in ('Cube','Cube.002','Cube.003')]
base=bpy.data.objects.new('base',None); s.collection.objects.link(base)
bpy.context.view_layer.update()
for o in body+[lid]:
    mw=o.matrix_world.copy(); o.parent=base; o.matrix_world=mw

import os
wrapobjs=[o for o in s.objects if o.type=='MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name=='Material']
ribobjs=[o for o in s.objects if o.type=='MESH' and o.data.materials and o.data.materials[0] and o.data.materials[0].name=='Material.001']
def setp(n,col,spec):
    n.inputs['Base Color'].default_value=col
    n.inputs['Specular IOR Level'].default_value=spec
W=(1,1,1,1);K=(0,0,0,1)
def ex(v): s.view_settings.exposure=v
passes={
 'ref':  lambda:(ex(0),setp(wrap,lin('#1f8a3c'),0.5),setp(rib,lin('#f4f1e8'),0.5),[setattr(o,'is_holdout',False) for o in wrapobjs+ribobjs]),
 'wrap': lambda:(ex(-1),setp(wrap,W,0.0),setp(rib,W,0.0),[setattr(o,'is_holdout',False) for o in wrapobjs+ribobjs]),
 'rib':  lambda:(ex(-1),setp(wrap,W,0.0),setp(rib,W,0.0),[setattr(o,'is_holdout',o in wrapobjs) for o in wrapobjs+ribobjs]),
 'gloss':lambda:(ex(0),setp(wrap,K,0.5),setp(rib,K,0.5),[setattr(o,'is_holdout',False) for o in wrapobjs+ribobjs]),
}
print('objs',[o.name for o in wrapobjs],[o.name for o in ribobjs])
for i in (0,4):
    z,t,sq=F[i]
    base.scale=(1/math.sqrt(sq),1/math.sqrt(sq),sq); base.location=(0,0,-1*(1-sq))
    lid.location=(0,0,SEAM+z); lid.rotation_euler=(math.radians(t),math.radians(t*0.4),0)
    for p,f in passes.items():
        f(); s.render.filepath=f"{out}/{p}{i}.png"; bpy.ops.render.render(write_still=True)
