"""Splits the flat envelope layer ('cottsug') into animatable parts.

Outputs (all on the same 1841x1111 canvas, so they stack with inset:0):
  env-flap.webp        top flap: paper triangle + lace trim (holes transparent) + wax seal
  env-flap-inner.webp  inside of the flap, pre-flipped vertically (shown when the flap is open)
  env-pocket.webp      envelope body with the flap area cut out; lace + seal shadows replaced by paper
  env-inside.webp      inner back wall visible through the opening
  env-back.webp        decorative second envelope behind (own canvas)
"""
import os

import cv2
import numpy as np
from PIL import Image

DEBUG = os.environ.get('ENV_DEBUG')

# Flap geometry, measured on the 2x layer (see the design): the stitched trim
# runs from the top corners to the seal; lace hangs ~130px (perpendicular) below.
XC = 918.0          # vertical symmetry axis
SLOPE = 0.833
Y0 = -26.7          # trim top edge: y = SLOPE * x' + Y0, x' = distance-from-left mirrored at XC
BAND = 40.0         # trim thickness (vertical), opaque part of the flap
LACE = 200.0        # lace zone depth below the trim top edge (vertical)


def lum(rgb):
    return rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def norm_blur(values, weights, sigma):
    """Normalised convolution: smooth estimate of `values` using only weighted pixels."""
    k = int(sigma * 3) | 1
    num = cv2.GaussianBlur(values * weights[..., None], (k, k), sigma)
    den = cv2.GaussianBlur(weights, (k, k), sigma)[..., None]
    return num / np.maximum(den, 1e-4)


def tile_to(patch, H, W, seed=0):
    """Mirror-tiles a grain patch to cover HxW with random offset."""
    ph, pw = patch.shape[:2]
    m = np.concatenate([patch, patch[:, ::-1]], 1)
    m = np.concatenate([m, m[::-1]], 0)
    reps_y = H // m.shape[0] + 2
    reps_x = W // m.shape[1] + 2
    big = np.tile(m, (reps_y, reps_x, 1))
    rng = np.random.default_rng(seed)
    oy, ox = rng.integers(0, ph), rng.integers(0, pw)
    return big[oy:oy + H, ox:ox + W]


def save_rgba(arr_rgb, arr_a, path):
    out = np.dstack([np.clip(arr_rgb, 0, 255), np.clip(arr_a, 0, 255)]).astype(np.uint8)
    im = Image.fromarray(out, 'RGBA')
    return im


