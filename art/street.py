"""The street in pieces: road surface, painted surface, two sidewalks, the signal."""
import math
import random

import bpy
from mathutils import Vector

from common import LEAN, SIN, add_bump, ball, box, capsule, group, lathe, material, mesh_object, srgb, tube

# The crossing band, in picture units from the feet line.
BAND = (-0.36, 0.66)
SHEAR = LEAN * SIN
SLAB = 0.42


def height(y):
    """Sidewalk height: a normal kerb, dropped to the road across the crossing."""
    away = max(BAND[0] / SIN - y, y - BAND[1] / SIN, 0)
    return 0.012 + 0.115 * min(1.0, away / SLAB)


def speckled(name, base, others, rough, scale, bump):
    """A stony surface: a base colour with flecks, and slow drifts in tone."""
    m = material(name, base, rough)
    nt = m.node_tree
    n, l = nt.nodes, nt.links
    coord = n.new('ShaderNodeTexCoord')
    cells = n.new('ShaderNodeTexVoronoi')
    cells.inputs['Scale'].default_value = scale
    l.new(coord.outputs['Object'], cells.inputs['Vector'])
    pick = n.new('ShaderNodeSeparateColor')
    l.new(cells.outputs['Color'], pick.inputs['Color'])
    ramp = n.new('ShaderNodeValToRGB')
    ramp.color_ramp.interpolation = 'LINEAR'
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, srgb(others[0])
    e[1].position, e[1].color = 1.0, srgb(others[1])
    a = e.new(0.30); a.color = srgb(base)
    b = e.new(0.78); b.color = srgb(base)
    l.new(pick.outputs[0], ramp.inputs['Fac'])
    drift = n.new('ShaderNodeTexNoise')
    drift.inputs['Scale'].default_value = 1.3
    drift.inputs['Detail'].default_value = 5
    l.new(coord.outputs['Object'], drift.inputs['Vector'])
    tone = n.new('ShaderNodeMapRange')
    tone.inputs['From Min'].default_value, tone.inputs['From Max'].default_value = 0.3, 0.7
    tone.inputs['To Min'].default_value, tone.inputs['To Max'].default_value = 0.86, 1.13
    l.new(drift.outputs[0], tone.inputs['Value'])
    mul = n.new('ShaderNodeVectorMath')
    mul.operation = 'SCALE'
    l.new(ramp.outputs['Color'], mul.inputs[0])
    l.new(tone.outputs['Result'], mul.inputs['Scale'])
    l.new(mul.outputs[0], n['Principled BSDF'].inputs['Base Color'])
    bm = n.new('ShaderNodeBump')
    bm.inputs['Strength'].default_value = bump
    bm.inputs['Distance'].default_value = 0.01
    l.new(cells.outputs['Distance'], bm.inputs['Height'])
    l.new(bm.outputs['Normal'], n['Principled BSDF'].inputs['Normal'])
    return m


def asphalt():
    return speckled('asphalt', '#3d4348', ('#2b3135', '#626a70'), 0.88, 52, 0.5)


