"""An older woman in a yellow coat with a cane, and her walk.

The walk is worked out rather than keyed: each foot moves back at a constant speed
while it is on the ground. The app moves her by the same distance per cycle, so her
feet do not slide.
"""
import math

import bpy
from mathutils import Vector

from common import add_bump, aim, ball, box, capsule, group, lathe, material, tube

HIP, KNEE_TO_HIP, ANKLE_TO_KNEE, ANKLE = 0.80, 0.375, 0.375, 0.07
STANCE = 0.62          # share of the cycle a foot is on the ground
STEP = 0.46            # how far it travels back in that time
CYCLE = STEP / STANCE  # distance covered by one full cycle, in scene units
SHOULDER = Vector((0.045, 0, 1.235))
UPPER, FORE = 0.265, 0.245
CANE = 0.83


def foot_path(t):
    """(x, lift, pitch) of a foot at time t in 0..1."""
    t %= 1.0
    if t < STANCE:
        u = t / STANCE
        x = STEP * (0.5 - u)
        # Heel first at the start, heel up at the end.
        pitch = 0.22 * max(0, 1 - u / 0.16) - 0.42 * max(0, (u - 0.78) / 0.22) ** 1.5
        return x, 0.045 * max(0, (u - 0.78) / 0.22) ** 1.5, pitch
    u = (t - STANCE) / (1 - STANCE)
    ease = u - math.sin(2 * math.pi * u) / (2 * math.pi) * 0.55
    x = STEP * (-0.5 + ease)
    lift = 0.045 * (1 - u) ** 2 + 0.062 * math.sin(math.pi * u)
    return x, lift, -0.42 * (1 - u) ** 1.5 + 0.22 * u ** 2


def bend(a, b, la, lb, side):
    """Middle joint of a two-part limb between a and b. side=+1 bends forward."""
    d = b - a
    dist = min(d.length, la + lb - 1e-4)
    d = d.normalized()
    along = (la * la - lb * lb + dist * dist) / (2 * dist)
    out = math.sqrt(max(0, la * la - along * along))
    n = Vector((-d.z, 0, d.x)) * side
    n = n.normalized() if n.length else Vector((side, 0, 0))
    return a + d * along + n * out