def build(layer, save_webp, IMG):
    print('envelope')
    env = layer(74, 'cottsug').topil()
    A = np.asarray(env).astype(np.float32)
    rgb, alpha = A[..., :3], A[..., 3]
    H, W = alpha.shape
    L = lum(rgb)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    xm = np.where(xx <= XC, xx, 2 * XC - xx)
    yA = SLOPE * xm + Y0                      # trim top edge per column
    dy = yy - yA                              # vertical distance below trim top edge

    solid = (dy < BAND).astype(np.float32)    # flap paper + trim
    # soften the cut along the trim's lower edge by 1.5px
    solid = smoothstep(BAND + 1.5, BAND - 1.5, dy)
    lace_zone = ((dy >= BAND - 2) & (dy < LACE)).astype(np.float32)

    # ---------------- wax seal ----------------
    # GrabCut seeded with ellipses around the oval wax seal (cream vs grey lace / olive paper)
    rx0, ry0, rx1, ry1 = 720, 500, 1120, 1000
    sub = np.ascontiguousarray(rgb[ry0:ry1, rx0:rx1].astype(np.uint8))
    gmask = np.full(sub.shape[:2], cv2.GC_BGD, np.uint8)
    cxs, cys = 920 - rx0, 755 - ry0
    cv2.ellipse(gmask, (cxs, cys), (165, 215), 0, 0, 360, cv2.GC_PR_FGD, -1)
    cv2.ellipse(gmask, (cxs, cys), (98, 145), 0, 0, 360, cv2.GC_FGD, -1)
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.grabCut(sub, gmask, None, bgd, fgd, 8, cv2.GC_INIT_WITH_MASK)
    sm = ((gmask == cv2.GC_FGD) | (gmask == cv2.GC_PR_FGD)).astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(sm, 8)
    big = 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])
    sm = (lab == big).astype(np.uint8)
    sm = cv2.morphologyEx(sm, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    ff = sm.copy()
    cv2.floodFill(ff, None, (0, 0), 1)
    sm = sm | (1 - ff)
    seal = np.zeros(L.shape, np.uint8)
    seal[ry0:ry1, rx0:rx1] = sm
    seal_a = cv2.GaussianBlur(seal.astype(np.float32), (0, 0), 0.9)
    sy, sx = np.where(seal > 0)
    seal_box = (sx.min(), sy.min(), sx.max(), sy.max())
    print('   seal box', seal_box)

    # ---------------- paper model ----------------
    # clean flap paper (above "Open me") supplies the grain texture
    patch = rgb[30:180, 300:1500]
    patch_blur = cv2.GaussianBlur(patch, (0, 0), 6)
    grain = patch - patch_blur
    grain_full = tile_to(grain, H, W, seed=3)

    # pixels that are plain paper: low local contrast, inside envelope, away from lace/seal
    Lb = cv2.GaussianBlur(L, (0, 0), 3)
    med = cv2.medianBlur(np.clip(L, 0, 255).astype(np.uint8), 31).astype(np.float32)
    plain = (np.abs(Lb - med) < 6) & (alpha > 250)
    seal_far = cv2.dilate(seal, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (101, 101))) > 0
    w_paper = (plain & (lace_zone < 0.5) & ~seal_far).astype(np.float32)
    P = norm_blur(cv2.GaussianBlur(rgb, (0, 0), 4), w_paper, 45)   # smooth paper colour field

    # ---------------- lace segmentation (inside lace zone) ----------------
    PL = lum(P)
    Lf = cv2.GaussianBlur(L, (0, 0), 0.8)
    diff = Lf - PL
    thread = smoothstep(7, 18, diff)                 # light threads
    shade = smoothstep(9, 26, -diff)                 # shadowed paper seen through the holes
    lace_a = np.maximum(thread, shade * 0.92) * lace_zone
    lace_thread_a = thread * lace_zone
    # drop isolated grain speckles
    lace_a = cv2.morphologyEx(lace_a, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))

    # ---------------- FLAP (front) ----------------
    flap_a = np.maximum(np.maximum(solid, lace_a), seal_a) * (alpha / 255.0)
    flap_rgb = rgb.copy()
    flap = save_rgba(flap_rgb, flap_a * 255, None)
    fb = flap_a.max(0) > 0.01
    flap_bottom = int(np.where(flap_a.max(1) > 0.01)[0].max()) + 2
    print('   flap bottom', flap_bottom)

    # ---------------- POCKET ----------------
    rect = np.zeros_like(alpha)
    rect[8:1095, 21:1816] = 1.0
    # shadow-free paper colour: quadratic surface fitted on clean pocket paper
    fold_d = fold_distance(xx, yy)
    fit = plain & (dy > LACE + 90) & (rect > 0) & (fold_d > 14) & ~seal_far & (yy < 960) & (yy > 80)
    fy, fx = np.where(fit)
    sel = np.random.default_rng(1).choice(len(fy), min(len(fy), 60000), replace=False)
    fy, fx = fy[sel], fx[sel]
    def feats(x, y):
        x = x / W; y = y / H
        return np.stack([np.ones_like(x), x, y, x * x, x * y, y * y], -1)
    Fm = feats(fx.astype(np.float64), fy.astype(np.float64))
    src = cv2.GaussianBlur(rgb, (0, 0), 3)[fy, fx].astype(np.float64)
    coef, *_ = np.linalg.lstsq(Fm, src, rcond=None)
    P_target = (feats(xx.astype(np.float64), yy.astype(np.float64)) @ coef).astype(np.float32)

    # 1) lace + seal area -> fresh paper
    seal_zone = cv2.dilate(seal, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (81, 81))).astype(np.float32)
    seal_zone[965:] = 0                                   # keep the embossed COTTSUG intact
    zone = ((dy >= BAND - 8) & (dy < LACE + 22)).astype(np.float32)
    repl = np.clip(zone + seal_zone, 0, 1)
    repl = np.clip(cv2.GaussianBlur(repl, (0, 0), 3) * 1.3, 0, 1)
    # 2) soft cast shadow of the flap below the lace -> lift it to the clean level
    P_local = norm_blur(cv2.GaussianBlur(rgb, (0, 0), 2), plain.astype(np.float32), 10)
    gain = np.clip(P_target / np.maximum(P_local, 1), 0.8, 1.9)
    wshadow = smoothstep(LACE + 140, LACE + 10, dy)[..., None] * (dy > BAND)[..., None]
    lifted = rgb * (1 + (gain - 1) * wshadow)
    paper_syn = P_target + grain_full
    pocket_rgb = lifted * (1 - repl[..., None]) + paper_syn * repl[..., None]

    # extend the two bottom-flap fold lines up to the pocket edge
    pocket_rgb = extend_folds(pocket_rgb, rgb, P, P_target, yA)

    cut = BAND - 6                                        # pocket edge slightly above trim bottom
    pocket_a = smoothstep(cut - 1.2, cut + 1.2, dy) * alpha * rect
    # paper edge highlight
    edge = np.exp(-((dy - cut - 1.5) ** 2) / 2.0)
    pocket_rgb = pocket_rgb + edge[..., None] * 22
    # faint shading just below the edge (paper bends inward)
    under = np.exp(-np.clip(dy - cut, 0, None) / 18.0) * (dy > cut)
    pocket_rgb = pocket_rgb * (1 - 0.10 * under[..., None])
    pocket = save_rgba(pocket_rgb, pocket_a, None)

    # ---------------- INSIDE WALL ----------------
    base = P.reshape(-1, 3)[w_paper.reshape(-1) > 0].mean(0)
    t = (yy / H)[..., None]
    inside_rgb = base * (0.56 - 0.10 * t) + grain_full * 0.8
    # soft inner shadow under the top edge
    inside_rgb *= (1 - 0.35 * np.exp(-yy / 40.0))[..., None]
    inside = save_rgba(inside_rgb, alpha * rect, None)

    # ---------------- FLAP INNER FACE ----------------
    inner_paper = base * 0.93 + tile_to(grain, H, W, seed=11)
    # back of the wax seal: the part hanging below the paper — smooth cream wax,
    # mirrored, embossing blurred away, soft darker rim
    seal_back = seal_a * (1 - solid)
    wax = rgb[seal > 0].mean(0)
    rim = cv2.GaussianBlur(seal.astype(np.float32), (0, 0), 9)
    shade_rim = (0.72 + 0.28 * np.clip(rim * 1.6, 0, 1))[..., None]
    soft = cv2.GaussianBlur(rgb, (0, 0), 14)
    sb_rgb = (wax * 0.65 + soft * 0.35) * shade_rim * 0.92
    # composite: seal back -> lace -> paper
    out_rgb = sb_rgb.copy()
    out_a = seal_back.copy()
    la = np.maximum(lace_thread_a, lace_a * 0.5) * (1 - solid) * (1 - seal_a)
    out_rgb = rgb * la[..., None] + out_rgb * (1 - la[..., None])
    out_a = la + out_a * (1 - la)
    pa = solid
    out_rgb = inner_paper * pa[..., None] + out_rgb * (1 - pa[..., None])
    out_a = pa + out_a * (1 - pa)
    # un-premultiply-ish guard
    out_a = out_a * (alpha / 255.0)
    inner = save_rgba(out_rgb, out_a * 255, None).transpose(Image.FLIP_TOP_BOTTOM)

    # ---------------- save ----------------
    save_webp(flap, 'env-flap', widths=[1000], quality=86)
    save_webp(inner, 'env-flap-inner', widths=[1000], quality=84)
    save_webp(pocket, 'env-pocket', widths=[1000], quality=84)
    save_webp(inside, 'env-inside', widths=[1000], quality=80)
    sx0, sy0, sx1, sy1 = seal_box
    rose = save_rgba(rgb, seal_a * alpha, None).crop((sx0 - 4, sy0 - 4, sx1 + 5, sy1 + 5))
    rose.save(os.path.join(IMG, 'seal-rose.png'))
    rose.resize((rose.width // 2, rose.height // 2), Image.LANCZOS).save(os.path.join(IMG, 'seal-rose.webp'), 'WEBP', quality=88)
    back = layer(72, 'Слой 26 копия').topil()
    save_webp(back, 'env-back', widths=[1100], quality=82)
    meta = dict(canvas=(W, H), flap_bottom=flap_bottom, seal_box=[int(v) for v in seal_box],
                hinge=8, apex=(XC, SLOPE * XC + Y0))
    print('   meta', meta)

    if DEBUG:
        os.makedirs(DEBUG, exist_ok=True)
        def on(bgc, im, name):
            bg = Image.new('RGBA', im.size, bgc + (255,))
            bg.alpha_composite(im)
            bg.convert('RGB').save(os.path.join(DEBUG, name))
        on((255, 0, 0), flap, 'flap_red.png')
        on((18, 20, 7), flap, 'flap_dark.png')
        on((255, 0, 0), pocket, 'pocket_red.png')
        on((255, 0, 0), inner, 'inner_red.png')
        comp = Image.new('RGBA', env.size, (18, 20, 7, 255))
        comp.alpha_composite(inside); comp.alpha_composite(pocket); comp.alpha_composite(flap)
        comp.convert('RGB').save(os.path.join(DEBUG, 'recomposed.png'))
        o = Image.new('RGBA', env.size, (18, 20, 7, 255))
        o.alpha_composite(inside); o.alpha_composite(pocket)
        o.convert('RGB').save(os.path.join(DEBUG, 'open.png'))
        dbg = np.asarray(env.convert('RGB')).copy()
        for x in range(W):
            for off, col in ((0, (255, 0, 0)), (BAND, (0, 255, 0)), (LACE, (0, 128, 255))):
                y = int(yA[0, x] + off)
                if 0 <= y < H:
                    dbg[y, x] = col
        Image.fromarray(dbg).save(os.path.join(DEBUG, 'lines.png'))


FOLDS = (((50, 995), (480, 595)), ((1786, 995), (1356, 595)))


def fold_distance(xx, yy):
    d = np.full(xx.shape, 1e9, np.float32)
    for (x0, y0), (x1, y1) in FOLDS:
        dx, dy = x1 - x0, y1 - y0
        n = np.hypot(dx, dy)
        d = np.minimum(d, np.abs((xx - x0) * dy - (yy - y0) * dx) / n)
    return d


def extend_folds(pocket_rgb, rgb, P, P_paint, yA):
    """The bottom flap's two fold lines disappear under the lace. Continue them
    (same cross-profile) until they meet the pocket edge so the open envelope
    reads correctly."""
    out = pocket_rgb.copy()
    H, W = rgb.shape[:2]
    # fold line endpoints measured on the layer: from bottom corners towards the seal
    for (x0, y0), (x1, y1) in FOLDS:
        d = np.array([x1 - x0, y1 - y0], np.float32)
        d /= np.linalg.norm(d)
        nrm = np.array([-d[1], d[0]], np.float32)
        # sample cross profile around a clean segment of the line
        samples = []
        for t in np.linspace(120, 480, 60):
            cx, cy = x0 + d[0] * t, y0 + d[1] * t
            prof = []
            for s in range(-8, 9):
                px, py = int(round(cx + nrm[0] * s)), int(round(cy + nrm[1] * s))
                prof.append(rgb[py, px] - P[py, px])
            samples.append(prof)
        prof = np.median(np.array(samples), 0)            # (17, 3) deviation from paper
        # continue beyond the visible part up to the pocket edge
        t = 540.0
        while True:
            cx, cy = x0 + d[0] * t, y0 + d[1] * t
            if cy < yA[0, int(cx)] + BAND - 4 or t > 900:
                break
            for i, s in enumerate(range(-8, 9)):
                px, py = int(round(cx + nrm[0] * s)), int(round(cy + nrm[1] * s))
                if 0 <= px < W and 0 <= py < H:
                    out[py, px] = P_paint[py, px] + prof[i] + (out[py, px] - P_paint[py, px]) * 0.15
            t += 0.5
    return out
