"""Builds the shared character library: one rig, bodies, faces, costume parts, animation clips.
Run: blender -b --factory-startup --python tools/blender/characters.py [-- preview.png]
The game merges the parts it needs per character, tinting by material-slot name.
Blender space: Z up, characters face -Y, character's left is +X."""
import bpy, math, os, sys
import numpy as np
from mathutils import Matrix, Vector, kdtree
from math import radians as rad

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from geo import ellipsoid, tube, capsule, join
OUT = os.path.join(HERE, '..', '..', 'assets-src', 'characters.glb')
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30
rng = np.random.default_rng(3)

SLOTS = {'skin': (.36, .20, .12), 'eye': (.85, .82, .76), 'teeth': (.75, .70, .60), 'tongue': (.40, .14, .12), 'hair': (.02, .017, .015), 'scalp': (.02, .017, .015),
         'cloth1': (.75, .66, .50), 'cloth2': (.45, .10, .09), 'trim': (.72, .50, .18), 'metal': (.55, .55, .56), 'leather': (.17, .09, .05)}
mats = {}
for n, c in SLOTS.items():
    m = bpy.data.materials.new(n); m.diffuse_color = (*c, 1); m.use_nodes = True
    b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = .35 if n in ('metal', 'trim') else .75
    b.inputs['Metallic'].default_value = .9 if n in ('metal', 'trim') else 0
    mats[n] = m

# ------------------------------------------------------------------ geometry helpers
def rings(rows, seg=40, close=False):
    """Loft of horizontal rings: rows of (z, fn(theta)->(x, y))."""
    v = []; f = []
    for z, fn in rows:
        for j in range(seg):
            x, y = fn(2 * math.pi * j / seg)[:2]; v.append((x, y, z))
    for i in range(len(rows) - 1):
        f += [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for j in range(seg)]
    return np.array(v), f

def make(name, v, f, slot, slots=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, p)) for p in v], [], f); me.update()
    names = [slot] if slots is None else slots[0]
    for s in names: me.materials.append(mats[s])
    if slots is not None: me.polygons.foreach_set('material_index', slots[1])
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    return o

def evaluated(o, *mods):
    for typ, kw in mods:
        m = o.modifiers.new(typ, typ)
        for k, val in kw.items(): setattr(m, k, val)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    return o

def coords(o):
    a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', a); return a.reshape(-1, 3)
def normals(o):
    a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('normal', a); return a.reshape(-1, 3)

def fix_normals(o):
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(o.data); b.free()

def uv_map(o):
    """Cylindrical UVs in metres x4, enough for weave and grain detail."""
    me = o.data; uv = me.uv_layers.new(name='UVMap'); co = coords(o)
    li = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', li)
    p = co[li]; a = np.arctan2(p[:, 0], -p[:, 1])
    fi = np.repeat(np.arange(len(me.polygons)), [q.loop_total for q in me.polygons])
    first = a[np.array([q.loop_start for q in me.polygons])][fi]
    a = np.where(a - first > math.pi, a - 2 * math.pi, np.where(first - a > math.pi, a + 2 * math.pi, a))
    uv.data.foreach_set('uv', np.column_stack([a * 1.6, p[:, 2] * 10]).ravel())

