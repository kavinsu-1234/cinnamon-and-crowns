# Animation clips. Executed by characters.py (uses rig, J, rad, Matrix, math).
# Pose values are degrees in body terms: f = forward, out = away from the body, tw = inward twist.
CLIPS = {}
TORSO = ('hips', 'spine', 'chest', 'neck', 'head')
REST3 = {b.name: b.matrix_local.to_3x3() for b in arm.bones}

def rot(bone, f=0, out=0, tw=0):
    s = 1 if bone.endswith('_L') else -1
    if bone in TORSO: R = Matrix.Rotation(rad(tw), 3, 'Z') @ Matrix.Rotation(rad(out), 3, 'Y') @ Matrix.Rotation(rad(f), 3, 'X')
    else: R = Matrix.Rotation(rad(-s * tw), 3, 'Z') @ Matrix.Rotation(rad(-f), 3, 'X') @ Matrix.Rotation(rad(-s * out), 3, 'Y')
    B = REST3[bone]; return (B.inverted() @ R @ B).to_quaternion()

BASE = {'upperarm_L': (4, -22), 'upperarm_R': (4, -22), 'forearm_L': (14,), 'forearm_R': (14,), 'thigh_L': (2, 2), 'thigh_R': (2, 2), 'shin_L': (-4,), 'shin_R': (-4,)}

def clip(name, keys, base=None, loop=True):
    """keys: {frame: {bone: (f, out, tw), 'root': (x, y, z)}}. Missing bones hold the base pose."""
    act = bpy.data.actions.new(name); act.use_fake_user = True
    rig.animation_data_create(); rig.animation_data.action = act
    b0 = {**BASE, **(base or {})}; prev = {}
    for fr, ks in sorted(keys.items()):
        for pb in rig.pose.bones:
            if pb.name in FACE_BONES: continue
            pb.rotation_mode = 'QUATERNION'; q = rot(pb.name, *{**b0, **ks}.get(pb.name, (0,)))
            if pb.name in prev and prev[pb.name].dot(q) < 0: q.negate()
            prev[pb.name] = q; pb.rotation_quaternion = q; pb.keyframe_insert('rotation_quaternion', frame=fr)
        r = ks.get('root', (base or {}).get('root', (0, 0, 0))); h = rig.pose.bones['hips']
        h.location = REST3['hips'].inverted() @ Vector(r); h.keyframe_insert('location', frame=fr)
    CLIPS[name] = max(keys)

def cycle(n, fn, steps=8): return {round(n * i / steps): fn(2 * math.pi * i / steps) for i in range(steps + 1)}
S, C = math.sin, math.cos
def gait(leg, knee, armsw, elbow, lean, bob, drop=0, sway=3, out=-20, crouch=0):
    def fn(t):
        def L(ph):
            a = t + ph; swing = max(0, S(a + .5)); return leg * C(a) + crouch * .9, -(6 + crouch * 1.5 + knee * swing ** 1.3)
        (fl, kl), (fr_, kr) = L(0), L(math.pi)
        return {'root': (0, 0, -drop + bob * -C(2 * t)), 'hips': (lean * .4, -sway * .5 * S(t), sway * C(t)), 'spine': (lean * .3, 0, -sway * C(t)), 'chest': (lean * .3, 0, -sway * 1.2 * C(t)), 'head': (-lean * .8, 0, sway * .8 * C(t)),
                'thigh_L': (fl, 2), 'shin_L': (kl,), 'foot_L': (-.35 * (fl + kl) + 8 * max(0, C(t)),), 'thigh_R': (fr_, 2), 'shin_R': (kr,), 'foot_R': (-.35 * (fr_ + kr) + 8 * max(0, -C(t)),),
                'upperarm_L': (-armsw * C(t), out), 'forearm_L': (elbow + armsw * .35 * -C(t),), 'upperarm_R': (armsw * C(t), out), 'forearm_R': (elbow + armsw * .35 * C(t),)}
    return fn
