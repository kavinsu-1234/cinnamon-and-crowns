"""Mesh builder used by kit.py: collects faces with per-corner UVs and a material name."""
import bpy, math, os
import numpy as np
from math import sin, cos, pi
from geo import ellipsoid, tube as _tube, capsule, join
ASSETS = {}
# metres covered by one texture repeat
SCALE = {'stone': 2.4, 'laterite': 2.6, 'wood': 1.0, 'hull': 1.6, 'thatch': 1.8, 'tile': 2.0, 'plaster': 3.0, 'mud': 2.4, 'rock': 2.2, 'soil': 2.5}
COL = {'pad': (.10, .24, .07), 'petal_blue': (.42, .40, .86), 'petal_pink': (.86, .42, .56), 'coconut': (.20, .15, .05), 'stem': (.24, .34, .10), 'cinnamon': (.42, .19, .07), 'clay': (.52, .22, .11), 'straw': (.58, .43, .22), 'rope': (.42, .33, .20), 'gold': (.75, .52, .18), 'metal': (.20, .20, .21), 'steel': (.62, .63, .65), 'leather': (.16, .08, .04),
       'cloth': (.86, .80, .68), 'cloth_sail': (.78, .68, .50), 'cloth_red': (.46, .05, .04), 'cloth_orange': (.72, .28, .05), 'cloth_banner': (.62, .44, .12), 'pepper': (.03, .025, .02), 'turmeric': (.78, .45, .04), 'chili': (.52, .05, .02), 'rice': (.88, .85, .76), 'fish': (.45, .50, .54), 'ola': (.72, .56, .30),
       'flame': (1, .5, .1), 'ember': (.8, .16, .02), 'elephant': (.17, .155, .145), 'buffalo': (.075, .07, .07), 'cow': (.62, .52, .40), 'ivory': (.85, .80, .66), 'horn': (.09, .08, .07), 'hide': (.74, .62, .44)}
TEX = {'hull': 'wood'}