# ------------------------------------------------------------------ people, from MakeHuman CC0 data (see human.py)
import json, re
import bmesh
from mathutils.bvhtree import BVHTree
import human as H
from human import ARM, BONES, FACE_BONES, PARENT, unit
g = lambda x, c, s: np.exp(-((x - c) / s) ** 2)
def smooth(a, b, x): t = np.clip((np.asarray(x) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(*parts):
    out = {}
    for w, d in parts:
        for k, v in d.items(): out[k] = out.get(k, 0) + v * w
    return out
FULL = [tuple(q[0] for q in H.FACES[i]) for i in H.GROUPS['body']]; FULL_UV = [[H.UV[q[1]] for q in H.FACES[i]] for i in H.GROUPS['body']]
BASE = {'m': mix((.8, H.people('male')), (.2, H.people('male', build='maxmuscle-averageweight'))), 'f': H.people('female')}
K = {'m': 1., 'f': 1.72 / 1.585}  # women are built at the men's height and scaled down in the game
FIT = {k: H.fit(H.morph(BASE[k]), K[k]) for k in 'mf'}; GRIP = {k: H.fit(H.morph(BASE[k]), K[k], 'grip')[0] for k in 'mf'}
RIG = {k: FIT[k][1] for k in 'mf'}; NECK = {k: RIG[k]['neck'][2] + .025 for k in 'mf'}
TREE = {k: BVHTree.FromPolygons(FIT[k][0].tolist(), FULL) for k in 'mf'}
def mask_of(*names): m = np.zeros(len(H.V0)); [np.maximum.at(m, i, np.linalg.norm(d, axis=1) / max(np.linalg.norm(d, axis=1).max(), 1e-9)) for i, d in (H.target(n) for n in names)]; return m
_uv = np.zeros((len(H.V0), 2)); [_uv.__setitem__(q[0], H.UV[q[1]]) for f in H.FACES for q in f]
EAR = np.min([np.hypot(_uv[:, 0] - .8444, _uv[:, 1] - c) for c in (.6256, .3411)], axis=0) < .031  # the two ear islands of the texture layout
LIPS = np.maximum(mask_of('mouth/mouth-upperlip-volume-incr'), mask_of('mouth/mouth-lowerlip-volume-incr'))

# every bone keeps the same resting direction for men, women and children, so one set of clips fits all
DIRS = {b: np.array((0, 0, 1.)) for b in BONES}
for S, sd in (('_L', 1), ('_R', -1)):
    for b, c in (('shoulder', 'clav'), ('upperarm', 'arm'), ('forearm', 'arm'), ('hand', 'arm'), ('thigh', 'thigh'), ('shin', 'shin'), ('foot', 'foot')): DIRS[b + S] = H.side(sd, H.CANON[c])
J = {b: (tuple(RIG['m'][b]), tuple(RIG['m'][b] + DIRS[b] * (.03 if b in FACE_BONES else .10)), PARENT.get(b)) for b in BONES}
arm = bpy.data.armatures.new('Rig'); rig = bpy.data.objects.new('Rig', arm); scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='EDIT')
for n, (h, t, p) in J.items():
    b = arm.edit_bones.new(n); b.head, b.tail = h, t; b.use_deform = True
    if p: b.parent = arm.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')

def skin(name, v, faces, uvs, no=None, slot='skin', slots=None):
    o = make(name, v, faces, slot, slots); uv = o.data.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv', np.array([c for f in uvs for c in f], float).ravel()); o['uvd'] = 1
    if no is not None: o.data.normals_split_custom_set_from_vertices([tuple(n) for n in no]); o['keepn'] = 1
    return o
def pack(co, faces, *per_vertex):
    ids = sorted({i for f in faces for i in f}); m = {i: k for k, i in enumerate(ids)}; return co[ids], [tuple(m[i] for i in f) for f in faces], ids, [a[ids] for a in per_vertex]
def decimate(o, ratio, free):
    """Thins a mesh but leaves vertices where free() is 0 untouched, so neighbouring pieces still meet."""
    vg = o.vertex_groups.new(name='d')
    for i, p in enumerate(coords(o)): vg.add([i], float(free(p)), 'REPLACE')
    return evaluated(o, ('DECIMATE', dict(ratio=ratio, vertex_group='d')))
bodies = {}
WRIST = {k: (RIG[k]['hand_L'], RIG[k]['hand_R']) for k in 'mf'}
near_wrist = lambda k, p: min(np.linalg.norm(p - w) for w in WRIST[k]) < .05
for k in 'mf':
    v = FIT[k][0]; keep = [i for i, f in enumerate(FULL) if v[list(f), 2].mean() < NECK[k] + .05]; c, f, ids, _ = pack(v, [FULL[i] for i in keep])
    bodies['body_' + k] = decimate(skin('body_' + k, c, f, [FULL_UV[i] for i in keep]), .36, lambda p: 0 if p[2] > NECK[k] - .05 or near_wrist(k, p) else 1)

# ------------------------------------------------------------------ faces
F = lambda **o: {k.replace('__', '/', 1).replace('_', '-').replace('X', '*'): v for k, v in o.items()}
sa = dict(cau=.52, afr=.2, asi=.28)
HEADS = {
    'head_m1': ('m', mix((1, H.people('male', **sa)), (1, {'nose/nose-hump-incr': .25, 'nose/nose-width3-incr': .3, 'mouth/mouth-lowerlip-volume-incr': .25, 'head/head-oval': .3}))),
    'head_m2': ('m', mix((.72, H.people('male', **sa)), (.28, H.people('male', 'old', **sa)), (1, {'head/head-square': .45, 'chin/chin-width-incr': .45, 'nose/nose-hump-incr': .55, 'nose/nose-scale-vert-incr': .35, 'eyebrows/eyebrows-trans-forward': .5, 'cheek/*-cheek-bones-incr': .4}))),
    'head_m3': ('m', mix((.8, H.people('male', cau=.6, afr=.12, asi=.28)), (.2, H.people('male', 'old', **sa)), (1, {'head/head-oval': .55, 'head/head-fat-decr': .5, 'cheek/*-cheek-volume-decr': .5, 'nose/nose-width1-decr': .3, 'nose/nose-greek-incr': .3, 'eyes/*-eye-scale-incr': .2}))),
    'head_m4': ('m', mix((1, H.people('male', cau=.38, afr=.42, asi=.2)), (1, {'head/head-round': .3, 'nose/nose-width3-incr': .6, 'mouth/mouth-lowerlip-volume-incr': .4, 'mouth/mouth-upperlip-volume-incr': .3, 'cheek/*-cheek-bones-incr': .5}))),
    'head_m5': ('m', mix((.45, H.people('male', **sa)), (.55, H.people('male', 'old', **sa)), (1, {'head/head-rectangular': .4, 'nose/nose-hump-incr': .4, 'nose/nose-volume-incr': .3, 'eyes/*-eye-bag-out': .3}))),
    'head_old': ('m', mix((1, H.people('male', 'old', **sa)), (1, {'head/head-oval': .3, 'nose/nose-scale-vert-incr': .3, 'cheek/*-cheek-volume-decr': .3}))),
    'head_e1': ('m', mix((.65, H.people('male', cau=1, afr=0, asi=0)), (.35, H.people('male', 'old', cau=1, afr=0, asi=0)), (1, {'head/head-rectangular': .4, 'nose/nose-hump-incr': .5, 'nose/nose-scale-vert-incr': .4, 'chin/chin-prominent-incr': .3}))),
    'head_e2': ('m', mix((1, H.people('male', cau=1, afr=0, asi=0)), (1, {'head/head-oval': .4, 'nose/nose-greek-incr': .4, 'chin/chin-width-decr': .2}))),
    'head_e3': ('m', mix((.3, H.people('male', cau=1, afr=0, asi=0)), (.7, H.people('male', 'old', cau=1, afr=0, asi=0)), (1, {'head/head-square': .4, 'nose/nose-volume-incr': .4, 'eyebrows/eyebrows-trans-forward': .3}))),
    'head_f1': ('f', mix((1, H.people('female', **sa)), (1, {'head/head-oval': .55, 'eyes/*-eye-scale-incr': .35, 'eyes/*-eye-corner2-up': .2, 'mouth/mouth-lowerlip-volume-incr': .4, 'mouth/mouth-upperlip-volume-incr': .25, 'nose/nose-width3-incr': .12, 'nose/nose-hump-incr': .12}))),
    'head_f2': ('f', mix((1, H.people('female', cau=.62, afr=.1, asi=.28)), (1, {'head/head-oval': .7, 'eyes/*-eye-scale-incr': .3, 'eyes/*-eye-corner2-up': .35, 'nose/nose-greek-incr': .25, 'nose/nose-width1-decr': .2, 'mouth/mouth-lowerlip-volume-incr': .3, 'cheek/*-cheek-bones-incr': .3}))),
    'head_f3': ('f', mix((.8, H.people('female', cau=.4, afr=.36, asi=.24)), (.2, H.people('female', 'old', **sa)), (1, {'head/head-round': .35, 'nose/nose-width3-incr': .5, 'mouth/mouth-lowerlip-volume-incr': .45, 'mouth/mouth-upperlip-volume-incr': .35}))),
    'head_fold': ('f', mix((.15, H.people('female', **sa)), (.85, H.people('female', 'old', **sa)), (1, {'head/head-oval': .3}))),
    'head_c': ('m', H.people('male', 'child', **sa)),
}
def hairline(v, eye):
    """Lowest height at which hair grows, by distance from front to back."""
    b = v[H.BODY_IDX]; ear = v[EAR & (v[:, 0] > 0)]; ye, zt = ear[:, 1].mean(), b[:, 2].max(); fr = b[:, 1][b[:, 2] > eye[2] + .05].min(); bk = b[:, 1][b[:, 2] > eye[2]].max(); h = zt - eye[2]
    return lambda y: np.interp(y, [fr, fr + .03, fr + .062, ye - .010, ye + .016, bk], [eye[2] + h * .56, eye[2] + h * .53, eye[2] + h * .22, eye[2] - h * .10, eye[2] - h * .42, eye[2] - h * .64])
SKULL = {}; HEADV = {}; HEADJ = {}; heads = {}
def eyeball(c, R):
    v, f = ellipsoid((0, 0, 0), (R, R, R), 18, 14); v = np.column_stack([v[:, 0], v[:, 2] * -1, v[:, 1]])  # pole forward
    q = (.074, .926); r = .052  # the painted eye sits in an unused corner of the skin map
    uv = [[(q[0] + v[i][0] / R * r * (1 if v[i][1] < 0 else 1.0), q[1] + v[i][2] / R * r) for i in p] for p in f]; return v + c, f, uv
for n, (k, shapes) in HEADS.items():
    base, RJ = FIT[k]; raw = H.morph(shapes) * K[k]; jj = lambda b: H.joint(raw, b)
    if n == 'head_c': s = 1.16 * (base[H.BODY_IDX, 2].max() - RJ['head'][2]) / (raw[H.BODY_IDX, 2].max() - jj('head')[2]); raw = raw * s
    raw = raw + (RJ['head'] - jj('head')); eye = RJ['eye_L']; P = base
    lift = smooth(NECK[k] + .004, NECK[k] + (.05 if n != 'head_c' else .075), P[:, 2])
    skull = 0 if n == 'head_c' else np.where(EAR, 1, smooth(-.012, .004, P[:, 2] - hairline(P, eye)(P[:, 1])) * (P[:, 2] > eye[2] - .09)); v = P + (raw - P) * (lift * (1 - skull))[:, None]; HEADV[n] = v
    hj = {b: H.joint(raw, m) for b, m in (('jaw', 'jaw'), ('eye_L', 'eye.L'), ('eye_R', 'eye.R'))}; hj['lid_L'], hj['lid_R'] = hj['eye_L'], hj['eye_R']; HEADJ[n] = hj
    # face skin above the neck cut; normals come from the whole body so the seam is invisible
    bm = bmesh.new(); vs = [bm.verts.new(p) for p in v]; bm.verts.index_update(); uvl = bm.loops.layers.uv.new('UVMap')
    for f, u in zip(FULL, FULL_UV):
        if v[list(f), 2].max() > NECK[k] - .03:
            q = bm.faces.new([vs[i] for i in f]); [setattr(l[uvl], 'uv', c) for l, c in zip(q.loops, u)]
    bm.normal_update(); bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, NECK[k]), plane_no=(0, 0, 1), dist=1e-5, clear_inner=True)
    [bm.verts.remove(q) for q in list(bm.verts) if not q.link_faces]; bm.verts.index_update(); co = np.array([q.co[:] for q in bm.verts]); no = np.array([q.normal[:] for q in bm.verts])
    fs = [tuple(q.index for q in f.verts) for f in bm.faces]; us = [[tuple(l[uvl].uv) for l in f.loops] for f in bm.faces]; bm.free()
    kd = kdtree.KDTree(len(v)); [kd.insert(p, i) for i, p in enumerate(v)]; kd.balance(); src = np.array([kd.find(p)[1] for p in co]); wt = H.W0[src].copy()
    parts = [(co, fs, us, 'skin', wt, no)]; one = lambda b, m: np.tile(np.eye(len(BONES))[BONES.index(b)], (m, 1))
    for S, M in (('_L', 'l'), ('_R', 'r')):
        c = hj['eye' + S]; ev = np.array(sorted({q[0] for i in H.GROUPS[f'helper-{M}-eye'] for q in H.FACES[i]})); R = np.linalg.norm(raw[ev] - c, axis=1).max(); ec, ef, eu = eyeball(c + (0, .0004, 0), R * .985); parts.append((ec, ef, eu, 'eye', one('eye' + S, len(ec)), unit_rows := (ec - c) / R))
        for q in ('1', '2'):
            fi = [H.FACES[i] for i in H.GROUPS[f'helper-{M}-eyelashes-{q}']]; lv, lf, ids, _ = pack(raw, [tuple(x[0] for x in f) for f in fi]); d = lv - c; r = np.linalg.norm(d, axis=1); a = np.arctan2(d[:, 0], -d[:, 1]); u = .885 + .105 * (a - a.min()) / np.ptp(a); w = (r - r.min()) / np.ptp(r); up = lv[:, 2].mean() > c[2]
            parts.append((lv, lf, [[(u[i], w[i]) for i in f] for f in lf], 'hair', one('lid' + S if up else 'head', len(lv)), d / r[:, None]))
    for grp, slot, b in (('helper-upper-teeth', 'teeth', 'head'), ('helper-lower-teeth', 'teeth', 'jaw'), ('helper-tongue', 'tongue', 'jaw')):
        tv, tf, ids, _ = pack(raw, [tuple(x[0] for x in H.FACES[i]) for i in H.GROUPS[grp]]); parts.append((tv, tf, [[(0, 0)] * len(f) for f in tf], slot, one(b, len(tv)), None))
    SL = ['skin', 'eye', 'teeth', 'tongue', 'hair']; V = []; Fs = []; U = []; mi = []; Wt = []; N = []; c = 0
    for pv, pf, pu, slot, w, pn in parts:
        V.append(pv); Fs += [tuple(i + c for i in f) for f in pf]; U += pu; mi += [SL.index(slot)] * len(pf); Wt.append(w); c += len(pv)
        if pn is None: pn = pv - pv.mean(0); pn = pn / np.linalg.norm(pn, axis=1)[:, None]
        N.append(pn)
    o = heads[n] = skin(n, np.vstack(V), Fs, U, np.vstack(N), None, (SL, mi)); o['w'] = 1; SKULL[n] = np.vstack(Wt)
