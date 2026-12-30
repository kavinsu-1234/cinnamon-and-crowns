"""Paints the skin detail map (with the eye), its normal map, and the hair strand texture.
Run: blender -b --factory-startup --python tools/blender/skin.py   (needs ffmpeg on PATH)
skin_map holds a multiplier around 0.5 (linear), so one map serves every skin tone."""
import os, subprocess, sys, math
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import human as H
from mathutils import Vector
from mathutils.bvhtree import BVHTree
OUT = os.path.join(HERE, '..', '..', 'public', 'assets', 'textures'); N = 2048
def save(name, rgb, alpha=None):
    h, w = rgb.shape[:2]; raw = (np.clip(np.dstack([rgb, np.ones((h, w)) if alpha is None else alpha]), 0, 1) * 255 + .5).astype(np.uint8).tobytes()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{w}x{h}', '-i', '-', '-frames:v', '1', '-c:v', 'libwebp', '-pix_fmt', 'yuv420p' if alpha is None else 'yuva420p', '-quality', '90', os.path.join(OUT, name + '.webp')], input=raw, check=True)
srgb = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-6) ** (1 / 2.4) - .055)
gauss = lambda d, s: np.exp(-(d / s) ** 2)
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

V = H.morph({**H.people('male', cau=.52, afr=.2, asi=.28)}); F = [H.FACES[i] for i in H.GROUPS['body']]; idx = [tuple(q[0] for q in f) for f in F]
no = np.zeros_like(V)
for f in idx: no[list(f)] += np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])
no /= np.linalg.norm(no, axis=1)[:, None] + 1e-12
def mask(*names): m = np.zeros(len(V)); [np.maximum.at(m, i, np.linalg.norm(d, axis=1) / np.linalg.norm(d, axis=1).max()) for i, d in (H.target(n) for n in names)]; return m
tree = BVHTree.FromPolygons(V.tolist(), idx); rng = np.random.default_rng(2); rays = rng.normal(size=(40, 3)); rays /= np.linalg.norm(rays, axis=1)[:, None]; ao = np.ones(len(V)); head = V[:, 2] > H.joint(V, 'neck02')[2]
for i in np.nonzero(head)[0]:
    if not no[i].any(): continue
    n = Vector(no[i]); o = Vector(V[i]) + n * .0008; hit = tot = 0
    for r in rays:
        d = r if r @ no[i] > 0 else -r; w = d @ no[i]; tot += w; h = tree.ray_cast(o, Vector(d), .05)
        if h[0] is not None: hit += w * (1 - h[3] / .05)
    ao[i] = 1 - hit / tot
eye = {s: H.joint(V, 'eye.' + s) for s in 'LR'}; lash = V[sorted({q[0] for s in 'lr' for k in '12' for i in H.GROUPS[f'helper-{s}-eyelashes-{k}'] for q in H.FACES[i]})]
W = H.W0; col = {b: i for i, b in enumerate(H.BONES)}; palm = np.zeros(len(V))
for S in ('.L', '.R'):
    a, b, c = H.joint(V, 'finger2-1' + S), H.joint(V, 'finger5-1' + S), H.joint(V, 'wrist' + S); p = np.cross(b - a, H.joint(V, 'finger3-1' + S) - c); p /= np.linalg.norm(p); tip = H.joint(V, 'finger1-3' + S, 'tail') - c; p *= np.sign(tip @ p) or 1; palm = np.maximum(palm, W[:, col['hand_' + S[1]]] * ss(.0, .6, no @ p))
