"""Divided World's throbber, as real 3D: the card back's coin (../card-back/coin.py, with its back face as well), alone on a
transparent film, turned about its upright through a full revolution in FRAMES even steps from 0 degrees (face on, at rest).
It is lit as the card back is (the same key area light and world), and tipped back a little, as the card back's coin is, so
its rim shows its thickness when it is edge on. Each frame is a square PNG with alpha at WORK px; strip.py gives each its glow
and sets them side by side. Run by strip.py, or by itself, from the repository's root:

    python instances/divided-world/ui/throbber/scene.py <folder for the frames>

with the cards' rig, as ../cards/README.md says. THROBBER_SAMPLES (default 200) makes a draft at fewer samples."""
import sys, os, math
here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(here, '../cards'))        # the rig the card scenes share
sys.path.insert(0, os.path.join(here, '../card-back'))    # the coin the card back shares
sys.dont_write_bytecode = True
import bpy
import rig
from coin import R, build_coin

FRAMES, WORK = 10, 512             # the turn's steps; each frame rendered at WORK px square (FRAMES is the `frames` of the strip in ../index.ts)
SHARE = 0.72                       # the coin's width in a frame, leaving room round it for the glow
TILT = -8                          # tipped back, as the card back's coin is, in degrees
OUT = sys.argv[-1]

sc = rig.reset()
sc.cycles.samples = int(os.environ.get('THROBBER_SAMPLES', rig.SAMPLES))
sc.render.resolution_x = sc.render.resolution_y = WORK
sc.render.film_transparent = True
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'

spin = rig.group(build_coin(two_faced=True))                              # the coin, which turns about its own upright (z)
rig.group([spin], rot=(TILT, 0, 0))                                        # and the tip it is held at, which does not
rig.area('key', (-5, -9, 6), 6.0, 1700, look_at=(0, 0, 0))                 # the card back's light and world
rig.world((0.01, 0.008, 0.02), 0.5)
cam = rig.camera(60)                                                       # a square frame, set so the coin's width is SHARE of it
d = 60 * (2 * R / SHARE) / 36
cam.location = (0, -d, 0)

for k in range(FRAMES):
    spin.rotation_euler = (0, 0, math.radians(360 * k / FRAMES))
    sc.render.filepath = os.path.join(OUT, f'frame-{k:02d}.png')
    bpy.ops.render.render(write_still=True)
