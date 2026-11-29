"""Builds every raster asset of the site from the designer's PSD layers.

    python tools/build_assets.py            # everything
    python tools/build_assets.py envelope   # only one group

Outputs go to public/img, public/works and public/fonts.
"""
import os
import sys
import warnings

import numpy as np
from PIL import Image, ImageFilter

warnings.filterwarnings('ignore')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import psd_source  # noqa: E402

ROOT = psd_source.ROOT
IMG = os.path.join(ROOT, 'public', 'img')
WORKS = os.path.join(ROOT, 'public', 'works')
FONTS = os.path.join(ROOT, 'public', 'fonts')
for d in (IMG, WORKS, FONTS):
    os.makedirs(d, exist_ok=True)

CREAM = (228, 207, 170)

_site = None


def site():
    global _site
    if _site is None:
        _site = psd_source.site()
    return _site


def layer(idx, name=None):
    """1-based index in psd.descendants() order (bottom -> top)."""
    lay = list(site().descendants())[idx - 1]
    if name is not None:
        assert lay.name == name, f'layer {idx}: expected {name!r}, got {lay.name!r}'
    return lay


def save_webp(im, name, widths=None, quality=82, folder=IMG):
    """Saves name.webp at native size and optional downscaled variants name-<w>.webp."""
    out = []
    im.save(os.path.join(folder, f'{name}.webp'), 'WEBP', quality=quality, method=6)
    out.append((im.width, f'{name}.webp'))
    for w in widths or []:
        if w >= im.width:
            continue
        h = round(im.height * w / im.width)
        im.resize((w, h), Image.LANCZOS).save(os.path.join(folder, f'{name}-{w}.webp'), 'WEBP', quality=quality, method=6)
        out.append((w, f'{name}-{w}.webp'))
    print('  ', name, im.size, im.mode, [o[1] for o in out])
    return out


def trim(im, pad=0):
    a = np.asarray(im.getchannel('A'))
    ys, xs = np.where(a > 2)
    box = (max(xs.min() - pad, 0), max(ys.min() - pad, 0), min(xs.max() + 1 + pad, im.width), min(ys.max() + 1 + pad, im.height))
    return im.crop(box), box


def recolor(im, rgb):
    a = im.getchannel('A')
    out = Image.new('RGBA', im.size, rgb + (255,))
    out.putalpha(a)
    return out


# --------------------------------------------------------------------------
def build_hero():
    print('hero')
    psd = site()
    keep = {layer(i) for i in (3, 8, 9, 10, 11)}
    img = psd.composite(viewport=(0, 0, 2862, 1508), layer_filter=lambda l: l in keep or l.kind == 'group')
    img = img.convert("RGB").crop((0, 0, 2834, 1504))  # drop 23px stripe at the right edge
    save_webp(img, 'hero', widths=[1920, 1280, 800], quality=78)

    band = layer(68, 'Слой 30').topil().convert('RGB')
    save_webp(band, 'commission', widths=[1440, 800], quality=78)