class Asset:
    def __init__(s, name): s.name = name; s.v = []; s.f = []; s.uv = []; s.m = []; s.sm = []; s.mats = []; ASSETS[name] = s
    def add(s, v, f, uv, mat, smooth=False):
        n = len(s.v); s.v += [tuple(map(float, p)) for p in v]
        if mat not in s.mats: s.mats.append(mat)
        k = s.mats.index(mat)
        for q, u in zip(f, uv): s.f.append(tuple(i + n for i in q)); s.uv += [tuple(map(float, c)) for c in u]; s.m.append(k); s.sm.append(smooth)
    def flat_uv(s, v, f, mat, swap=False):
        v = np.asarray(v, float); out = []; sc = SCALE.get(mat, 1)
        for q in f:
            p = v[list(q)]; n = np.cross(p[1] - p[0], p[2] - p[0]); n /= np.linalg.norm(n) + 1e-12
            if abs(n[2]) > .97: u, w = np.array((1., 0, 0)), np.array((0, 1., 0))
            else: u = np.cross((0, 0, 1.), n); u /= np.linalg.norm(u); w = np.cross(n, u)
            c = np.column_stack([p @ u, p @ w]) / sc
            if mat in ('wood', 'hull') and np.ptp(c[:, 0]) > np.ptp(c[:, 1]) * 1.2: c = c[:, ::-1]
            out.append(c)
        return out
    def poly(s, pts, mat, depth):
        p = np.array(pts, float); n = len(p); v = np.vstack([p - (0, depth / 2, 0), p + (0, depth / 2, 0)]); f = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
        s.add(v, f, s.flat_uv(v, f, mat), mat)
    def box(s, c, d, mat, rz=0): s.taper((c[0], c[1], c[2] - d[2] / 2), d[:2], d[:2], d[2], mat, rz)
    def taper(s, c, a, b, h, mat, rz=0):
        v = np.array([(x * q[0] / 2, y * q[1] / 2, z) for q, z in ((a, 0), (b, h)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        f = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]; off = np.array((c[0], c[1], c[2]))
        uv = s.flat_uv(v + off * (1 if rz == 0 else 0), f, mat)
        if rz: v = v @ np.array([[cos(rz), sin(rz), 0], [-sin(rz), cos(rz), 0], [0, 0, 1]])
        s.add(v + off, f, uv, mat)
    def quad(s, pts, mat, double=False, th=.06):
        v = np.array(pts, float); f = [(0, 1, 2, 3)]; s.add(v, f, s.flat_uv(v, f, mat), mat)
        if double: w = v - (0, 0, th); f = [(3, 2, 1, 0)]; s.add(w, f, s.flat_uv(w, f, mat), mat); v2 = np.vstack([v, w]); f = [(i, i + 4, (i + 1) % 4 + 4, (i + 1) % 4) for i in range(4)]; s.add(v2, f, s.flat_uv(v2, f, mat), mat)
    def tube(s, pts, r, mat, seg=8, flat=1, scale=1):
        v, f = _tube(pts, r, seg, True, flat); P = np.array(pts, float); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))] / scale; uv = []; nu = max(1, round(2 * pi * max(r) / scale))
        for i in range(len(P) - 1): uv += [[(j / seg * nu, L[i]), ((j + 1) / seg * nu, L[i]), ((j + 1) / seg * nu, L[i + 1]), (j / seg * nu, L[i + 1])] for j in range(seg)]
        uv += [[(.5 + .1 * cos(2 * pi * k / seg), .5 + .1 * sin(2 * pi * k / seg)) for k in range(seg)]] * 2; s.add(v, f, uv, mat, True)
    def cyl(s, a, b, r0, r1, mat, seg=8, tip=0):
        a, b = np.array(a, float), np.array(b, float); P, R = [a, b], [r0, r1]
        if tip: P.append(b + (b - a) / np.linalg.norm(b - a) * tip); R.append(.01)
        s.tube(P, R, mat, seg, 1, SCALE.get(mat, 1))
    def lathe(s, prof, mat, seg=16, at=(0, 0)):
        v = [(at[0] + r * cos(2 * pi * j / seg), at[1] + r * sin(2 * pi * j / seg), z) for r, z in prof for j in range(seg)]; f = []; uv = []; sc = SCALE.get(mat, 1); d = np.r_[0, np.cumsum(np.hypot(*np.diff(np.array(prof), axis=0).T))] / sc; nu = max(1, round(2 * pi * max(p[0] for p in prof) / sc))
        for i in range(len(prof) - 1):
            for j in range(seg): k = (j + 1) % seg; f.append((i * seg + j, i * seg + k, (i + 1) * seg + k, (i + 1) * seg + j)); uv.append([(j / seg * nu, d[i]), ((j + 1) / seg * nu, d[i]), ((j + 1) / seg * nu, d[i + 1]), (j / seg * nu, d[i + 1])])
        s.add(v, f, uv, mat, 'auto')
    def lathe2(s, prof, mat, seg, z, axis='y'):
        t = Asset('_tmp'); t.lathe(prof, mat, seg); del ASSETS['_tmp']; v = [(p[0], -p[2], p[1] + z) if axis == 'y' else (p[2], p[0], p[1] + z) for p in t.v]; k = 0; uv = []
        for q in t.f: uv.append(t.uv[k:k + len(q)]); k += len(q)
        s.add(v, t.f, uv, mat, 'auto')
    def ball(s, c, r, mat, seg=10, rings=7):
        v, f = ellipsoid(c, (r, r, r), seg, rings); s.add(v, f, s.flat_uv(v, f, mat), mat, True)
    def wheel(s, c, r, mat):
        t = np.linspace(0, 2 * pi, 17); s.tube([(c[0], c[1] + r * .92 * cos(q), c[2] + r * .92 * sin(q)) for q in t], [r * .08] * 17, mat, 6); s.cyl((c[0] - .06, c[1], c[2]), (c[0] + .06, c[1], c[2]), r * .16, r * .16, mat, 8)
        for q in t[:-1:2]: s.cyl((c[0], c[1], c[2]), (c[0], c[1] + r * .9 * cos(q), c[2] + r * .9 * sin(q)), r * .05, r * .05, mat, 5)
    def rock(s, r, mat, seed, at=(0, 0, 0)):
        v, f = ellipsoid((0, 0, 0), (1, 1, 1), 16, 11); g = np.random.default_rng(seed)
        for _ in range(16): d = g.normal(size=3); d /= np.linalg.norm(d); k = .72 + .25 * g.random(); h = v @ d; v = v - np.outer(np.maximum(0, h - k), d)
        v = v * r + np.array(at) + (0, 0, r[2] * .55); s.add(v, f, s.flat_uv(v, f, mat), mat, 'auto')
    def ribbon(s, pts, w, mat, fold=0, plain=False):
        P = np.array(pts, float); n = len(P); v = []; uv = []; f = []
        for i, p in enumerate(P):
            d = P[min(i + 1, n - 1)] - P[max(i - 1, 0)]; d /= np.linalg.norm(d); side = np.cross(d, (0, 0, 1)); side /= np.linalg.norm(side) + 1e-9; up = np.cross(side, d); k = 1 if not plain else (1 if i < n - 1 else .55)
            v += [p - side * w * k - up * fold * w * 2, p, p + side * w * k - up * fold * w * 2]
        for i in range(n - 1):
            for j in (0, 1): f.append((i * 3 + j, i * 3 + j + 1, i * 3 + j + 4, i * 3 + j + 3)); uv.append([(i / (n - 1), j / 2), (i / (n - 1), (j + 1) / 2), ((i + 1) / (n - 1), (j + 1) / 2), ((i + 1) / (n - 1), j / 2)])
        s.add(v, f, uv, mat, True)
    def card(s, c, w, h, deg, mat):
        t = math.radians(deg); d = np.array((cos(t), sin(t), 0)) * w / 2; c = np.array(c, float); z = np.array((0, 0, h / 2)); s.add([c - d - z, c + d - z, c + d + z, c - d + z], [(0, 1, 2, 3)], [[(0, 0), (1, 0), (1, 1), (0, 1)]], mat, True)
    def cross(s, c, size, mat, g):
        for _ in range(2):
            n = g.normal(size=3) * (1, 1, .6); n /= np.linalg.norm(n); u = np.cross(n, (0, 0, 1.)); u /= np.linalg.norm(u) + 1e-9; w = np.cross(n, u); a = size / 2
            s.add([c - u * a - w * a, c + u * a - w * a, c + u * a + w * a, c - u * a + w * a], [(0, 1, 2, 3)], [[(0, 0), (1, 0), (1, 1), (0, 1)]], mat, True)
    def hip(s, x, y, z, w, d, h, mat, ridge=None, sag=0):
        rw, rd = ridge if ridge else (max(.05, w - d), .05); lv = [(w, d, 0), (w * .62 + rw * .38, d * .62 + rd * .38, h * (.33 - sag * .3)), (rw, rd, h)]; v = [(x + sx * a / 2, y + sy * b / 2, z + q) for a, b, q in lv for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        f = [(i * 4 + j, i * 4 + (j + 1) % 4, (i + 1) * 4 + (j + 1) % 4, (i + 1) * 4 + j) for i in range(2) for j in range(4)] + [(8, 9, 10, 11)]; s.add(v, f, s.flat_uv(v, f, mat), mat); t = .16 if mat == 'thatch' else .1
        e = [(p[0], p[1], p[2] - t) for p in v[:4]]; g = v[:4] + e; f = [(j + 4, (j + 1) % 4 + 4, (j + 1) % 4, j) for j in range(4)] + [(7, 6, 5, 4)]; s.add(g, f, s.flat_uv(g, f, mat), mat)
    def gable(s, x, y, z, w, d, h, mat):
        for sg in (1, -1): p = [(x + sg * w / 2, y - sg * d / 2, z), (x + sg * w / 2, y + sg * d / 2, z), (x, y + sg * d / 2, z + h), (x, y - sg * d / 2, z + h)]; s.quad(p, mat, True, .12)
    def barrel(s, c, L, r, mat, seg=12):
        t = np.linspace(0, pi, seg + 1); v = [(c[0] + sx * L / 2, c[1] - r * cos(q), c[2] + r * sin(q)) for sx in (-1, 1) for q in t]; n = seg + 1; f = [(j, j + 1, j + 1 + n, j + n) for j in range(seg)] + [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]; s.add(v, f, s.flat_uv(v, f, mat), mat)
    def hull(s, L, hb, keel, deck, mat, n, floor=None):
        sec = 8; v = []; f = []; uv = []; T = np.linspace(0, 1, n)
        for t in T:
            b, k, d = hb(t), keel(t), deck(t)
            for sg in (-1, 1): v += [(sg * b * sin(q * pi / 2) ** .62 * (1 - .10 * max(0, q - .75) * 4 * (d > 2)), (t - .5) * L, k + (d - k) * (1 - cos(q * pi / 2)) ** .85) for q in np.linspace(0, 1, sec)]
        for i in range(n - 1):
            for g in (0, 1):
                for j in range(sec - 1):
                    a = i * 2 * sec + g * sec + j; q = (a, a + 1, a + 2 * sec + 1, a + 2 * sec); f.append(q if g else q[::-1])
        s.add(v, f, [[(v[i][2] / 1.6 + abs(v[i][0]) / 3, v[i][1] / 1.6) for i in q] for q in f], mat, True)
        f = [(i * 2 * sec + g * sec + sec - 1, i * 2 * sec + g * sec, 0, 0) for g in (0, 1) for i in ()]; dv = []; m = .55 if floor is None else 0
        for t in T: z = floor if floor is not None else deck(t) - m; b = hb(t) * (.9 if floor is None else .55); dv += [(-b, (t - .5) * L, z), (b, (t - .5) * L, z)]
        q = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n - 1)]; s.add(dv, q, s.flat_uv(dv, q, 'wood'), 'wood')
        for g, i in ((0, 0), (1, 0), (0, n - 1), (1, n - 1)): pass
        for i in (0, n - 1): a = i * 2 * sec; ring = [a + j for j in range(sec)] + [a + sec + j for j in range(sec - 1, -1, -1)]; e = [v[k] for k in ring]; s.add(e, [tuple(range(len(e)))], s.flat_uv(e, [tuple(range(len(e)))], mat), mat)
    def wale(s, L, hb, z, mat):
        for sg in (1, -1): s.tube([(sg * (hb(t) * (.86 + .05 * z)), (t - .5) * L, z + .7 * (2 * t - 1) ** 2) for t in np.linspace(.05, .97, 14)], [.09] * 14, mat, 5)
    def sail(s, c, w, h, bulge, mat, cross, n=18):
        v = [(c[0] + w * (x - .5) * (1 - .10 * z), c[1] - bulge * sin(pi * x) ** .8 * sin(pi * min(1, .15 + z * .8)), c[2] + h * z) for z in np.linspace(0, 1, n + 1) for x in np.linspace(0, 1, n + 1)]; A = []; B = []
        for i in range(n):
            for j in range(n):
                x, z = abs((j + .5) / n - .5), abs((i + .5) / n - .5) * h / w; a = i * (n + 1) + j; red = cross and ((x < .06 and z < .30) or (z < .06 and x < .30) or (x < .12 and .24 < z < .30) or (z < .12 and .24 < x < .30)); (B if red else A).append((a, a + 1, a + n + 2, a + n + 1))
        for F, m in ((A, mat), (B, 'cloth_red')):
            if F: s.add(v, F, [[(v[i][0], v[i][2]) for i in q] for q in F], m, True)
    def lateen(s, p, mat, bulge, n=10):
        p = np.array(p, float); v = []; ix = {}
        for i in range(n + 1):
            for j in range(n + 1 - i): a, b = i / n, j / n; k = 1 - a - b; ix[i, j] = len(v); v.append(p[0] * k + p[1] * a + p[2] * b + np.array((bulge * 6 * a * b * (k + .4) + bulge * 3 * k * b, 0, 0)))
        f = [(ix[i, j], ix[i + 1, j], ix[i, j + 1]) for i in range(n) for j in range(n - i)] + [(ix[i + 1, j], ix[i + 1, j + 1], ix[i, j + 1]) for i in range(n) for j in range(n - i - 1)]; s.add(v, f, [[(v[i][1], v[i][2]) for i in q] for q in f], mat, True)
    def net(s, xs, z, sag):
        for i in range(15): x = xs[0] + (xs[1] - xs[0]) * i / 14; s.cyl((x, 0, z), (x + .15 * sin(i), .28 * sin(i * 1.3), z - 1.1 - sag * sin(pi * i / 14)), .008, .008, 'rope', 3)
        for j in range(8): s.tube([(xs[0] + (xs[1] - xs[0]) * i / 7, .035 * j * sin(i * 2.6), z - .15 * j - .06 * j * sin(pi * i / 7)) for i in range(8)], [.008] * 8, 'rope', 3)
    def fish(s, c, L): v, f = ellipsoid(c, (L * .16, L / 2, L * .10), 8, 6); s.add(v, f, s.flat_uv(v, f, 'fish'), 'fish', True); c = np.array(c); s.add([c + (0, L * .42, 0), c + (L * .16, L * .66, .01), c + (-L * .16, L * .66, .01)], [(0, 1, 2)], [[(0, 0), (1, 0), (0, 1)]], 'fish')
    def blade(s, P, w, mat, th=.005):
        v = []; f = []; n = len(P)
        for p, q in zip(np.array(P, float), w): v += [p + (0, -q / 2, 0), p + (th * min(1, q * 40), 0, 0), p + (0, q / 2, 0), p + (-th * min(1, q * 40), 0, 0)]
        for i in range(n - 1): f += [(i * 4 + j, i * 4 + (j + 1) % 4, (i + 1) * 4 + (j + 1) % 4, (i + 1) * 4 + j) for j in range(4)]
        s.add(v, f, s.flat_uv(v, f, mat), mat)
    def blob(s, balls, caps, mat, vox):
        P = [ellipsoid(c, r, 20, 14) for c, r in balls] + [capsule(*c) for c in caps]; v, f = join(P); me = bpy.data.meshes.new('b'); me.from_pydata([tuple(p) for p in v], [], f); o = bpy.data.objects.new('b', me); bpy.context.scene.collection.objects.link(o)
        m = o.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = vox; m = o.modifiers.new('s', 'SMOOTH'); m.iterations = 6; e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); v = [tuple(p.co) for p in e.vertices]; f = [tuple(p.vertices) for p in e.polygons]; bpy.data.objects.remove(o); s.add(v, f, s.flat_uv(v, f, mat), mat, True)

