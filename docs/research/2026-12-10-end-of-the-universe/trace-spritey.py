"""Traces the owner's 2013 Spritey (owner/spritey-2013.png, cut from owner/gang-2013.jpg) into spritey-rig.json: six
puppet pieces (head, torso, two arms, two boots), each a whole component with its own outline and a pivot at its
joint, in ten flat colors as SVG paths. Needs numpy, scipy, Pillow and potracer.

  python3 -I docs/research/2026-12-10-end-of-the-universe/trace-spritey.py

How: the drawing is enlarged four times and median-filtered to lose the JPEG's noise; the white page is flood-filled
from the border, so the figure's own white is kept apart from it; every pixel of the figure is matched to the nearest
of ten colors read from the drawing. The ink outlines divide the figure into cells (the regions between lines), and
each cell goes to the piece whose polygon holds most of it, so a piece is made of whole cells and never of a slice of
a neighbor. A piece takes the ink around its own cells as its outline. Where a piece is hidden behind another (the
torso's top under the head, the top of each boot's band under the torso), a completion shape fills it in, and the
piece's silhouette is stroked in ink so the completed part has an outline too. Each color is then traced to curves
with potrace. Writes a preview, trace-preview.png, of the cells colored by piece.
"""
import numpy as np, potrace, json, os
from PIL import Image, ImageFilter, ImageDraw
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
SC = 4
im = Image.open(os.path.join(HERE, 'owner', 'spritey-2013.png')).convert('RGB'); W, H = im.size
big = im.resize((W * SC, H * SC), Image.LANCZOS).filter(ImageFilter.MedianFilter(5))
a = np.asarray(big).astype(int)
white = (np.abs(a - 255).sum(2) < 45)
lab, n = ndi.label(white); border = set(np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]])) - {0}
fig = ndi.binary_fill_holes(~np.isin(lab, list(border)))
fig = ndi.binary_erosion(fig, iterations=3)   # drop the JPEG's soft fringe
PAL = {'white': (232, 248, 253), 'shade': (200, 218, 226), 'red': (226, 63, 45), 'darkred': (170, 43, 32), 'green': (130, 186, 59), 'ink': (73, 47, 45), 'eye': (41, 35, 39), 'redhi': (245, 150, 135), 'pupil': (243, 88, 44), 'gray': (120, 130, 140)}
FILL = {'white': '#eef8fd', 'shade': '#cfe0e8', 'red': '#e5402c', 'darkred': '#b02a20', 'green': '#82ba3b', 'ink': '#3f2b2a', 'eye': '#2a2328', 'redhi': '#f28a76', 'pupil': '#f4582c', 'gray': '#6e7684'}
names = list(PAL); cols = np.array([PAL[k] for k in names])
cls = ((a[:, :, None, :] - cols[None, None]) ** 2).sum(3).argmin(2); cls[~fig] = -1
order = ['white', 'shade', 'redhi', 'red', 'darkred', 'green', 'gray', 'eye', 'pupil', 'ink']
INK = names.index('ink'); EYE = names.index('eye')

def poly(pts):
    m = Image.new('1', (W * SC, H * SC), 0); ImageDraw.Draw(m).polygon([(x * SC, y * SC) for x, y in pts], fill=1); return np.asarray(m, bool)

# The pieces, in draw order: a polygon (1x units) that says which cells are its, a pivot, and completions (polygon, color).
PIECES = [
    ('armL', [(38, 183), (70, 183), (70, 214), (62, 222), (60, 270), (22, 270), (22, 230)], (58, 200), []),
    ('footL', [(30, 268), (104, 268), (104, 342), (30, 342)], (72, 268), [([(60, 258), (100, 258), (100, 278), (60, 278)], 'red')]),
    ('footR', [(104, 268), (136, 268), (142, 260), (180, 256), (180, 342), (104, 342)], (138, 262), [([(112, 250), (138, 250), (138, 270), (112, 270)], 'red')]),
    ('torso', [(40, 176), (140, 176), (142, 260), (136, 268), (60, 268), (62, 222), (70, 214), (70, 183), (40, 183)], (95, 180), [([(70, 160), (128, 160), (130, 190), (70, 190)], 'white'), ([(58, 186), (72, 186), (72, 216), (58, 216)], 'white'), ([(128, 188), (142, 188), (142, 216), (128, 216)], 'white')]),
    ('armR', [(132, 185), (205, 185), (205, 270), (140, 270), (134, 240), (130, 210)], (157, 201), []),
    ('head', [(0, 0), (235, 0), (235, 178), (0, 178)], (95, 176), []),
]
# What the 2008 sheet swaps: a piece's detail that its back or another face leaves out, as a sublayer of its own.
# name -> (sublayer, polygons it lies in, the colors it takes there)
SUB = {
    'head': ('face', [[(55, 85), (150, 85), (150, 132), (55, 132)], [(68, 136), (142, 136), (142, 164), (68, 164)]], ['eye', 'pupil', 'red', 'darkred', 'redhi', 'gray', 'ink']),
    'torso': ('front', [[(62, 183), (132, 183), (132, 212), (62, 212)], [(68, 222), (116, 222), (116, 264), (68, 264)]], ['green', 'red', 'redhi', 'darkred', 'gray', 'ink']),
}

