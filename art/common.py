"""Shared set-up for the street pictures: camera, light, materials, small modelling helpers.

The camera is orthographic and looks straight up the road from above. That has two
useful effects: a metre along the crossing is the same number of pixels everywhere,
and the pieces can be placed side by side at any distance without a perspective jump.
"""
import math

import bpy
from mathutils import Matrix, Vector

ELEVATION = math.radians(32)
SIN, COS = math.sin(ELEVATION), math.cos(ELEVATION)
# The kerbs lean the same way as in the flat drawing: 0.32 across per 1 up the picture.
LEAN = 0.32
# Picture height in scene units, and where the walker's feet are, measured from the top.
VIEW_H = 3.0
FEET = 0.72


def srgb(hex_colour):
    h = hex_colour.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def reset(samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'OPTIX'
    s.cycles.device = 'GPU'
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 8
    s.render.film_transparent = True
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    s.view_settings.view_transform = 'Standard'
    s.view_settings.look = 'None'
    s.render.use_persistent_data = True

    world = bpy.data.worlds.new('sky')
    s.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background') or world.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs['Color'].default_value = (0.62, 0.76, 1.0, 1)
    bg.inputs['Strength'].default_value = 0.46

    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy = 2.75
    sun.angle = math.radians(5)
    sun.color = (1.0, 0.93, 0.82)
    ob = bpy.data.objects.new('sun', sun)
    s.collection.objects.link(ob)
    # From the front left, high enough that shadows stay short.
    towards = Vector((0.52, 0.55, -1.15))
    ob.rotation_euler = towards.to_track_quat('-Z', 'Y').to_euler()
    return s


def camera(scene, x0, x1, s0, s1, ppu):
    """Frames x0..x1 across and s0..s1 up the picture (0 is the feet line)."""
    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    ob = bpy.data.objects.new('cam', cam)
    scene.collection.objects.link(ob)
    scene.camera = ob
    w, h = x1 - x0, s1 - s0
    cam.ortho_scale = max(w, h)
    cam.clip_end = 100
    ob.rotation_euler = (math.pi / 2 - ELEVATION, 0, 0)
    up = Vector((0, SIN, COS))
    back = Vector((0, -COS, SIN))
    ob.location = Vector(((x0 + x1) / 2, 0, 0)) + up * ((s0 + s1) / 2) + back * 30
    scene.render.resolution_x = round(w * ppu)
    scene.render.resolution_y = round(h * ppu)
    scene.render.resolution_percentage = 100
    return ob


def ground(x, s, z=0.0):
    """World point on the ground that shows at (x, s) in the picture."""
    return Vector((x, s / SIN, z))


# Materials

def material(name, colour, rough=0.6, **extra):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(colour)
    b.inputs['Roughness'].default_value = rough
    for key, value in extra.items():
        b.inputs[key.replace('_', ' ')].default_value = value
    return m


def add_bump(m, scale, strength, distance=0.01, detail=3.0, kind='noise'):
    nt = m.node_tree
    coord = nt.nodes.new('ShaderNodeTexCoord')
    if kind == 'noise':
        tex = nt.nodes.new('ShaderNodeTexNoise')
        tex.inputs['Detail'].default_value = detail
        out = tex.outputs[0]
    else:
        tex = nt.nodes.new('ShaderNodeTexVoronoi')
        out = tex.outputs['Distance']
    tex.inputs['Scale'].default_value = scale
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = strength
    bump.inputs['Distance'].default_value = distance
    nt.links.new(coord.outputs['Object'], tex.inputs['Vector'])
    nt.links.new(out, bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], nt.nodes['Principled BSDF'].inputs['Normal'])
    return m


# Geometry

def mesh_object(name, verts, faces, mat, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if mat:
        me.materials.append(mat)
    return ob


def lathe(name, profile, mat, squash=(1, 1), segments=48):
    """Spins (radius, height) pairs about the z axis."""
    verts, faces = [], []
    for r, z in profile:
        for i in range(segments):
            a = 2 * math.pi * i / segments
            verts.append((r * math.cos(a) * squash[0], r * math.sin(a) * squash[1], z))
    for j in range(len(profile) - 1):
        for i in range(segments):
            k = (i + 1) % segments
            a, b = j * segments, (j + 1) * segments
            faces.append((a + i, a + k, b + k, b + i))
    ob = mesh_object(name, verts, faces, mat)
    subdivide(ob, 1)
    return ob


def subdivide(ob, levels):
    m = ob.modifiers.new('smooth', 'SUBSURF')
    m.levels = m.render_levels = levels


def capsule(name, r0, r1, length, mat, rings=8, segments=28):
    """Runs from the origin up z, with round ends, so neighbours sharing a joint blend together."""
    profile = []
    for i in range(rings + 1):
        a = -math.pi / 2 + (math.pi / 2) * i / rings
        profile.append((max(1e-4, r0 * math.cos(a)), r0 * math.sin(a)))
    for i in range(rings + 1):
        a = (math.pi / 2) * i / rings
        profile.append((max(1e-4, r1 * math.cos(a)), length + r1 * math.sin(a)))
    verts, faces = [], []
    for r, z in profile:
        for i in range(segments):
            a = 2 * math.pi * i / segments
            verts.append((r * math.cos(a), r * math.sin(a), z))
    for j in range(len(profile) - 1):
        for i in range(segments):
            k = (i + 1) % segments
            a, b = j * segments, (j + 1) * segments
            faces.append((a + i, a + k, b + k, b + i))
    return mesh_object(name, verts, faces, mat)


def ball(name, radii, mat, at=(0, 0, 0)):
    ob = lathe(name, [(max(1e-4, math.sin(math.pi * i / 16)), -math.cos(math.pi * i / 16)) for i in range(17)], mat)
    ob.scale = radii
    ob.location = at
    return ob


def box(name, size, mat, at=(0, 0, 0), bevel=0.02, segments=3):
    x, y, z = (v / 2 for v in size)
    verts = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    ob = mesh_object(name, verts, faces, mat)
    ob.location = at
    if bevel:
        m = ob.modifiers.new('bevel', 'BEVEL')
        m.width = bevel
        m.segments = segments
        m.harden_normals = False
    return ob


def tube(name, points, radius, mat, cyclic=False):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = 6
    cu.use_fill_caps = True
    sp = cu.splines.new('NURBS')
    sp.points.add(len(points) - 1)
    for p, co in zip(sp.points, points):
        p.co = (*co, 1)
    sp.use_endpoint_u = not cyclic
    sp.use_cyclic_u = cyclic
    sp.order_u = 3
    cu.materials.append(mat)
    ob = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def aim(ob, a, b):
    """Puts an object that points up z at a, pointing to b."""
    a, b = Vector(a), Vector(b)
    ob.matrix_world = Matrix.Translation(a) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4()


def group(name, children, at=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    e.location = at
    for c in children:
        c.parent = e
    return e
