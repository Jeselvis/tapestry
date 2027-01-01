#!/usr/bin/env python3
"""Cut a creature's standing frame into flying pieces: public/res/<NAME>_PARTS.png and .json.

Each piece is a polygon on the frame; TORSO is whatever the others leave. Costs nothing:
no new art, just scissors. Run from the repo root: python3 scripts/cut-parts.py
"""
import json
from PIL import Image, ImageChops, ImageDraw

CUTS = {   # polygons in the pixels of staging/<NAME>/IDLE/frame_00.png (256x192)
    'KILLER_RABBIT': {
        'HEAD':  [(108, 20), (200, 20), (200, 90), (120, 100), (108, 70)],
        'CLUB':  [(40, 40), (106, 40), (150, 130), (135, 150), (40, 110)],
        'LEG_A': [(40, 165), (128, 165), (128, 192), (40, 192)],
        'LEG_B': [(128, 165), (220, 165), (220, 192), (128, 192)],
    },
    'GOOSE': {
        'HEAD':  [(110, 30), (200, 30), (200, 75), (110, 75)],
        'NECK':  [(115, 75), (185, 75), (175, 110), (125, 110)],
        'WING':  [(70, 105), (145, 105), (130, 150), (70, 155)],
        'LEG_A': [(60, 163), (126, 163), (126, 192), (60, 192)],
        'LEG_B': [(126, 163), (200, 163), (200, 192), (126, 192)],
    },
    'PIG': {
        'HEAD':  [(160, 50), (245, 50), (245, 145), (170, 150), (155, 100)],
        'TAIL':  [(20, 100), (52, 100), (52, 135), (20, 135)],
        'HAM':   [(20, 135), (80, 100), (95, 160), (20, 165)],
        'LEG_A': [(20, 163), (128, 163), (128, 192), (20, 192)],
        'LEG_B': [(128, 163), (236, 163), (236, 192), (128, 192)],
    },
    'GOAT': {
        'HEAD':  [(140, 8), (215, 8), (215, 52), (140, 52)],
        'EARS':  [(148, 52), (185, 52), (185, 122), (148, 122)],
        'TAIL':  [(52, 58), (75, 58), (75, 84), (52, 84)],
        'LEG_A': [(40, 128), (105, 128), (105, 192), (40, 192)],
        'LEG_B': [(105, 128), (180, 128), (180, 192), (105, 192)],
    },
}

for name, cuts in CUTS.items():
    art = Image.open(f'staging/{name}/IDLE/frame_00.png').convert('RGBA')
    W, H = art.size
    left = Image.new('L', art.size, 255)        # what no piece has taken yet
    masks = {}
    for piece, poly in cuts.items():
        m = Image.new('L', art.size, 0)
        ImageDraw.Draw(m).polygon(poly, fill=255)
        masks[piece] = ImageChops.multiply(m, left)
        left = ImageChops.subtract(left, masks[piece])
    masks['TORSO'] = left
    masks['HEADLESS'] = ImageChops.invert(masks['HEAD'])

    images, frames, parts, x = [], {}, {}, 0
    for piece, mask in masks.items():
        cut = art.copy()
        cut.putalpha(ImageChops.multiply(art.getchannel('A'), mask))
        box = cut.getchannel('A').point(lambda a: 255 if a > 20 else 0).getbbox()
        if not box:
            continue
        cut = cut.crop(box)
        w, h = cut.size
        cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
        images.append((cut, x))
        frames[piece] = {'frame': {'x': x, 'y': 0, 'w': w, 'h': h}, 'rotated': False, 'trimmed': False,
                         'spriteSourceSize': {'x': 0, 'y': 0, 'w': w, 'h': h}, 'sourceSize': {'w': w, 'h': h}}
        # joint: the stump, on the side that faced the middle of the body
        parts[piece] = {'x': round(cx - W / 2, 1), 'h': round(H - cy, 1),
                        'jx': round((W / 2 - cx) * 0.3, 1), 'jy': round((H * 0.7 - cy) * 0.3, 1), 'bites': 2}
        x += w + 2

    sheet = Image.new('RGBA', (x, max(i.height for i, _ in images)))
    for image, at in images:
        sheet.paste(image, (at, 0))
    sheet.save(f'public/res/{name}_PARTS.png')
    sheet.save(f'public/res/{name}_PARTS.webp', quality=88, alpha_quality=100, method=6)
    flies = [p for p in parts if p not in ('TORSO', 'HEADLESS')]
    deaths = {'behead': {'weight': 25, 'stands': 'HEADLESS', 'flies': ['HEAD']},
              'burst':  {'weight': 50, 'drops': 'TORSO', 'flies': flies, 'explodes': True}}
    with open(f'public/res/{name}_PARTS.json', 'w') as out:
        json.dump({'frames': frames, 'parts': parts, 'deaths': deaths,
                   'meta': {'image': f'{name}_PARTS.png', 'size': {'w': sheet.width, 'h': sheet.height}}}, out, indent=1)
    print(name, list(parts))
