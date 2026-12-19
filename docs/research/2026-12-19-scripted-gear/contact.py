"""The prototype's contact sheet: the owner's caps beside the scripted items, every view, on gray and white, and one on a portrait."""
import os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
G = os.path.join(HERE, 'gear')
try:
    FONT = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 22)
    BIG = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 28)
except OSError:
    FONT = BIG = ImageFont.load_default()


def load(key, view):
    return Image.open(os.path.join(G, key, view + '.webp')).convert('RGBA')


def fit(im, h):
    return im.resize((max(1, int(im.width * h / im.height)), h), Image.LANCZOS)


def row(items, h, bg, title):
    """items: (label, image). Returns one strip."""
    ims = [(lab, fit(im, h) if im.height / im.width > 0.45 else im.resize((int(h / 0.45), int(h / 0.45 * im.height / im.width)), Image.LANCZOS)) for lab, im in items]
    gap = 40
    W = sum(i.width for _, i in ims) + gap * (len(ims) + 1)
    H = h + 110
    out = Image.new('RGBA', (W, H), bg)
    d = ImageDraw.Draw(out)
    d.text((gap, 10), title, font=BIG, fill=(20, 20, 20) if sum(bg[:3]) > 400 else (240, 240, 240))
    x = gap
    for lab, im in ims:
        out.alpha_composite(im, (x, 50 + (h - im.height) // 2))
        d.text((x, 60 + h), lab, font=FONT, fill=(20, 20, 20) if sum(bg[:3]) > 400 else (235, 235, 235))
        x += im.width + gap
    return out


def portrait(key, view, w_frac=0.62):
    """A plain square portrait with the item worn, its pivot on the head's top, sized as a piece of 0.62 of the width."""
    size = 420
    out = Image.new('RGBA', (size, size), (214, 226, 238, 255))
    d = ImageDraw.Draw(out)
    d.ellipse((110, 120, 310, 360), fill=(236, 200, 170, 255))      # a head
    d.rectangle((150, 340, 270, 420), fill=(236, 200, 170, 255))    # a neck
    d.ellipse((165, 215, 185, 235), fill=(40, 40, 40, 255))
    d.ellipse((235, 215, 255, 235), fill=(40, 40, 40, 255))
    import json
    meta = json.load(open(os.path.join(G, key, 'views.json')))
    v = meta['views'][view]
    im = load(key, view)
    s = size * w_frac / im.width
    im = im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS)
    px, py = v['pivot']['x'] * s, v['pivot']['y'] * s
    return out, im, (px, py)


def worn(key, view, at, w_frac):
    base, im, (px, py) = portrait(key, view, w_frac)
    base.alpha_composite(im, (int(at[0] - px), int(at[1] - py)))
    return base


GRAY = (128, 128, 128, 255)
WHITE = (255, 255, 255, 255)
NEW = [('Knit beanie', 'beanie'), ('Knit beanie, blue variant', 'beanie-blue'), ('Bucket hat', 'bucket-hat'), ('Round wire glasses', 'round-glasses')]

strips = []
lead = [("Owner's Baseball Cap", load('baseball-cap', 'three-quarter-right')), ("Owner's Plumber's Cap", load('plumbers-cap', 'three-quarter-right'))]
lead += [(lab, load(k, 'front' if k == 'round-glasses' else 'three-quarter-right')) for lab, k in NEW]
strips.append(row(lead, 300, GRAY, 'Default views: the hand-made caps (left) beside the scripted items, on the rig\'s gray'))
strips.append(row(lead, 300, WHITE, 'The same on white'))
for lab, k in NEW:
    views = [(v, load(k, v)) for v in ('side-left', 'front', 'three-quarter-right')]
    strips.append(row(views, 260, GRAY, f'{lab}: three of its views'))
# Worn on a plain portrait: the cap and the beanie at the head's crown, the glasses on the eyes.
p1 = worn('baseball-cap', 'three-quarter-right', (205, 175), 0.62)
p2 = worn('beanie', 'three-quarter-right', (210, 185), 0.6)
p3 = worn('bucket-hat', 'three-quarter-right', (210, 160), 0.78)
p4 = worn('round-glasses', 'front', (210, 225), 0.5)
strips.append(row([("Cap, worn", p1), ("Beanie, worn", p2), ("Bucket hat, worn", p3), ("Glasses, worn", p4)], 300, WHITE,
                  'Worn on a plain square portrait, placed by each view\'s pivot'))

W = max(s.width for s in strips)
H = sum(s.height for s in strips)
sheet = Image.new('RGBA', (W, H), WHITE)
y = 0
for s in strips:
    sheet.alpha_composite(s, (0, y))
    y += s.height
sheet.convert('RGB').save(os.path.join(HERE, 'contact-sheet.png'))
print('WROTE', os.path.join(HERE, 'contact-sheet.png'), sheet.size)
