"""Composite the four-layer mask video into a recipe's colors over the black ground, as base.css draws it.

  python3 comp.py <masks.mkv> <recipe> <out.mp4|out.png> [--frame N] [--crf 16]
"""
import json, subprocess, sys
import numpy as np

import os
WT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../..'))
glass = json.load(open(f'{WT}/instances/divided-world/ui/glass.json'))
smoke = glass['smoke']
TOP = smoke['field']['lights']['top']


def probe(f):
    o = subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'json', f])
    s = json.loads(o)['streams'][0]
    n, d = s['r_frame_rate'].split('/')
    return s['width'], s['height'], float(n) / float(d)


def hexrgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


def recipe_of(name):
    return [(hexrgb(c['color']), c['opacity']) for c in smoke['recipes'][name]['colors']]


def composite(masks, recipe, envelope):
    """masks: H,W,4 float 0..1 (layers in field order). Over black: top layers, the veil, then floor layers."""
    h, w, _ = masks.shape
    out = np.zeros((h, w, 3), np.float32)
    lits = [l['lit'] for l in smoke['field']['layers']]
    for i, (c, o) in enumerate(recipe):
        a = (masks[..., i] * o)[..., None]
        out = out * (1 - a) + c * a
        if lits[i] == 'top' and (i + 1 == len(lits) or lits[i + 1] != 'top'):
            out *= envelope[None, :, None]
    return out


def envelope_for(w):
    x = (np.arange(w) + .5) / w
    return np.exp(-((x - TOP['at']) / TOP['spread']) ** 2).astype(np.float32)


def frames(f, w, h):
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', f, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], stdout=subprocess.PIPE)
    n = w * h * 4
    while True:
        b = p.stdout.read(n)
        if len(b) < n:
            break
        yield np.frombuffer(b, np.uint8).reshape(h, w, 4).astype(np.float32) / 255


def main():
    src, name, out = sys.argv[1:4]
    args = sys.argv[4:]
    frame = int(args[args.index('--frame') + 1]) if '--frame' in args else None
    crf = args[args.index('--crf') + 1] if '--crf' in args else '16'
    w, h, fps = probe(src)
    env = envelope_for(w)
    rec = recipe_of(name)
    if out.endswith('.png'):
        from PIL import Image
        for i, m in enumerate(frames(src, w, h)):
            if i == (frame or 0):
                Image.fromarray((np.clip(composite(m, rec, env), 0, 1) * 255 + .5).astype(np.uint8)).save(out)
                return
        return
    enc = subprocess.Popen(['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{w}x{h}', '-r', str(fps), '-i', '-',
                            '-c:v', 'libx264', '-crf', crf, '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], stdin=subprocess.PIPE)
    for m in frames(src, w, h):
        enc.stdin.write((np.clip(composite(m, rec, env), 0, 1) * 255 + .5).astype(np.uint8).tobytes())
    enc.stdin.close()
    enc.wait()


if __name__ == '__main__':
    main()
