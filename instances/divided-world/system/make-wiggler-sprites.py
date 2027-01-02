#!/usr/bin/env python3
"""Cut the ready-made Wiggler sprites out of the sheet, as the letters and colors a drawing takes (drawing.ts).

Reads ../ui/front-door/wiggler-sheet.gif (the owner's own sprite sheet, whose background is opaque white) and writes
wiggler-sprites.json beside this file: each sprite's name, colors and rows, "." see-through.

What is outside a drawing is see-through: the white that a 4-connected flood fill reaches from its box's edge, and in
`wiggler` from the three closed gaps between its legs. The white it does not reach, in the flower and in the angry eyes,
stays. The same sheet always gives the same file.

Run from the repository root:
    python3 instances/divided-world/system/make-wiggler-sprites.py
"""
import json
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
SOURCE = HERE / '../ui/front-door/wiggler-sheet.gif'
OUT = HERE / 'wiggler-sprites.json'
WHITE = (255, 255, 255)
KEYS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

# name, the box on the sheet (x, y, width, height), and the closed gaps from the box's corner.
SPRITES = [
    ('wiggler', (28, 118, 57, 34), [(28, 22), (37, 22), (46, 22)]),
    ('wiggler-head', (28, 190, 22, 24), []),
    ('wiggler-head-angry', (56, 221, 22, 24), []),
    ('wiggler-body', (78, 202, 12, 12), []),
    ('wiggler-body-angry', (108, 202, 12, 12), []),
    ('wiggler-foot', (130, 203, 14, 11), []),
]


def cut(sheet, name, box, gaps):
    left, top, width, height = box
    px = sheet.load()
    color = {(x, y): px[left + x, top + y] for y in range(height) for x in range(width)}
    look = list(gaps) + [(x, y) for x, y in color if x in (0, width - 1) or y in (0, height - 1)]
    clear = set()
    while look:
        at = look.pop()
        if at in clear or color.get(at) != WHITE:
            continue
        clear.add(at)
        x, y = at
        look += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    keys = {}
    rows = []
    for y in range(height):
        row = ''
        for x in range(width):
            row += '.' if (x, y) in clear else keys.setdefault('#%02x%02x%02x' % color[(x, y)], KEYS[len(keys)])
        rows.append(row)
    return {'name': name, 'colors': {key: hex_ for hex_, key in keys.items()}, 'rows': rows}


def written(sprite):
    """One row to a line, so a sprite reads as a picture in the file."""
    rows = ',\n'.join(f'      {json.dumps(row)}' for row in sprite['rows'])
    return f'  {{\n    "name": {json.dumps(sprite["name"])},\n    "colors": {json.dumps(sprite["colors"])},\n    "rows": [\n{rows}\n    ]\n  }}'


def main():
    sheet = Image.open(SOURCE).convert('RGB')
    sprites = [cut(sheet, *spec) for spec in SPRITES]
    OUT.write_text('[\n' + ',\n'.join(map(written, sprites)) + '\n]\n')
    for sprite in sprites:
        flat = ''.join(sprite['rows'])
        white = [k for k, v in sprite['colors'].items() if v == '#ffffff']
        print(sprite['name'], 'see-through', flat.count('.'), 'white', sum(flat.count(k) for k in white))


main()
