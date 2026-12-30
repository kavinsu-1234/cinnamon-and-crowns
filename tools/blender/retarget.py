"""Moves recorded or authored motion onto the game's skeleton.
Sources: CMU motion capture (BVH, free for any use) and Mesh2Motion (GLB, CC0)."""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from human import BONES, CANON, FACE_BONES, PARENT, align, side, spin, unit
SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets-src')
C = np.array(((1, 0, 0), (0, 0, -1), (0, 1, 0)), float)  # Y up, facing +Z  ->  Z up, facing -Y
def rx(a, ax): c, s = np.cos(a), np.sin(a); o, z = np.ones_like(a), np.zeros_like(a); m = {'X': ((o, z, z), (z, c, -s), (z, s, c)), 'Y': ((c, z, s), (z, o, z), (-s, z, c)), 'Z': ((c, -s, z), (s, c, z), (z, z, o))}[ax]; return np.moveaxis(np.array(m), -1, 0)
def bvh(path):
    """Returns global rotations (frames, joints, 3, 3), positions, joint names, seconds per frame. Metres."""
    t = open(path).read().split(); i = 0; names, par, off, ch, stack = [], [], [], [], []
    while t[i] != 'MOTION':
        if t[i] in ('ROOT', 'JOINT'): names.append(t[i + 1]); par.append(stack[-1] if stack else -1); off.append(None); ch.append([]); cur = len(names) - 1; i += 2
        elif t[i] == 'End': names.append(names[cur] + '_end'); par.append(stack[-1]); off.append(None); ch.append([]); cur = len(names) - 1; i += 2
        elif t[i] == '{': stack.append(cur); i += 1
        elif t[i] == '}': stack.pop(); i += 1
        elif t[i] == 'OFFSET': off[cur] = [float(x) for x in t[i + 1:i + 4]]; i += 4
        elif t[i] == 'CHANNELS': n = int(t[i + 1]); ch[cur] = t[i + 2:i + 2 + n]; i += 2 + n
        else: i += 1
    n = int(t[i + 2]); dt = float(t[i + 5]); D = np.array(t[i + 6:], float).reshape(n, -1); R = np.zeros((n, len(names), 3, 3)); P = np.zeros((n, len(names), 3)); k = 0
    for j in range(len(names)):
        r = np.tile(np.eye(3), (n, 1, 1)); p = np.tile(np.array(off[j], float), (n, 1))
        for c in ch[j]:
            if c.endswith('position'): p[:, 'XYZ'.index(c[0])] = D[:, k] + (0 if j == 0 else off[j]['XYZ'.index(c[0])])
            else: r = r @ rx(np.radians(D[:, k]), c[0])
            k += 1
        if par[j] < 0: R[:, j], P[:, j] = r, p
        else: R[:, j] = R[:, par[j]] @ r; P[:, j] = P[:, par[j]] + np.einsum('nij,nj->ni', R[:, par[j]], p)
    return C @ R @ C.T, P @ C.T, names, dt
CMU = {'hips': 'Hips', 'spine': 'LowerBack', 'chest': 'Spine1', 'neck': 'Neck', 'head': 'Head', **{b + s: L + n for s, L in (('_L', 'Left'), ('_R', 'Right')) for b, n in (('shoulder', 'Shoulder'), ('upperarm', 'Arm'), ('forearm', 'ForeArm'), ('hand', 'Hand'), ('thigh', 'UpLeg'), ('shin', 'Leg'), ('foot', 'Foot'))}}
M2M = {'hips': 'pelvis', 'spine': 'spine_01', 'chest': 'spine_03', 'neck': 'neck_01', 'head': 'head', **{b + s: n + s.lower() for s in ('_L', '_R') for b, n in (('shoulder', 'clavicle'), ('upperarm', 'upperarm'), ('forearm', 'lowerarm'), ('hand', 'hand'), ('thigh', 'thigh'), ('shin', 'calf'), ('foot', 'foot'))}}
LIMB = {'upperarm': ('forearm', 'arm'), 'forearm': ('hand', 'arm'), 'thigh': ('shin', 'thigh'), 'shin': ('foot', 'shin')}
BODY = [b for b in BONES if b not in FACE_BONES]
REST = {}  # joint positions of the game's man, for measuring feet
def rest_joints():
    if not REST: import human as H; REST.update(H.fit(H.morph(H.people('male')))[1])
    return REST
def deltas(R, ref, refpos, ix):
    """Rotation of every game bone away from its resting pose, in body space. ref/refpos: the source's own neutral pose."""
    D = {}
    for b in BODY:
        j = ix[b]; A = np.eye(3); base, S = (b[:-2], b[-2:]) if b[-2:] in ('_L', '_R') else (b, ''); s = 1 if S == '_L' else -1
        if base in LIMB: A = align(side(s, CANON[LIMB[base][1]]), refpos[ix[LIMB[base][0] + S]] - refpos[j])
        if base == 'hand': A = align(side(s, CANON['arm']), refpos[j] - refpos[ix['forearm' + S]])
        D[b] = R[:, j] @ ref[j].T @ A
    return D