def paint():
    """Road paint: bright, a little worn, with the stones showing through."""
    m = asphalt()
    nt = m.node_tree
    n, l = nt.nodes, nt.links
    road = n['Principled BSDF']
    white = n.new('ShaderNodeBsdfPrincipled')
    white.inputs['Base Color'].default_value = srgb('#ecede6')
    white.inputs['Roughness'].default_value = 0.55
    coord = n.new('ShaderNodeTexCoord')
    fine = n.new('ShaderNodeTexNoise')
    fine.inputs['Scale'].default_value = 40
    fine.inputs['Detail'].default_value = 4
    slow = n.new('ShaderNodeTexNoise')
    slow.inputs['Scale'].default_value = 2.1
    slow.inputs['Detail'].default_value = 3
    for t in (fine, slow):
        l.new(coord.outputs['Object'], t.inputs['Vector'])
    add = n.new('ShaderNodeMath'); add.operation = 'MULTIPLY_ADD'
    add.inputs[1].default_value = 0.75
    l.new(slow.outputs[0], add.inputs[0]); l.new(fine.outputs[0], add.inputs[2])
    worn = n.new('ShaderNodeMapRange')
    worn.inputs['From Min'].default_value, worn.inputs['From Max'].default_value = 0.98, 1.16
    worn.inputs['To Min'].default_value, worn.inputs['To Max'].default_value = 0.0, 0.62
    l.new(add.outputs[0], worn.inputs['Value'])
    bump = n.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.16
    bump.inputs['Distance'].default_value = 0.01
    l.new(fine.outputs[0], bump.inputs['Height'])
    l.new(bump.outputs['Normal'], white.inputs['Normal'])
    mix = n.new('ShaderNodeMixShader')
    l.new(worn.outputs['Result'], mix.inputs['Fac'])
    l.new(white.outputs[0], mix.inputs[1]); l.new(road.outputs[0], mix.inputs[2])
    l.new(mix.outputs[0], n['Material Output'].inputs['Surface'])
    return m


def surface(mat):
    return mesh_object('surface', [(-20, -20, 0), (20, -20, 0), (20, 20, 0), (-20, 20, 0)], [(0, 1, 2, 3)], mat, False)


def slab(verts, faces, out, y0, y1, u0, u1, side, lift=0.0, gap=0.007):
    """One flat stone. u runs from the kerb outwards; side is -1 for the left sidewalk."""
    u0, u1, y0, y1 = u0 + gap, u1 - gap, y0 + gap, y1 - gap
    base = len(verts)
    for z in (-0.12, None):
        for u, y in ((u0, y0), (u1, y0), (u1, y1), (u0, y1)):
            verts.append((SHEAR * y + side * u, y, height(y) + lift if z is None else z))
    q = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)]
    if side < 0:
        q = [tuple(reversed(f)) for f in q]
    faces.extend(tuple(base + i for i in f) for f in q)
    out.append(5)


