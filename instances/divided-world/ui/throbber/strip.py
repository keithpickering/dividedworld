"""Record, written 2026-12-06. Divided World's throbber, flip.webp: the card back's coin, rendered in Blender turning one full
revolution about its upright in FRAMES steps (scene.py, built on ../card-back/coin.py), side by side in one strip
(InstanceUi.throbber). Each frame is rendered with a transparent film at WORK px, then given its glow, drawn from that frame's own
outline so it narrows with the coin as it turns edge on, in the colors of the card back's own glow round the coin, and saved at
OUT px. From the repository's root, in a venv with `bpy==5.3.0 pillow` (../cards/README.md), render and assemble with

    .venv/bin/python instances/divided-world/ui/throbber/strip.py

and keep the new flip.webp. The frames are written to THROBBER_FRAMES (default: a temporary folder, removed after), so nothing
lands in the repository; THROBBER_SAMPLES=24 is a quick draft. `strip.py frames <folder>` assembles frames already rendered there."""
import math, os, subprocess, sys, tempfile
from PIL import Image, ImageFilter

here = os.path.dirname(os.path.abspath(__file__))
FRAMES, WORK, OUT = 10, 512, 96     # the turn's steps (the `frames` of the strip in ../index.ts); each frame drawn at WORK px square, saved at OUT

def glow(alpha, radius, color, strength):
    a = alpha.filter(ImageFilter.GaussianBlur(radius)).point(lambda v: min(255, round(v * strength)))
    layer = Image.new('RGBA', alpha.size, color + (0,))
    layer.putalpha(a)
    return layer

def assemble(folder):
    strip = Image.new('RGBA', (OUT * FRAMES, OUT), (0, 0, 0, 0))
    for k in range(FRAMES):
        frame = Image.open(os.path.join(folder, f'frame-{k:02d}.png')).convert('RGBA')
        assert frame.size == (WORK, WORK), frame.size
        shape = frame.getchannel('A')
        out = Image.new('RGBA', (WORK, WORK), (0, 0, 0, 0))
        out.alpha_composite(glow(shape, 46, (30, 110, 200), 1.8))   # the wide blue haze the render's glow fades into
        out.alpha_composite(glow(shape, 22, (46, 200, 225), 2.4))   # the cyan close round the rim
        out.alpha_composite(glow(shape, 6, (120, 245, 255), 1.6))   # a bright line hugging the rim
        out.alpha_composite(frame)
        strip.alpha_composite(out.resize((OUT, OUT), Image.LANCZOS), (k * OUT, 0))
    return strip

if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == 'frames':
        assemble(sys.argv[2]).save(os.path.join(here, 'flip.webp'), quality=90)
    else:
        with tempfile.TemporaryDirectory() as tmp:
            folder = os.environ.get('THROBBER_FRAMES') or tmp
            os.makedirs(folder, exist_ok=True)
            subprocess.run([sys.executable, os.path.join(here, 'scene.py'), folder], check=True, cwd=tmp)   # cwd: Blender may write files beside it
            assemble(folder).save(os.path.join(here, 'flip.webp'), quality=90)