def pose_joints(D, root):
    """Joint positions after applying the deltas to the game's skeleton."""
    J = rest_joints(); n = len(root); P = {'hips': J['hips'] + root}
    for b in BODY[1:]: p = PARENT[b]; P[b] = P[p] + D[p] @ (J[b] - J[p])
    return P
def smooth_time(x, k, loop):
    w = np.exp(-(np.arange(-3 * k, 3 * k + 1) / k) ** 2); w /= w.sum(); y = np.pad(x, 3 * k, mode='wrap' if loop else 'edge'); return np.convolve(y, w, 'valid')
def sole(D, P, S):  # lowest point of a foot above its resting height
    J = rest_joints(); toe = np.array((0, -.155, -J['foot' + S][2] + .012)); heel = np.array((0, .045, -J['foot' + S][2])); f = P['foot' + S]; return np.minimum((f + D['foot' + S] @ toe)[:, 2] - .012, (f + D['foot' + S] @ heel)[:, 2])
def ground(D, root, flight, loop):
    P = pose_joints(D, root); low = np.minimum(sole(D, P, '_L'), sole(D, P, '_R')); root = root.copy(); root[:, 2] -= low.min() if flight else smooth_time(low, 3, loop); return root
def _quat(m): from mathutils import Matrix; return np.array(Matrix(m.tolist()).to_quaternion())
def _mat(q): from mathutils import Quaternion; return np.array(Quaternion(q).to_matrix())
def slerp(a, b, t): from mathutils import Quaternion; return np.array(Quaternion(a).slerp(Quaternion(b), t))
def resample(D, root, t):
    """Reads the motion at fractional frames t."""
    i = np.clip(np.floor(t).astype(int), 0, len(root) - 2); f = t - i; out = {b: np.array([_mat(slerp(_quat(D[b][a]), _quat(D[b][a + 1]), float(w))) for a, w in zip(i, f)]) for b in BODY}; return out, root[i] * (1 - f)[:, None] + root[i + 1] * f[:, None]
def close_loop(D, root):
    """Spreads the small mismatch between the last and first frame over the whole cycle."""
    n = len(root) - 1; from mathutils import Quaternion
    for b in BODY:
        e = Quaternion(_quat(D[b][0] @ D[b][-1].T)); one = Quaternion()
        D[b] = np.array([np.array(one.slerp(e, k / n).to_matrix()) @ D[b][k] for k in range(n + 1)])
    return D, root + (root[0] - root[-1]) * (np.arange(n + 1) / n)[:, None]
def cmu(name):
    """A CMU take turned to face -Y and scaled to the game's leg length."""
    R, P, names, dt = bvh(os.path.join(SRC, 'cmu-mocap', name + '.bvh')); ix = {b: names.index(n) for b, n in CMU.items()}; J = rest_joints()
    a, b, c = ix['thigh_L'], ix['shin_L'], ix['foot_L']; size = lambda t, a, b, c: np.linalg.norm(t[b] - t[a]) + np.linalg.norm(t[c] - t[b]); k = size(J, 'thigh_L', 'shin_L', 'foot_L') / size(P[0], a, b, c)
    go = P[-1, 0] - P[1, 0]; T = spin((0, 0, 1), -np.degrees(np.arctan2(go[0], -go[1]))); return deltas(T @ R[1:], R[0], P[0], ix), (P[1:, 0] @ T.T) * k, dt  # the first frame is a T-pose
def cycle(name, flight, fps=30):
    """Cuts one left-to-left stride out of a take and makes it loop."""
    D, root, dt = cmu(name); base = root - root[0]; P = pose_joints(D, base); g = round(.2 / dt); pairs = []; best = None
    for foot, sg in (('foot_L', -1), ('foot_L', 1), ('foot_R', -1), ('foot_R', 1)):  # any repeated moment of the stride will do
        s = smooth_time(sg * (P[foot][:, 1] - P['hips'][:, 1]), max(1, round(.02 / dt)), False); peak = [i for i in range(3, len(s) - 3) if s[i] == s[max(0, i - g):i + g + 1].max()]; pairs += list(zip(peak, peak[1:]))
    for a, b in pairs:
        err = sum(np.degrees(np.arccos(np.clip((np.trace(D[x][a].T @ D[x][b]) - 1) / 2, -1, 1))) for x in BODY) / len(BODY)
        if best is None or err < best[0]: best = (err, a, b)
    if best is None: return None
    err, a, b = best; T = (b - a) * dt; n = round(T * fps); D, r = resample(D, base, np.linspace(a, b, n + 1)); trav = r[-1] - r[0]; r = r - trav * (np.linspace(0, 1, n + 1))[:, None]; r[:, :2] -= r[:-1, :2].mean(0); D, r = close_loop(D, r); r = ground(D, r, flight, True); return dict(D=D, root=r, speed=float(np.hypot(*trav[:2]) / T), err=float(err), secs=T, drift=float(trav[0] / max(abs(trav[1]), 1e-6)))