clip('carry', cycle(34, lambda t: {**gait(22, 40, 0, 0, -2, .012, .018)(t), 'upperarm_L': (38, -14, 10), 'upperarm_R': (38, -14, 10), 'forearm_L': (70, 0, 10), 'forearm_R': (70, 0, 10)}))
br = lambda t, **k: {'chest': (1.2 * S(t),), 'head': (-1 + .8 * S(t + 1), 0, 2 * S(t)), 'upperarm_L': (4 + S(t), -22 + S(t)), 'upperarm_R': (4 + S(t), -22 + S(t)), **k}
SN = {'root': (0, 0, -.21), 'hips': (14,), 'spine': (12,), 'chest': (10,), 'head': (-30,), 'thigh_L': (62, 4), 'shin_L': (-74,), 'foot_L': (12,), 'thigh_R': (28, 6), 'shin_R': (-70,), 'foot_R': (30,), 'forearm_L': (58,), 'forearm_R': (58,)}
clip('jump', {0: {'root': (0, 0, -.12), 'hips': (10,), 'thigh_L': (45,), 'shin_L': (-70,), 'thigh_R': (45,), 'shin_R': (-70,), 'upperarm_L': (-35, -10), 'upperarm_R': (-35, -10)},
              6: {'thigh_L': (30,), 'shin_L': (-30,), 'thigh_R': (-15,), 'shin_R': (-20,), 'foot_L': (-30,), 'foot_R': (-35,), 'upperarm_L': (50, 5), 'upperarm_R': (40, 5), 'forearm_L': (50,), 'forearm_R': (50,)},
              14: {'thigh_L': (42,), 'shin_L': (-52,), 'thigh_R': (6,), 'shin_R': (-40,), 'foot_L': (-20,), 'foot_R': (-30,), 'upperarm_L': (20, 25), 'upperarm_R': (20, 25), 'forearm_L': (40,), 'forearm_R': (40,)}}, loop=False)
clip('fall', cycle(20, lambda t: {'thigh_L': (34 + 6 * S(t),), 'shin_L': (-46,), 'thigh_R': (4 - 6 * S(t),), 'shin_R': (-38,), 'foot_L': (-20,), 'foot_R': (-30,), 'upperarm_L': (15, 38 + 8 * S(t)), 'upperarm_R': (15, 38 - 8 * S(t)), 'forearm_L': (35,), 'forearm_R': (35,)}, 4))

GUARD = {'root': (0, 0, -.06), 'hips': (4, 0, 22), 'chest': (4, 0, -8), 'head': (-4, 0, -14), 'thigh_L': (24, 8), 'shin_L': (-26,), 'thigh_R': (-12, 12), 'shin_R': (-24,), 'foot_R': (18,), 'upperarm_R': (38, -8, 6), 'forearm_R': (68,), 'upperarm_L': (30, -10, 10), 'forearm_L': (78,)}
clip('guard', cycle(56, lambda t: {**GUARD, 'chest': (4 + 1.2 * S(t), 0, -8), 'root': (0, 0, -.06 + .006 * S(t))}, 4))
def seq(base, *ks): return {f: {**base, **k} for f, k in ks}
clip('attack1', seq(GUARD, (0, {}), (6, {'hips': (0, 0, -14), 'spine': (-4, 0, -14), 'chest': (-6, 0, -26), 'head': (0, 0, 30), 'upperarm_R': (120, 28, -25), 'forearm_R': (85,)}),
    (10, {'root': (0, -.10, -.09), 'hips': (10, 0, 26), 'spine': (8, 0, 14), 'chest': (12, 0, 26), 'head': (-8, 0, -40), 'thigh_L': (42, 6), 'shin_L': (-40,), 'thigh_R': (-26, 10), 'upperarm_R': (62, -6, 30), 'forearm_R': (12,)}),
    (14, {'root': (0, -.10, -.10), 'hips': (12, 0, 32), 'spine': (10, 0, 18), 'chest': (14, 0, 32), 'head': (-8, 0, -48), 'thigh_L': (42, 6), 'shin_L': (-42,), 'thigh_R': (-26, 10), 'upperarm_R': (22, -22, 52), 'forearm_R': (26,)}), (24, {})), loop=False)
clip('attack2', seq(GUARD, (0, {'chest': (12, 0, 30), 'upperarm_R': (30, -20, 55), 'forearm_R': (40,)}), (6, {'hips': (4, 0, 34), 'chest': (8, 0, 38), 'head': (0, 0, -50), 'upperarm_R': (70, -14, 72), 'forearm_R': (70,)}),
    (11, {'root': (0, -.08, -.08), 'hips': (4, 0, -6), 'spine': (2, 0, -12), 'chest': (0, 0, -30), 'head': (0, 0, 34), 'upperarm_R': (78, 24, -20), 'forearm_R': (10,), 'thigh_L': (36, 8), 'shin_L': (-36,)}),
    (15, {'root': (0, -.08, -.08), 'hips': (2, 0, -10), 'chest': (-2, 0, -38), 'head': (0, 0, 40), 'upperarm_R': (60, 50, -30), 'forearm_R': (22,)}), (25, {})), loop=False)
