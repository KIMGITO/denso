# Cuts the pictures for the platform's public pages out of the owner's mock-ups (2026-12-30):
# crops each one, removes the light background around it, drops small leftovers (text from removed
# info cards), paints over the mock-ups' own logo, and saves WebP files in website/public/platform/art/.
#   python3 website/scripts/cut-platform-art.py <folder with the mock-ups 1.png..23.png> website/public/platform/art [name ...]
# Needs Pillow, numpy and scipy. Sizes it prints go in ART_TEXT in website/worker/platformArt.ts.
import sys, json
from collections import deque
import numpy as np
from scipy import ndimage
from PIL import Image, ImageFilter
SRC = sys.argv[1]; OUT = sys.argv[2]
# name: (image, x0, y0, x1, y1, tolerance, max_width)
JOBS = {
 'type-duka':       (3, 205, 800, 655, 1078, 22, 560),
 'type-milk':       (3, 655, 800, 1040, 1078, 22, 560),
 'type-restaurant': (3, 1030, 800, 1460, 1078, 22, 560),
 'type-chemist':    (3, 1455, 790, 1895, 1078, 22, 560),
 'restaurant-kiosk':(10, 470, 375, 1350, 840, 18, 900),
 'chef':            (12, 740, 480, 1195, 860, 16, 640),
 'waiter-table':    (12, 1220, 480, 1745, 860, 16, 640),
 'waiter':          (17, 0, 0, 1792, 1344, 14, 900),
 'rider':           (16, 630, 460, 1180, 830, 16, 680),
 'stall-vendor':    (16, 1352, 400, 1750, 825, 16, 680),
 'online-phone':    (18, 0, 0, 1408, 1760, 14, 640),
 'basket':          (19, 0, 0, 1600, 1600, 14, 640),
 'stall':           (20, 0, 0, 1600, 1600, 14, 640),
 'milk-bar':        (22, 1005, 105, 2288, 830, 16, 1000),
}
only = sys.argv[3:]
# Areas painted over before cutting (crop coordinates), with the median colour of a ring around each:
# the source pictures' own logo and info cards are not used (owner, 2026-12-30).
PATCHES = {'rider': [(318, 20, 545, 122), (133, 136, 184, 187), (241, 118, 277, 157)]}
def patch(im, boxes):
    a = np.asarray(im).copy()
    for x0, y0, x1, y1 in boxes:
        ring = np.concatenate([a[y0-4:y0, x0:x1].reshape(-1, 3), a[y1:y1+4, x0:x1].reshape(-1, 3), a[y0:y1, x0-4:x0].reshape(-1, 3), a[y0:y1, x1:x1+4].reshape(-1, 3)])
        a[y0:y1, x0:x1] = np.median(ring, axis=0)
    return Image.fromarray(a)

for name, (img, x0, y0, x1, y1, tol, mw) in JOBS.items():
    if only and name not in only: continue
    im = Image.open(f'{SRC}/{img}.png').convert('RGB').crop((x0, y0, x1, y1))
    if name in PATCHES: im = patch(im, PATCHES[name])
    a = np.asarray(im).astype(np.int32)
    h, w, _ = a.shape
    # Background: light pixels near the colour at the crop's edge, connected to the edge.
    border = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    ref = np.median(border, axis=0)
    light = (a.min(axis=2) > 205) & (np.abs(a - ref).sum(axis=2) < tol * 3)
    lab, _ = ndimage.label(light)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(edge))
    # Drop small leftovers (text from removed white cards): keep pieces of at least 0.6% of the picture.
    flab, n = ndimage.label(~bg)
    if n:
        sizes = ndimage.sum(np.ones_like(flab), flab, range(1, n + 1))
        keep = np.isin(flab, [i + 1 for i, sz in enumerate(sizes) if sz >= 0.006 * h * w])
        bg = ~keep
    alpha = Image.fromarray(np.where(bg, 0, 255).astype(np.uint8))
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.1))
    out = im.convert('RGBA'); out.putalpha(alpha)
    bb = out.getbbox()
    out = out.crop(bb)
    if out.width > mw:
        out = out.resize((mw, round(out.height * mw / out.width)), Image.LANCZOS)
    out.save(f'{OUT}/{name}.webp', 'WEBP', quality=84, method=6)
    print(name, out.size)
