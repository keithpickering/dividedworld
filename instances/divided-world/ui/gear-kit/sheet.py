"""A contact sheet of gear renders, for judging by eye: never committed.

    python -I sheet.py <out.png> <key>...

For each item (../gear/<key>, beside this folder) it shows the default view on the rig's gray and on white, the
default view worn on a plain portrait, and every view in a row (three to a line, so it can be read on a phone), at one
scale for an item's views. It writes only <out.png>.

The portrait is the mannequin seen from the front, a band's height at the top third, the eyes near the middle and the
front of the neck near the bottom. So an item whose spec says `worn` is placed by its default view's pivot at the
height and side the pivot has in its model (seen from the front), and drawn as large as the model is on that head: a
hat's band lands at the top third, glasses on the eyes, neckwear at the bottom and an earpiece on its ear, as long as
its family set the pivot there. A color variant is placed as its base item. An item worn on nothing has no size on a
head, so it is placed by its views: one with side views as a hat (its pivot at the top third, 62% of the portrait
wide), else as a pin on the chest.
"""
import json
import math
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
GEAR = os.path.join(os.path.dirname(HERE), 'gear')
sys.path[:0] = [HERE, GEAR]

import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

import mannequin  # noqa: E402
from rig import CAMERA, PITCH, SIZE0, WORLD_GRAY, YAWS, as_rendered, item_size  # noqa: E402

TILE, GAP, ACROSS = 380, 15, 3
WIDTH = ACROSS * TILE + (ACROSS + 1) * GAP
RIG_GRAY = round(255 * (1.055 * WORLD_GRAY ** (1 / 2.4) - 0.055))       # the rig's linear world gray, as sRGB
GRAY, WHITE, INK = (RIG_GRAY, RIG_GRAY, RIG_GRAY, 255), (255, 255, 255, 255), (20, 20, 20, 255)
PPU = 0.5 / 1.72          # the portrait's side per scene unit: a head half the portrait wide
HAT_WIDTH, PIN_WIDTH = 0.62, 0.26


def read_json(path):
    with open(path) as f:
        return json.load(f)


class Item:
    def __init__(self, key):
        self.key = key
        folder = os.path.join(GEAR, key)
        if not os.path.isfile(os.path.join(folder, 'views.json')):
            sys.exit(f'{key}: no {folder}/views.json; render it first')
        self.meta = read_json(os.path.join(folder, 'views.json'))
        rig = os.path.join(folder, 'rig.json')
        base = (read_json(rig).get('model') if os.path.exists(rig) else None) or key
        spec = os.path.join(GEAR, base, 'spec.json')
        self.worn = read_json(spec).get('worn') if os.path.exists(spec) else None
        self.model = os.path.join(GEAR, base, 'model.blend')
        self.views = {}
        for view in YAWS:
            if view not in self.meta['views']:
                continue
            paths = [os.path.join(folder, view + ext) for ext in ('.webp', '.png')]
            found = next((p for p in paths if os.path.exists(p)), None)
            if found is None:
                sys.exit(f'{key}: no picture for {view} (a drawn item has no place on this sheet)')
            self.views[view] = Image.open(found).convert('RGBA')
        self.default = self.meta['default']


def seen_width(item):
    """(width of the default view in scene units, where the pivot is), from the model as the rig would see it."""
    bpy.ops.wm.open_mainfile(filepath=item.model, load_ui=False)
    scene = bpy.context.scene
    pivot = scene.objects['pivot'].matrix_world.translation.copy()
    parts = [o for o in scene.objects if o.type in {'MESH', 'CURVE', 'FONT'} and not o.hide_render and o.name != 'wearer']
    far = CAMERA[0] * item_size(parts, origin=tuple(pivot)) / SIZE0      # the camera's distance, as the rig sets it
    turn = Matrix.Rotation(math.radians(YAWS[item.default]), 3, 'Z')
    eye = turn.inverted() @ Vector((far, 0.0, 0.0))                      # the camera, in the model's frame

    with as_rendered():
        graph = bpy.context.evaluated_depsgraph_get()

        def geometry(ob):
            ev = ob.evaluated_get(graph)
            me = ev.to_mesh()
            verts = [ev.matrix_world @ v.co - pivot for v in me.vertices]
            faces = [tuple(p.vertices) for p in me.polygons]
            ev.to_mesh_clear()
            return verts, faces

        wearer = scene.objects.get('wearer')
        mask = BVHTree.FromPolygons(*geometry(wearer)) if wearer else None
        across = []
        for part in parts:
            for v in geometry(part)[0]:
                ray = eye - v
                if mask and mask.ray_cast(v, ray.normalized(), ray.length)[0] is not None:
                    continue                                                 # behind the head: cut out of the picture
                p = turn @ v
                across.append(p.y * far / (far - p.x))
    return max(across) - min(across), pivot