def build_decor():
    print('decor')
    save_webp(layer(6).topil(), 'pearls-hero', widths=[700], quality=84)
    save_webp(layer(5).topil(), 'pearls-terms', widths=[1650], quality=84)
    save_webp(layer(30).topil(), 'star', widths=[115], quality=88)
    save_webp(layer(28).topil(), 'flare-right', widths=[200], quality=88)
    save_webp(layer(29).topil(), 'flare-left', widths=[200], quality=88)
    save_webp(layer(31).topil(), 'heart', widths=[200], quality=86)
    save_webp(layer(35).topil(), 'seal', widths=[180], quality=86)
    div, _ = trim(recolor(layer(49).topil(), CREAM))
    save_webp(div, 'divider', quality=90)

    # soft olive glow (from the "Градиентная заливка" layers, fill opacity 36/255)
    g = layer(7).topil()
    a = np.asarray(g.getchannel('A')).astype(np.float32) * (36 / 255)
    glow = Image.new('RGBA', g.size, (75, 83, 22, 0))
    glow.putalpha(Image.fromarray(a.clip(0, 255).astype(np.uint8)))
    glow = glow.resize((g.width // 4, g.height // 4), Image.LANCZOS)
    save_webp(glow, 'glow', quality=80)


def build_cards():
    print('cards')
    save_webp(layer(48, 'Слой 17').topil(), 'card-front', widths=[900], quality=84)
    back = layer(47, 'Слой 19').topil()
    save_webp(back, 'card-back', widths=[1000], quality=82)
    # straighten the toile card (it is rotated ~11.5deg in the layout) so CSS can
    # rotate it and stretch it to any height with background-size: cover
    import cv2
    a = (np.asarray(back.getchannel('A')) > 128).astype(np.uint8)
    cnts, _ = cv2.findContours(a, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    (cx, cy), (rw, rh), ang = cv2.minAreaRect(max(cnts, key=cv2.contourArea))
    if rw < rh:
        rw, rh, ang = rh, rw, ang + 90
    rot = back.rotate(ang, resample=Image.BICUBIC, center=(cx, cy))
    m = 6
    flat = rot.crop((round(cx - rw / 2 + m), round(cy - rh / 2 + m), round(cx + rw / 2 - m), round(cy + rh / 2 - m))).convert('RGB')
    print('   toile straightened angle', round(ang, 2), flat.size)
    save_webp(flat, 'card-toile', widths=[900], quality=80)


def build_works():
    print('works')
    for n, idx in enumerate((60, 65, 63), 1):
        im = layer(idx).topil().convert('RGB')
        im.save(os.path.join(WORKS, f'work-{n:02d}.webp'), 'WEBP', quality=88, method=6)
        th = im.resize((480, round(im.height * 480 / im.width)), Image.LANCZOS)
        th.save(os.path.join(WORKS, f'work-{n:02d}-480.webp'), 'WEBP', quality=82, method=6)
        print('   work', n, im.size)


def build_paper():
    print('paper')
    tp = psd_source.terms()
    paper = list(tp.descendants())[1]
    assert paper.name == 'Слой 1'
    im = paper.topil()
    im, _ = trim(im)
    save_webp(im, 'letter-paper', widths=[1400, 900], quality=82)



def build_grain():
    print('grain')
    rng = np.random.default_rng(7)
    n = rng.normal(128, 38, (256, 256)).clip(0, 255).astype(np.uint8)
    im = Image.fromarray(n, 'L').convert('RGB')
    im.save(os.path.join(IMG, 'grain.webp'), 'WEBP', quality=70)


def build_fonts():
    print('fonts')
    from fontTools import subset
    from fontTools.ttLib import TTFont
    fonts = {
        'bergamasco-light': 'Bergamasco Light.otf',
        'bergamasco-regular': 'Bergamasco Regular.otf',
        'bergamasco-bold': 'Bergamasco Bold.otf',
        'boheme-floral': 'Boheme Floral.ttf',
        'allegretto-script': 'ofont.ru_Allegretto Script One.ttf',
    }
    unicodes = '0020-007E,00A0-00FF,0131,0152-0153,02C6,02DA,02DC,2010-2027,2030,2032-2033,2039-203A,20AC,2122,2190-2193,2212'
    for out, src in fonts.items():
        f = TTFont(os.path.join(ROOT, src))
        opts = subset.Options()
        opts.flavor = 'woff2'
        opts.layout_features = ['*']
        opts.name_IDs = ['*']
        opts.notdef_outline = True
        sub = subset.Subsetter(opts)
        sub.populate(unicodes=subset.parse_unicodes(unicodes))
        sub.subset(f)
        path = os.path.join(FONTS, f'{out}.woff2')
        f.flavor = 'woff2'
        f.save(path)
        print('  ', out, os.path.getsize(path) // 1024, 'KB')


def build_meta():
    print('meta')
    # big star for the commission band (layer is larger than the capsule stars)
    save_webp(layer(69).topil(), 'star-lg', widths=[180], quality=88)
    # favicon: the rose wax seal from the envelope
    seal = Image.open(os.path.join(IMG, 'seal-rose.webp'))  # cut out by tools/envelope.py
    side = max(seal.size)
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.paste(seal, ((side - seal.width) // 2, (side - seal.height) // 2))
    for size, name in ((64, 'favicon.png'), (180, 'apple-touch-icon.png')):
        bg = Image.new('RGBA', (side, side), (18, 20, 7, 255)) if name.startswith('apple') else Image.new('RGBA', (side, side), (0, 0, 0, 0))
        bg.alpha_composite(sq)
        bg.resize((size, size), Image.LANCZOS).save(os.path.join(IMG, name))
    # social preview: the designed hero (with the live "Price list" title) from the PDF
    import pymupdf
    doc = pymupdf.open(os.path.join(ROOT, 'сайт.pdf'))
    page = doc[0]
    z = 1200 / page.rect.width
    clip = pymupdf.Rect(0, 0, page.rect.width, 630 / z)
    pix = page.get_pixmap(matrix=pymupdf.Matrix(z * 2, z * 2), clip=clip)
    og = Image.frombytes('RGB', (pix.width, pix.height), pix.samples).resize((1200, 630), Image.LANCZOS)
    og.save(os.path.join(IMG, 'og.jpg'), quality=86)
    print('   og.jpg, favicon.png, apple-touch-icon.png')


GROUPS = {
    'meta': build_meta,
    'hero': build_hero,
    'decor': build_decor,
    'cards': build_cards,
    'works': build_works,
    'paper': build_paper,
    'grain': build_grain,
    'fonts': build_fonts,
}

if __name__ == '__main__':
    import envelope  # noqa: E402
    GROUPS['envelope'] = lambda: envelope.build(layer, save_webp, IMG)
    want = sys.argv[1:] or list(GROUPS)
    for g in want:
        GROUPS[g]()