# Cells: the regions between ink lines. The ink is thickened a little so a thin line still parts two cells.
ink = ndi.binary_dilation(cls == INK, iterations=2)
cells, ncell = ndi.label(fig & ~ink)
owner = np.full(ncell + 1, -1)
masks = [poly(p[1]) for p in PIECES]
bypoly = np.full(cells.shape, -1)
for i, m in enumerate(masks): bypoly[m] = i
part = np.full(cells.shape, -1)
for c in range(1, ncell + 1):
    cm = cells == c
    shares = np.array([(cm & m).sum() for m in masks])
    top = np.argsort(shares)[::-1]
    # A cell that lies across two pieces (two boots' bands meeting behind the torso) is split by the polygons.
    if shares[top[1]] > 0.12 * shares.sum(): part[cm] = bypoly[cm]
    else: part[cm] = top[0]
# A piece's outline is the ink around its own cells; a line two pieces share goes to both.
STROKE = 16
own_ink = [ndi.binary_dilation(part == i, iterations=STROKE) & fig & (cells == 0) for i in range(len(PIECES))]

def tr(mask):
    if not mask.any(): return ''
    out = []
    for c in potrace.Bitmap(~mask).trace(turdsize=12, alphamax=1.0, opttolerance=0.7):
        s = c.start_point; p = f'M{s.x / SC:.1f} {s.y / SC:.1f}'
        for seg in c.segments:
            e = seg.end_point
            p += (f'L{seg.c.x / SC:.1f} {seg.c.y / SC:.1f}L{e.x / SC:.1f} {e.y / SC:.1f}' if seg.is_corner else f'C{seg.c1.x / SC:.1f} {seg.c1.y / SC:.1f} {seg.c2.x / SC:.1f} {seg.c2.y / SC:.1f} {e.x / SC:.1f} {e.y / SC:.1f}')
        out.append(p + 'Z')
    return ''.join(out)

pieces = []
for i, (name, _, pivot, fills) in enumerate(PIECES):
    own = (part == i) | own_ink[i]
    pcls = np.where(own, cls, -1)
    for pts, color in fills:
        m = poly(pts) & ~own
        own |= m; pcls[m] = names.index(color)
    own = ndi.binary_closing(own, iterations=2)
    sub = {}
    if name in SUB:
        sname, polys, colors = SUB[name]
        inside = np.zeros_like(own)
        for pts in polys: inside |= poly(pts)
        for k in colors:
            m = (pcls == names.index(k)) & inside
            sub[k] = tr(m); pcls[m] = -1
        sub = {sname: sub}
    layers = {k: tr(pcls == names.index(k)) for k in order}
    layers['_fig'] = tr(own)
    pieces.append({'name': name, 'pivot': pivot, 'layers': layers, 'sub': sub})
json.dump({'w': W, 'h': H, 'fill': FILL, 'order': order, 'pieces': pieces}, open(os.path.join(HERE, 'spritey-rig.json'), 'w'))

prev = np.zeros((*part.shape, 3), np.uint8) + 40
tint = [(230, 120, 120), (120, 200, 120), (120, 160, 240), (240, 220, 120), (200, 120, 220), (120, 220, 220)]
for i in range(len(PIECES)): prev[part == i] = tint[i]
prev[part == -1] = (20, 20, 20)
prev[fig & (cls == INK)] //= 2
Image.fromarray(prev).resize((W * 2, H * 2)).save(os.path.join(HERE, 'trace-preview.png'))
print(ncell, 'cells;', [(p['name'], sum(len(v) for v in p['layers'].values())) for p in pieces])