def sidewalk(side):
    rng = random.Random(7 if side < 0 else 11)
    stones = [speckled(f'stone {i}', c, d, 0.85, 70, 0.2) for i, (c, d) in enumerate([
        ('#b3bab8', ('#a3aba9', '#c6ccca')), ('#aab2b0', ('#9ba3a1', '#bec5c2')), ('#bbc2bf', ('#abb3b0', '#cdd3d0'))])]
    kerb = speckled('kerb', '#e4e6e0', ('#b9beb9', '#fbfbf7'), 0.7, 90, 0.2)
    yellow = add_bump(material('tactile', '#f2b400', 0.62), 90, 0.18, 0.004)
    bed = material('joints', '#6f7877', 0.95)

    top, bottom = 5.2, -3.4
    # Bed under the stones, so the joints read as dark sand.
    verts, faces = [], []
    rows = 80
    for i in range(rows + 1):
        y = bottom + (top - bottom) * i / rows
        for u in (0.02, 3.4):
            verts.append((SHEAR * y + side * u, y, height(y) - 0.03))
        verts.append((SHEAR * y + side * 0.02, y, -0.1))
    for i in range(rows):
        a = i * 3
        faces.append((a, a + 3, a + 4, a + 1) if side < 0 else (a, a + 1, a + 4, a + 3))
        faces.append((a, a + 2, a + 5, a + 3))
    mesh_object('bed', verts, faces, bed, False)

    # Kerb stones
    verts, faces, count = [], [], []
    # Joints fall where the ramp starts and ends, so every stone is flat.
    low0, low1 = BAND[0] / SIN, BAND[1] / SIN
    joints = [low0 - SLAB - 0.62 * k for k in range(4, -1, -1)] + [low0 + (low1 - low0) * k / 3 for k in range(4)] + [low1 + SLAB + 0.62 * k for k in range(6)]
    for y0, y1 in zip(joints, joints[1:]):
        slab(verts, faces, count, y0, y1, 0.0, 0.14, side, 0.008, 0.005)
    ob = mesh_object('kerb', verts, faces, kerb, False)
    soften(ob, 0.016)

    # Tactile blocks across the crossing, then paving.
    edge0, edge1 = BAND[0] / SIN, BAND[1] / SIN
    rows = 6
    tall = (edge1 - edge0) / rows
    verts, faces, count = [], [], []
    for i in range(rows):
        slab(verts, faces, count, edge0 + i * tall, edge0 + (i + 1) * tall, 0.14, 0.14 + tall, side, 0.006, 0.004)
    soften(mesh_object('tactile', verts, faces, yellow, False), 0.008)
    n = 5
    for i in range(rows * n):
        for j in range(n):
            y = edge0 + (i + 0.5) * tall / n
            u = 0.14 + (j + 0.5) * tall / n
            ball('dome', (tall / n * 0.34, tall / n * 0.34, 0.017), yellow, (SHEAR * y + side * u, y, height(y) + 0.006))

    size = SLAB
    batches = [([], [], []) for _ in stones]
    row = 0
    y = bottom
    # Rows line up with the tactile strip so no stone is cut by it.
    ys = [edge0 - k * size for k in range(int((edge0 - bottom) / size), 0, -1)] + [edge0 + k * tall * 1.5 for k in range(4)] + [edge1 + k * size for k in range(int((top - edge1) / size))]
    ys = sorted(set(round(v, 4) for v in ys)) + [ys[-1] + size]
    for y0, y1 in zip(ys, ys[1:]):
        inside = y0 >= edge0 - 1e-3 and y1 <= edge1 + 1e-3
        u = 0.14 + (tall if inside else 0)
        first = size * (0.5 if row % 2 else 1.0)
        while u < 3.3:
            w = first if first else size
            first = 0
            b = batches[rng.choice((0, 0, 1, 2))]
            slab(*b, y0, y1, u, u + w, side, rng.uniform(-0.003, 0.003))
            u += w
        row += 1
    for (v, f, _), m in zip(batches, stones):
        soften(mesh_object('paving', v, f, m, False), 0.009)


def soften(ob, width):
    m = ob.modifiers.new('bevel', 'BEVEL')
    m.width = width
    m.segments = 2
    m.limit_method = 'ANGLE'