sole = (W[:, col['foot_L']] + W[:, col['foot_R']]) * ss(.2, .7, -no[:, 2]); joints = [H.joint(V, b + S) for S in ('.L', '.R') for b in ('lowerarm01', 'lowerleg01')] + [H.joint(V, f'finger{k}-{q}{S}') for S in ('.L', '.R') for k in range(2, 6) for q in (1, 2)]
rubbed = np.max([gauss(np.linalg.norm(V - j, axis=1), .055 if n % 9 < 2 and n < 4 else .013) for n, j in enumerate(joints)], axis=0) * (1 - palm)
lips = np.maximum(mask('mouth/mouth-upperlip-volume-incr'), mask('mouth/mouth-lowerlip-volume-incr')); A = np.column_stack([V, no, ao, ss(.18, .5, lips), mask('nose/nose-volume-incr', 'nose/nose-point-up'), mask('cheek/l-cheek-volume-incr', 'cheek/r-cheek-volume-incr'), ss(.2, .6, mask('ears/l-ear-scale-incr', 'ears/r-ear-scale-incr')), palm + sole, rubbed])
# --- spread the vertex data over the texture
M = np.zeros((N, N, A.shape[1]), np.float32); cov = np.zeros((N, N), bool); inner = np.zeros((N, N), bool)
for f in F:
    uv = np.array([H.UV[q[1]] for q in f]); uv = np.column_stack([uv[:, 0] * N, (1 - uv[:, 1]) * N]); at = A[[q[0] for q in f]]
    for t in ((0, 1, 2), (0, 2, 3))[:len(f) - 2]:
        p = uv[list(t)]; x0, y0 = np.floor(p.min(0) - 1.5).astype(int); x1, y1 = np.ceil(p.max(0) + 1.5).astype(int); gx, gy = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5); d = (p[1, 1] - p[2, 1]) * (p[0, 0] - p[2, 0]) + (p[2, 0] - p[1, 0]) * (p[0, 1] - p[2, 1])
        if abs(d) < 1e-9: continue
        a = ((p[1, 1] - p[2, 1]) * (gx - p[2, 0]) + (p[2, 0] - p[1, 0]) * (gy - p[2, 1])) / d; b = ((p[2, 1] - p[0, 1]) * (gx - p[2, 0]) + (p[0, 0] - p[2, 0]) * (gy - p[2, 1])) / d; c = 1 - a - b; e = 1.2 / max(4., math.sqrt(abs(d))); ok = (a > -e) & (b > -e) & (c > -e)
        yy, xx = np.nonzero(ok); Y, X = yy + y0, xx + x0; k = (Y >= 0) & (Y < N) & (X >= 0) & (X < N); Y, X, yy, xx = Y[k], X[k], yy[k], xx[k]; M[Y, X] = a[yy, xx, None] * at[t[0]] + b[yy, xx, None] * at[t[1]] + c[yy, xx, None] * at[t[2]]; cov[Y, X] = True
        if uv[:, 1].mean() > N * .85 and uv[:, 0].mean() > N * .765: inner[Y, X] = True
q = M[cov]; P, nn = q[:, :3], q[:, 3:6]; aoT, lipT, noseT, cheekT, earT, palmT, rubT = q[:, 6:].T
def noise3(p, scale, seed):
    p = p * scale; i = np.floor(p).astype(np.int64); f = p - i; f = f * f * (3 - 2 * f); out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = ((i[:, 0] + dx) * 73856093 ^ (i[:, 1] + dy) * 19349663 ^ (i[:, 2] + dz) * 83492791 ^ seed * 2654435761) & 0xffffffff; h = (h ^ (h >> 13)) * 1274126177 & 0xffffffff; out = out + ((h ^ (h >> 16)) & 0xffff) / 65535 * np.abs(1 - dx - f[:, 0]) * np.abs(1 - dy - f[:, 1]) * np.abs(1 - dz - f[:, 2])
    return out - .5
big, mid, small, pore = noise3(P, 28, 1), noise3(P, 130, 2), noise3(P, 600, 3), noise3(P, 1500, 4); face = ss(H.joint(V, 'neck02')[2], H.joint(V, 'jaw')[2], P[:, 2])
C = np.ones((len(P), 3)) * (1 + .16 * big + .09 * mid + .07 * small)[:, None]
def tint(m, c): global C; C = C * (1 + m[:, None] * (np.array(c) - 1))
tint(np.clip(noseT * .6 + cheekT * .55 + earT * .55, 0, 1), (1.13, .92, .90)); tint(np.clip(palmT, 0, 1), (1.42, 1.30, 1.22)); tint(rubT * .8, (.80, .77, .76)); tint(lipT, (.98, .66, .66))
for s in 'LR':
    d = np.linalg.norm((P - eye[s] - (0, -.034, .002)) / (1.25, 1, .85), axis=1); tint(gauss(d, .021) * (P[:, 1] < eye[s][1]), (.80, .75, .76))
    sd = 1 if s == 'L' else -1; x = P[:, 0] * sd; t = np.clip((x - .0125) / .040, 0, 1); bz = eye[s][2] + .0205 + .0075 * np.sin(np.minimum(1, t * 1.35) * 1.9) - .010 * np.maximum(0, t - .62) + .002; tint(gauss(P[:, 2] - bz, .0036 * (1.15 - .6 * t)) * ss(.0085, .015, x) * ss(.057, .050, x) * (P[:, 1] < eye[s][1]), (.62, .60, .60))
