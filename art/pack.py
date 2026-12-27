"""python pack.py <renders> <app folder>: turns the renders into the files the app loads."""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
PPU, COLS = 240, 6


def load(name):
    return Image.open(os.path.join(src, name + '.png'))


def tile(name):
    """Fades the end of the strip into its start, so copies join without a seam."""
    a = np.asarray(load(name).convert('RGB')).astype(np.float32)
    keep = 4 * PPU
    over = a.shape[1] - keep
    mean = a.mean(axis=(0, 1))
    t = np.linspace(0, np.pi / 2, over)[None, :, None]
    # Sine weights keep the grain as strong in the overlap as elsewhere.
    b = a[:, :keep].copy()
    b[:, :over] = (a[:, keep:] - mean) * np.cos(t) + (a[:, :over] - mean) * np.sin(t) + mean
    save(Image.fromarray(b.clip(0, 255).astype(np.uint8)), name, 72)


def clean(im, feather=14):
    """Drops the faint haze a shadow catcher leaves, and fades shadows out at the frame edge."""
    a = np.asarray(im.convert('RGBA')).astype(np.float32)
    al = a[..., 3] / 255
    al = np.where(al < 0.97, np.clip((al - 0.045) / (1 - 0.045), 0, 1), al)
    if feather:
        h, w = al.shape
        y, x = np.mgrid[0:h, 0:w]
        edge = np.minimum.reduce([x, y, w - 1 - x, h - 1 - y]) / feather
        al = np.where(al < 0.97, al * np.clip(edge, 0, 1), al)
    a[..., 3] = al * 255
    a[al == 0] = 0
    return Image.fromarray(a.clip(0, 255).astype(np.uint8), 'RGBA')


def glow(im, off, colour):
    """A soft halo from whichever lens is lit."""
    d = np.abs(np.asarray(im.convert('RGB')).astype(np.int16) - np.asarray(off.convert('RGB')).astype(np.int16)).max(axis=2)
    lit = Image.fromarray(((d > 60) * 255).astype(np.uint8))
    halo = np.asarray(lit.filter(ImageFilter.GaussianBlur(26))).astype(np.float32) * 0.62
    halo = np.where(np.asarray(lit) > 0, 0, halo)
    layer = Image.new('RGBA', im.size, colour + (0,))
    layer.putalpha(Image.fromarray(halo.clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5)))
    return Image.alpha_composite(im, layer)


def save(im, name, quality):
    path = os.path.join(out, name + '.webp')
    im.save(path, 'WEBP', quality=quality, method=6, alpha_quality=88)
    print(f'{name}: {im.width}x{im.height}, {os.path.getsize(path) // 1024} KB')


tile('road')
tile('paint')
for side in ('left', 'right'):
    save(clean(load(side), 0), side, 78)
off = clean(load('signal-off'))
save(off, 'signal-off', 86)
save(glow(clean(load('signal-red')), off, (255, 60, 80)), 'signal-red', 86)
save(glow(clean(load('signal-green')), off, (30, 226, 160)), 'signal-green', 86)
names = sorted(f[:-4] for f in os.listdir(src) if f.startswith('walker-') and f.endswith('.png'))
frames = [clean(load(n)) for n in names]
w, h = frames[0].size
sheet = Image.new('RGBA', (w * COLS, h * -(-len(frames) // COLS)))
for i, f in enumerate(frames):
    sheet.paste(f, ((i % COLS) * w, (i // COLS) * h))
save(sheet, 'walker', 82)
print(f'{len(frames)} frames of {w}x{h}')