HTREE = {n: BVHTree.FromPolygons(v.tolist(), FULL) for n, v in HEADV.items()}

# ------------------------------------------------------------------ hair: strips of strands that follow the head
def on(tree, p): loc, no, _, _ = tree.find_nearest(Vector(p)); return np.array(loc), np.array(no)
class Strands:
    def __init__(s): s.v = []; s.f = []; s.uv = []; s.n = []
    def add(s, P, N, width, cell, v0=0., v1=1., jitter=None):
        P = np.array(P); m = len(P)
        if m < 2: return
        off = 0 if jitter is None else jitter; u0, u1 = cell[0] + (cell[1] - cell[0]) * .75 * off, cell[0] + (cell[1] - cell[0]) * (.75 * off + .25); b = len(s.v)
        for i in range(m):
            t = unit(P[min(i + 1, m - 1)] - P[max(i - 1, 0)] + 1e-9); n = unit(N[i]); a = unit(np.cross(t, n) + 1e-9); w = (width(i / (m - 1)) if callable(width) else width) / 2; q = v0 + (v1 - v0) * i / (m - 1)
            s.v += [P[i] - a * w, P[i] + a * w]; s.n += [unit(n - a * .45), unit(n + a * .45)]; s.uv += [(u0, q), (u1, q)]
        s.f += [(b + 2 * i, b + 2 * i + 1, b + 2 * i + 3, b + 2 * i + 2) for i in range(m - 1)]
    def build(s, name, extra=()):
        """extra: (verts, faces) drawn as solid scalp colour under the strands."""
        V = list(s.v); N = list(s.n); Fs = list(s.f); U = [[s.uv[i] for i in f] for f in s.f]; mi = [0] * len(Fs)
        for ev, ef, en in extra: b = len(V); V += list(ev); N += list(en); Fs += [tuple(i + b for i in f) for f in ef]; U += [[(0, 0)] * len(f) for f in ef]; mi += [1] * len(ef)
        return skin(name, np.array(V), Fs, U, np.array(N), None, (['hair', 'scalp'], mi))