class Walker:
    def __init__(self):
        coat = material('coat', '#ffbe00', 0.72, Sheen_Weight=0.25, Sheen_Roughness=0.4)
        add_bump(coat, 170, 0.22, 0.004)
        coat_dark = material('coat trim', '#e29a00', 0.7)
        trousers = add_bump(material('trousers', '#33455c', 0.8, Sheen_Weight=0.2), 210, 0.25, 0.003)
        skin = material('skin', '#e3a987', 0.5, Subsurface_Weight=0.18, Subsurface_Scale=0.03)
        hair = add_bump(material('hair', '#e9e8e6', 0.55, Sheen_Weight=0.3), 26, 0.55, 0.012, 1.5)
        blush = material('blush', '#e08f78', 0.55, Subsurface_Weight=0.2, Subsurface_Scale=0.03)
        scarf = add_bump(material('scarf', '#f7f3ea', 0.85, Sheen_Weight=0.4), 120, 0.4, 0.006)
        shoe = material('shoe', '#f3efe6', 0.5)
        sole = material('sole', '#8a5a34', 0.6)
        wood = add_bump(material('cane', '#7a4a26', 0.32, Coat_Weight=0.5), 14, 0.1)
        rubber = material('rubber', '#22262a', 0.7)
        dark = material('dark', '#2a2320', 0.3)
        frame = material('glasses', '#3a4450', 0.25, Metallic=0.6)

        # Coat: a swung shape with a soft hem, wider across the shoulders than front to back.
        body = lathe(
            'coat',
            [(0.150, 0.585), (0.206, 0.575), (0.222, 0.590), (0.214, 0.66), (0.198, 0.78), (0.184, 0.90), (0.181, 1.00),
             (0.188, 1.10), (0.186, 1.18), (0.165, 1.245), (0.120, 1.292), (0.078, 1.315), (0.060, 1.345)],
            coat, (0.80, 1.0))
        placket = tube('placket', [(0.160, 0, 1.17), (0.153, 0, 1.0), (0.160, 0, 0.85), (0.176, 0, 0.62)], 0.009, coat_dark)
        pocket = box('pocket', (0.105, 0.02, 0.022), coat_dark, (0.03, -0.196, 0.835), 0.008)
        pocket.rotation_euler = (0.07, 0.16, 0)
        belt = lathe('hem', [(0.216, 0.604), (0.2265, 0.609), (0.2265, 0.622), (0.215, 0.628)], coat_dark, (0.80, 1.0))
        scarf_a = tube('scarf', [(0.088 * math.cos(a), 0.098 * math.sin(a), 1.322 + 0.014 * math.cos(a)) for a in [i * math.pi / 5 for i in range(10)]], 0.041, scarf, True)
        scarf_b = tube('scarf end', [(0.092, -0.052, 1.30), (0.146, -0.066, 1.24), (0.172, -0.070, 1.15), (0.176, -0.072, 1.07)], 0.030, scarf)
        scarf_b.scale = (1, 1, 1)

        neck = capsule('neck', 0.052, 0.050, 0.10, skin)
        neck.location = (0.018, 0, 1.30)
        head = ball('head', (0.112, 0.104, 0.128), skin, (0.052, 0, 1.485))
        jaw = ball('jaw', (0.074, 0.074, 0.064), skin, (0.088, 0, 1.418))
        nose = ball('nose', (0.022, 0.017, 0.019), skin, (0.164, 0, 1.466))
        cheeks = [ball('cheek', (0.020, 0.024, 0.018), blush, (0.134, y, 1.446)) for y in (-0.062, 0.062)]
        ear = ball('ear', (0.021, 0.013, 0.032), skin, (0.030, -0.104, 1.475))
        eye = ball('eye', (0.007, 0.011, 0.014), dark, (0.1465, -0.049, 1.496))
        eye2 = ball('eye far', (0.007, 0.011, 0.014), dark, (0.1465, 0.049, 1.496))
        smile = tube('smile', [(0.146, -0.040, 1.424), (0.158, -0.022, 1.415), (0.161, 0, 1.413)], 0.0042, material('mouth', '#a85f4a', 0.5))
        glasses = [
            tube('lens', [(0.166 - 0.012 * abs(math.cos(a)), y + 0.034 * math.cos(a), 1.494 + 0.033 * math.sin(a)) for a in [i * math.pi / 6 for i in range(12)]], 0.0042, frame, True)
            for y in (-0.047, 0.047)
        ]
        temple = tube('temple', [(0.158, -0.082, 1.500), (0.10, -0.106, 1.500), (0.036, -0.112, 1.494)], 0.0042, frame)
        # Hair: a cap set back from the face, and a bun.
        cap = ball('hair', (0.120, 0.119, 0.124), hair, (0.008, 0, 1.522))
        fringe = ball('fringe', (0.076, 0.100, 0.040), hair, (0.074, 0, 1.588))
        fringe.rotation_euler = (0, 0.42, 0)
        nape = ball('nape', (0.060, 0.086, 0.060), hair, (-0.050, 0, 1.436))
        bun = ball('bun', (0.064, 0.064, 0.060), hair, (-0.098, 0, 1.592))
        band = tube('hair tie', [(-0.066 + 0.024 * math.cos(a) * 0.6, 0.040 * math.sin(a), 1.572 + 0.040 * math.cos(a) * 0.8) for a in [i * math.pi / 5 for i in range(10)]], 0.009, coat_dark, True)

        self.coat = body
        self.rest = [v.co.copy() for v in body.data.vertices]
        self.hem = belt
        self.hem_rest = [v.co.copy() for v in belt.data.vertices]
        self.pocket = pocket

        self.head = group('head group', [head, jaw, nose, *cheeks, ear, eye, eye2, smile, *glasses, temple, cap, fringe, nape, bun, band])
        self.torso = group('torso', [body, placket, pocket, belt, scarf_a, scarf_b, neck, self.head])

        self.legs = []
        for _ in range(2):
            thigh = capsule('thigh', 0.088, 0.066, KNEE_TO_HIP, trousers)
            shin = capsule('shin', 0.066, 0.055, ANKLE_TO_KNEE - 0.02, trousers)
            cuff = lathe('cuff', [(0.050, 0.0), (0.064, 0.002), (0.066, 0.018), (0.062, 0.045), (0.050, 0.05)], trousers)
            upper = ball('shoe', (0.098, 0.052, 0.046), shoe, (0.044, 0, -0.020))
            heel = ball('shoe back', (0.062, 0.049, 0.058), shoe, (-0.022, 0, -0.004))
            under = lathe('sole', [(0.001, -0.070), (0.90, -0.070), (0.98, -0.064), (1.0, -0.054), (0.96, -0.046), (0.001, -0.045)], sole)
            under.scale = (0.118, 0.057, 1)
            under.location = (0.030, 0, 0)
            foot = group('foot', [upper, heel, under])
            self.legs.append((thigh, shin, cuff, foot))

        self.arms = []
        for _ in range(2):
            up = capsule('sleeve', 0.066, 0.052, UPPER, coat)
            low = capsule('forearm', 0.052, 0.044, FORE - 0.035, coat)
            cuff = lathe('sleeve end', [(0.036, FORE - 0.052), (0.0505, FORE - 0.050), (0.052, FORE - 0.030), (0.048, FORE - 0.018), (0.034, FORE - 0.016)], coat_dark)
            hand = ball('hand', (0.041, 0.031, 0.043), skin)
            self.arms.append((up, low, cuff, hand))

        shaft = capsule('cane shaft', 0.0125, 0.015, CANE - 0.03, wood)
        grip = tube('cane grip', [(0, 0, CANE - 0.05), (0, 0, CANE - 0.005), (0.012, 0, CANE + 0.022), (-0.03, 0, CANE + 0.030), (-0.078, 0, CANE + 0.022)], 0.0165, wood)
        tip = lathe('cane tip', [(0.001, -0.014), (0.021, -0.014), (0.022, 0.0), (0.017, 0.045), (0.001, 0.046)], rubber)
        self.cane = group('cane', [shaft, grip, tip])

    def pose(self, t=None):
        """t in 0..1 through a cycle, or None for standing still."""
        standing = t is None
        # The near leg (towards the camera) is her right, and the cane is in her right hand.
        if standing:
            feet = [(0.045, 0, 0), (-0.045, 0, 0)]
            drop = 0.004
        else:
            feet = [foot_path(t), foot_path(t + 0.5)]
            drop = 0.022 + 0.012 * math.cos(4 * math.pi * (t - 0.05))
        hip = Vector((0, 0, HIP - drop))
        sway = 0 if standing else 0.012 * math.sin(2 * math.pi * t)
        lean = 0.065 if standing else 0.095
        self.torso.location = (0, sway, -drop)
        self.torso.rotation_euler = (0, lean * 0.6, 0)
        self.head.rotation_euler = (0, -0.03, -0.46)

        knees = []
        for (thigh, shin, cuff, foot), (x, lift, pitch), y in zip(self.legs, feet, (-0.082, 0.082)):
            h = hip + Vector((0.01, y + sway, 0))
            ankle = Vector((x, y, ANKLE + lift))
            knee = bend(h, ankle, KNEE_TO_HIP, ANKLE_TO_KNEE, 1)
            knees.append(knee.x)
            aim(thigh, h, knee)
            aim(shin, knee, ankle)
            cuff.matrix_world = shin.matrix_world.copy()
            cuff.matrix_world.translation = ankle + (knee - ankle).normalized() * 0.035
            foot.location = ankle
            foot.rotation_euler = (0, -pitch, 0)

        self._skirt(*knees)
        turn = lean * 0.6
        shoulder = Vector((SHOULDER.x + math.sin(turn) * SHOULDER.z * 0.98, 0, SHOULDER.z * math.cos(turn) - drop - 0.02))
        # Cane: goes with the far leg, a little ahead of it.
        if standing:
            tip = Vector((0.245, -0.225, 0.014))
        else:
            x, lift, _ = foot_path(t + 0.5)
            tip = Vector((x * 0.92 + 0.235, -0.225, 0.014 + lift * 1.15))
        hand_x = 0.205 + (tip.x - 0.235) * 0.42
        hand = Vector((hand_x, -0.218, 0))
        hand.z = tip.z + math.sqrt(CANE ** 2 - (hand.x - tip.x) ** 2) + 0.012
        aim(self.cane, tip, hand)
        self.cane.matrix_world = self.cane.matrix_world.copy()
        self._arm(0, shoulder + Vector((0, -0.172 + sway, 0)), hand)
        if standing:
            other = Vector((0.045, 0.235, 0.715))
        else:
            swing = math.cos(2 * math.pi * (t - 0.04)) * 0.125
            other = Vector((0.075 - swing, 0.235, 0.712 + abs(swing) * 0.16))
        self._arm(1, shoulder + Vector((0, 0.172 + sway, 0)), other)

    def _skirt(self, near, far):
        """Pushes the lower coat out over whichever knee is in front or behind, on each side."""
        for ob, rest in ((self.coat, self.rest), (self.hem, self.hem_rest)):
            for v, r in zip(ob.data.vertices, rest):
                low = min(1.0, max(0.0, (0.90 - r.z) / 0.30))
                side = min(1.0, max(0.0, 0.5 + r.y / 0.20))
                side = side * side * (3 - 2 * side)
                knee = near * (1 - side) + far * side
                # Only the edge on that side of the body is pushed; the other edge hangs.
                front = max(0.0, r.x / 0.17)
                back = max(0.0, -r.x / 0.17)
                push = max(0.0, knee - 0.05) * front * 0.62 + min(0.0, knee + 0.02) * back * 0.62
                v.co = (r.x + push * low ** 1.4, r.y, r.z + abs(push) * 0.10 * low)
            ob.data.update()

    def _arm(self, i, shoulder, hand):
        up, low, cuff, ob = self.arms[i]
        elbow = bend(shoulder, hand, UPPER, FORE, -1)
        aim(up, shoulder, elbow)
        aim(low, elbow, hand)
        cuff.matrix_world = low.matrix_world.copy()
        ob.location = elbow + (hand - elbow).normalized() * (FORE + 0.012)


def shadow_floor():
    me = bpy.data.meshes.new('floor')
    me.from_pydata([(-20, -20, 0), (20, -20, 0), (20, 20, 0), (-20, 20, 0)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new('floor', me)
    bpy.context.scene.collection.objects.link(ob)
    ob.is_shadow_catcher = True
    return ob
