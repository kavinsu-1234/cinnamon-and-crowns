"""Builds people from MakeHuman's CC0 base mesh, face shapes and skin weights (assets-src/makehuman).
Only that CC0 data is used, none of MakeHuman's program code. Metres, Z up, facing -Y."""
import json, os
import numpy as np
from math import radians as rad

MH = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets-src', 'makehuman')
def _load():
    v, uv, faces, groups, g = [], [], [], {}, None
    for ln in open(os.path.join(MH, '3dobjs', 'base.obj')):
        p = ln.split()
        if not p: continue
        if p[0] == 'v': v.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': uv.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': g = p[1]
        elif p[0] == 'f': groups.setdefault(g, []).append(len(faces)); faces.append([tuple(int(q or 1) - 1 for q in c.split('/')[:2]) for c in p[1:]])
    v = np.array(v); return np.column_stack([v[:, 0], -v[:, 2], v[:, 1]]) * .1, np.array(uv), faces, groups
V0, UV, FACES, GROUPS = _load()
SKEL = json.load(open(os.path.join(MH, 'rigs', 'default.mhskel')))
WEIGHTS = json.load(open(os.path.join(MH, 'rigs', 'default_weights.mhw')))['weights']
_cache = {}
def target(name):
    if name not in _cache:
        rows = [ln.split() for ln in open(os.path.join(MH, 'targets', name + '.target')) if ln.strip() and not ln.startswith('#')]
        d = np.array([[float(x) for x in r[1:4]] for r in rows]).reshape(-1, 3); _cache[name] = np.array([int(r[0]) for r in rows], int), np.column_stack([d[:, 0], -d[:, 2], d[:, 1]]) * .1
    return _cache[name]
def morph(shapes, v=None):
    """Applies {target: weight}. A name containing '*' is applied to the left and right side."""
    v = (V0 if v is None else v).copy()
    for n, w in shapes.items():
        for q in ([n.replace('*', 'l'), n.replace('*', 'r')] if '*' in n else [n]): i, d = target(q); v[i] += d * w
    return v
def people(sex, age='young', cau=.5, afr=.2, asi=.3, build='averagemuscle-averageweight'):
    s = {f'macrodetails/{r}-{sex}-{age}': w for r, w in (('caucasian', cau), ('african', afr), ('asian', asi))}; s[f'macrodetails/universal-{sex}-{age}-{build}'] = 1; return s
def joint(v, bone, end='head'): return v[SKEL['joints'][f'{bone}____{end}']].mean(0)

# ---------------------------------------------------------------- fitting to the game's skeleton
from mathutils import Matrix, Vector
def unit(v): v = np.asarray(v, float); return v / np.linalg.norm(v)
def align(a, b): return np.array(Vector(a).rotation_difference(Vector(b)).to_matrix())
def spin(axis, deg): return np.array(Matrix.Rotation(rad(deg), 3, Vector(axis)))
ARM = 30  # resting arm angle from vertical, shared by every clip
def side(s, v): return np.array((v[0] * s, v[1], v[2]), float)
CANON = {'arm': unit((np.sin(rad(ARM)), 0, -np.cos(rad(ARM)))), 'thigh': unit((.01, -.006, -.42)), 'shin': unit((.006, .018, -.415)), 'clav': unit((.142, .005, -.005)), 'foot': unit((.006, -.152, -.06))}
BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'jaw'] + [b + s for s in ('_L', '_R') for b in ('shoulder', 'upperarm', 'forearm', 'hand', 'thigh', 'shin', 'foot', 'lid', 'eye')]
FACE_BONES = {'jaw', 'lid_L', 'lid_R', 'eye_L', 'eye_R'}
PARENT = {'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck', 'jaw': 'head'}
for s in ('_L', '_R'): PARENT.update({'shoulder' + s: 'chest', 'upperarm' + s: 'shoulder' + s, 'forearm' + s: 'upperarm' + s, 'hand' + s: 'forearm' + s, 'thigh' + s: 'hips', 'shin' + s: 'thigh' + s, 'foot' + s: 'shin' + s, 'lid' + s: 'head', 'eye' + s: 'head'})
def _ours(b):
    s = '_' + b[-1] if b[-2:] in ('.L', '.R') else ''; n = b[:-2] if s else b
    for pre, to in (('finger', 'hand'), ('metacarpal', 'hand'), ('wrist', 'hand'), ('lowerarm', 'forearm'), ('upperarm', 'upperarm'), ('clavicle', 'shoulder'), ('upperleg', 'thigh'), ('lowerleg', 'shin'), ('foot', 'foot'), ('toe', 'foot'), ('orbicularis03', 'lid'), ('eye', 'eye')):
        if n.startswith(pre): return {to + s: 1}
    if n == 'shoulder01': return {'shoulder' + s: .55, 'upperarm' + s: .45}
    if n in ('root', 'pelvis', 'spine05'): return {'hips': 1}
    if n in ('spine04', 'spine03'): return {'spine': 1}
    if n in ('spine02', 'spine01', 'breast'): return {'chest': 1}
    if n.startswith('neck'): return {'neck': 1}
    q = b
    while q:
        if q == 'jaw': return {'jaw': 1}
        q = SKEL['bones'][q]['parent']
    return {'head': 1}