LONG, WISP, TUFT = (.0, .42), (.42, .62), (.63, .87)
hair = {}
def crown(k, v, tag, eye):
    """Builds every hairstyle for one skull."""
    tree = HTREE['head_c'] if k == 'c' else TREE[k]; ear = v[EAR & (v[:, 0] > 0)]; ye, zt = ear[:, 1].mean(), v[H.BODY_IDX, 2].max(); fr = v[H.BODY_IDX][:, 1][(v[H.BODY_IDX, 2] > eye[2] + .05)].min(); bk = v[H.BODY_IDX][:, 1][(v[H.BODY_IDX, 2] > eye[2])].max(); h = zt - eye[2]
    line = hairline(v, eye)
    ek = kdtree.KDTree(int(EAR.sum())); [ek.insert(p, n) for n, p in enumerate(v[EAR])]; ek.balance(); ez = ear[:, 2].max()
    def grows(p):  # > 0 where hair grows: above the hairline and clear of the ear
        f = p[2] - line(p[1]); d = ek.find(p)[2]; return min(f, (d - .0045) if p[2] < ez else (d - .001)) if f > -.02 else f
    no = np.zeros_like(v)
    for f in FULL: no[list(f)] += np.cross(v[f[1]] - v[f[0]], v[f[2]] - v[f[0]])
    no /= np.linalg.norm(no, axis=1)[:, None] + 1e-9; cv, cf, cn, spots, area = [], [], [], [], []
    for f in FULL:
        p = v[list(f)]
        if p[:, 2].max() < eye[2] - .10 or EAR[list(f)].all(): continue
        g_ = np.array([grows(q) for q in p])
        if g_.max() <= -.004 and np.linalg.norm(p.max(0) - p.min(0)) < .02: continue
        k_ = 1 if g_.min() > .006 else 5; n_ = no[list(f)]; q4 = lambda a, u, w: (a[0] * (1 - u) + a[1] * u) * (1 - w) + (a[3 % len(a)] * (1 - u) + a[2] * u) * w
        for a_ in range(k_):
            for b_ in range(k_):
                c4 = [(a_ / k_, b_ / k_), ((a_ + 1) / k_, b_ / k_), ((a_ + 1) / k_, (b_ + 1) / k_), (a_ / k_, (b_ + 1) / k_)]; ps = [q4(p, *c) for c in c4]
                if k_ > 1 and min(grows(q) for q in ps) < 0: continue
                ns = [unit(q4(n_, *c)) for c in c4]; b0 = len(cv); cv += [q + m * min(.0028, .0004 + max(0, grows(q)) * .3) for q, m in zip(ps, ns)]; cn += ns; cf.append((b0, b0 + 1, b0 + 2, b0 + 3)); spots.append(ps); area.append(np.linalg.norm(np.cross(ps[1] - ps[0], ps[3] - ps[0])))
    cap = (np.array(cv), cf, np.array(cn)); area = np.array(area) / sum(area); R = np.random.default_rng(5)
    def seeds(n, edge=False):
        out = []; tries = 0
        while len(out) < n and tries < 60000:
            tries += 1; ps = spots[R.choice(len(spots), p=area)]; u, w = R.random(2); p = (ps[0] * (1 - u) + ps[1] * u) * (1 - w) + (ps[3] * (1 - u) + ps[2] * u) * w; q = grows(p)
            if (0 < q < .009) if edge else q > .003: out.append(p)
        return out
    def walk(p, goal, step, n, lift, stop=None):
        P, N = [], []; o, nn = on(tree, p)
        for i in range(n):
            P.append(o + nn * lift(i / max(1, n - 1))); N.append(nn); d = goal(o, i); d = d - nn * (d @ nn); q = o + unit(d + 1e-9) * step; o, nn = on(tree, q)
            if stop is not None and np.linalg.norm(o - stop) < .030: P.append(o + nn * .010); N.append(nn); break
        return P, N
    bun = np.array((0, bk + .020, eye[2] - h * .16)); style = {}
    # pulled back into a knot at the back of the head
    def pulled(s, dest, thick=1.):
        for lay, (cnt, w, cell) in enumerate(((95, .021, LONG), (75, .017, LONG), (40, .012, WISP))):
            for p in seeds(cnt): P, N = walk(p, lambda o, i: dest - o, .016, 13, lambda t, l=lay: .0025 + .0016 * l * thick + .003 * t, dest); s.add(P, N, w, cell, .0, .9, R.random())
        for p in seeds(80, True): P, N = walk(p, lambda o, i: dest - o, .011, 6, lambda t: .0012 + .003 * t, dest); s.add(P, N, .010, WISP, .0, .8, R.random())
    s = Strands(); pulled(s, bun); r = np.array((.040, .030, .038))
    for i in range(34):
        a0, tilt, L = R.random() * 6.28, R.normal() * .8, 2.2 + R.random(); rr = r * (1 + .05 * R.random()); P = []; N = []
        for t in np.linspace(0, L, 9): d = np.array((np.cos(a0 + t) * np.cos(tilt), np.sin(tilt) * .8 + .35, np.sin(a0 + t) * np.cos(tilt))); d = unit(d); P.append(bun + d * rr); N.append(d)
        s.add(P, N, .019, LONG, .1, .8, R.random())
    core = ellipsoid(bun, tuple(r * .93), 14, 10); style['hair_bun'] = s.build('hair_bun_' + tag, [cap, (*core, (core[0] - bun) / np.linalg.norm(core[0] - bun, axis=1)[:, None])])
    def fall(p, d, o_tree, zend, wave, outw):  # hair that hangs free below the head
        P, N = [], []; ph = R.random() * 6
        while p[2] > zend:
            p = p + np.array((d[0], d[1], -1)) * .020; p[0] += wave * math.sin(p[2] * 55 + ph) * .3; loc, nn = on(TREE['m' if k == 'c' else k], p); gap = (p - loc) @ nn
            if gap < outw: p = loc + nn * outw
            if nn[2] > .55 and gap < .03 and p[2] < RIG['m']['neck'][2] - .02: break  # rests on the shoulder instead of sliding along it
            P.append(p.copy()); N.append(unit(np.array((p[0] * 1.4, p[1] - eye[1] - .10, .25))))
        return P, N
    if k in 'mf':
        s = Strands()  # loose to the shoulders
        for lay, cnt in enumerate((130, 90, 60)):
            for p in seeds(cnt):
                sx = np.sign(p[0]) or 1; P, N = walk(p, lambda o, i: np.array((sx * (.25 + .8 * max(0, zt - o[2] < .03)), .55 if o[1] < ye else .10, -.75)), .017, 9, lambda t, l=lay: .003 + .002 * l + .004 * t); low = next((i for i, q in enumerate(P) if q[2] < eye[2] - .035), None)
                if low is not None or P[-1][2] < eye[2] + .01:
                    P, N = P[:(low or len(P)) + 1], N[:(low or len(N)) + 1]
                    if P[-1][1] > ye - .03: q, m = fall(P[-1], (sx * .10, .06), tree, RIG[k]['neck'][2] - .03 - .05 * R.random(), .0045, .010 + .004 * lay); P += q; N += m
                s.add(P, N, lambda t: .021 * (1 - .45 * t), LONG if lay < 2 else WISP, 0, 1, R.random())
        for p in seeds(70, True): P, N = walk(p, lambda o, i: np.array((np.sign(o[0]) * .5, .8, -.1)), .012, 6, lambda t: .0014 + .003 * t); s.add(P, N, .011, WISP, 0, .8, R.random())
        style['hair_shoulder'] = s.build('hair_shoulder_' + tag, [cap])
        s = Strands(); nape = np.array((0, bk + .004, eye[2] - h * .42)); pulled(s, nape)  # tied at the nape, long down the back
        for i in range(46): x = R.normal() * .017; q, m = fall(nape + (x, .010 + .010 * R.random(), .01), (x * 1.6, .03), tree, 1.13 + .10 * R.random(), .006, .010 + .014 * R.random()); s.add(q, m, lambda t: .024 * (1 - .5 * t), LONG, 0, 1, R.random())
        style['hair_long'] = s.build('hair_long_' + tag, [cap])
    s = Strands()  # cropped
    for lay, cnt in enumerate((230, 150)):
        for p in seeds(cnt): j = R.normal(size=3) * .25; P, N = walk(p, lambda o, i: np.array((.22 + j[0], .75 + j[1], -.45 if o[1] > ye - .03 else .05 + j[2])), .010, 5, lambda t, l=lay: .0025 + .002 * l + (.007 + .004 * l) * t); s.add(P, N, .017, TUFT if lay else LONG, .25 if lay == 0 else 0, 1, R.random())
    for p in seeds(90, True): P, N = walk(p, lambda o, i: np.array((.2, .8, -.1)), .008, 4, lambda t: .001 + .005 * t); s.add(P, N, .009, WISP, .2, 1, R.random())
    style['hair_short'] = s.build('hair_short_' + tag, [cap]); return style
for k in 'mf': hair.update({a + '_' + k: o for a, o in crown(k, FIT[k][0], k, RIG[k]['eye_L']).items()})
hair.update({a + '_c': o for a, o in crown('c', HEADV['head_c'], 'c', HEADJ['head_c']['eye_L']).items()})