def signal():
    metal = material('pole', '#4c585c', 0.42, Metallic=0.35)
    shell = material('housing', '#1b2124', 0.42, Coat_Weight=0.3)
    inner = material('hood', '#0d1113', 0.6)
    dark = material('lens', '#262d31', 0.22, Coat_Weight=0.8)
    trim = material('trim', '#8b979a', 0.4, Metallic=0.6)

    top = 1.16
    lathe('pole', [(0.001, 0), (0.036, 0), (0.036, 0.5), (0.034, top - 0.02), (0.02, top), (0.001, top)], metal)
    lathe('foot', [(0.001, 0), (0.088, 0), (0.088, 0.018), (0.070, 0.030), (0.048, 0.036), (0.044, 0.10), (0.036, 0.11)], metal)
    button = box('button box', (0.105, 0.075, 0.175), shell, (0, -0.055, 0.42), 0.016)
    lathe_button = ball('button', (0.026, 0.014, 0.026), trim, (0, -0.095, 0.405))

    parts = [box('housing', (0.40, 0.17, 0.80), shell, (0, 0, 0), 0.045, 4), box('back', (0.30, 0.10, 0.68), shell, (0, 0.10, 0), 0.04)]
    lights = {}
    for name, z, colour in (('red', 0.185, '#ff2f4b'), ('green', -0.185, '#12d997')):
        ring = lathe('ring', [(0.150, 0), (0.168, 0), (0.168, 0.02), (0.150, 0.024)], inner)
        ring.rotation_euler = (math.pi / 2, 0, 0)
        ring.location = (0, -0.082, z)
        # Hood: the upper part of a tube, open below.
        verts, faces = [], []
        steps = 28
        for i in range(steps + 1):
            a = math.radians(-18 + 216 * i / steps)
            deep = 0.05 + 0.115 * max(0.0, math.sin((a + 0.314) / 3.77 * math.pi)) ** 0.7
            for r in (0.172, 0.160):
                verts += [(r * math.cos(a), -0.08, z + r * math.sin(a)), (r * math.cos(a), -0.08 - deep, z + r * math.sin(a))]
        for i in range(steps):
            a, b = i * 4, i * 4 + 4
            faces += [(a, b, b + 1, a + 1), (a + 2, a + 3, b + 3, b + 2), (a + 1, b + 1, b + 3, a + 3)]
        hood = mesh_object('hood', verts, faces, inner)
        glass = bpy.data.materials.new(f'{name} glass')
        glass.use_nodes = True
        g = glass.node_tree.nodes['Principled BSDF']
        g.inputs['Roughness'].default_value = 0.25
        lit = bpy.data.materials.new(f'{name} figure')
        lit.use_nodes = True
        f = lit.node_tree.nodes['Principled BSDF']
        lens = lathe('lens', [(0.001, 0.030), (0.05, 0.028), (0.10, 0.020), (0.15, 0.004), (0.156, 0.0)], glass)
        lens.rotation_euler = (math.pi / 2, 0, 0)
        lens.location = (0, -0.084, z)
        lights[name] = (g, f, colour)
        y = -0.112
        if name == 'red':
            shapes = [((0, 0.086), None, 0.025), ((0, 0.040), (0, -0.012), 0.027), ((-0.040, 0.040), (-0.043, -0.024), 0.0115), ((0.040, 0.040), (0.043, -0.024), 0.0115),
                      ((-0.015, -0.02), (-0.017, -0.104), 0.0145), ((0.015, -0.02), (0.017, -0.104), 0.0145)]
        else:
            shapes = [((-0.010, 0.088), None, 0.025), ((-0.006, 0.044), (0.004, -0.010), 0.025), ((-0.012, 0.045), (-0.050, 0.012), 0.0115), ((-0.050, 0.012), (-0.066, -0.016), 0.0115),
                      ((0.008, 0.045), (0.038, 0.004), 0.0115), ((0.038, 0.004), (0.062, 0.012), 0.0115), ((0.0, -0.014), (-0.034, -0.056), 0.0145), ((-0.034, -0.056), (-0.050, -0.104), 0.0145),
                      ((0.004, -0.014), (0.026, -0.054), 0.0145), ((0.026, -0.054), (0.058, -0.096), 0.0145)]
        figure = []
        for a, b, r in shapes:
            if b is None:
                figure.append(ball('figure', (r, 0.008, r), lit, (a[0], y - 0.003, z + a[1])))
            else:
                figure.append(tube('figure', [(a[0], y, z + a[1]), ((a[0] + b[0]) / 2, y - 0.002, z + (a[1] + b[1]) / 2), (b[0], y, z + b[1])], r, lit))
        parts += [ring, hood, lens, *figure]
    head = group('head', parts, (0, -0.10, 1.04))
    head.rotation_euler = (math.radians(-10), 0, math.radians(-16))

    def show(which):
        for name, (g, f, colour) in lights.items():
            on = name == which
            c = srgb(colour)
            g.inputs['Base Color'].default_value = srgb('#4a1119' if name == 'red' else '#0c3a2c') if on else srgb('#22292d')
            g.inputs['Emission Color'].default_value = c
            g.inputs['Emission Strength'].default_value = 0.55 if on else 0
            f.inputs['Base Color'].default_value = srgb('#ffffff' if on else '#3a4348')
            f.inputs['Emission Color'].default_value = srgb('#fff4f2' if name == 'red' else '#f2fff9')
            f.inputs['Emission Strength'].default_value = 1.6 if on else 0

    return show
