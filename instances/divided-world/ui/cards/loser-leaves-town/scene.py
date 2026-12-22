"""Loser Leaves Town card art: a battered suitcase with a boot print on it, stood in the road at the town limits, a
luchador's mask caught in its lid. The sign behind it is the kind that needs no words, a town with a red bar through it, and
the town is still lit at the end of the road."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))   # rig.py is one folder up, shared by every card
sys.dont_write_bytecode = True           # no __pycache__ beside the card folders: the art guard reads every folder there as a card's
import bpy
from mathutils import Vector
import rig

OUT = sys.argv[-1]
rnd = random.Random(int(os.environ.get('TOWN_SEED', '7')))
sc = rig.reset()
G = -0.45                                # the road

# ---- the night, with the town's glow along the foot of it ------------------------------------------
rig.backdrop(70, [(0.0, '#ff3d7f'), (0.50, '#ff3d7f'), (0.535, '#c81e6a'), (0.59, '#6a1048'), (0.68, '#2c0826'), (1.0, '#120312')]).scale = (160, 120, 1)
star = rig.glow('star', (1.0, 0.85, 0.95), 1.3)
for i in range(26):
    rig.ball((rnd.uniform(-15, 15), 66, rnd.uniform(16, 30)), rnd.uniform(0.05, 0.13), star, 'star', 8)

# ---- the road back to town ---------------------------------------------------------------------------
rig.floor(G - 0.03, rig.plastic('ground', rig.hexrgb('#7a1048'), rough=0.7), 200, 40)
rm, rn, rl, rb = rig.material('road')
noise = rn.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 60; noise.inputs['Detail'].default_value = 6
rl.new(rig.mix_color(rn, rl, noise.outputs['Fac'], rig.hexrgb('#1c0a1e'), rig.hexrgb('#4a2446')), rb.inputs['Base Color'])
bump = rn.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.12; rl.new(noise.outputs['Fac'], bump.inputs['Height']); rl.new(bump.outputs['Normal'], rb.inputs['Normal'])
rb.inputs['Roughness'].default_value = 0.28
def ground(name, x, y, w, d, mat, lift):
    bpy.ops.mesh.primitive_plane_add(size=1, location=(x, y, G + lift)); o = bpy.context.object; o.name = name; o.scale = (w, d, 1); o.data.materials.append(mat)
ground('road', 0, 20, 7.6, 80, rm, 0)
paint = rig.plastic('paint', rig.hexrgb('#ffd21c'), rough=0.5)
edge = rig.plastic('edge', rig.hexrgb('#ffe6f0'), rough=0.5)
for sx in (-1, 1): ground('edge', sx * 3.45, 20, 0.14, 80, edge, 0.01)
for k in range(16): ground('dash', 0, -5.6 + 3.4 * k, 0.26, 1.8, paint, 0.01)

# ---- the town: small, and every building on the sign is in it -----------------------------------------
wall = [rig.plastic('wall', rig.hexrgb(h), rough=0.6) for h in ('#3a1040', '#4c1448', '#2e0c36')]
lit = [rig.glow('lit', rig.hexrgb(h), s) for h, s in (('#ffd76a', 1.6), ('#ffe9b0', 1.5), ('#6af0ff', 1.3))]
TOWN = 36.0
def building(x, w, h, y, roof=None):
    """A block; `roof` is a pitched one's height."""
    top = [(w / 2, h), (0, h + roof), (-w / 2, h)] if roof else [(w / 2, h), (-w / 2, h)]
    o = rig.slab('house', [(-w / 2, 0), (w / 2, 0)] + top, -1, 1, rnd.choice(wall), 0.05); o.location = (x, y, G)
    cols, rows = max(1, int(w / 0.72)), max(1, int((h - 0.3) / 0.85))
    for i in range(cols):
        for j in range(rows):
            if rnd.random() < 0.72:
                o = rig.slab('window', rig.rrect(0.34, 0.44, 0.02, 1), -0.02, 0.02, rnd.choices(lit, (6, 3, 1))[0], 0.005)
                o.location = (x + (i + 0.5 - cols / 2) * w / cols, y - 1.05, G + h - 0.5 - j * 0.85)