SPEAR = {**GUARD, 'upperarm_R': (-8, 4, 8), 'forearm_R': (80,), 'upperarm_L': (46, -12, 22), 'forearm_L': (48,)}
clip('spear_guard', cycle(56, lambda t: {**SPEAR, 'chest': (4 + 1.2 * S(t), 0, -12)}, 4))
clip('thrust', seq(SPEAR, (0, {}), (7, {'root': (0, .06, -.07), 'chest': (0, 0, -30), 'head': (0, 0, 16), 'upperarm_R': (-46, 8, 4), 'forearm_R': (98,)}),
    (11, {'root': (0, -.18, -.12), 'hips': (12, 0, 14), 'chest': (14, 0, 26), 'head': (-14, 0, -34), 'thigh_L': (52, 6), 'shin_L': (-52,), 'thigh_R': (-34, 10), 'shin_R': (-10,), 'upperarm_R': (66, -8, 8), 'forearm_R': (18,), 'upperarm_L': (66, -8, 6), 'forearm_L': (20,)}), (15, {'root': (0, -.16, -.12), 'chest': (12, 0, 22), 'upperarm_R': (62, -8, 8), 'forearm_R': (22,), 'thigh_L': (50, 6), 'shin_L': (-50,)}), (26, {})), loop=False)
BLOCK = {**GUARD, 'upperarm_R': (78, 6, 34), 'forearm_R': (82,), 'upperarm_L': (70, -4, 26), 'forearm_L': (70,), 'chest': (8, 0, 0)}
clip('block', cycle(40, lambda t: {**BLOCK, 'chest': (8 + S(t),)}, 4))
clip('parry', seq(BLOCK, (0, {}), (4, {'chest': (0, 0, -24), 'upperarm_R': (88, 34, -10), 'forearm_R': (40,), 'root': (0, -.05, -.07)}), (12, {})), loop=False)
clip('dodge', {0: {**GUARD}, 5: {**SN, 'root': (0, 0, -.34), 'hips': (44,), 'spine': (30,), 'thigh_L': (96,), 'shin_L': (-110,), 'thigh_R': (70,), 'shin_R': (-110,), 'upperarm_L': (60, -10), 'upperarm_R': (60, -10)}, 11: {**SN, 'root': (0, 0, -.28)}, 18: {**GUARD}}, loop=False)
BOW = {'hips': (0, 0, -58), 'chest': (0, 0, -18), 'head': (0, 0, 70), 'thigh_L': (4, 12), 'thigh_R': (4, 12), 'upperarm_L': (82, 62, -10), 'forearm_L': (4,)}
clip('bow', {0: {**BOW, 'upperarm_R': (80, -10, 66), 'forearm_R': (40,)}, 16: {**BOW, 'upperarm_R': (84, 60, -8), 'forearm_R': (140,)}, 26: {**BOW, 'upperarm_R': (84, 60, -8), 'forearm_R': (142,)}, 29: {**BOW, 'upperarm_R': (84, 78, -20), 'forearm_R': (118,)}, 40: {**BOW, 'upperarm_R': (60, 10, 20), 'forearm_R': (60,)}}, loop=False)
GUN = {'root': (0, 0, -.03), 'hips': (0, 0, -30), 'chest': (4, 0, -8), 'head': (6, 8, 34), 'thigh_L': (14, 8), 'shin_L': (-12,), 'thigh_R': (-6, 12), 'upperarm_L': (74, -6, 12), 'forearm_L': (38,), 'upperarm_R': (52, 24, 6), 'forearm_R': (104, 0, 20)}
clip('aim', cycle(40, lambda t: {**GUN, 'chest': (4 + .6 * S(t), 0, -8)}, 4))
clip('shoot', seq(GUN, (0, {}), (2, {'chest': (-8, 0, -14), 'root': (0, .05, -.03), 'head': (2, 6, 34)}), (14, {})), loop=False)
clip('work', cycle(44, lambda t: {'root': (0, 0, -.06), 'hips': (22,), 'spine': (14 + 6 * S(t),), 'chest': (10 + 8 * S(t),), 'head': (-10,), 'thigh_L': (30, 6), 'shin_L': (-24,), 'thigh_R': (6, 8), 'shin_R': (-22,), 'upperarm_L': (52 - 26 * S(t), -14, 8), 'upperarm_R': (60 - 30 * S(t), -14, 8), 'forearm_L': (46 - 16 * S(t),), 'forearm_R': (46 - 16 * S(t),)}))
SIT = {'root': (0, 0, -.80), 'hips': (-4,), 'spine': (8,), 'thigh_L': (84, 38), 'shin_L': (-128, 0, 40), 'thigh_R': (84, 38), 'shin_R': (-128, 0, 40), 'foot_L': (-20,), 'foot_R': (-20,)}
clip('craft', cycle(36, lambda t: {**SIT, 'chest': (14 + 2 * S(t),), 'head': (16,), 'upperarm_L': (40 + 4 * S(t), -14, 14), 'forearm_L': (48,), 'upperarm_R': (42 + 14 * S(t), -14, 14), 'forearm_R': (48 - 18 * S(t),)}))
clip('drum', cycle(20, lambda t: {'chest': (4,), 'head': (4 + 3 * S(2 * t), 0, 6 * S(t)), 'root': (0, 0, -.01 + .008 * S(2 * t)), 'upperarm_L': (30, -4 + 10 * S(t), 4), 'forearm_L': (62, 0, 26 + 14 * S(t)), 'upperarm_R': (30, -4 - 10 * S(t), 4), 'forearm_R': (62, 0, 26 - 14 * S(t))}))
clip('dance', cycle(48, lambda t: {'root': (.05 * S(t), 0, -.13 + .05 * C(2 * t)), 'hips': (0, 6 * S(t), 12 * S(t)), 'chest': (0, -8 * S(t), -8 * S(t)), 'head': (0, 8 * S(t), 14 * S(t)), 'thigh_L': (34 + 24 * max(0, S(t)), 34), 'shin_L': (-62 - 30 * max(0, S(t)),), 'thigh_R': (34 + 24 * max(0, -S(t)), 34), 'shin_R': (-62 - 30 * max(0, -S(t)),),
    'upperarm_L': (30 + 20 * C(t), 52 + 16 * S(t)), 'forearm_L': (70 + 40 * S(t),), 'upperarm_R': (30 - 20 * C(t), 52 - 16 * S(t)), 'forearm_R': (70 - 40 * S(t),)}))
