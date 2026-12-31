# Prepares the owner's pictures for denso.co.ke/features (2026-12-31): paints over two mistakes the
# image tool made, cuts out the light background that touches the picture's edge, fades what is left
# into a soft rounded shape (no rectangle: the scene sits on the page like /restaurants), shrinks it
# and saves WebP files in website/public/platform/art/ (each name with an f- in front).
#   python3 website/scripts/prepare-feature-art.py <folder with 1.png..16.png> website/public/platform/art
# Needs Pillow, numpy and scipy. The lines it prints go in ART_TEXT in website/worker/platformArt.ts.
import sys, os
import numpy as np
from scipy import ndimage
from PIL import Image, ImageDraw, ImageFilter

SRC = sys.argv[1]; OUT = sys.argv[2]
# name: (source number, width out)
JOBS = {
    'hero': (1, 1600), 'queue': (2, 1200), 'payment-code': (3, 1200), 'owner-away': (4, 1200),
    'offline': (5, 1200), 'low-stock': (6, 1200), 'owed': (7, 1200), 'books': (8, 1200),
    'online-shop': (9, 1200), 'delivery': (10, 1200), 'customers-back': (11, 1200), 'team': (12, 1200),
    'branches': (13, 1200), 'advisor': (14, 1200), 'devices': (15, 1200), 'closing-band': (16, 1800),
}
# Mistakes painted over in the source pixels: (x0, y0, x1, y1, card colour).
PATCHES = {
    1: [(140, 452, 532, 490, (252, 251, 244))],    # chart day labels said Mon Mon ... Thu Thu
    3: [(1436, 242, 1946, 290, (247, 246, 238))],  # second "Cash · Mobile money · Card · Bank" line
}
# A pixel is background when it is near white or cream: light (lowest channel at least LIGHT) and
# hardly coloured (channels within GREY of each other). Only background joined to the edge is cut.
LIGHT = 226
GREY = 26
# The rounded fade: a superellipse of power ROUND, solid inside INNER, gone at the edge.
ROUND = 4.5
INNER = 0.76


def cut_mask(a):
    lo, hi = a.min(axis=2), a.max(axis=2)
    light = (lo >= LIGHT) & (hi - lo <= GREY)
    labels, _ = ndimage.label(light)
    edge = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    bg = np.isin(labels, edge[edge > 0])
    return Image.fromarray((~bg * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.5))


def round_mask(w, h):
    yy, xx = np.mgrid[0:h, 0:w]
    d = (np.abs(xx / (w - 1) * 2 - 1) ** ROUND + np.abs(yy / (h - 1) * 2 - 1) ** ROUND) ** (1 / ROUND)
    t = np.clip((1 - d) / (1 - INNER), 0, 1)
    return t * t * (3 - 2 * t)


os.makedirs(OUT, exist_ok=True)
names = sys.argv[3:] or list(JOBS)
for name in names:
    n, width = JOBS[name]
    im = Image.open(os.path.join(SRC, f'{n}.png')).convert('RGB')
    draw = ImageDraw.Draw(im)
    for x0, y0, x1, y1, colour in PATCHES.get(n, []):
        draw.rectangle((x0, y0, x1, y1), fill=colour)
    height = round(im.height * width / im.width)
    im = im.resize((width, height), Image.LANCZOS)
    cut = np.asarray(cut_mask(np.asarray(im).astype(np.int32))) / 255
    alpha = (np.minimum(cut, round_mask(width, height)) * 255).astype(np.uint8)
    im = im.convert('RGBA')
    im.putalpha(Image.fromarray(alpha))
    path = os.path.join(OUT, f'f-{name}.webp')
    im.save(path, 'WEBP', quality=72, method=6)
    print(f'f-{name}|{width}|{height}  {os.path.getsize(path) // 1024} KB')
