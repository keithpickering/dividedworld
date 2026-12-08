"""Divided World's coin, the emblem of its card back, built once for every scene that shows it: the card back
(scene.py) and the throbber (../throbber/scene.py). It is the rim cone, the white board half above, the violet glass
half below, the cyan seam bar with its pale row between them, two dots, and the edge tube, standing on the xz plane
with its face toward -y. A real coin has two faces, so `two_faced=True` mirrors the face (the halves, the seam and the
dots) onto +y as well: the throbber turns the coin and needs its back, and the card back, which never shows it, does not.
The rig (../cards/rig.py) is the cards' own."""
import sys, os, math
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'cards'))   # the rig the card scenes share
sys.dont_write_bytecode = True
import rig

R = 1.65; TH = 0.32                      # the coin's radius and thickness, in scene units

def build_coin(two_faced=False):
    """Build the coin at the origin and return its parts (a list of objects) for rig.group to move and turn as one."""
    rim = rig.plastic('rim', rig.hexrgb('#07050d'), rough=0.15, coat=1.0)
    white = rig.plastic('board', (0.95, 0.95, 0.97), rough=0.12, coat=1.0)
    vm, vn, vl, vb = rig.material('glass')                           # the glass half: dark at the seam, bright violet at the foot, as the coin's own drawing
    vt = vn.new('ShaderNodeTexCoord'); vs = vn.new('ShaderNodeSeparateXYZ'); vr = vn.new('ShaderNodeMapRange'); vc = vn.new('ShaderNodeValToRGB')
    vr.inputs['From Min'].default_value = -1.65; vr.inputs['From Max'].default_value = -0.1
    vc.color_ramp.elements[0].color = (*rig.hexrgb('#8c24fa'), 1); vc.color_ramp.elements[1].color = (*rig.hexrgb('#2a0f55'), 1)
    e_ = vc.color_ramp.elements.new(0.4); e_.color = (*rig.hexrgb('#4a189a'), 1)
    vl.new(vt.outputs['Object'], vs.inputs[0]); vl.new(vs.outputs['Z'], vr.inputs['Value']); vl.new(vr.outputs['Result'], vc.inputs['Fac'])
    vl.new(vc.outputs['Color'], vb.inputs['Base Color']); vl.new(vc.outputs['Color'], vb.inputs['Emission Color']); vb.inputs['Emission Strength'].default_value = 0.35
    vb.inputs['Roughness'].default_value = 0.1; vb.inputs['Coat Weight'].default_value = 1.0
    violet = vm
    seam = rig.glow('seam', rig.hexrgb('#19e3ff'), 3.0)
    pale = rig.plastic('pale', rig.hexrgb('#f1ecff'), rough=0.1, coat=1.0, emit=0.2)
    half = lambda sgn: [(math.cos(a) * R * 0.93, sgn * (0.09 + math.sin(a) * R * 0.93)) for a in (math.pi * j / 48 for j in range(49))]
    def face(s):
        """One face, on the side s (-1 toward -y, as the card back shows it, +1 its mirror); seam rows moved up and down a row."""
        y0, y1 = s * (TH / 2 + 0.05), s * (TH / 2 - 0.02)      # the slabs' outer and inner planes
        sm, sl = rig.slab('seam', rig.rrect(R * 1.86, 0.1, 0.01), s * (TH / 2 + 0.07), s * TH / 2, seam, 0.006), rig.slab('seam-light', rig.rrect(R * 1.86, 0.1, 0.01), s * (TH / 2 + 0.07), s * TH / 2, rig.glow('seam-light', rig.hexrgb('#c9f8ff'), 2.0), 0.006)
        sm.location = (0, 0, -0.05); sl.location = (0, 0, 0.05)   # the seam's two rows: cyan below, pale above
        return [rig.slab('board', half(1), y0, y1, white, 0.02),
                rig.slab('glass', half(-1), y0, y1, violet, 0.02), sm, sl,
                rig.ball((0, y0, R * 0.5), 0.36, rim, 'dot', 48, scale=(1, 0.3, 1)),
                rig.ball((0, y0, -R * 0.5), 0.36, pale, 'dot', 48, scale=(1, 0.3, 1))]
    parts = [rig.cone((0, TH / 2, 0), (0, -TH / 2, 0), R, R, rim, 96)] + face(-1)
    if two_faced: parts += face(1)
    parts.append(rig.tube('edge', [(math.cos(a) * R, 0, math.sin(a) * R) for a in (math.tau * j / 128 for j in range(129))], 0.09, rim, res=6))
    return parts
