"""Tune It Out card art: a wood-cabinet TV full of snow, two brass dials on its side panel, and a hand turning
the lower one."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))   # rig.py is one folder up, shared by every card
sys.dont_write_bytecode = True           # no __pycache__ beside the card folders: the art guard reads every folder there as a card's
import bpy
import rig

OUT = sys.argv[-1]
rnd = random.Random(int(os.environ.get('TUNE_SEED', '5')))
sc = rig.reset()
rig.backdrop(26, [(0.0, '#12040a'), (0.45, '#7a1f4a'), (0.7, '#3a0c26'), (1.0, '#14040c')])
rig.world((0.12, 0.03, 0.07), 0.6)
DESK = -1.6
rig.floor(DESK, rig.plastic('floor', rig.hexrgb('#4a1630'), rough=0.45), y=2)

wood = rig.plastic('wood', rig.hexrgb('#8a4a22'), rough=0.35, coat=0.4)
wood_dk = rig.plastic('wood-dark', rig.hexrgb('#5a2c12'), rough=0.4, coat=0.3)
brass = rig.plastic('brass', rig.hexrgb('#e0b040'), rough=0.18, metallic=1.0, coat=0.3)
cloth = rig.plastic('speaker', rig.hexrgb('#b9a070'), rough=0.9)
black = rig.plastic('black', (0.01, 0.01, 0.01), rough=0.5)
skin = rig.plastic('skin', rig.hexrgb('#f0b48a'), rough=0.45, coat=0.15)
cuff = rig.plastic('cuff', rig.hexrgb('#4f78c8'), rough=0.6)
ivory = rig.plastic('ivory', rig.hexrgb('#e8e0d4'), rough=0.6)

# ---- the cabinet: a wooden box on four stubby legs, a bezel, a screen with a bulging glass ----------------
CX, FZ = 0.0, DESK + 0.7            # the cabinet stands on its legs
W, H = 4.8, 3.5
FRONT = -0.7
for lx in (-2.1, 2.1):
    for ly in (-0.4, 1.6):
        rig.cone((lx, ly, DESK), (lx * 1.05, ly, FZ + 0.1), 0.2, 0.14, wood_dk, 12)
CY = FRONT + 0.75 + 0.85                 # the cabinet's front face stands 0.75 behind the glass
rig.box('cab-rear', W * 0.9, 2.6, H * 0.9, wood_dk, (CX, CY + 1.2, FZ + 0.1), bevel=0.15)
rig.box('cab', W, 1.7, H, wood, (CX, CY, FZ), bevel=0.14)
CZ = FZ + H / 2
rig.box('cab-top', W + 0.14, 1.78, 0.12, wood_dk, (CX, CY, FZ + H - 0.02), bevel=0.04)
rig.box('cab-base', W + 0.14, 1.78, 0.14, wood_dk, (CX, CY, FZ - 0.08), bevel=0.04)
# the speaker grille under the panel's dials, and the screen's bezel on the left
SX = -0.72                          # the screen's center
rig.slab('bezel', rig.rrect(3.1, 2.8, 0.4, 8), FRONT + 0.35, FRONT + 0.8, wood_dk, 0.08).location = (SX, 0, CZ + 0.05)
rig.slab('rim', rig.rrect(2.8, 2.5, 0.38, 8), FRONT + 0.2, FRONT + 0.6, black, 0.05).location = (SX, 0, CZ + 0.05)

# the snow: random cells of gray, thresholded hard, with a bright roll bar crawling up it
m, n, l, b = rig.material('snow')
tc = n.new('ShaderNodeTexCoord')
vo = n.new('ShaderNodeTexVoronoi'); vo.feature = 'F1'; vo.inputs['Scale'].default_value = 130; vo.inputs['Randomness'].default_value = 1.0
l.new(tc.outputs['Generated'], vo.inputs['Vector'])
bw = n.new('ShaderNodeRGBToBW'); l.new(vo.outputs['Color'], bw.inputs['Color'])
rp = n.new('ShaderNodeValToRGB'); rp.color_ramp.elements[0].position = 0.12; rp.color_ramp.elements[0].color = (0.01, 0.01, 0.015, 1)
rp.color_ramp.elements[1].position = 0.92; rp.color_ramp.elements[1].color = (1, 1, 1, 1)
l.new(bw.outputs['Val'], rp.inputs['Fac'])
sep = n.new('ShaderNodeSeparateXYZ'); l.new(tc.outputs['Generated'], sep.inputs[0])
bar = n.new('ShaderNodeMapRange'); bar.inputs['From Min'].default_value = 0.0; bar.inputs['From Max'].default_value = 1.0
l.new(sep.outputs['Y'], bar.inputs['Value'])
bands = n.new('ShaderNodeTexWave'); bands.wave_type = 'BANDS'; bands.bands_direction = 'Z'; bands.inputs['Scale'].default_value = 1.6; bands.inputs['Distortion'].default_value = 0.6
bands.inputs['Phase Offset'].default_value = 0.35
l.new(tc.outputs['Generated'], bands.inputs['Vector'])
bmix = n.new('ShaderNodeMix'); bmix.data_type = 'RGBA'; bmix.blend_type = 'MULTIPLY'; rig.sock(bmix.inputs, 'Factor_Float').default_value = 1.0
bramp = n.new('ShaderNodeValToRGB'); bramp.color_ramp.elements[0].color = (0.55, 0.55, 0.6, 1); bramp.color_ramp.elements[1].color = (1.15, 1.15, 1.15, 1)
l.new(bands.outputs['Fac'], bramp.inputs['Fac'])
l.new(rp.outputs['Color'], rig.sock(bmix.inputs, 'A_Color')); l.new(bramp.outputs['Color'], rig.sock(bmix.inputs, 'B_Color'))
em = n.new('ShaderNodeEmission'); em.inputs['Strength'].default_value = 1.15
l.new(rig.sock(bmix.outputs, 'Result_Color'), em.inputs['Color']); l.new(em.outputs[0], n['Material Output'].inputs['Surface'])
rig.slab('glass', rig.rrect(2.65, 2.2, 0.4, 8), FRONT + 0.0, FRONT + 0.3, m, 0.2).location = (SX, 0, CZ + 0.05)
# ---- the side panel: a speaker grille, two brass dials in sockets, a small tuning label ---------------------
PX = 1.72
rig.slab('panel', rig.rrect(1.2, 2.8, 0.18, 6), FRONT + 0.35, FRONT + 0.8, wood_dk, 0.05).location = (PX, 0, CZ + 0.05)
for i in range(7):
    rig.box('grille', 0.85, 0.05, 0.055, cloth, (PX, FRONT + 0.3, CZ - 1.3 + i * 0.1), bevel=0.01)
DIALS = [(PX, CZ + 1.0), (PX, CZ + 0.08)]
def dial(x, z, turn):
    rig.cone((x, FRONT + 0.4, z), (x, FRONT + 0.0, z), 0.5, 0.5, black, 40).rotation_euler = (math.radians(90), 0, 0)   # socket
    rig.cone((x, FRONT + 0.0, z), (x, FRONT - 0.3, z), 0.42, 0.4, brass, 48).rotation_euler = (math.radians(90), 0, 0)
    rig.cone((x, FRONT - 0.3, z), (x, FRONT - 0.36, z), 0.4, 0.3, brass, 48).rotation_euler = (math.radians(90), 0, 0)
    for k in range(24):                                                   # a knurled rim
        a = math.tau * k / 24
        rig.box('knurl', 0.05, 0.28, 0.07, brass, (x + math.cos(a) * 0.43, FRONT - 0.16, z + math.sin(a) * 0.43 - 0.035), bevel=0.01).rotation_euler = (0, -a, 0)
    # the pointer: a line of black across the face
    pt = rig.box('pointer', 0.08, 0.04, 0.36, black, (x, FRONT - 0.37, z), bevel=0.01)
    pt.location = (x - math.sin(turn) * 0.18, FRONT - 0.37, z + math.cos(turn) * 0.18 - 0.18)
    pt.rotation_euler = (0, -turn, 0)
    # tick marks around the socket
    for k in range(11):
        a = math.radians(-120 + 24 * k)
        rig.box('tick', 0.035, 0.03, 0.12, ivory, (x + math.sin(a) * 0.62, FRONT + 0.18, z + math.cos(a) * 0.62 - 0.06), bevel=0.005).rotation_euler = (0, -a, 0)
dial(*DIALS[0], math.radians(35))
dial(*DIALS[1], math.radians(-60))

# ---- the hand: a pinch on the lower dial, the arm coming up from below the cabinet's front -------------------------
dx, dz = DIALS[1]
HY = FRONT - 0.5                     # in front of the dial's face
def limb(pts, r, mat=skin, tip=True):
    rig.tube('limb', pts, r, mat, res=8)
    for p in pts: rig.ball(p, r, mat, 'joint', 14)
palm = rig.ball((dx + 0.25, HY + 0.1, dz - 0.85), 0.5, skin, 'palm', 24, scale=(0.95, 0.65, 1.15))
palm.rotation_euler = (0, math.radians(-18), 0)
# index and middle: up the dial's right side and curling over its face; ring and little tucked below
limb([(dx + 0.55, HY + 0.1, dz - 0.65), (dx + 0.6, HY, dz - 0.05), (dx + 0.38, HY - 0.1, dz + 0.32), (dx + 0.0, HY - 0.16, dz + 0.4)], 0.105)
limb([(dx + 0.3, HY + 0.1, dz - 0.62), (dx + 0.34, HY - 0.02, dz - 0.05), (dx + 0.14, HY - 0.12, dz + 0.22), (dx - 0.18, HY - 0.16, dz + 0.26)], 0.1)
limb([(dx + 0.05, HY + 0.1, dz - 0.7), (dx + 0.1, HY, dz - 0.38), (dx - 0.06, HY - 0.08, dz - 0.22)], 0.095)
limb([(dx - 0.12, HY + 0.1, dz - 0.78), (dx - 0.1, HY, dz - 0.58)], 0.085)
# the thumb comes in from the left
limb([(dx - 0.2, HY + 0.1, dz - 0.95), (dx - 0.55, HY - 0.05, dz - 0.4), (dx - 0.4, HY - 0.15, dz + 0.0), (dx - 0.1, HY - 0.2, dz + 0.1)], 0.115)
# the wrist, forearm and a shirt cuff running down out of the picture
rig.cone((dx + 0.3, HY + 0.2, dz - 1.0), (dx + 1.2, HY + 0.7, dz - 3.4), 0.38, 0.5, skin, 24)
rig.cone((dx + 0.55, HY + 0.3, dz - 1.6), (dx + 1.8, HY + 0.9, dz - 5.0), 0.5, 0.62, cuff, 24)

# ---- lights ----------------------------------------------------------------------------------------------------------
rig.area('key', (-6, -9, 6), 4.0, 2200, rgb=(1.0, 0.93, 0.85), look_at=(0, 0, 0.5))
rig.area('fill', (7, -8, 1), 4.0, 900, rgb=(1.0, 0.55, 0.75), look_at=(0, 0, 0), glossy=False)
rig.area('rim', (5, 6, 5), 4.0, 2400, rgb=(1.0, 0.4, 0.55), look_at=(0, 0, 0.5), glossy=False)
pl = bpy.data.lights.new('snowglow', 'POINT'); pl.energy = 260; pl.color = (0.85, 0.9, 1.0); pl.shadow_soft_size = 0.5
po = bpy.data.objects.new('snowglow', pl); sc.collection.objects.link(po); po.location = (SX, FRONT - 1.0, CZ - 0.4)
rig.camera(60, elev=10, target=(0, 0, 0.2))
rig.render(OUT)