def stance(c, fps):
    """Speed at which the ground passes under the planted foot: the speed the body must move to avoid sliding."""
    D, root = c['D'], c['root']; P = pose_joints(D, root); J = rest_joints(); pts = []
    for S in ('_L', '_R'):
        for o in ((0, -.155, -J['foot' + S][2] + .012), (0, -.09, -J['foot' + S][2]), (0, .045, -J['foot' + S][2])): pts.append(P['foot' + S] + D['foot' + S] @ np.array(o))
    pts = np.array(pts); v = [(pts[k, i + 1, 1] - pts[k, i, 1]) * fps for i in range(len(root) - 1) for k in [int(np.argmin(pts[:, i, 2] + pts[:, i + 1, 2]))]]; return float(np.median(v)), float(np.percentile(np.abs(np.array(v) - np.median(v)), 75))
def shift(c, k):
    """Starts a loop at another moment, so that every gait begins with the left foot furthest forward."""
    c['D'] = {b: np.concatenate([d[k:-1], d[:k + 1]]) for b, d in c['D'].items()}; c['root'] = np.concatenate([c['root'][k:-1], c['root'][:k + 1]]); return c
def left_first(c): P = pose_joints(c['D'], c['root']); return shift(c, int(np.argmin((P['foot_L'][:, 1] - P['foot_R'][:, 1])[:-1])))
def authored(name, loop, flight=False):
    """A Mesh2Motion clip, played in place."""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.fps = 30; bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, 'mesh2motion', 'human', name + '.glb')); a = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); act = a.animation_data.action; f0, f1 = (int(round(x)) for x in act.frame_range); pb = a.pose.bones
    names = [M2M[b] for b in BODY]; ref = np.array([np.array(a.data.bones[n].matrix_local.to_3x3().normalized()) for n in names]); rp = np.array([a.data.bones[n].head_local[:] for n in names]); R = []; P = []
    for f in range(f0, f1 + 1): sc.frame_set(f); R.append([np.array(pb[n].matrix.to_3x3().normalized()) for n in names]); P.append([pb[n].head[:] for n in names])
    ix = {b: i for i, b in enumerate(BODY)}; J = rest_joints(); D = deltas(np.array(R), ref, rp, ix); root = (np.array(P)[:, 0] - rp[0]) * (J['hips'][2] / rp[0][2]); root[:, :2] -= root[0, :2]
    if loop: D, root = close_loop(D, root)
    root = ground(D, root, flight, loop); Pj = pose_joints(D, root); v = []
    for S in ('_L', '_R'): lo = sole(D, Pj, S); fy = Pj['foot' + S][:, 1]; v += [(fy[i + 1] - fy[i]) * 30 for i in range(len(fy) - 1) if lo[i] < .018 and lo[i + 1] < .018]
    return dict(D=D, root=root, speed=float(np.median(v)) if v and loop else 0., secs=(len(root) - 1) / 30, err=0.)
if __name__ == '__main__':
    import json
    clips = {'stroll': left_first(cycle('35_30', False)), 'walk': left_first(cycle('07_01', False)), 'jog': left_first(cycle('35_18', True)), 'run': left_first(cycle('09_03', True))}
    for n, src, loop in (('idle', 'idle-subtle', 1), ('talk', 'idle-talking', 1), ('listen', 'idle-listening', 1), ('sneak', 'crouch-walk', 1), ('sneak_idle', 'crouch-idle', 1), ('sit', 'sit-ground-idle', 1), ('death', 'death-a', 0), ('hit', 'hit-chest', 0)): clips[n] = authored(src, bool(loop)); clips[n]['loop'] = loop
    clips['sneak'] = {**left_first(clips['sneak'])}
    for n in ('stroll', 'walk', 'jog', 'run', 'sneak'): c = clips[n]; m, sp = stance(c, (len(c['root']) - 1) / c['secs']); print(f'{n}: travelled {c["speed"]:.2f}, ground speed at the foot {m:.2f} (spread {sp:.2f}) m/s'); c['speed'] = m if n in ('stroll', 'walk', 'sneak') else c['speed']
    for n, c in clips.items(): print(f"{n:11} {len(c['root'])} frames  {c['speed']:.2f} m/s  {c['secs']:.2f} s  hips {c['root'][:, 2].min():.3f}..{c['root'][:, 2].max():.3f}")
    np.savez_compressed(os.path.join(SRC, 'motion.npz'), **{f'{n}|q': np.array([[_quat(m) for m in c['D'][b]] for b in BODY]) for n, c in clips.items()}, **{f'{n}|r': c['root'] for n, c in clips.items()})
    json.dump({n: {'speed': round(clips[n]['speed'], 3), 'secs': round(clips[n]['secs'], 3)} for n in ('stroll', 'walk', 'jog', 'run', 'sneak')}, open(os.path.join(SRC, '..', 'src', 'data', 'gait.json'), 'w'))
