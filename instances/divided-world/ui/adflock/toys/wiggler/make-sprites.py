#!/usr/bin/env python3
"""Make the Wiggler toy's sprite sheet with a transparent background.

Reads ../../../front-door/wiggler-sheet.gif (the owner's own sprite sheet, from
2005; a palette image with no transparent color, so its background is opaque
white) and writes wiggler-sprites.png beside this file: the same 188x390 size,
every sprite at the same pixel, as 8-bit RGBA.

The white that is background is the white reachable from outside the sprites. A
4-connected flood fill of pure white (255,255,255) starts from every white pixel
on the sheet's border and on the border of each box the toy draws (the boxes are
in sprites.ts, kept in step with it by sprites.test.tsx), and makes what it
reaches alpha 0. White that is enclosed by a sprite, such as the head's eye,
is never reached and stays opaque. The front door keeps the GIF with its white
on purpose; this file is only for the toy.

Run from the repository root:
    python3 instances/divided-world/ui/adflock/toys/wiggler/make-sprites.py
"""
import re
from collections import deque
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
SOURCE = HERE / '../../../front-door/wiggler-sheet.gif'
OUT = HERE / 'wiggler-sprites.png'
WHITE = (255, 255, 255)


def boxes():
    """Every [x, y, w, h] literal in sprites.ts, plus the feet's boxes from FEET_Y, FEET_X, FEET_W and FEET_H."""
    text = (HERE / 'sprites.ts').read_text()
    found = [tuple(map(int, m)) for m in re.findall(r'\[(\d+), (\d+), (\d+), (\d+)\]', text)]
    feet_y = list(map(int, re.search(r'FEET_Y = \[([\d, ]+)\]', text).group(1).split(',')))
    fx = int(re.search(r'FEET_X = (\d+)', text).group(1))
    fw = int(re.search(r'FEET_W = (\d+)', text).group(1))
    fh = int(re.search(r'FEET_H = (\d+)', text).group(1))
    found += [(fx, y, fw, fh) for y in feet_y]
    return found


def main():
    src = Image.open(SOURCE).convert('RGB')
    w, h = src.size
    px = src.load()
    out = src.convert('RGBA')
    po = out.load()
    seeds = []
    edges = [(0, 0, w, h)] + boxes()
    for x, y, bw, bh in edges:
        for i in range(bw):
            seeds += [(x + i, y), (x + i, y + bh - 1)]
        for j in range(bh):
            seeds += [(x, y + j), (x + bw - 1, y + j)]
    seen = set()
    queue = deque(s for s in seeds if px[s] == WHITE)
    seen.update(queue)
    while queue:
        x, y = queue.popleft()
        po[x, y] = (255, 255, 255, 0)
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in seen and px[nx, ny] == WHITE:
                seen.add((nx, ny))
                queue.append((nx, ny))
    out.save(OUT, optimize=True)
    total = sum(1 for y in range(h) for x in range(w) if px[x, y] == WHITE)
    print(f'{len(seen)} white pixels made transparent, {total - len(seen)} kept, of {w * h}')


main()