def _weights():
    W = np.zeros((len(V0), len(BONES)))
    for b, rows in WEIGHTS.items():
        r = np.array(rows, float); i = r[:, 0].astype(int)
        for to, k in _ours(b).items(): np.add.at(W[:, BONES.index(to)], i, r[:, 1] * k)
    s = W.sum(1); W[s < 1e-6, BONES.index('head')] = 1; return W / W.sum(1, keepdims=True)
W0 = _weights()

def curl(v, a, thumb):
    """Closes the fingers: a = degrees per knuckle."""
    v = v.copy()
    for S in ('.L', '.R'):
        wr, i1, m1, p1 = (joint(v, b + S) for b in ('wrist', 'finger2-1', 'finger3-1', 'finger5-1')); d = unit(m1 - wr); across = unit(p1 - i1); n = np.cross(across, d)
        tip = joint(v, 'finger1-3' + S, 'tail'); n *= np.sign((tip - wr) @ n) or 1
        for k in range(1, 6):
            M = (np.eye(3), np.zeros(3)); ax = np.cross(d, n) if k > 1 else unit(np.cross(unit(joint(v, 'finger1-3' + S, 'tail') - joint(v, 'finger1-1' + S)), unit(p1 - tip))); acc = np.zeros_like(v); wt = np.zeros(len(v)); J = [joint(v, f'finger{k}-{q}{S}') for q in (1, 2, 3)]
            for q in range(3):
                R = spin(ax, (thumb if k == 1 else a)[q]); p = M[0] @ J[q] + M[1]; R2 = R @ M[0]; M = (R2, p - R2 @ J[q]); r = np.array(WEIGHTS[f'finger{k}-{q + 1}{S}'], float); i = r[:, 0].astype(int); acc[i] += (v[i] @ M[0].T + M[1]) * r[:, 1:2]; wt[i] += r[:, 1]
            v = acc + v * (1 - np.clip(wt, 0, 1))[:, None]
    return v
HANDS = {'open': ((16, 22, 14), (6, 8, 8)), 'grip': ((66, 78, 48), (18, 26, 30))}
BODY_IDX = np.array(sorted({q[0] for i in GROUPS['body'] for q in FACES[i]}))

def fit(v, k=1., hands='open'):
    """Poses a morphed person on the shared skeleton directions. Returns vertices and joint positions."""
    v = curl(v, *HANDS[hands]) * k; j = lambda b, e='head': joint(v, b, e); hip = (j('upperleg01.L') + j('upperleg01.R')) / 2
    T = {b: (np.eye(3), np.zeros(3)) for b in BONES}; P = {}
    for S, s in (('_L', 1), ('_R', -1)):
        M = '.' + S[1]; a = side(s, CANON['arm']); sh, el, wr, fi = j('upperarm01' + M), j('lowerarm01' + M), j('wrist' + M), j('finger3-1' + M)
        R1 = align(el - sh, a); el2 = sh + a * np.linalg.norm(el - sh); R2 = align(R1 @ (wr - el), a) @ R1; wr2 = el2 + a * np.linalg.norm(wr - el); R3 = align(R2 @ (fi - wr), a) @ R2
        for b, R, src, dst in (('upperarm', R1, sh, sh), ('forearm', R2, el, el2), ('hand', R3, wr, wr2)): T[b + S] = (R, dst - R @ src); P[b + S] = dst
        th, kn, an = j('upperleg01' + M), j('lowerleg01' + M), j('foot' + M); t, u = side(s, CANON['thigh']), side(s, CANON['shin'])
        R1 = align(kn - th, t); kn2 = th + t * np.linalg.norm(kn - th); R2 = align(R1 @ (an - kn), u) @ R1; an2 = kn2 + u * np.linalg.norm(an - kn)
        for b, R, src, dst in (('thigh', R1, th, th), ('shin', R2, kn, kn2), ('foot', np.eye(3), an, an2)): T[b + S] = (R, dst - R @ src); P[b + S] = dst
        P['shoulder' + S] = j('clavicle' + M); P['lid' + S] = P['eye' + S] = j('eye' + M)
    P.update(hips=hip, spine=j('spine04'), chest=j('spine02'), neck=j('neck01'), head=j('head'), jaw=j('jaw'))
    out = np.zeros_like(v)
    for i, b in enumerate(BONES): out += (v @ T[b][0].T + T[b][1]) * W0[:, i:i + 1]
    d = np.array((0, -hip[1], -out[BODY_IDX, 2].min())); return out + d, {b: p + d for b, p in P.items()}