LOOKS_SRC = open(os.path.join(HERE, '..', '..', 'src', 'data', 'looks.ts'), encoding='utf-8').read(); worn = {(re.search(r'head_\w+', q).group(0), w) for q in re.findall(r"'([^']*head_[^']*)'", LOOKS_SRC) for w in ('beard_short', 'beard_full', 'moustache') if w in q}
for n, (k, _) in HEADS.items():
    v, tree, e = HEADV[n], HTREE[n], HEADJ[n]['eye_L']; R = np.random.default_rng(9); lip = v[(LIPS > .35)]; mz, my, mx = lip[:, 2].mean(), lip[:, 1].min(), lip[:, 0].max(); mid = np.abs(v[:, 0]) < .004; front = mid & (v[:, 1] < e[1] + .02); nz = v[front & (v[:, 2] > mz) & (v[:, 2] < e[2])]; nose = nz[nz[:, 1].argmin()]; under = mz + (nose[2] - mz) * .58
    s = Strands()
    for sd in (1, -1):
        for i in range(26):  # eyebrow hairs, fanning up at the nose end and outward along the arch
            t = i / 25; x = .0125 + .040 * t; z = e[2] + .0205 + .0075 * math.sin(min(1, t * 1.35) * 1.9) - .010 * max(0, t - .62) + R.normal() * .0012 * (1 - t); hit = tree.ray_cast(Vector((sd * x, e[1] - .2, z)), Vector((0, 1, 0)))
            if hit[0] is None: continue
            p, m = np.array(hit[0]), np.array(hit[1]); d = unit(np.array((sd * (.25 + .9 * t), .2 * t, .95 - 1.25 * t))); d -= m * (d @ m); L = .0078 - .0025 * t
            s.add([p + m * .0005, p + m * .0016 + d * L * .5, p + m * .0010 + d * L], [m] * 3, .0046 - .0018 * t, TUFT, .05, .95, R.random())
    hair['brows@' + n] = s.build('brows_' + n[5:])
    if k == 'm' and any(h == n for h, _ in worn):
        ear = v[EAR & (v[:, 0] > 0)]; ye = ear[:, 1].min(); jaw_z = v[front & (v[:, 2] < mz)][:, 2]; chin = v[front & (v[:, 2] > NECK[k])]; chin_z = chin[np.argmin(chin[:, 1] + np.abs(chin[:, 2] - (mz - .040)) * .8)][2] - .012
        def zone(p):  # > 0 where a full beard grows
            x = abs(p[0]); top = np.interp(x, [0, mx * .55, mx, mx + .014, .066, .09], [mz - .012, mz - .012, mz - .002, mz + .012, e[2] - .022, e[2] - .012]); return min(top - p[2], (ye + .006) - p[1], p[2] - (chin_z - .030 + .25 * max(0, p[1] - e[1] - .02)))
        fa = [f for f in FULL if all(zone(v[i]) > -.002 and not EAR[i] for i in f)]; area = np.array([np.linalg.norm(np.cross(v[f[1]] - v[f[0]], v[f[2]] - v[f[0]])) for f in fa]); area /= area.sum()
        def under_layer(s):
            for f in fa:
                p = v[list(f)]
                if min(zone(q) for q in p) < .001: continue
                b = len(s.v); u, q = R.random() * .36, .04 + R.random() * .3; m = [on(tree, x)[1] for x in p]; o_ = np.argsort(-p[:, 2]); top_ = p[:, 2].max(); lo_ = np.ptp(p[:, 2]) + 1e-6; x0 = p[:, 0].min(); xr = np.ptp(p[:, 0]) + 1e-6
                s.v += [x + y * .0007 for x, y in zip(p, m)]; s.n += m; s.uv += [(u + .045 * (x[0] - x0) / xr, q + .10 * (top_ - x[2]) / lo_) for x in p]; s.f.append(tuple(range(b, b + len(f))))
        def scatter(cnt, L, w, droop):
            s = Strands()
            for _ in range(cnt):
                f = fa[R.choice(len(fa), p=area)]; p = R.dirichlet(np.ones(len(f))) @ v[list(f)]; o, m = on(tree, p); edge = min(1, max(.25, zone(p) / .014)); d = np.array((p[0] * 2.2, -.12 - .5 * (p[2] < mz - .02), -1.)) + R.normal(size=3) * .22; ln = L * edge * (.7 + .5 * R.random()) * (1.35 if p[2] < mz - .025 else .8); P = [o + m * .0004]; q = o
                for i in range(1, 4): t = i / 3; dd = unit(d - m * (d @ m) * (1 - droop * t) + m * .16); q = q + dd * ln / 3; P.append(q.copy())
                if _ < 1: under_layer(s)
                s.add(P, [unit(m + (0, -.2, .1))] * 4, w * (.6 + .4 * edge), TUFT, 0, 1, R.random())
            return s
        for w, (cnt, L, wd) in (('beard_short', (420, .009, .0075)), ('beard_full', (460, .024, .0105))):
            if (n, w) in worn: hair[f'{w}@{n}'] = scatter(cnt, L, wd, .7).build(f'{w}_{n[5:]}')
        if (n, 'moustache') in worn:
            s = Strands()
            for sd in (1, -1):
                for i in range(46):
                    t = R.random(); x = .001 + t * (mx + .003); z = under - .0035 * t + R.normal() * .0016; hit = tree.ray_cast(Vector((sd * x, my - .2, z)), Vector((0, 1, 0)))
                    if hit[0] is None: continue
                    p, m = np.array(hit[0]), np.array(hit[1]); d = unit(np.array((sd * (.45 + .8 * t), -.05, -.55 - .1 * t))); L = .0115 + .004 * t; s.add([p + m * .0004, p + m * .0022 + d * L * .5, p + m * .0012 + d * L], [m] * 3, .0075, TUFT, 0, 1, R.random())
            hair['moustache@' + n] = s.build('moustache_' + n[5:])

# ------------------------------------------------------------------ garments cut from the body
def arm_axis(sd):
    j = RIG[SX]; S = '_L' if sd > 0 else '_R'; return j['upperarm_' + S[1:]] if 0 else j['upperarm' + S], j['forearm' + S], j['hand' + S]
SX = 'm'
def cut_source(src, zs=(), arms=(), xs=()):
    global SX
    SX = src[-1] if src in bodies else src.split('_')[1]; bm = bmesh.new(); bm.from_mesh((bodies.get(src) or bpy.data.objects[src]).data); uvl = bm.loops.layers.uv.active
    def cut(co, no, keep=lambda f: True):
        fs = [f for f in bm.faces if keep(f.calc_center_median())]; es = {e for f in fs for e in f.edges}; vs = {v for f in fs for v in f.verts}
        bmesh.ops.bisect_plane(bm, geom=list(vs) + list(es) + fs, plane_co=co, plane_no=no, dist=1e-4)
    for z in zs: cut((0, 0, z), (0, 0, 1))
    for x in xs: cut((x, 0, 0), (1, 0, 0), lambda c: abs(c.x) < .1)
    for t in arms:
        for sd in (1, -1):
            a, e, w = arm_axis(sd); d = Vector(H.side(sd, H.CANON['arm'])); cut(Vector(a + (e - a) * t if t <= 1 else e + (w - e) * (t - 1) / .89), d, lambda c: sd * c.x > .14)
    bm.normal_update(); bm.verts.index_update()
    co = np.array([v.co[:] for v in bm.verts]); no = np.array([v.normal[:] for v in bm.verts]); fs = [tuple(v.index for v in f.verts) for f in bm.faces]; us = [[tuple(l[uvl].uv) for l in f.loops] for f in bm.faces]; bm.free()
    return co, no, fs, us
def shell(name, src, mask, off, slot, trim=None, zs=(), arms=(), xs=()):
    co, no, fs, us = cut_source(src, zs, arms, xs); ok = [mask(co[list(q)].mean(0)) for q in fs]; keep = [q for q, k in zip(fs, ok) if k]
    if slot == 'skin': v, f, ids, (n2,) = pack(co, keep, no); o = skin(name, v, f, [u for u, k in zip(us, ok) if k], n2); o['src'] = 'body_' + SX; return o
    ids = sorted({i for q in keep for i in q}); m = {i: k for k, i in enumerate(ids)}
    v = np.array([co[i] + no[i] * off(co[i]) for i in ids]); f = [tuple(m[i] for i in q) for q in keep]
    mi = [1 if trim and trim(co[list(q)].mean(0)) else 0 for q in keep]
    n = make(name, v, f, None, ([slot, 'trim'] if trim else [slot], mi))
    seam = [(i, q[0]) for i, q in enumerate(v) if any(abs(q[0] - x) < 1e-4 for x in xs)]
    if slot not in ('trim', 'leather'): n = clear(evaluated(n, ('SMOOTH', dict(factor=.5, iterations=8))), SX, off(np.array((.1, 0, 1.2))) * .75)
    for i, x in seam: n.data.vertices[i].co.x = x  # keeps the front edging straight
    n['src'] = src
    if off(np.zeros(3)) == 0: n['keepn'] = 1; n.data.normals_split_custom_set_from_vertices([tuple(no[i]) for i in ids])
    return n
def clear(o, k, gap):
    c = coords(o)
    for i, p in enumerate(c):
        q, m = on(TREE[k], p); d = (p - q) @ m
        if d < gap: c[i] = p + m * (gap - d)
    o.data.vertices.foreach_set('co', c.ravel()); o.data.update(); return o
def arm_t(p):
    """0 at the shoulder, 1 at the elbow, ~1.9 at the wrist; -1 when not on the arm."""
    a, e, w = arm_axis(1); q = np.array((abs(p[0]), p[1], p[2]))
    if q[0] < a[0] - .022 or (p[2] < .85 and q[0] < .30): return -1
    d = H.CANON['arm']; t = float((q - a) @ d) / np.linalg.norm(e - a); return t if t <= 1 else 1 + float((q - e) @ d) / np.linalg.norm(w - e) * .89