for x, w, h, roof in ((-14.6, 2.6, 2.4, 1.2), (-12.1, 2.0, 4.0, 0), (-9.7, 2.6, 2.6, 1.3), (-4.9, 1.5, 3.6, 3.2), (-2.6, 2.7, 3.0, 1.3), (0.0, 2.2, 4.0, 0),
                      (2.4, 2.4, 2.6, 1.2), (4.7, 2.0, 4.2, 0), (7.1, 2.6, 2.6, 1.3), (9.6, 2.2, 3.8, 0), (12.0, 2.4, 2.4, 1.2), (14.4, 2.2, 3.4, 0)):
    building(x, w, h, TOWN + rnd.uniform(0, 2), roof)
tank = rig.plastic('tank', rig.hexrgb('#6a1c5c'), rough=0.4)                                 # the water tower
TX, TY = -7.3, TOWN + 1
for sx in (-1, 1): rig.cone((TX + sx * 0.95, TY, G), (TX + sx * 0.7, TY, G + 4.1), 0.1, 0.1, tank, 10)
for a, b in ((0.4, 2.1), (2.1, 3.9)):
    for sx in (-1, 1): rig.cone((TX + sx * 0.9, TY, G + a), (TX - sx * 0.8, TY, G + b), 0.05, 0.05, tank, 8)
rig.lathe('tank', [(0.5, 3.8), (1.15, 4.15), (1.2, 5.6), (1.25, 5.65), (0.12, 6.5)], tank, (TX, TY, G), 40)
rig.ball((TX, TY, G + 6.65), 0.2, rig.glow('beacon', rig.hexrgb('#ff2a3a'), 3.0), 'beacon', 16)

# ---- the sign: a town, crossed out ------------------------------------------------------------------
white = rig.plastic('sign', (0.95, 0.9, 0.93), rough=0.3)
ink = rig.plastic('ink', rig.hexrgb('#1c0418'), rough=0.4)
red = rig.plastic('red', rig.hexrgb('#f0102c'), rough=0.25)
steel = rig.plastic('steel', (0.7, 0.66, 0.72), rough=0.2, metallic=1.0)
SW, SH = 3.1, 2.0
def layer(name, outline, front, mat): return rig.slab(name, outline, -front, -front + 0.05, mat, 0.008)
sign = [rig.slab('panel', rig.rrect(SW, SH, 0.22), -0.05, 0.05, white, 0.02),
        layer('border', rig.rrect(SW - 0.14, SH - 0.14, 0.17), 0.06, ink),
        layer('field', rig.rrect(SW - 0.32, SH - 0.32, 0.1), 0.07, white)]
B = -SH / 2 + 0.36                       # the little town on it: two houses, a steeple and a block
for o in ([(-1.12, 0), (-0.55, 0), (-0.55, 0.42), (-0.835, 0.74), (-1.12, 0.42)],
          [(-0.47, 0), (-0.12, 0), (-0.12, 0.62), (-0.295, 1.25), (-0.47, 0.62)],
          [(-0.04, 0), (0.42, 0), (0.42, 0.88), (-0.04, 0.88)],
          [(0.5, 0), (1.12, 0), (1.12, 0.4), (0.81, 0.7), (0.5, 0.4)]):
    sign.append(layer('town', [(a, b + B) for a, b in o], 0.08, ink))
L = math.hypot(SW - 0.34, SH - 0.34)
bar = layer('bar', rig.rrect(L - 0.12, 0.23, 0.02), 0.1, red); bar.rotation_euler.y = -math.atan2(SH - 0.34, SW - 0.34); sign.append(bar)
for sx in (-1, 1):
    sign.append(rig.cone((sx * 1.0, 0.13, -5.0), (sx * 1.0, 0.13, SH / 2 - 0.12), 0.075, 0.075, steel, 20))
    for sz in (-1, 1): sign.append(rig.ball((sx * 1.0, -0.07, sz * (SH / 2 - 0.105)), 0.045, steel, 'bolt', 12))