near = np.nonzero((np.abs(P[:, 2] - eye['L'][2]) < .02) & (P[:, 1] < eye['L'][1] + .01))[0]; dm = np.min([np.linalg.norm(P[near] - l, axis=1) for l in lash], axis=0); m = np.zeros(len(P)); m[near] = gauss(dm, .0016); tint(m, (.45, .40, .40))
C *= (np.clip(aoT, .25, 1) ** .8)[:, None]; img = np.full((N, N, 3), .5, np.float32); img[cov] = np.clip(C * .5, 0, 1); img[inner] = img[inner] * 0 + np.array((.30, .085, .08))
# --- relief: pores, lip creases, forehead and eye lines
hgt = np.zeros((N, N), np.float32); fz = P[:, 2] - eye['L'][2]; fore = ss(.030, .045, fz) * ss(.085, .070, fz) * (nn[:, 1] < -.5); crow = np.max([gauss(np.linalg.norm(P - eye[s] - ((.036 if s == 'L' else -.036), -.012, 0), axis=1), .012) for s in 'LR'], axis=0)
hgt[cov] = face * (pore * .9 + small * .5) + (1 - face) * (pore * .4 + small * .6) + lipT * np.sin(P[:, 0] * 2600 + 5 * mid) * .5 + fore * np.sin(P[:, 2] * 620 + big * 9) * .22 + crow * np.sin((P[:, 2] + np.abs(P[:, 0]) * .3) * 1500) * .16
dx, dy = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * .55, (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * .55; edge = cov & np.roll(cov, 2, 0) & np.roll(cov, -2, 0) & np.roll(cov, 2, 1) & np.roll(cov, -2, 1); dx, dy = np.where(edge, dx, 0), np.where(edge, dy, 0); n = np.dstack([-dx, dy, np.ones((N, N))]); n /= np.linalg.norm(n, axis=2, keepdims=True)
# --- the eye, seen straight on
yy, xx = np.mgrid[0:N, 0:N]; ex, ey = (xx + .5) / N - .074, (1 - .926) - (yy + .5) / N; r = np.hypot(ex, ey) / .052; a = np.arctan2(ey, ex); on = r < 1.12; fib = .5 + .5 * np.sin(a * 46 + 3 * np.sin(a * 7)) * np.sin(a * 23 + 1.3); vein = np.clip(np.sin(a * 17 + 6 * r) * np.sin(a * 31 - 9 * r) - .72, 0, 1) * ss(.55, .95, r)
scl = np.dstack([.78 - .20 * vein, .72 - .55 * vein, .66 - .55 * vein]) * (1 - .45 * ss(.55, 1.1, r))[..., None]; iris = np.array((.150, .066, .026)) * (.55 + .9 * fib * ss(.16, .34, r) + .5 * gauss(r - .24, .05))[..., None] * (1 - .85 * ss(.40, .475, r))[..., None]; ec = np.where((r < .50)[..., None], iris * (1 - ss(.47, .50, r))[..., None] + scl * ss(.47, .50, r)[..., None], scl); ec *= ss(.165, .195, r)[..., None]; img[on] = ec[on]; n[on] = (0, 0, 1)
save('skin_map', srgb(img)); save('skin_map_n', n * .5 + .5)

# --- hair strands: long | wisps | tufts | lashes, root at the bottom
S = 1024; hr = np.full((S, S), .55, np.float32); al = np.zeros((S, S), np.float32); R = np.random.default_rng(4); v = 1 - (np.arange(S) + .5) / S
def strand(x0, x1, end, w, shade, wob, spread=0., lo=0):
    c = x0 + wob * np.sin(v * (3 + 4 * R.random()) + R.random() * 6) + spread * v ** 2 * (x0 - (x0 + 0)) ; c = c + spread * v ** 1.6; ww = w * np.sqrt(np.clip((end - v) / max(end * .55, .05), 0, 1))
    for y in np.nonzero((v < end) & (v >= lo))[0]:
        i0, i1 = int(max(x0b, c[y] - ww[y] - 1)), int(min(x1, c[y] + ww[y] + 2))
        if i1 <= i0: continue
        x = np.arange(i0, i1); k = np.clip(ww[y] - np.abs(x + .5 - c[y]) + .5, 0, 1); hr[y, i0:i1] = np.where(k > .3, shade * (.82 + .18 * np.clip(v[y] * 1.6, 0, 1)), hr[y, i0:i1]); al[y, i0:i1] = np.maximum(al[y, i0:i1], k)
for x0b, x1, cnt, w, ends in ((0, 430, 265, 1.6, (.72, 1)), (430, 635, 46, 1.2, (.5, 1))):
    for _ in range(cnt): strand(x0b + R.random() * (x1 - x0b), x1, R.uniform(*ends), w * R.uniform(.7, 1.25), R.uniform(.62, 1), 3)
x0b, x1 = 645, 891
for _ in range(175): strand(x0b + R.random() * (x1 - x0b), x1, R.uniform(.5, 1), R.uniform(.7, 1.3), R.uniform(.6, 1), 1.2, R.normal() * 6)
x0b, x1 = 906, 1014
for i in range(34): strand(x0b + 2 + i * 3.15, x1, R.uniform(.65, 1) * (.72 + .28 * math.sin(i / 33 * 3.14)), 1.15, .22, .3, (i - 14) * .28)
save('hair', np.dstack([hr] * 3), al); print('SKIN', cov.mean().round(3), 'hair coverage', al[:, :512].mean().round(2), al[:, 778:891].mean().round(2))
