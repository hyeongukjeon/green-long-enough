"""blender -b --python render.py -- <part> <out folder> [samples] [first last]

Parts: road, left, right, signal, walker. pack.py turns the results into the app's files.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy

import common
import street
import walker

PPU = 240          # pixels per scene unit: twice the largest size the app shows
FRAMES = 32
LOW, HIGH = -1.2, 2.2

args = sys.argv[sys.argv.index('--') + 1:]
part, out = args[0], os.path.abspath(args[1])
samples = int(args[2]) if len(args) > 2 else 64
os.makedirs(out, exist_ok=True)
scene = common.reset(samples)


def shot(name):
    scene.render.filepath = os.path.join(out, name + '.png')
    bpy.ops.render.render(write_still=True)


if part == 'road':
    common.camera(scene, 0, 5, LOW, HIGH, PPU)
    ob = street.surface(street.asphalt())
    shot('road')
    ob.data.materials[0] = street.paint()
    shot('paint')
elif part in ('left', 'right'):
    side = -1 if part == 'left' else 1
    common.camera(scene, *((-2.6, 0.95) if side < 0 else (-0.5, 2.6)), LOW, HIGH, PPU)
    street.sidewalk(side)
    walker.shadow_floor()
    shot(part)
elif part == 'signal':
    common.camera(scene, -0.42, 0.98, -0.12, 1.48, PPU)
    show = street.signal()
    walker.shadow_floor()
    for state in ('off', 'red', 'green'):
        show(state)
        shot(f'signal-{state}')
elif part == 'walker':
    first, last = (int(args[3]), int(args[4])) if len(args) > 4 else (0, FRAMES)
    common.camera(scene, -0.62, 1.13, -0.28, 1.67, PPU)
    w = walker.Walker()
    walker.shadow_floor()
    for i in range(first, last + 1):
        w.pose(None if i == FRAMES else i / FRAMES)
        bpy.context.view_layer.update()
        shot(f'walker-{i:02d}')