rig.group(sign, loc=(0.95, 3.2, 2.98), rot=(0, 5, -8), scale=0.86)

# ---- the suitcase ------------------------------------------------------------------------------------
sm, sn, sl, sb = rig.material('case')
scuff = sn.new('ShaderNodeTexNoise'); scuff.inputs['Scale'].default_value = 2.2; scuff.inputs['Detail'].default_value = 9; scuff.inputs['Roughness'].default_value = 0.7
ramp = sn.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position = 0.565; ramp.color_ramp.elements[1].position = 0.66
tc = sn.new('ShaderNodeTexCoord'); sl.new(tc.outputs['Object'], scuff.inputs['Vector'])
sl.new(scuff.outputs['Fac'], ramp.inputs['Fac'])
sl.new(rig.mix_color(sn, sl, ramp.outputs['Color'], rig.hexrgb('#ff2f78'), rig.hexrgb('#a01048')), sb.inputs['Base Color'])
sb.inputs['Roughness'].default_value = 0.22; sb.inputs['Coat Weight'].default_value = 0.6
def dented(o):
    """Years of baggage handlers: the panel remeshed, then pushed in here and there."""
    t = bpy.data.textures.new('dents', 'CLOUDS'); t.noise_scale = 0.8; t.noise_depth = 0
    md = o.modifiers.new('mesh', 'REMESH'); md.mode = 'VOXEL'; md.voxel_size = 0.03; md.use_smooth_shade = True
    md = o.modifiers.new('dents', 'DISPLACE'); md.texture = t; md.mid_level = 0.75; md.strength = 0.18
    return o
cream, cn, cl, cb = rig.material('cap')     # the corners, rubbed
rub = cn.new('ShaderNodeTexNoise'); rub.inputs['Scale'].default_value = 5; rub.inputs['Detail'].default_value = 8
cr = cn.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].position = 0.54; cr.color_ramp.elements[1].position = 0.62; cl.new(rub.outputs['Fac'], cr.inputs['Fac'])
cl.new(rig.mix_color(cn, cl, cr.outputs['Color'], rig.hexrgb('#ffe2c0'), rig.hexrgb('#cc9880')), cb.inputs['Base Color']); cb.inputs['Roughness'].default_value = 0.35
gold = rig.plastic('gold', rig.hexrgb('#ffc21c'), rough=0.14, metallic=0.7)
belt = rig.plastic('belt', rig.hexrgb('#5a1a30'), rough=0.35)
mud = rig.plastic('mud', rig.hexrgb('#2c0a1c'), rough=0.8)
teal = rig.plastic('mask', rig.hexrgb('#12c4c8'), rough=0.22, coat=1.0)
CW, CH, CD = 3.3, 2.3, 0.55              # the case: CD is its depth each side of the seam
case = [dented(rig.slab('lid', rig.rrect(CW, CH, 0.3), -CD, -0.04, sm, 0.12)), dented(rig.slab('back', rig.rrect(CW, CH, 0.3), 0.04, CD, sm, 0.12)),
        rig.slab('seam', rig.rrect(CW + 0.04, CH + 0.04, 0.32), -0.045, 0.045, gold, 0.02)]
