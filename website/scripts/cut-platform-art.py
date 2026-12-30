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
 'thumb-milk':      (2, 978, 806, 1032, 860, 14, 120),
 'thumb-bread':     (2, 978, 868, 1032, 918, 14, 120),
 'thumb-eggs':      (2, 978, 926, 1032, 972, 14, 120),
 'leaf-right':      (3, 1975, 235, 2096, 470, 0, 240),
 'leaf-plans-l':    (6, 0, 440, 260, 1184, 0, 260),
 'leaf-plans-r':    (6, 1880, 330, 2096, 1184, 0, 216),
 'faq-bubble':      (8, 1440, 330, 1620, 485, 14, 180),
 'leaf-faq-l':      (9, 0, 330, 160, 800, 0, 160),
 'leaf-faq-r':      (9, 1900, 40, 2096, 560, 0, 196),
 'shop-phone':      (16, 100, 365, 545, 820, 0, 445),
 'scene-rider':     (16, 630, 465, 1185, 820, 0, 555),
 'scene-stall':     (16, 1245, 430, 1760, 820, 0, 515),
 'os-pay':          (16, 242, 832, 358, 948, 14, 116),
 'os-match':        (16, 645, 832, 761, 948, 14, 116),
 'os-stock':        (16, 1057, 832, 1173, 948, 14, 116),
 'os-offline':      (16, 1452, 832, 1568, 948, 14, 116),
 'os-step1':        (16, 362, 1071, 462, 1171, 14, 100),
 'os-step2':        (16, 851, 1070, 961, 1166, 14, 110),
 'os-step3':        (16, 1359, 1071, 1459, 1171, 14, 100),
 'os-tab-scene':    (15, 9, 178, 980, 1086, 0, 700),
 'os-tab-step1':    (15, 151, 1122, 232, 1220, 14, 81),
 'os-tab-step2':    (15, 472, 1122, 570, 1220, 14, 98),
 'os-tab-step3':    (15, 801, 1122, 890, 1220, 14, 89),
 'os-tab-pay':      (15, 1029, 549, 1143, 663, 14, 114),
 'os-tab-match':    (15, 1029, 705, 1143, 819, 14, 114),
 'os-tab-stock':    (15, 1029, 860, 1143, 974, 14, 114),
 'os-tab-offline':  (15, 1029, 1017, 1143, 1131, 14, 114),
 'os-m-scene':      (13, 497, 381, 1323, 815, 0, 620),
 'r-kiosk':         (12, 89, 443, 709, 849, 0, 490),
 'r-chef':          (12, 741, 488, 1184, 836, 0, 350),
 'r-waiter':        (12, 1222, 481, 1735, 849, 0, 405),
 'r-ic1':          (12, 228, 886, 348, 1006, 14, 120),
 'r-ic2':          (12, 638, 886, 758, 1006, 14, 120),
 'r-ic3':          (12, 1046, 886, 1166, 1006, 14, 120),
 'r-ic4':          (12, 1459, 886, 1579, 1006, 14, 120),
 'r-tab-scene':     (11, 27, 232, 972, 1248, 0, 700),
 'r-tab-ic1':      (11, 1032, 528, 1150, 648, 14, 118),
 'r-tab-ic2':      (11, 1032, 685, 1150, 805, 14, 118),
 'r-tab-ic3':      (11, 1032, 840, 1150, 960, 14, 118),
 'r-tab-ic4':      (11, 1032, 997, 1150, 1117, 14, 118),
 'r-m-scene':       (10, 497, 381, 1323, 825, 0, 620),
 'duka-hero':       (21, 953, 103, 2288, 890, 0, 1000),
 'milk-hero':       (22, 1075, 103, 2288, 826, 0, 900),
 'chem-hero':       (23, 1112, 167, 2288, 826, 0, 880),
 'duka-ic1':       (21, 137, 911, 257, 1031, 14, 120),
 'duka-ic2':       (21, 650, 911, 770, 1031, 14, 120),
 'duka-ic3':       (21, 1184, 911, 1304, 1031, 14, 120),
 'duka-ic4':       (21, 1715, 911, 1835, 1031, 14, 120),
 'milk-ic1':       (22, 180, 840, 296, 956, 14, 116),
 'milk-ic2':       (22, 692, 840, 808, 956, 14, 116),
 'milk-ic3':       (22, 1191, 840, 1307, 956, 14, 116),
 'milk-ic4':       (22, 1679, 840, 1795, 956, 14, 116),
 'chem-ic1':       (23, 171, 850, 299, 978, 14, 128),
 'chem-ic2':       (23, 680, 850, 808, 978, 14, 128),
 'chem-ic3':       (23, 1191, 850, 1319, 978, 14, 128),
 'chem-ic4':       (23, 1703, 850, 1831, 978, 14, 128),
 'milk-ill1':      (22, 294, 977, 556, 1088, 14, 262),
 'milk-ill2':      (22, 771, 985, 1073, 1088, 14, 302),
 'milk-ill3':      (22, 1239, 961, 1565, 1088, 14, 326),
 'milk-ill4':      (22, 1740, 972, 2042, 1088, 14, 302),
 'chem-ill1':      (23, 318, 1001, 564, 1088, 14, 246),
 'chem-ill2':      (23, 842, 1001, 1104, 1088, 14, 262),
 'chem-ill3':      (23, 1335, 969, 1573, 1088, 14, 238),
 'chem-ill4':      (23, 1891, 1012, 2113, 1088, 14, 222),
 'milk-bar':        (22, 1005, 105, 2288, 830, 16, 1000),
}
only = sys.argv[3:]
# Pale pictures on a pale background (leaves): see-through by how far each pixel is from the background.
# Scenes kept whole with their own background, edges faded into the page.
# Fade on the left and bottom only (the right side is the page edge).
FADE_LB = {'duka-hero', 'milk-hero', 'chem-hero'}
FADE = {'milk-ill1', 'milk-ill2', 'milk-ill3', 'milk-ill4', 'chem-ill1', 'chem-ill2', 'chem-ill3', 'chem-ill4', 'r-kiosk', 'r-chef', 'r-waiter', 'r-tab-scene', 'r-m-scene', 'shop-phone', 'scene-rider', 'scene-stall', 'os-tab-scene', 'os-m-scene'}
SOFT = {'leaf-right', 'leaf-plans-l', 'leaf-plans-r', 'leaf-faq-l', 'leaf-faq-r'}
# Areas painted over before cutting (crop coordinates), with the median colour of a ring around each:
# the source pictures' own logo and info cards are not used (owner, 2026-12-30).
PATCHES = {'milk-hero': [(0, 595, 186, 712)], 'chem-hero': [(839, 302, 954, 330)], 'os-tab-scene': [(463, 80, 499, 111), (694, 721, 748, 784)], 'os-m-scene': [(170, 25, 255, 53)], 'scene-rider': [(320, 20, 533, 105), (133, 131, 184, 182), (241, 113, 277, 152)], 'scene-stall': [(4, 36, 107, 165)], 'shop-phone': [(165, 36, 231, 55), (14, 51, 111, 171), (373, 165, 441, 251)], 'rider': [(318, 20, 545, 122), (133, 136, 184, 187), (241, 118, 277, 157)]}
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
    if name in FADE or name in FADE_LB:
        h, w = im.height, im.width
        yy, xx = np.mgrid[0:h, 0:w]
        edge = (np.minimum(xx, h - 1 - yy) if name in FADE_LB else np.minimum.reduce([xx, w - 1 - xx, yy, h - 1 - yy])).astype(float)
        alpha = Image.fromarray(np.clip(edge / (12 if '-ill' in name else 40) * 255, 0, 255).astype(np.uint8))
        out = im.convert('RGBA'); out.putalpha(alpha)
        if out.width > mw: out = out.resize((mw, round(out.height * mw / out.width)), Image.LANCZOS)
        out.save(f'{OUT}/{name}.webp', 'WEBP', quality=86, method=6); print(name, out.size); continue
    if name in SOFT:
        ref = np.median(np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]]), axis=0)
        d = np.abs(a - ref).sum(axis=2).astype(float)
        alpha = Image.fromarray(np.clip((d - 6) * 6, 0, 255).astype(np.uint8))
        out = im.convert('RGBA'); out.putalpha(alpha)
        out = out.crop(out.getbbox())
        if out.width > mw: out = out.resize((mw, round(out.height * mw / out.width)), Image.LANCZOS)
        out.save(f'{OUT}/{name}.webp', 'WEBP', quality=84, method=6); print(name, out.size); continue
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
