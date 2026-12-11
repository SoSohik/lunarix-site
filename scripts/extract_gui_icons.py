"""Bakes the client's ClickGUI icon glyphs (MTSDF fonts) and images into public/gui/.

usage: python scripts/extract_gui_icons.py <lunarix-client>/src/main/java/assets/client public/gui
Each icon is a white glyph on a transparent 96px square covering [-0.1, 1.1] em, so CSS can size it as 1.2em.
"""
import json
import pathlib
import sys

import numpy as np
from PIL import Image

src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
(out / 'icons').mkdir(parents=True, exist_ok=True)
SIDE, LO, HI = 96, -0.1, 1.1


def glyphs(font, wanted, prefix=''):
    meta = json.loads((src / 'fonts' / f'{font}.json').read_text(encoding='utf-8'))
    atlas = np.asarray(Image.open(src / 'fonts' / f'{font}.png').convert('RGB'), dtype=float) / 255
    height, rng = atlas.shape[0], meta['atlas']['distanceRange']
    for g in meta['glyphs']:
        ch = chr(g['unicode'])
        if ch not in wanted or 'atlasBounds' not in g:
            continue
        a, p = g['atlasBounds'], g['planeBounds']
        # Sample the distance field for every output pixel (bilinear), then take median of RGB.
        ys, xs = np.mgrid[0:SIDE, 0:SIDE] + 0.5
        ex = LO + xs / SIDE * (HI - LO)
        ey = HI - ys / SIDE * (HI - LO)
        u = a['left'] + (ex - p['left']) / (p['right'] - p['left']) * (a['right'] - a['left'])
        v = a['bottom'] + (ey - p['bottom']) / (p['top'] - p['bottom']) * (a['top'] - a['bottom'])
        row = height - v - 0.5
        col = u - 0.5
        r0 = np.clip(np.floor(row).astype(int), 0, height - 2)
        c0 = np.clip(np.floor(col).astype(int), 0, atlas.shape[1] - 2)
        fr, fc = np.clip(row - r0, 0, 1)[..., None], np.clip(col - c0, 0, 1)[..., None]
        s = (atlas[r0, c0] * (1 - fr) * (1 - fc) + atlas[r0 + 1, c0] * fr * (1 - fc)
             + atlas[r0, c0 + 1] * (1 - fr) * fc + atlas[r0 + 1, c0 + 1] * fr * fc)
        med = np.median(s, axis=2)
        # Pixels per distance unit at this output scale.
        scale = SIDE / (HI - LO) / meta['atlas']['size'] * rng
        alpha = np.clip((med - 0.5) * scale + 0.5, 0, 1)
        inside = (u >= a['left']) & (u <= a['right']) & (v >= a['bottom']) & (v <= a['top'])
        alpha[~inside] = 0
        img = np.zeros((SIDE, SIDE, 4), dtype=np.uint8)
        img[..., :3] = 255
        img[..., 3] = (alpha * 255).round().astype(np.uint8)
        Image.fromarray(img, 'RGBA').save(out / 'icons' / f'{prefix}{ch}.png', optimize=True)
        print(font, ch)


# Category and sidebar icons (Category.getIcon / drawSidebarBtn) and the search glyph (Fonts.gui "A").
glyphs('mentions_2', set('BHNLQPEFDCG'))
glyphs('icongui', {'A'}, 'search-')

logo = Image.open(src / 'textures' / 'logo.png').convert('RGBA').resize((96, 96), Image.LANCZOS)
logo.save(out / 'logo.png', optimize=True)
pick = Image.open(src / 'textures' / 'gui.png').convert('RGBA')
pick.thumbnail((264, 240), Image.LANCZOS)
pick.save(out / 'pick.png', optimize=True)
print('done')