on_arm = lambda p: arm_t(p) > .16
torso = lambda p, lo, hi: lo < p[2] < hi and not on_arm(p)
fold = lambda p, a=.004: a * (1 + math.sin(p[2] * 70 + p[0] * 45) * .5 + math.sin(p[0] * 110) * .3)
G = {}
no_off = lambda p: 0
for k in 'mf':  # skin in pieces, so skin hidden by clothing can be left out
    a = dict(zs=(.98, .53, .27, 1.40, NECK[k]), arms=(.20, 1.93)); src = 'body_' + k
    G['skin_torso_' + k] = shell('skin_torso_' + k, src, lambda p: .98 < p[2] < 1.40 and not arm_t(p) > .20, no_off, 'skin', **a)
    G['skin_arms_' + k] = shell('skin_arms_' + k, src, lambda p: .20 < arm_t(p) < 1.93 or 1.40 < p[2] < NECK[k], no_off, 'skin', **a)
    G['skin_thigh_' + k] = shell('skin_thigh_' + k, src, lambda p: .53 < p[2] < .98 and not arm_t(p) > .20, no_off, 'skin', **a)
    G['skin_calf_' + k] = shell('skin_calf_' + k, src, lambda p: .27 < p[2] < .53, no_off, 'skin', **a)
    G['skin_low_' + k] = shell('skin_low_' + k, src, lambda p: p[2] < .27, no_off, 'skin', **a)
    for pose, v in (('open', FIT[k][0]), ('grip', GRIP[k])):
        keep = [i for i, f in enumerate(FULL) if min(np.linalg.norm(v[list(f)].mean(0) - w) for w in WRIST[k]) < .30 and abs(v[list(f), 0].mean()) > .30]; c, f, _, _ = pack(v, [FULL[i] for i in keep]); tmp = f'tmp_{k}_{pose}'; skin(tmp, c, f, [FULL_UV[i] for i in keep])
        for sd, S in ((1, 'L'), (-1, 'R')):
            n = f'skin_hand{pose}{S}_{k}'; G[n] = shell(n, tmp, lambda p: arm_t(p) > 1.93 and p[0] * sd > 0, no_off, 'skin', arms=(1.93,)); w = RIG[k]['hand_' + S]; G[n] = decimate(G[n], .42, lambda p: 0 if arm_t(p) < 1.96 else 1); G[n]['src'] = 'body_' + k
        bpy.data.objects.remove(bpy.data.objects[tmp])
sl = lambda p, t: .16 < arm_t(p) < t
G['blouse_f'] = shell('blouse_f', 'body_f', lambda p: torso(p, 1.17, 1.425) or sl(p, .62), lambda p: .010 + fold(p, .002), 'cloth2', zs=(1.17, 1.425), arms=(.62,))
G['tunic_m'] = shell('tunic_m', 'body_m', lambda p: torso(p, .90, 1.44) or sl(p, .75), lambda p: .012 + fold(p), 'cloth1', lambda p: .66 < arm_t(p) or (abs(p[0]) < .02 and p[1] < 0 and p[2] > 1.0), zs=(.90, 1.44), arms=(.66, .75), xs=(-.02, .02))
G['coat_m'] = shell('coat_m', 'body_m', lambda p: torso(p, .92, 1.455) or sl(p, 1.80), lambda p: .015 + fold(p), 'cloth1', lambda p: 1.68 < arm_t(p) or (abs(p[0]) < .02 and p[1] < 0), zs=(.92, 1.455), arms=(1.68, 1.80), xs=(-.02, .02))
G['jacket_f'] = shell('jacket_f', 'body_f', lambda p: torso(p, 1.0, 1.43) or sl(p, 1.72), lambda p: .010 + fold(p, .003), 'cloth1', lambda p: 1.62 < arm_t(p), zs=(1.0, 1.43), arms=(1.62, 1.72))
G['cuirass'] = shell('cuirass', 'body_m', lambda p: torso(p, 1.0, 1.425) and abs(p[0]) < .165, lambda p: .048 + .012 * g(p[0], 0, .05) * (p[1] < 0), 'metal', zs=(1.0, 1.425))
legs = lambda p, lo, hi: lo < p[2] < hi and not arm_t(p) > -1
G['breeches'] = shell('breeches', 'body_m', lambda p: legs(p, .46, 1.02), lambda p: .014 + .030 * g(p[2], .70, .14) + .016 * float(smooth(.84, .92, p[2])) + fold(p, .004), 'cloth2', zs=(.46, 1.02))
G['trousers'] = shell('trousers', 'body_m', lambda p: legs(p, .15, 1.02), lambda p: .012 + .012 * g(p[2], .6, .3) + fold(p, .005), 'cloth1', zs=(.15, 1.02))
def shoe(name, top, off):  # closed and re-skinned so the toes do not show
    n = shell(name, 'body_m', lambda p: p[2] < top, lambda p: off, 'leather', zs=(top,)); b = bmesh.new(); b.from_mesh(n.data); bmesh.ops.holes_fill(b, edges=[e for e in b.edges if e.is_boundary]); b.to_mesh(n.data); b.free(); n = evaluated(n, ('REMESH', dict(mode='VOXEL', voxel_size=.010)), ('SMOOTH', dict(factor=.5, iterations=7)), ('DECIMATE', dict(ratio=.30)))
    c = coords(n); c[:, 2] = np.maximum(c[:, 2], -.004); n.data.vertices.foreach_set('co', c.ravel()); n['src'] = 'body_m'; return n
G['boots'] = shoe('boots', .40, .013); G['shoes'] = shoe('shoes', .085, .011)
G['hose'] = shell('hose', 'body_m', lambda p: .03 < p[2] < .52, lambda p: .008, 'cloth2', zs=(.52,))
G['armlets'] = shell('armlets', 'body_m', lambda p: .50 < arm_t(p) < .60 or 1.74 < arm_t(p) < 1.84, lambda p: .006, 'trim', arms=(.50, .60, 1.74, 1.84))
G['armlets_f'] = shell('armlets_f', 'body_f', lambda p: 1.74 < arm_t(p) < 1.84, lambda p: .006, 'trim', arms=(1.74, 1.84))

def section(k, z, pad=0.):
    v = FIT[k][0][H.BODY_IDX]; global SX; SX = k; q = np.array([p for p in v if abs(p[2] - z) < .012 and not on_arm(p)]); return np.abs(q[:, 0]).max() + pad, np.ptp(q[:, 1]) / 2 + pad, (q[:, 1].max() + q[:, 1].min()) / 2
def oval(rx, ry, cy=.0, pl=0, n=0, ph=0, front=0):
    def fn(t):
        r = 1 + pl * math.sin(n * t + ph) + front * max(0, math.cos(t)) ** 8 * math.sin(22 * t)
        return math.sin(t) * rx * r, -math.cos(t) * ry * r + cy
    return fn
