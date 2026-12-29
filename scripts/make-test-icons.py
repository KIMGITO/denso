#!/usr/bin/env python3
"""Makes the Denso POS Test icons from the live ones: hue turned from amber to blue, plus a
"TEST" band on icons that show it whole. Run again only when the live icons change:

    python3 scripts/make-test-icons.py && npx tauri icon src-tauri/icons-test/source.png -o src-tauri/icons-test

Writes src-tauri/icons-test/source.png (desktop, made into every size by `tauri icon`) and
android/test-res/mipmap-*/ (copied over the live ones by scripts/apply-channel.mjs test).
"""
import colorsys
import os
import shutil

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
HUE_SHIFT = 0.55  # amber (~0.11) to blue (~0.6)
BAND = (220, 38, 38, 255)  # red band, white letters


def recolour(img):
    img = img.convert("RGBA")
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            if s < 0.15:  # leave whites, greys and blacks alone
                continue
            r2, g2, b2 = colorsys.hsv_to_rgb((h + HUE_SHIFT) % 1, s, v)
            px[x, y] = (int(r2 * 255), int(g2 * 255), int(b2 * 255), a)
    return img


def font(size):
    for path in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
                 "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def band(img):
    w, h = img.size
    top = int(h * 0.72)
    bottom = int(h * 0.92)
    d = ImageDraw.Draw(img)
    d.rectangle([0, top, w, bottom], fill=BAND)
    f = font(max(8, int((bottom - top) * 0.75)))
    box = d.textbbox((0, 0), "TEST", font=f)
    tw, th = box[2] - box[0], box[3] - box[1]
    d.text(((w - tw) / 2 - box[0], top + (bottom - top - th) / 2 - box[1]), "TEST", font=f, fill="white")
    return img


def main():
    out = os.path.join(ROOT, "src-tauri/icons-test")
    os.makedirs(out, exist_ok=True)
    src = Image.open(os.path.join(ROOT, "src-tauri/icons/icon.png"))
    band(recolour(src)).save(os.path.join(out, "source.png"))

    res = os.path.join(ROOT, "android/app/src/main/res")
    test_res = os.path.join(ROOT, "android/test-res")
    shutil.rmtree(test_res, ignore_errors=True)
    for folder in sorted(os.listdir(res)):
        if not folder.startswith("mipmap-") or folder.endswith("anydpi-v26"):
            continue
        os.makedirs(os.path.join(test_res, folder), exist_ok=True)
        for name in os.listdir(os.path.join(res, folder)):
            if not name.endswith(".png"):
                continue
            img = recolour(Image.open(os.path.join(res, folder, name)))
            # The adaptive icon's foreground is cropped by the launcher's mask; the band goes on
            # the background layer's colour instead (recoloured), and on the whole legacy icons.
            if name in ("ic_launcher.png", "ic_launcher_round.png"):
                img = band(img)
            img.save(os.path.join(test_res, folder, name))
    print("Wrote", out, "and", test_res)


if __name__ == "__main__":
    main()