clip('row', cycle(48, lambda t: {**SIT, 'root': (0, 0, -.55), 'thigh_L': (78, 14), 'shin_L': (-70,), 'thigh_R': (78, 14), 'shin_R': (-70,), 'spine': (10 + 14 * S(t),), 'chest': (6 + 8 * S(t),), 'upperarm_L': (58 + 18 * S(t), -10, 12), 'forearm_L': (50 - 34 * S(t),), 'upperarm_R': (58 + 18 * S(t), -10, 0), 'forearm_R': (50 - 34 * S(t),)}))
clip('pray', cycle(80, lambda t: {'chest': (6 + S(t),), 'head': (14 + S(t),), 'upperarm_L': (46, -14, 20), 'forearm_L': (92, 0, 22), 'upperarm_R': (46, -14, 20), 'forearm_R': (92, 0, 22)}, 4))

# Recorded and authored motion prepared by retarget.py
from mathutils import Quaternion
from human import FACE_BONES as _FB
motion = np.load(os.path.join(HERE, '..', '..', 'assets-src', 'motion.npz')); BODYB = [b for b in BONES if b not in _FB]
for name in sorted({k.split('|')[0] for k in motion.files}):
    q, r = motion[name + '|q'], motion[name + '|r']; act = bpy.data.actions.new(name); act.use_fake_user = True; rig.animation_data.action = act; prev = {}
    for f in range(len(r)):
        for i, b in enumerate(BODYB):
            B = REST3[b].to_quaternion(); d = Quaternion(q[i, f]); par = PARENT.get(b); d = d if par is None else Quaternion(q[BODYB.index(par), f]).inverted() @ d; k = B.inverted() @ d @ B
            if b in prev and prev[b].dot(k) < 0: k.negate()
            prev[b] = k; pb = rig.pose.bones[b]; pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = k; pb.keyframe_insert('rotation_quaternion', frame=f)
        h = rig.pose.bones['hips']; h.location = REST3['hips'].inverted() @ Vector(r[f]); h.keyframe_insert('location', frame=f)
    CLIPS[name] = len(r) - 1