def skirt(name, top, bot, r1, slot, pleat=.035, hem='trim', seg=72, front=.05, k='m', pad=.012):
    a, b = section(k, top, pad), section(k, .90, pad + .012); cy = a[2]; r0 = (a[0], a[1], b[0], b[1] + abs(b[2] - cy)); rows = []
    for t in np.linspace(0, 1, 15):
        z = top + (bot - top) * t; e = min(1, t * 2.6) ** .7
        rx = r0[0] + (r0[2] - r0[0]) * e + (r1[0] - r0[2]) * t; ry = r0[1] + (r0[3] - r0[1]) * e + (r1[1] - r0[3]) * t
        rows.append((z, oval(rx, ry, cy * (1 - t), pleat * t, 14, t * .7, front * min(1, .3 + t))))
    v, f = rings(rows, seg); mi = [1 if i // seg == 13 else 0 for i in range(len(f))]
    o = make(name, v, f, None, ([slot, hem], mi)); o['skirt'] = 1; return o
G['dhoti'] = skirt('dhoti', 1.03, .22, (.205, .19), 'cloth1')
G['dhoti_short'] = skirt('dhoti_short', 1.02, .50, (.200, .175), 'cloth1', hem='cloth1')
G['skirt_f'] = skirt('skirt_f', 1.03, .07, (.215, .205), 'cloth1', .03, k='f')
G['robe_skirt'] = skirt('robe_skirt', 1.02, .06, (.250, .235), 'cloth1', .03, hem='cloth1', front=0, pad=.030)

def band(name, slot, src, width, off, start, end, seg=84, trim=True, rise=0):
    """Diagonal cloth over the left shoulder and under the right arm, snapped onto the body."""
    global SX
    SX = src[-1]; o = bodies[src]; co, no = coords(o), normals(o); idx = [i for i, p in enumerate(co) if not on_arm(p) and .9 < p[2] < 1.47]
    kd = kdtree.KDTree(len(idx)); [kd.insert(co[i], k) for k, i in enumerate(idx)]; kd.balance()
    v = []; cols = 11
    for i in range(seg):
        a = 2 * math.pi * i / seg; dx, dy = math.sin(a), -math.cos(a)
        for j in range(cols):
            q = j / (cols - 1) - .5
            c = Vector((dx * .17, dy * .13, 1.20 + dx * .20 + rise + q * width * (1 - .25 * max(0, dx))))
            b, nn = on(TREE[SX], c)
            p = b + nn * (off + .004 * math.sin(q * 26 + a * 2)); p[2] = .55 * p[2] + .45 * c[2]; v.append(p)
    f = [(i * cols + j, ((i + 1) % seg) * cols + j, ((i + 1) % seg) * cols + j + 1, i * cols + j + 1) for i in range(seg) for j in range(cols - 1)]
    mi = [1 if trim and k % (cols - 1) in (0, cols - 2) else 0 for k in range(len(f))]
    return clear(evaluated(make(name, np.array(v), f, None, ([slot, 'trim'], mi)), ('SMOOTH', dict(factor=.5, iterations=6))), SX, off * .7)
G['drape_m'] = band('drape_m', 'cloth1', 'body_m', .16, .020, 0, 1)
G['drape_f'] = band('drape_f', 'cloth1', 'body_f', .20, .034, 0, 1)
G['robe_monk'] = band('robe_monk', 'cloth1', 'body_m', .40, .024, 0, 1, trim=False)
def back_y(k, x, z): h = TREE[k].ray_cast(Vector((x, 1, z)), Vector((0, -1, 0))); return h[0][1] if h[0] else .1
fall = tube([(.12, back_y('f', .12, z) + .014 + .02 * (1.40 - z), z) for z in (1.40, 1.30, 1.18, 1.05)] + [(.115, .165, .80)], [.066, .070, .074, .080, .085], 14, False, .2)
G['pallu'] = make('pallu', *fall, 'cloth1')
def belt(name, z, h, pad, slot, k='m'):
    rx, ry, cy = section(k, z, pad); return make(name, *rings([(z - h, oval(rx, ry, cy)), (z - h * .8, oval(rx + .007, ry + .007, cy)), (z + h * .8, oval(rx + .007, ry + .007, cy)), (z + h, oval(rx, ry, cy))], 48), slot)
for k in 'mf': G['belt_' + k] = belt('belt_' + k, 1.0, .028, .026, 'trim', k); G['sash_' + k] = belt('sash_' + k, 1.005, .040, .024, 'cloth2', k)
G['belt_leather'] = belt('belt_leather', 1.0, .020, .036, 'leather')

def loop(k, drop, r, n=40, seg=6, lift=.004, wide=.085):
    """A string of beads lying on the neck and chest; drop = how far it hangs at the front."""
    z0 = RIG[k]['shoulder_L'][2] + .035; P = []
    for t in np.linspace(0, 2 * math.pi, n + 1):
        f = max(0, math.cos(t)); p = np.array((wide * math.sin(t) * (1 - .25 * f * (drop > .08)), -.09 * math.cos(t) - .03, z0 - drop * f ** 1.4 + .012 * max(0, -math.cos(t)))); q, m = on(TREE[k], p); P.append(q + m * (r + lift))
    return tube(P, [r * (1 + .35 * (i % 2)) for i in range(n + 1)], seg, False), P[0]
for k in 'mf':
    (a, _), (b, low) = loop(k, .045, .0042, wide=.075), loop(k, .12, .0048, 48); G['necklace_' + k] = make('necklace_' + k, *join([a, b, ellipsoid(low + (0, -.004, -.014), (.018, .007, .022), 12, 8)]), 'trim'); G['cord_' + k] = make('cord_' + k, *loop(k, .06, .0020, 32)[0], 'leather')
    v = FIT[k][0]; m = mask_of('ears/l-ear-lobe-incr') > .5; lobe = v[m].mean(0) + (.003, 0, -.010); G['earrings_' + k] = make('earrings_' + k, *join([ellipsoid(H.side(sd, lobe), (.005, .005, .009), 8, 6) for sd in (1, -1)]), 'trim')
G['beads'] = make('beads', *loop('m', .10, .006, 46)[0], 'leather')
t_, low = loop('m', .15, .0022, 36, lift=.045); G['cross'] = make('cross', *join([t_, tube([low + (0, -.003, .004), low + (0, -.003, -.066)], [.0055, .0055], 6), tube([low + (-.021, -.003, -.020), low + (.021, -.003, -.020)], [.0055, .0055], 6)]), 'trim')
rx, ry, cy = section('m', 1.492, .004); G['ruff'] = make('ruff', *rings([(1.468, oval(rx, ry, cy)), (1.476, oval(rx + .038, ry + .038, cy, .05, 22)), (1.485, oval(rx + .038, ry + .038, cy, .05, 22, 1.6)), (1.492, oval(rx, ry, cy))], 88), 'cloth1')
# --- headgear
def cap(rows, seg=36): return rings([(z, oval(rx, ry, cy, *(ex if ex else ()))) for z, rx, ry, cy, *ex0 in rows for ex in [ex0[0] if ex0 else None]], seg)
hy = -.012
G['morion'] = make('morion', *join([cap([(1.672, .098, .118, hy), (1.70, .092, .112, hy), (1.74, .078, .098, hy), (1.775, .048, .064, hy), (1.79, .006, .01, hy)]),
    rings([(1.664 + .0, lambda t: (math.sin(t) * .134, -math.cos(t) * .185 + hy)), (1.672, lambda t: (math.sin(t) * .097, -math.cos(t) * .117 + hy))], 36),
    tube([(0, -.125, 1.70), (0, -.09, 1.765), (0, -.03, 1.812), (0, .03, 1.808), (0, .08, 1.758), (0, .105, 1.695)], [.004, .010, .014, .014, .010, .004], 8, True, 1)]), 'metal')
mv = coords(G['morion']); br = np.hypot(mv[:, 0] / .134, (mv[:, 1] - hy) / .185) > .93
br &= mv[:, 2] < 1.668; mv[br, 2] += .055 * np.abs((mv[br, 1] - hy) / .185) ** 2 - .006; G['morion'].data.vertices.foreach_set('co', mv.ravel())
G['hat'] = make('hat', *join([cap([(1.678, .084, .104, hy), (1.72, .080, .098, hy), (1.775, .072, .086, hy), (1.788, .05, .06, hy), (1.79, .002, .002, hy)]), rings([(1.688, oval(.185, .195, hy)), (1.680, oval(.12, .14, hy)), (1.676, oval(.080, .10, hy))], 36)]), 'leather')
def coils(n, r0, z0, dz, th, tilt=.0, shrink=.010):
    P = []
    for i in range(n):
        rx, ry = r0[0] - shrink * i, r0[1] - shrink * i
        P.append(tube([(rx * math.sin(t), hy - ry * math.cos(t), z0 + dz * i + tilt * math.cos(t + i * 2.2)) for t in np.linspace(0, 2 * math.pi, 29)], [th * (1 + .12 * math.sin(3 * t + i)) for t in np.linspace(0, 2 * math.pi, 29)], 8, False))
    return P
top = lambda z, r: ellipsoid((0, hy, z), (r, r * 1.15, .030), 20, 8)
def wrap(rows, amp, turns, seg=56):
    v = []; f = []
    for i, (z, rx, ry) in enumerate(rows):
        for j in range(seg):
            t = 2 * math.pi * j / seg; r = 1 + amp * (abs(math.sin(t + i * .55 * turns)) + .5 * abs(math.sin(2 * t - i * .8))); v.append((math.sin(t) * rx * r, hy - math.cos(t) * ry * r, z + .010 * math.cos(t)))
    f = [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for i in range(len(rows) - 1) for j in range(seg)]
    return np.array(v), f
zz = np.linspace(0, 1, 15)
G['turban'] = make('turban', *wrap([(1.668 + .118 * t, (.078 + .030 * math.sin(math.pi * min(1, t * 1.05 + .05)) ** .7) * max(.03, 1 - max(0, t - .72) * 3.3), (.098 + .030 * math.sin(math.pi * min(1, t * 1.05 + .05)) ** .7) * max(.03, 1 - max(0, t - .72) * 3.3)) for t in zz], .075, 1), 'cloth2')
G['headcloth'] = make('headcloth', *wrap([(1.660 + .040 * t, .076 + .013 * math.sin(math.pi * t) ** .6, .096 + .013 * math.sin(math.pi * t) ** .6) for t in np.linspace(0, 1, 9)], .035, 1.3), 'cloth2')
G['crown'] = make('crown', *join([cap([(1.678, .083, .103, hy), (1.70, .088, .108, hy), (1.735, .086, .104, hy), (1.765, .066, .080, hy), (1.80, .038, .046, hy), (1.825, .016, .018, hy), (1.86, .004, .004, hy)]), rings([(1.676, oval(.088, .108, hy)), (1.70, oval(.095, .115, hy)), (1.745, oval(.098, .118, hy, .09, 8))], 48), ellipsoid((0, hy, 1.865), (.010, .010, .014), 10, 8)]), 'trim')
G['cap_kandy'] = make('cap_kandy', *join([rings([(1.676, oval(.082, .102, hy)), (1.70, oval(.10, .118, hy, .04, 4, math.pi / 2)), (1.735, oval(.128, .142, hy, .13, 4, math.pi / 2)), (1.752, oval(.105, .118, hy, .10, 4, math.pi / 2)), (1.772, oval(.045, .05, hy)), (1.778, oval(.002, .002, hy))], 40), ellipsoid((0, hy, 1.79), (.012, .012, .020), 10, 8)]), 'cloth1')
G['cap_round'] = make('cap_round', *cap([(1.672, .082, .102, hy), (1.72, .081, .100, hy), (1.745, .070, .085, hy), (1.755, .002, .002, hy)]), 'cloth1')

# ------------------------------------------------------------------ weights
def set_weights(o, W):
    names = list(J); gs = {n: o.vertex_groups.new(name=n) for n in names}
    W = np.where(W < .02, 0, W); top4 = np.sort(W, 1)[:, -4][:, None]; W = np.where(W >= top4, W, 0); W /= W.sum(1, keepdims=True)
    for k, n in enumerate(names):
        for i in np.nonzero(W[:, k])[0]: gs[n].add([int(i)], float(W[i, k]), 'REPLACE')
    o.parent = rig; m = o.modifiers.new('Armature', 'ARMATURE'); m.object = rig

col = {n: i for i, n in enumerate(J)}
def nearest(o, src, n=4):
    v = FIT[src[-1]][0]; ids = H.BODY_IDX; kd = kdtree.KDTree(len(ids)); [kd.insert(v[i], int(i)) for i in ids]; kd.balance(); R = []
    for p in coords(o): hs = kd.find_n(p, n); w = np.array([1 / (h[2] + .002) for h in hs]); R.append((H.W0[[h[1] for h in hs]] * w[:, None]).sum(0) / w.sum())
    R = np.array(R); R[:, col['head']] += R[:, [col[b] for b in FACE_BONES]].sum(1); R[:, [col[b] for b in FACE_BONES]] = 0; return R
def rigid(o, b): W = np.zeros((len(o.data.vertices), len(J))); W[:, col[b]] = 1; return W
def skirt_w(o):
    p = coords(o); W = np.zeros((len(p), len(J))); L = np.clip(.5 + p[:, 0] / .38, 0, 1); L = L * L * (3 - 2 * L)
    th = np.clip((.95 - p[:, 2]) / .30, 0, 1) * .84; sh = np.clip((.56 - p[:, 2]) / .34, 0, 1) * .50
    for S, w in (('L', L), ('R', 1 - L)): W[:, col['thigh_' + S]] = w * th * (1 - sh); W[:, col['shin_' + S]] = w * th * sh
    W[:, 0] = 1 - W.sum(1); return W
HATS = [G[k] for k in ('morion', 'hat', 'turban', 'headcloth', 'crown', 'cap_kandy', 'cap_round')]
v = FIT['m'][0]; q = v[H.BODY_IDX][~EAR[H.BODY_IDX]]; q = q[q[:, 2] > RIG['m']['eye_L'][2] + .035]; top, sy, my_ = q[:, 2].max(), np.ptp(q[:, 1]) / 2, (q[:, 1].max() + q[:, 1].min()) / 2; sx = np.abs(q[:, 0]).max()
HC = np.array((0, -.018, 1.622))
for o in HATS:  # the hats were drawn on an ellipsoid; move them onto the real skull, leaving room for hair
    if o == G['crown']: o.data.vertices.foreach_set('co', (coords(o) * (.92, .92, 1)).ravel())
    c = (coords(o) - HC) * 1.09 + HC - (0, .004, .040); c = np.column_stack([c[:, 0] * (sx + .010) / .0801, my_ + (c[:, 1] + .022) * (sy + .010) / .0981, top + .006 + (c[:, 2] - 1.7019)]); o.data.vertices.foreach_set('co', c.ravel()); o.data.update(); set_weights(o, rigid(o, 'head'))
for n, o in heads.items(): set_weights(o, SKULL[n]); del o['w']
for n, o in hair.items():
    W = rigid(o, 'head')
    if 'beard' in n or 'moustache' in n: h = n.split('@')[1]; z = coords(o); lipz = HEADV[h][LIPS > .35][:, 2].mean(); t = smooth(lipz + .012, lipz - .012, z[:, 2]) * (smooth(HEADJ[h]['jaw'][1] + .01, HEADJ[h]['jaw'][1] - .03, z[:, 1])); t = t * (0 if 'moustache' in n else 1); W[:, col['jaw']] = t; W[:, col['head']] = 1 - t
    elif 'long' in n or 'shoulder' in n: k = n[-1]; t = np.clip((RIG[k]['neck'][2] + .05 - coords(o)[:, 2]) / .10, 0, 1); W[:, col['chest']] = t; W[:, col['head']] = 1 - t
    set_weights(o, W)
for n, o in G.items():
    if o in HATS: continue
    if 'src' in o: set_weights(o, nearest(o, o['src'])); del o['src']
    elif 'skirt' in o: set_weights(o, skirt_w(o)); del o['skirt']
    elif n.startswith(('belt', 'sash')): W = rigid(o, 'hips'); W[:, col['spine']] = .35; W[:, 0] = .65; set_weights(o, W)
    elif n.startswith('earrings'): set_weights(o, rigid(o, 'head'))
    elif n == 'ruff': set_weights(o, rigid(o, 'neck'))
    else: set_weights(o, nearest(o, 'body_f' if n.endswith('_f') or n == 'pallu' else 'body_m', 8))
for o in bodies.values(): bpy.data.objects.remove(o)
meshes = [o for o in scene.collection.objects if o.type == 'MESH']
for o in meshes:
    if 'keepn' in o: del o['keepn']
    elif 'uvd' not in o: fix_normals(o)
    if 'uvd' in o: del o['uvd']
    else: uv_map(o)
json.dump({'bones': {k: {b: [round(float(x), 5) for x in p] for b, p in RIG[k].items()} for k in 'mf'}, 'heads': {n: {b: [round(float(x), 5) for x in p] for b, p in j.items()} for n, j in HEADJ.items()}}, open(os.path.join(HERE, '..', '..', 'src', 'data', 'rigs.json'), 'w'))

# ------------------------------------------------------------------ animation
exec(open(os.path.join(HERE, 'clips.py')).read())

# ------------------------------------------------------------------ export
os.makedirs(os.path.dirname(OUT), exist_ok=True)
rig.animation_data.action = None
for pb in rig.pose.bones: pb.matrix_basis = Matrix.Identity(4)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animation_mode='ACTIONS', export_yup=True, export_apply=False,
                          export_materials='EXPORT', export_image_format='NONE', export_tangents=False, export_force_sampling=True, export_optimize_animation_size=True)
print('CHARACTERS', len(meshes), 'parts', sum(len(o.data.polygons) for o in meshes), 'faces', len(CLIPS), 'clips', os.path.getsize(OUT) // 1024, 'KB')

# ------------------------------------------------------------------ preview
if '--' in sys.argv:
    exec(open(os.path.join(HERE, 'preview_characters.py')).read())