def portrait(side):
    """The mannequin from the front, colored, so what shows through a lens can be told from a gray disc."""
    s = side * 3
    im = Image.new('RGBA', (s, s), (96, 150, 170, 255))
    d = ImageDraw.Draw(im)
    u = s * PPU

    def at(y, z):
        return (s / 2 + y * u, s / 3 - (z - mannequin.BAND_Z) * u)

    def oval(y, z, ry, rz, fill):
        d.ellipse([at(y - ry, z + rz), at(y + ry, z - rz)], fill=fill)

    skin, shade, dark = (232, 184, 148, 255), (204, 148, 116, 255), (52, 36, 32, 255)
    d.rounded_rectangle([at(-1.6, -1.6), at(1.6, -3.2)], radius=int(0.45 * u), fill=(150, 62, 74, 255))
    neck = mannequin.NECK['radius']
    d.rectangle([at(-neck, -0.6), at(neck, mannequin.NECK_BOTTOM_Z + 0.15)], fill=shade)
    ear = mannequin.EAR
    for y in (-ear['y'], ear['y']):
        oval(y, mannequin.EAR_Z, ear['radii'][1], ear['radii'][2], shade)
    top, bottom = mannequin.CROWN_Z, mannequin.CHIN_Z
    heights = [top + (bottom - top) * i / 80 for i in range(81)]
    d.polygon([at(mannequin.half_width(z), z) for z in heights]
              + [at(-mannequin.half_width(z), z) for z in reversed(heights)], fill=skin)
    # The rig looks a little down, so what is on the face, nearer to it than the axis, sits a little lower in a
    # render than on the axis; the features are drawn lower by as much, and a pair of glasses lands on the eyes.
    def face(y, z):
        return y, z - mannequin.front_of_face(z)[0] * math.tan(math.radians(PITCH))

    for y in (-0.37, 0.37):
        for z, ry, rz, fill in ((mannequin.BRIDGE_Z, 0.17, 0.095, (250, 246, 240, 255)),
                                (mannequin.BRIDGE_Z, 0.085, 0.085, (50, 96, 64, 255)),
                                (mannequin.BRIDGE_Z, 0.04, 0.04, dark), (mannequin.BROW_Z + 0.03, 0.22, 0.04, dark)):
            oval(*face(y, z), ry, rz, fill)
    for points, fill, thick in ((((-0.03, -0.05), (-0.1, mannequin.NOSE_Z), (0.08, mannequin.NOSE_Z - 0.02)), shade, 0.045),
                                (((-0.27, -0.69), (-0.1, -0.74), (0.1, -0.74), (0.27, -0.69)), (166, 82, 82, 255), 0.07)):
        d.line([at(*face(y, z)) for y, z in points], fill=fill, width=max(3, int(thick * u)), joint='curve')
    return im.resize((side, side), Image.LANCZOS)


def scaled(im, factor):
    return im.resize((max(1, round(im.width * factor)), max(1, round(im.height * factor))), Image.LANCZOS)


def worn_tile(item):
    face = portrait(TILE)
    im, meta = item.views[item.default], item.meta['views'][item.default]
    if item.worn:
        width, pivot = seen_width(item)
        wide = width * PPU * TILE
        at = (TILE / 2 + pivot.y * PPU * TILE, TILE / 3 - (pivot.z - mannequin.BAND_Z) * PPU * TILE)
    elif any(v.startswith('side') for v in item.views):
        wide, at = HAT_WIDTH * TILE, (TILE / 2, TILE / 3)
    else:
        wide, at = PIN_WIDTH * TILE, (TILE * 0.68, TILE * 0.87)
    factor = wide / meta['width']
    picture = scaled(im, wide / im.width)
    x = round(at[0] - meta['pivot']['x'] * factor)
    y = round(at[1] - meta['pivot']['y'] * factor)
    layer = Image.new('RGBA', face.size)
    layer.paste(picture, (x, y))
    face.alpha_composite(layer)
    return face


def tile(im, ground):
    out = Image.new('RGBA', (TILE, TILE), ground)
    out.alpha_composite(im, ((TILE - im.width) // 2, (TILE - im.height) // 2))
    return out


def block(item):
    """One item's part of the sheet."""
    title, label = ImageFont.load_default(size=44), ImageFont.load_default(size=30)
    fit = (TILE - 20) / max(max(im.size) for im in item.views.values())
    views = {v: scaled(im, fit) for v, im in item.views.items()}
    first = [(f'{item.default}, gray', tile(views[item.default], GRAY)),
             (f'{item.default}, white', tile(views[item.default], WHITE)),
             (f'{item.default}, worn', worn_tile(item))]
    rest = [(v, tile(im, GRAY)) for v, im in views.items()]
    rows = [first] + [rest[i:i + ACROSS] for i in range(0, len(rest), ACROSS)]
    line = TILE + 90
    out = Image.new('RGBA', (WIDTH, 70 + line * len(rows)), WHITE)
    d = ImageDraw.Draw(out)
    d.line([(0, 2), (WIDTH, 2)], fill=INK, width=4)
    d.text((GAP, 14), item.key, font=title, fill=INK)
    for r, row in enumerate(rows):
        for c, (view, picture) in enumerate(row):
            x, y = GAP + c * (TILE + GAP), 70 + r * line
            out.paste(picture, (x, y))
            d.rectangle([x, y, x + TILE - 1, y + TILE - 1], outline=(190, 190, 190, 255))
            d.text((x + 4, y + TILE + 4), item.key, font=label, fill=INK)
            d.text((x + 4, y + TILE + 40), view, font=label, fill=INK)
    return out


def main(argv):
    if len(argv) < 2 or not argv[0].endswith('.png'):
        sys.exit('usage: python -I sheet.py <out.png> <key>...')
    out, keys = argv[0], argv[1:]
    blocks = [block(Item(key)) for key in keys]
    sheet = Image.new('RGBA', (WIDTH, sum(b.height for b in blocks)), WHITE)
    y = 0
    for b in blocks:
        sheet.paste(b, (0, y))
        y += b.height
    sheet.convert('RGB').save(out)
    print(f'WROTE {out} {sheet.width}x{sheet.height}')


if __name__ == '__main__':
    main(sys.argv[1:])
