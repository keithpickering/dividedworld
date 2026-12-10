"""The season trophies: renders the gold, silver and bronze cups from the owner's model.

    blender -b -P render.py        (Blender 4.5; run from anywhere)

It opens `model.blend` beside this file and renders it with the file's own scene as the owner set it up: its camera,
its three point lights, its world, Eevee and the AgX view. Only two things change: the background is transparent, and
the cup's metal (the material `Material.001`, whose base color in the model is the gold) takes each place's color in
turn. The base (`Material.002`) keeps its own color for all three, so the three cups differ only in their metal.

Each place is rendered square at 2048 pixels; all three are cropped to one box, the union of their outlines plus two
pixels, so the cups stand at the same size and place in their pictures; and the box is scaled so its longer side is
256 pixels (a trophy is drawn at most 30 CSS pixels tall), then written to `../season-<place>.webp` at quality 90.
The crop and the resampling are the gear rig's (ui/gear/rig.py), which reads rendered pixels the same way.
"""
import math
import os
import sys
import tempfile

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.dirname(HERE)
METAL = 'Material.001'
# Each place's metal: the model's own gold for first; silver and bronze chosen by eye against it under the same lights.
PLACES = {
    'season-champion': (1.0, 0.86, 0.072),
    'season-runner-up': (0.92, 0.93, 0.96),
    'season-third': (0.72, 0.30, 0.10),
}
RENDER_PX = 2048
LONGEST = 256
PAD = 2
QUALITY = 90


def weights(n_in, n_out):
    """A resampling matrix (n_out by n_in): box (area) averaging when shrinking, linear when growing."""
    w = np.zeros((n_out, n_in), np.float32)
    s = n_in / n_out
    for i in range(n_out):
        if s >= 1:
            lo, hi = i * s, (i + 1) * s
            a, b = int(math.floor(lo)), min(n_in, int(math.ceil(hi)))
            for j in range(a, b):
                w[i, j] = min(hi, j + 1) - max(lo, j)
            w[i] /= w[i].sum()
        else:
            c = (i + 0.5) * s - 0.5
            a = int(math.floor(c))
            t = c - a
            w[i, min(max(a, 0), n_in - 1)] += 1 - t
            w[i, min(max(a + 1, 0), n_in - 1)] += t
    return w


def resize(img, w2, h2):
    """img is (h, w, 4) float, alpha last, color premultiplied."""
    h, w = img.shape[:2]
    tmp = np.tensordot(weights(h, h2), img, axes=(1, 0))
    return np.tensordot(tmp, weights(w, w2), axes=(1, 1)).transpose(0, 2, 1)


def render(sc, path):
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = 'Non-Color'
    img.alpha_mode = 'STRAIGHT'
    arr = np.empty(RENDER_PX * RENDER_PX * 4, np.float32)
    img.pixels.foreach_get(arr)
    bpy.data.images.remove(img)
    return arr.reshape(RENDER_PX, RENDER_PX, 4)  # rows run bottom to top, as Blender's do


def write_webp(path, img):
    """img is (h, w, 4) float, straight alpha, rows bottom to top; saved as the values stand."""
    h, w = img.shape[:2]
    out = bpy.data.images.new('out', w, h, alpha=True)
    out.colorspace_settings.name = 'Non-Color'
    out.alpha_mode = 'STRAIGHT'
    out.pixels.foreach_set(np.ascontiguousarray(img, np.float32).ravel())
    out.file_format = 'WEBP'
    out.save(filepath=path, quality=QUALITY)
    bpy.data.images.remove(out)


def main():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, 'model.blend'))
    sc = bpy.context.scene
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = RENDER_PX
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    base_color = bpy.data.materials[METAL].node_tree.nodes['Principled BSDF'].inputs['Base Color']
    tmp = tempfile.mkdtemp(prefix='season-trophies-')
    raws = {}
    for key, rgb in PLACES.items():
        base_color.default_value = (*rgb, 1.0)
        raws[key] = render(sc, os.path.join(tmp, key + '.png'))
    ys, xs = np.nonzero(np.maximum.reduce([r[..., 3] for r in raws.values()]) > 1.0 / 255.0)
    if len(xs) == 0:
        sys.exit('rendered nothing')
    x0, x1 = max(xs.min() - PAD, 0), min(xs.max() + 1 + PAD, RENDER_PX)
    y0, y1 = max(ys.min() - PAD, 0), min(ys.max() + 1 + PAD, RENDER_PX)
    if x0 == 0 or y0 == 0 or x1 == RENDER_PX or y1 == RENDER_PX:
        sys.exit('the cup touches the edge of the frame; it is cut off')
    f = LONGEST / max(x1 - x0, y1 - y0)
    w2, h2 = max(1, round((x1 - x0) * f)), max(1, round((y1 - y0) * f))
    for key, raw in raws.items():
        crop = raw[y0:y1, x0:x1].copy()
        crop[..., :3] *= crop[..., 3:4]  # premultiply for the resampling
        small = resize(crop, w2, h2)
        al = np.clip(small[..., 3:4], 0.0, 1.0)
        rgb = np.where(al > 0, small[..., :3] / np.maximum(al, 1e-6), 0.0)
        write_webp(os.path.join(OUT, key + '.webp'), np.concatenate([np.clip(rgb, 0, 1), al], axis=2))
        print(f'TROPHY {key}: {w2}x{h2}')


main()