for sx in (-1, 1):
    for sz in (-1, 1):                   # corner caps
        r = 0.62; pts = [(math.cos(a) * 0.32, math.sin(a) * 0.32) for a in (math.pi / 2 * j / 8 for j in range(9))]
        cx, cz = CW / 2 + 0.02 - 0.32, CH / 2 + 0.02 - 0.32
        out = [(cx + a, cz + b) for a, b in pts] + [(cx + 0.32 - r, cz + 0.32)] + [(cx + 0.32 - r * math.cos(a), cz + 0.32 - r * math.sin(a)) for a in (math.pi / 2 * j / 8 for j in range(1, 9))]
        for y0, y1 in ((-CD - 0.03, -0.06), (0.06, CD + 0.03)):
            case.append(rig.slab('cap', [(sx * a, sz * b) for a, b in out], y0, y1, cream, 0.05))
    case.append(rig.slab('belt', rig.rrect(0.3, CH + 0.1, 0.05), -CD - 0.05, CD + 0.05, belt, 0.03)); case[-1].location.x = sx * 0.88
    case.append(rig.tube('buckle', [(sx * 0.88 + a, -CD - 0.08, 0.42 + b) for a, b in rig.rrect(0.44, 0.34, 0.06) + rig.rrect(0.44, 0.34, 0.06)[:1]], 0.04, gold, res=5))
    case.append(rig.tube('pin', [(sx * 0.88, -CD - 0.1, 0.42), (sx * 0.88, -CD - 0.1, 0.6)], 0.03, gold))
    case.append(rig.ball((sx * 0.42, 0, CH / 2 + 0.06), 0.13, gold, 'mount', 20))
case.append(rig.tube('handle', [(math.cos(a) * 0.42, 0, CH / 2 + 0.08 + math.sin(a) ** 0.6 * 0.38) for a in (math.pi * j / 24 for j in range(25))], 0.085, belt, res=6))

# the boot that saw it off: a sole and a heel, their treads left bare
boot = []
def sole(z):
    """The sole's two edges at a height: full at the ball, pinched at the arch, round at the toe."""
    toe = math.sqrt(max(0.0, 1 - max(0.0, (z - 0.4) / 0.5) ** 2)); arch = 0.13 * math.exp(-((z + 0.28) / 0.22) ** 2)
    return -0.37 * toe + arch * 0.3, 0.36 * toe - arch
def tread(z0, z1):
    zs = [z0 + (z1 - z0) * k / 6 for k in range(7)]
    boot.append(rig.slab('tread', [(sole(z)[1], z) for z in zs] + [(sole(z)[0], z) for z in reversed(zs)], -0.012, 0.012, mud, 0.004))
for k in range(7): tread(-0.36 + 0.178 * k, -0.24 + 0.178 * k)
for z, w, h in ((-0.58, 0.56, 0.13), (-0.76, 0.58, 0.13), (-0.93, 0.46, 0.11)):
    boot.append(rig.slab('heel', rig.rrect(w, h, 0.05), -0.012, 0.012, mud, 0.004)); boot[-1].location.z = z
for o in boot: o.visible_shadow = False      # it is mud on the case: over a dent it must not cast one
print_ = rig.group(boot, loc=(0.1, -CD - 0.012, -0.03), rot=(0, 16, 0), scale=1.0)
# a cross of tape stuck on the case
tape = rig.plastic('tape', rig.hexrgb('#ffe9d8'), rough=0.6)
patch = []
for a in (-38, 42):
    t = rig.slab('tape', rig.rrect(0.62, 0.17, 0.02), -0.012, 0.012, tape, 0.005); t.rotation_euler.y = math.radians(a); t.location.y = -0.006 * (a > 0); patch.append(t)
patch = rig.group(patch, loc=(1.33, -CD - 0.012, 0.12))

# the mask packed in it, caught in the lid by the crown: a luchador's, emptied, its eyes drooping
hole = rig.plastic('hole', (0.02, 0.01, 0.03), rough=0.7)
lace = rig.plastic('lace', (1.0, 0.95, 0.9), rough=0.5)
MW, MH = 0.52, 0.78
outline = [(MW * math.cos(a) * (1.0 + 0.06 * math.sin(a)), MH * math.sin(a) - 0.05 * math.cos(3 * a)) for a in (math.tau * j / 48 for j in range(48))]
mask = [rig.slab('mask', outline, -0.1, 0.06, teal, 0.075)]
EYE = [(-0.17, 0.06), (-0.05, 0.11), (0.09, 0.07), (0.2, -0.09), (0.07, -0.1), (-0.1, -0.06)]
for sx in (-1, 1):
    for mat, k, lift in ((gold, 1.5, 0.1), (hole, 1.02, 0.12)):
        o = rig.slab('eye', [(sx * a * k, b * k) for a, b in EYE], -lift - 0.012, -lift + 0.012, mat, 0.008); o.location = (sx * 0.24, 0, 0.12); o.rotation_euler.y = sx * 0.28; mask.append(o)
