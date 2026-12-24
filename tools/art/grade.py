"""
Colour-grade the item icons to the game's palette (scripts/content/palette.gd):
shadows lean to ink, muddy wine-purples calm down, leather goes warm, dark
pixels lift off the dark panels; bright saturated pixels (gems, flames, gold)
are the point of the icon and stay as they are.

pack.py runs this on every icon it packs. On its own it grades the packed
icons that aren't graded yet (a PNG text tag says so):

  python3 tools/art/grade.py
"""
import glob
import math
import os

from PIL import Image
from PIL.PngImagePlugin import PngInfo

ICONS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "art", "icons")
TAG = "rhune-grade"
INK_HUE = 268.0  # degrees, OKLCH


def _oklch(c):
    r, g, b = ((v / 255 / 12.92) if v <= 10 else (((v / 255) + 0.055) / 1.055) ** 2.4 for v in c)
    l = (0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) ** (1 / 3)
    m = (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) ** (1 / 3)
    s = (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b) ** (1 / 3)
    L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s
    a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s
    k = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
    return L, a, k


def _rgb(L, a, k):
    l = (L + 0.3963377774 * a + 0.2158037573 * k) ** 3
    m = (L - 0.1055613458 * a - 0.0638541728 * k) ** 3
    s = (L - 0.0894841775 * a - 1.2914855480 * k) ** 3
    out = (4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
           -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
           -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)
    return tuple(round(255 * min(1, max(0, 12.92 * v if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055))) for v in out)


def _step(x, a, b):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def grade_colour(c):
    L, a, k = _oklch(c)
    C, h = math.hypot(a, k), math.degrees(math.atan2(k, a)) % 360
    vivid = _step(C, 0.10, 0.15) * _step(L, 0.42, 0.58)  # gems, flames, gold: hands off
    wine = 1 - _step(min(abs(h - 345), 360 - abs(h - 345)), 25, 60)  # the muddy purple-reds
    to = 48 if L > 0.36 else 285  # leather in the light, ink in the shade
    turn = ((to - h + 540) % 360 - 180) * 0.6 * wine * (1 - vivid)
    h2, C2 = math.radians(h + turn), C * (1 - 0.35 * wine * (1 - vivid))
    a, k = C2 * math.cos(h2), C2 * math.sin(h2)
    dark = (1 - _step(L, 0.12, 0.42)) * (1 - vivid)
    ink = math.radians(INK_HUE)
    a += (0.026 * math.cos(ink) - a) * dark * 0.8
    k += (0.026 * math.sin(ink) - k) * dark * 0.8
    L += (1 - vivid) * 0.055 * _step(L, 0.18, 0.35) * (1 - _step(L, 0.6, 0.9))
    return _rgb(L, a, k)


def grade(im):
    im = im.convert("RGBA")
    px, seen = im.load(), {}
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, al = px[x, y]
            if al:
                if (r, g, b) not in seen:
                    seen[(r, g, b)] = grade_colour((r, g, b))
                px[x, y] = seen[(r, g, b)] + (al,)
    return im


def save(im, path):
    info = PngInfo()
    info.add_text(TAG, "1")
    im.save(path, optimize=True, pnginfo=info)


if __name__ == "__main__":
    n = 0
    for f in sorted(glob.glob(os.path.join(ICONS, "*.png"))):
        im = Image.open(f)
        im.load()
        if TAG not in im.info:
            save(grade(im), f)
            n += 1
    print("graded", n, "icons")