def finish(out, texdir, preview):
    import bmesh
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; mats = {}; objs = []
    for nm in sorted({m for a in ASSETS.values() for m in a.mats}):
        m = bpy.data.materials.new(nm); m.use_nodes = True; nt = m.node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = .8; mats[nm] = m; path = os.path.join(texdir, TEX.get(nm, nm) + '.webp')
        if nm in COL: b.inputs['Base Color'].default_value = (*COL[nm], 1); b.inputs['Metallic'].default_value = 1 if nm in ('gold', 'metal', 'steel') else 0; b.inputs['Roughness'].default_value = .4 if nm in ('gold', 'metal', 'steel') else .8
        elif os.path.exists(path):
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path); nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
            if nm in ('leaves', 'frond', 'fern', 'blades', 'banana', 'flowers'): nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
        else: raise SystemExit('no texture or colour for ' + nm)
    foliage = {'leaves', 'frond', 'fern', 'blades', 'banana', 'flowers'}; tris = 0
    for a in ASSETS.values():
        me = bpy.data.meshes.new(a.name); me.from_pydata(a.v, [], a.f); [me.materials.append(mats[m]) for m in a.mats]; me.polygons.foreach_set('material_index', a.m); uv = me.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv', np.array(a.uv).ravel()); me.polygons.foreach_set('use_smooth', [bool(x) for x in a.sm])
        if 'auto' in a.sm: me.set_sharp_from_angle(angle=.7)
        me.validate(); o = bpy.data.objects.new(a.name, me); sc.collection.objects.link(o); objs.append(o); tris += sum(p.loop_total - 2 for p in me.polygons)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_animations=False, export_image_format='NONE', export_materials='EXPORT')
    print('KIT', len(objs), 'assets', tris, 'tris', os.path.getsize(out) // 1024, 'KB'); print('BIG', sorted(((sum(p.loop_total - 2 for p in o.data.polygons), o.name) for o in objs), reverse=True)[:12])
    if not preview: return
    x = y = rowh = 0; W = 62
    for o in sorted(objs, key=lambda o: -max(o.dimensions)):
        big = max(o.dimensions); k = 1 if big > 3 else 3 / max(big, .4); o.scale = (k,) * 3; o.rotation_euler[2] = .5; r = max(o.dimensions.x, o.dimensions.y, 1) * (1.0 if big > 3 else k) * 1.05 + .6; h = o.dimensions.z * (k if big <= 3 else 1)
        if x + r > W: x = 0; y -= rowh + 1.2; rowh = 0
        o.location = (x + r / 2, 0, y); x += r; rowh = max(rowh, h)
        if rowh == h: pass
    # rows hang from their baseline; shift the camera to the middle
    H = -y + 22; cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(W + 2, H * 1.0); cam.location = (W / 2, -80, y + H / 2 - 2); cam.rotation_euler = (pi / 2, 0, 0); cam.data.clip_end = 300
    for rx, rz, e in ((.7, -.6, 3.5), (1.0, 1.2, 1.0)): l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'SUN')); l.data.energy = e; l.rotation_euler = (rx, 0, rz); sc.collection.objects.link(l)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; b = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); b.inputs[0].default_value = (.5, .56, .62, 1); b.inputs[1].default_value = .7
    sc.view_settings.view_transform = 'Standard'; sc.render.resolution_x = 1700; sc.render.resolution_y = int(1700 * min(1.15, H / (W + 2))); sc.render.filepath = preview; bpy.ops.render.render(write_still=True)