frown = lambda t, k: (t * 0.21 * k, -0.115, -0.34 - 0.09 * t * t)
mask += [rig.tube('mouth-trim', [frown(j / 8 - 1, 1.1) for j in range(17)], 0.075, gold, res=5),
         rig.tube('mouth', [tuple(Vector(frown(j / 8 - 1, 0.95)) + Vector((0, -0.045, 0))) for j in range(17)], 0.04, hole, res=5)]
for sx in (-1, 1):                       # its laces, undone
    mask.append(rig.tube('lace', [(sx * (0.3 + 0.05 * math.sin(t * 6 + sx)), -0.02, -0.62 - (0.62 + 0.12 * sx) * t) for t in (j / 16 for j in range(17))], 0.022, lace, res=4))
mask.append(rig.slab('star', rig.star(5, 0.17, 0.075), -0.125, -0.09, gold, 0.008)); mask[-1].location.z = 0.5
mask = rig.group(mask, loc=(-0.98, -CD - 0.13, CH / 2 - 0.6), rot=(0, 7, 0))
# its crown, over the edge and into the seam
def crown():
    import bmesh
    bm = bmesh.new(); rows = []
    for j in range(17):
        a = math.pi / 2 * j / 16; w = 0.36 + 0.06 * j / 16
        rows.append([bm.verts.new((-0.92 + w * (i / 6 - 1), 0.0 - (CD + 0.13) * math.sin(a), CH / 2 - 0.12 + 0.24 * math.cos(a) - 0.2 * (i / 6 - 1) ** 2 * math.sin(a) + 0.008 * math.sin(i * 1.9))) for i in range(13)])
    for a, b in zip(rows, rows[1:]):
        for i in range(12): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    me = bpy.data.meshes.new('crown'); bm.to_mesh(me); bm.free()
    for f in me.polygons: f.use_smooth = True
    o = bpy.data.objects.new('crown', me); sc.collection.objects.link(o); me.materials.append(teal); o.modifiers.new('thick', 'SOLIDIFY').thickness = 0.06
    return o
SIZE = 0.92
SIT = Vector((-0.55, -0.3, G + CH / 2 * SIZE + 0.05))
rig.group(case + [print_, patch, mask, crown()], loc=SIT, rot=(0, -3, 20), scale=SIZE)

# ---- light: a streetlamp out of frame over the case, the town behind -----------------------------------
sp = bpy.data.lights.new('lamp', 'SPOT'); sp.energy = 3000; sp.color = (1.0, 0.86, 0.8); sp.spot_size = math.radians(48); sp.spot_blend = 0.6; sp.shadow_soft_size = 0.35
so = bpy.data.objects.new('lamp', sp); sc.collection.objects.link(so); so.location = (-4.5, -6.5, 8.5)
so.rotation_euler = (Vector((0, 0.3, 0.6)) - so.location).to_track_quat('-Z', 'Y').to_euler()
rig.area('front', (3, -10, 4), 6.0, 420, rgb=(1.0, 0.75, 0.88), look_at=(0, 0, 0.5))
rig.area('sign', (3, -4, 5), 2.5, 260, look_at=(0.95, 3.2, 2.98), glossy=False)
rig.area('rim', (4, 7, 5), 4.0, 900, rgb=(1.0, 0.3, 0.6), look_at=(-0.5, 0, 0.5), glossy=False)
rig.world((0.35, 0.06, 0.2), 0.35)
rig.camera(60, elev=8)
rig.render(OUT)
