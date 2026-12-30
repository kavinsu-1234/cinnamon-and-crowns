"""Builds the environment kit: buildings, ships, plants, props, weapons, animals.
Run: blender -b --factory-startup --python tools/blender/kit.py [-- preview.png]
Objects carry material names only; the game binds shared textures by name. Metres, Z up, fronts face -Y."""
import bpy, math, os, sys
import numpy as np
from math import sin, cos, pi, radians as rad
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import importlib.util
spec = importlib.util.spec_from_file_location('kitgeo', os.path.join(HERE, 'kitgeo.py')); kg = importlib.util.module_from_spec(spec); spec.loader.exec_module(kg)
from kitgeo import Asset, ASSETS, finish
OUT = os.path.join(HERE, '..', '..', 'assets-src', 'kit.glb')
R = np.random.default_rng(11)

# ---------------------------------------------------------------- plants
def palm(name, h, lean, n=15, trunk='palmbark', r=.17, fl=3.6, nuts=True):
    a = Asset(name); pts = [(lean * (t ** 1.8), 0, h * t) for t in np.linspace(0, 1, 9)]
    a.tube(pts, [r * (1.35 if i == 0 else 1 - .35 * i / 8) for i in range(9)], trunk, 9, scale=1.4); tx, _, tz = pts[-1]
    for i in range(n):
        az = 2 * pi * i / n + R.random() * .3; up = [.9, .35, -.15][i % 3] + R.random() * .2; L = fl * (.85 + R.random() * .25)
        P = []; p = np.array((tx, 0, tz)); e = up
        for k in range(7): P.append(p.copy()); p = p + np.array((cos(az) * cos(e), sin(az) * cos(e), sin(e))) * L / 6; e -= .24 + .05 * k
        a.ribbon(P, .62, 'frond', fold=.22)
    if nuts:
        for i in range(6): t = i * 1.05; a.ball((tx + .24 * cos(t), .24 * sin(t), tz - .22), .12, 'coconut', 7, 5)
    return a
palm('palm_a', 9.5, 1.7); palm('palm_b', 7.2, -1.1, 13); palm('areca', 8.5, .25, 9, r=.08, fl=1.9, nuts=False)
def fan(name, h):
    a = Asset(name); a.tube([(0, 0, h * t) for t in np.linspace(0, 1, 6)], [.27, .22, .2, .2, .19, .17], 'bark', 9, scale=1.4)
    for i in range(30):
        z = 1 - 2 * (i + .5) / 30; t = i * 2.39996; q = math.sqrt(1 - z * z); d = np.array((q * cos(t), q * sin(t), z * .9 + .15)); c = np.array((0, 0, h + .1))
        a.ribbon([c + d * .15, c + d * .9, c + d * 1.55], 1.05, 'frond', fold=.15)
fan('palmyra', 9)
a = Asset('bush'); [a.cross(np.array((R.normal() * .45, R.normal() * .45, .5 + R.random() * .5)), 1.2, 'leaves', R) for _ in range(9)]
a = Asset('cinnamon_bush')
for i in range(7): t = i * .9; e = (.55 * cos(t), .55 * sin(t), 2 + .4 * sin(i * 3)); a.tube([(.1 * cos(t), .1 * sin(t), 0), e], [.03, .018], 'cinnamon', 6); a.cross(np.array(e), 1.0, 'leaves', R); a.cross(np.array(e) * (.8, .8, .72), .8, 'leaves', R)
a = Asset('fern')
for i in range(9): t = 2 * pi * i / 9 + R.random(); L = .7 + .3 * R.random(); a.ribbon([(.0, 0, .05), (cos(t) * L * .45, sin(t) * L * .45, .55), (cos(t) * L, sin(t) * L, .45), (cos(t) * L * 1.3, sin(t) * L * 1.3, .2)], .42, 'fern', fold=.05)
a = Asset('banana'); a.tube([(0, 0, 0), (.05, 0, 1.2), (.05, 0, 2.2)], [.13, .11, .08], 'stem', 8)
for i in range(8): t = 2 * pi * i / 8 + R.random() * .4; L = 1.7; a.ribbon([(.05, 0, 2.1), (.05 + cos(t) * L * .35, sin(t) * L * .35, 3.0), (cos(t) * L * .8, sin(t) * L * .8, 3.0), (cos(t) * L * 1.15, sin(t) * L * 1.15, 2.3)], .62, 'banana', fold=.08)
a = Asset('grass'); [a.card((R.normal() * .22, R.normal() * .22, .26), .7, .55, 60 * i + 20 * R.random(), 'blades') for i in range(4)]
a = Asset('flowers'); [a.card((R.normal() * .25, R.normal() * .25, .24), .62, .5, 60 * i + 25 * R.random(), 'flowers') for i in range(4)]
def pad(a, c, r, seg=11):  # floating leaf with its notch
    t = np.linspace(.18, 2 * pi - .18, seg); v = [(c[0], c[1], c[2])] + [(c[0] + r * cos(q), c[1] + r * sin(q), c[2] + .006) for q in t]; a.add(v, [(0, i, i + 1) for i in range(1, seg)], [[(0, 0)] * 3] * (seg - 1), 'pad', True)
def bloom(a, c, r, mat):
    for ring, (n, tilt, k) in enumerate(((9, .35, 1), (8, .85, .85), (5, 1.25, .6))):
        for i in range(n):
            q = 2 * pi * i / n + ring * .4; d = np.array((cos(q) * cos(tilt), sin(q) * cos(tilt), sin(tilt))); s_ = np.array((-sin(q), cos(q), 0)); b = np.array(c, float); a.add([b, b + d * r * k * .55 + s_ * r * .19, b + d * r * k, b + d * r * k * .55 - s_ * r * .19], [(0, 1, 2, 3)], [[(0, 0)] * 4], mat, True)
    a.ball((c[0], c[1], c[2] + r * .22), r * .17, 'turmeric', 7, 5)
a = Asset('lily'); [pad(a, (.42 * cos(t) * k, .42 * sin(t) * k, .03 + .004 * i), .20 + .07 * (i % 3)) for i, (t, k) in enumerate(((0, .2), (1.1, 1.3), (2.3, 1.1), (3.6, 1.4), (4.8, 1.2), (5.6, 1.9)))]; a.cyl((.1, .1, -.3), (.12, .1, .16), .008, .008, 'stem', 4); bloom(a, (.12, .1, .16), .13, 'petal_blue'); bloom(a, (-.45, -.3, .10), .10, 'petal_blue')
a = Asset('lotus'); [pad(a, (.6 * cos(t) * k, .6 * sin(t) * k, .05 + .16 * (i % 2)), .30 + .06 * (i % 3)) for i, (t, k) in enumerate(((.4, .5), (1.6, 1.2), (3.0, 1.1), (4.2, 1.3), (5.5, 1.1)))]; a.cyl((0, 0, -.3), (0, .02, .42), .010, .010, 'stem', 4); bloom(a, (0, .02, .42), .19, 'petal_pink')
a = Asset('lamp_clay'); a.lathe([(0, 0), (.045, 0), (.075, .03), (.07, .042), (.02, .034)], 'clay', 12); a.lathe([(.004, .036), (.013, .055), (.008, .078), (0, .105)], 'flame', 6)
a = Asset('paddy'); [a.card((R.normal() * .3, R.normal() * .3, .36), .8, .75, 45 * i, 'blades') for i in range(5)]
a = Asset('bamboo')
for i in range(9): t = i * .7; x, y = .35 * cos(t), .35 * sin(t); e = np.array((x * 4.5, y * 4.5, 7 + sin(i * 2))); a.tube([(x, y, 0), (x * 1.6, y * 1.6, 3.6), e], [.055, .05, .02], 'stem', 6); [a.cross(np.array((x, y, 0)) * (1 - q) + e * q + (0, 0, .3), 1.5, 'leaves', R) for q in (.6, .8, 1)]
for nm, s in (('rock_a', (1.3, 1, .8)), ('rock_b', (.6, .75, .45))): a = Asset(nm); a.rock(s, 'rock', 5 if nm == 'rock_a' else 9)

# ---------------------------------------------------------------- buildings
def hut(name, w, d, open_=False, wall='mud', roof='thatch', h=2.1, rh=1.9, posts=True):
    a = Asset(name); a.box((0, 0, .15), (w + .9, d + 1.5, .3), 'mud' if roof == 'thatch' else 'stone')
    if not open_:
        t = .18; dw = 1.0
        a.box((0, d / 2, .3 + h / 2), (w, t, h), wall); [a.box((s * w / 2, 0, .3 + h / 2), (t, d, h), wall) for s in (1, -1)]
        [a.box((s * (w / 4 + dw / 4), -d / 2, .3 + h / 2), (w / 2 - dw / 2, t, h), wall) for s in (1, -1)]; a.box((0, -d / 2, .3 + h - .12), (dw, t, .24), wall)
        [a.box((s * (dw / 2 + .05), -d / 2 - .02, .3 + h / 2 - .1), (.1, t + .08, h - .1), 'wood') for s in (1, -1)]
        [a.box((s * w * .31, -d / 2 - .03, .3 + h * .62), (.6, t, .55), 'wood') for s in (1, -1)]
    xs = np.linspace(-w / 2 - .25, w / 2 + .25, max(3, int(w / 1.8) + 1))
    if posts: [a.cyl((x, y, .3), (x, y, .3 + h), .07, .06, 'wood', 8) for x in xs for y in ((-d / 2 - .6,) if not open_ else (-d / 2 - .3, d / 2 + .3))]
    a.hip(0, 0, .3 + h - .12, w + 1.5, d + 2.0, rh, roof, sag=.12 if roof == 'thatch' else 0); return a
hut('hut', 5, 3.8); hut('hut_small', 3.4, 2.8, h=1.9, rh=1.5); hut('shed', 4.4, 3, True, h=2.2, rh=1.4); hut('house', 7.5, 5, wall='plaster', roof='tile', h=2.7, rh=2.2)
a = Asset('stall'); [a.cyl((x, y, 0), (x, y, 2.3 if y > 0 else 2.0), .05, .045, 'wood', 7) for x in (-1.4, 1.4) for y in (-.9, .9)]; a.box((0, -.35, .8), (2.7, 1.0, .06), 'wood'); [a.box((x, -.35, .4), (.07, .8, .8), 'wood') for x in (-1.2, 1.2)]
a.quad([(-1.8, -1.5, 1.95), (1.8, -1.5, 1.95), (1.8, 1.2, 2.5), (-1.8, 1.2, 2.5)], 'thatch', True)
a = Asset('hall')  # open timber audience hall on a stone plinth
a.box((0, 0, .45), (15, 10, .9), 'stone'); [a.box((0, -5 - .28 * i - .14, .9 - .3 * i - .15 - .0), (3.4, .28, .3 + .0), 'stone') for i in range(3)]; a.box((0, -5.4, .15), (3.4, 1.2, .3), 'stone')
for x in np.linspace(-6.6, 6.6, 6):
    for y in (-4.2, -1.6, 1.6, 4.2):
        if abs(x) < 2 and abs(y) < 2: continue
        a.box((x, y, 1.1), (.46, .46, .4), 'wood'); a.box((x, y, 2.6), (.28, .28, 2.7), 'wood'); a.box((x, y, 2.5), (.36, .36, .3), 'wood'); a.box((x, y, 4.05), (.75, .75, .22), 'wood')
[a.box((0, y, 4.25), (14.2, .24, .3), 'wood') for y in (-4.2, -1.6, 1.6, 4.2)]; [a.box((x, 0, 4.45), (.2, 9.4, .22), 'wood') for x in np.linspace(-6.6, 6.6, 6)]
a.box((0, 4.3, 2.4), (13.2, .14, 3), 'wood'); [a.box((s * 6.75, 0, 1.35), (.12, 8.2, .8), 'wood') for s in (1, -1)]
a.hip(0, 0, 4.3, 17.6, 12.6, 1.9, 'tile', ridge=(9.4, 4.4)); a.box((0, 0, 6.6), (9, 4, .9), 'wood'); a.hip(0, 0, 6.9, 10.8, 5.8, 2.3, 'tile'); a.box((0, 2.9, 1.25), (3.2, 2.0, .7), 'wood')
a = Asset('throne'); a.box((0, 0, .3), (1.5, 1.2, .6), 'wood'); a.box((0, .0, .68), (1.0, .8, .14), 'cloth_red'); a.box((0, .42, 1.35), (1.1, .12, 1.4), 'wood'); [a.box((s * .52, -.02, .95), (.12, .8, .1), 'gold') for s in (1, -1)]; [a.ball((s * .52, .42, 2.1), .1, 'gold') for s in (1, -1)]; a.box((0, .35, 1.4), (.8, .05, 1.0), 'cloth_red')
a = Asset('stupa'); a.lathe([(4.6, 0), (4.6, .5), (4.2, .5), (4.2, .9), (3.8, .9), (3.8, 1.3), (3.35, 1.3)] + [(3.3 * cos(t) ** .75 if t < 1.5 else .5, 1.3 + 3.4 * sin(t)) for t in np.linspace(0, 1.42, 12)], 'plaster', 40)
a.box((0, 0, 4.95), (1.35, 1.35, .75), 'plaster'); a.lathe([(.55, 5.3), (.5, 5.6), (.4, 6.1), (.26, 6.8), (.1, 7.5)], 'plaster', 18); a.lathe([(.12, 7.45), (.16, 7.6), (.03, 8.1)], 'gold', 10)
a = Asset('shrine'); a.box((0, 0, .5), (7, 7, 1), 'stone'); a.box((0, -3.8, .25), (1.8, .9, .5), 'stone'); a.box((0, .4, 2.3), (4.6, 4.6, 2.7), 'plaster'); a.box((0, -1.92, 2.05), (1.2, .1, 2.1), 'wood'); [a.cyl((x, y, 1), (x, y, 3.5), .11, .1, 'wood', 8) for x in (-3, 0 - 1, 1, 3) for y in (-3,)]; [a.cyl((x, y, 1), (x, y, 3.5), .11, .1, 'wood', 8) for x in (-3, 3) for y in (-.5, 3)]; a.hip(0, 0, 3.4, 8, 8, 1.4, 'tile', ridge=(4.2, 4.2)); a.box((0, 0, 4.9), (3.8, 3.8, .7), 'plaster'); a.hip(0, 0, 5.1, 5.2, 5.2, 1.9, 'tile')
a = Asset('gopuram')  # weathered stone gateway tower
for s in (1, -1): a.box((s * 3.1, 0, 1.9), (3.4, 4.6, 3.8), 'stone')
a.box((0, .0, 3.95), (9.8, 4.9, .5), 'stone'); a.box((0, 1.2, 1.7), (2.8, .16, 3.4), 'wood')
z = 4.2
for i in range(5):
    w, d, h = 8.8 - 1.35 * i, 4.2 - .5 * i, 1.75 - .14 * i; a.box((0, 0, z + h / 2), (w, d, h), 'stone'); a.box((0, 0, z + h), (w + .5, d + .5, .2), 'stone')
    n = 5 if i < 3 else 3
    for q in range(n):
        x = (q - (n - 1) / 2) * w / n
        for sy in (1, -1): a.box((x, sy * (d / 2 + .08), z + h * .5), (w / n * .52, .22, h * .72), 'stone'); a.ball((x, sy * (d / 2 + .05), z + h * .92), w / n * .2, 'stone', 8, 5); a.box((x, sy * (d / 2 + .19), z + h * .42), (w / n * .24, .05, h * .42), 'rock')
    z += h + .1
a.barrel((0, 0, z), 3.5, 1.15, 'stone'); [a.lathe([(.02, z + 1.0), (.16, z + 1.15), (.09, z + 1.3), (.13, z + 1.4), (.01, z + 1.8)], 'gold', 8, (x, 0)) for x in (-1.3, -.65, 0, .65, 1.3)]
a = Asset('mandapa'); a.box((0, 0, .4), (9, 12, .8), 'stone'); a.box((0, -6.4, .2), (2.4, .9, .4), 'stone')
for x in (-3.8, -1.4, 1.4, 3.8):
    for y in (-5.2, -2.6, 0): a.box((x, y, 2.2), (.44, .44, 2.8), 'stone'); a.box((x, y, 1.05), (.62, .62, .5), 'stone'); a.box((x, y, 3.45), (.8, .8, .3), 'stone')
a.box((0, -2.4, 3.75), (9.4, 7.4, .4), 'stone'); a.box((0, 3.6, 2.4), (5.4, 4.4, 3.4), 'stone'); a.box((0, 1.38, 2.0), (1.3, .1, 2.4), 'wood')
for i in range(4): a.box((0, 3.6, 4.3 + i * .8), (4.8 - 1.0 * i, 4.0 - .85 * i, .8), 'stone')
a.ball((0, 3.6, 7.6), .95, 'stone', 12, 8); a.lathe([(.05, 8.4), (.2, 8.6), (.02, 9.2)], 'gold', 8, (0, 3.6))
a = Asset('church'); a.box((0, 0, .15), (8.4, 14.4, .3), 'stone')
[a.box((s * 3.8, 0, 2.6), (.4, 14, 4.6), 'plaster') for s in (1, -1)]; a.box((0, 6.8, 2.6), (7.6, .4, 4.6), 'plaster'); [a.box((s * 2.5, -6.8, 2.6), (2.6, .4, 4.6), 'plaster') for s in (1, -1)]; a.box((0, -6.8, 4.0), (2.4, .4, 1.8), 'plaster')
[a.poly([(-3.98, y, 4.9), (3.98, y, 4.9), (0, y, 7.6)], 'plaster', .4) for y in (-6.8, 6.8)]; a.box((0, -6.75, 1.7), (2.2, .16, 2.9), 'wood')
[a.box((s * 4.0, y, 2.9), (.1, .8, 1.6), 'wood') for s in (1, -1) for y in (-4, 0, 4)]; a.gable(0, 0, 4.75, 8.9, 14.9, 2.9, 'tile'); a.box((0, -6.8, 8.35), (.12, .12, 1.5), 'wood'); a.box((0, -6.8, 8.6), (.75, .12, .12), 'wood')
def battlement(a, x0, x1, y, z, mat, n): [a.box((x0 + (x1 - x0) * (i + .5) / n, y, z + .4), ((x1 - x0) / n * .58, .5, .8), mat) for i in range(n)]
a = Asset('fort_wall'); a.taper((0, 0, 0), (8, 2.4), (8, 1.8), 4.2, 'laterite'); a.box((0, -.66, 4.5), (8, .46, .7), 'laterite'); battlement(a, -4, 4, -.66, 4.8, 'laterite', 4); a.box((0, 0, 4.22), (8, 1.9, .08), 'stone')
a = Asset('bastion'); a.lathe([(4.6, 0), (4.1, 4.4), (4.1, 5.0), (3.6, 5.0), (3.6, 4.35), (0, 4.35)], 'laterite', 14); [a.box((3.85 * cos(t), 3.85 * sin(t), 5.35), (.55, 1.0, .75), 'laterite', rad(0) + t) for t in np.linspace(0, 2 * pi, 13)[:-1]]
a = Asset('fort_gate'); [a.box((s * 3, 0, 2.9), (2.8, 3.2, 5.8), 'laterite') for s in (1, -1)]; a.box((0, 0, 4.9), (3.4, 3.2, 1.8), 'laterite'); battlement(a, -4.4, 4.4, -1.35, 5.8, 'laterite', 6); [a.box((s * 1.45, -1.5, 2), (.35, .3, 4), 'stone') for s in (1, -1)]; a.box((0, -1.5, 4.1), (3.4, .34, .4), 'stone'); a.box((0, -1.66, 5.1), (.9, .1, 1.1), 'stone')
a = Asset('gate_leaf'); a.box((.78, 0, 1.95), (1.5, .14, 3.8), 'wood'); [a.box((.78, -.09, z), (1.46, .05, .16), 'metal') for z in (.6, 1.95, 3.3)]
a = Asset('door'); a.box((.5, 0, 1.05), (1.0, .07, 2.1), 'wood'); [a.box((.5, -.05, z), (.95, .04, .12), 'wood') for z in (.4, 1.7)]
a = Asset('palisade'); [a.cyl((x, .04 * sin(i * 3), -.2), (x, .04 * sin(i * 3), 2.7 + .2 * sin(i * 5)), .13, .11, 'bark', 7, tip=.25) for i, x in enumerate(np.linspace(-1.87, 1.87, 16))]; [a.box((0, .16, z), (4, .1, .14), 'wood') for z in (.9, 2.0)]
a = Asset('watchtower'); [a.cyl((s * 1.5, q * 1.5, 0), (s * 1.2, q * 1.2, 5), .13, .1, 'wood', 7) for s in (1, -1) for q in (1, -1)]; a.box((0, 0, 4.9), (3.2, 3.2, .16), 'wood'); [a.box(c, s, 'wood') for c, s in (((0, 1.5, 5.5), (3.2, .08, .9)), ((1.5, 0, 5.5), (.08, 3.2, .9)), ((-1.5, 0, 5.5), (.08, 3.2, .9)))]; [a.cyl((s * 1.4, q * 1.4, 5), (s * 1.4, q * 1.4, 7), .07, .06, 'wood', 6) for s in (1, -1) for q in (1, -1)]; a.hip(0, 0, 6.9, 4.2, 4.2, 1.3, 'thatch'); [a.box((x, -1.75, 2.4), (.08, .08, 5), 'wood') for x in (-.25, .25)]; [a.box((0, -1.75, z), (.5, .06, .06), 'wood') for z in np.arange(.3, 4.9, .35)]
a = Asset('jetty'); [a.box((x, 0, 0), (.36, 3, .08), 'wood') for x in np.arange(-1.8, 1.9, .4)]; [a.box((0, y, -.14), (4, .16, .2), 'wood') for y in (-1.2, 1.2)]; [a.cyl((x, y, -4), (x, y, .55), .14, .12, 'bark', 8) for x in (-1.6, 1.6) for y in (-1.35, 1.35)]
a = Asset('wall_low'); a.box((0, 0, .45), (4, .5, .9), 'stone'); a.box((0, 0, .95), (4, .62, .12), 'stone')
a = Asset('bund'); a.taper((0, 0, 0), (8, 6), (8, 2), 1.8, 'soil'); [a.rock((.5, .4, .3), 'rock', i, (-3.6 + i * .9, -1.9 - .15 * (i % 2), .75)) for i in range(9)]
a = Asset('sluice'); [a.box((s * 1.0, 0, 1.0), (.5, 3.4, 2.4), 'stone') for s in (1, -1)]; a.box((0, 0, 2.3), (2.9, 1.0, .3), 'stone')
a = Asset('sluice_gate'); a.box((0, 0, .8), (1.5, .12, 1.6), 'wood'); a.box((0, 0, 1.9), (.12, .12, .8), 'wood')
a = Asset('bridge'); [a.box((0, y, 0), (3, .36, .09), 'wood') for y in np.arange(-3.8, 3.9, .4)]; [a.box((x, 0, -.18), (.2, 8, .26), 'wood') for x in (-1.2, 1.2)]; [a.cyl((x, y, -2.5), (x, y, .95), .09, .08, 'wood', 7) for x in (-1.45, 1.45) for y in (-3.6, 0, 3.6)]; [a.box((x, 0, .9), (.08, 7.6, .08), 'wood') for x in (-1.45, 1.45)]

# ---------------------------------------------------------------- vessels (bow towards -Y)
def ship(name, L, B, flag, cross):
    a = Asset(name); hb = lambda t: B / 2 * (1 - abs(2 * t - .92) ** 3.2 * .8) * (.42 if t < .02 else 1); deck = lambda t: 2.3 + 2.6 * max(0, (t - .62) / .38) ** .6 + 1.7 * max(0, (.24 - t) / .24) ** .5 + .5 * (2 * t - 1) ** 2
    a.hull(L, hb, lambda t: -2.0 + 2.0 * max(0, .16 - t) / .16 + .8 * max(0, t - .86) / .14, deck, 'hull', 26)
    [a.wale(L, hb, z, 'wood') for z in (.6, 1.5, 2.2)]
    for y, h, sz in ((-L * .24, 14, .8), (0, 19, 1), (L * .27, 12.5, .62)):
        a.cyl((0, y, 0), (0, y, h), .32 * sz, .12, 'wood', 9)
        a.lathe([(.35, h * .62), (.75 * sz, h * .62 + .15), (.8 * sz, h * .62 + .75), (.7 * sz, h * .62 + .75), (.6 * sz, h * .62 + .2)], 'wood', 10, (0, y))
        for z0, w, sh in ((h * .22, 9.5 * sz, h * .36), (h * .68, 6 * sz, h * .24)):
            a.cyl((-w / 2 - .4, y - .3, z0 + sh), (w / 2 + .4, y - .3, z0 + sh), .1, .1, 'wood', 6); a.sail((0, y - .35, z0), w, sh, 1.5 * sz, 'cloth', cross and sz > .7)
        for s in (1, -1): [a.cyl((s * B * .47, y + q, 2.6), (s * .15, y, h * .62), .03, .02, 'rope', 4) for q in (-.9, 0, .9)]
        a.box((0, y + .7, h + .1), (.03, 1.4, .8), flag)
    a.cyl((0, -L / 2 + 1, 3.6), (0, -L / 2 - 5, 6.2), .2, .08, 'wood', 8); a.cyl((0, -L / 2 - 4.6, 6), (0, -L * .24, 12), .025, .025, 'rope', 4)
    [a.box((s * hb(.45 + .07 * i) * .97, L * (-.05 + .07 * i), 1.25), (.3, .5, .5), 'metal') for s in (1, -1) for i in range(4)]
ship('ship_portuguese', 26, 7.6, 'cloth_red', True); ship('ship_dutch', 29, 7.4, 'cloth_orange', False)
def boat(name, L, B, H, sail, out):
    a = Asset(name); hb = lambda t: B / 2 * max(.05, 1 - abs(2 * t - 1) ** 2.6); a.hull(L, hb, lambda t: -.28 + .5 * abs(2 * t - 1) ** 3, lambda t: H + .45 * abs(2 * t - 1) ** 2.4, 'hull', 18, floor=-.05); [a.box((0, y, H - .12), (B * .86, .22, .05), 'wood') for y in (-L * .25, 0, L * .25)]
    if out: a.tube([(2.1, y, -.12 + .22 * abs(y / L * 2) ** 3) for y in np.linspace(-L * .36, L * .36, 7)], [.05, .13, .14, .14, .14, .13, .05], 'bark', 8); [a.tube([(0, y, H), (1.1, y, H + .45), (2.1, y, 0)], [.045, .045, .04], 'wood', 6) for y in (-L * .2, L * .2)]
    if sail: a.cyl((0, -.3, 0), (.0, -.3, 5.2), .08, .05, 'wood', 7); a.cyl((0, -2.6, 1.6), (0, 2.2, 7), .05, .04, 'wood', 6); a.lateen([(0, -2.6, 1.6), (0, 2.2, 7), (0, 2.6, 1.3)], 'cloth_sail', .5)
boat('oruwa', 7, .8, .55, False, True); boat('oruwa_sail', 8, .9, .6, True, True); boat('dhoni', 11, 2.8, 1.1, True, False)

# ---------------------------------------------------------------- props
a = Asset('crate'); a.box((0, 0, .4), (.76, .76, .76), 'wood'); [a.box((x, y, .4), (.09, .09, .8), 'wood') for x in (-.37, .37) for y in (-.37, .37)]; [a.box((0, y, z), (.8, .05, .09), 'wood') for y in (-.39, .39) for z in (.07, .73)]
a = Asset('barrel'); a.lathe([(.0, 0), (.25, 0), (.31, .25), (.33, .45), (.31, .65), (.25, .9), (.22, .9), (0, .86)], 'wood', 16); [a.lathe([(r, z), (r + .012, z), (r + .012, z + .05), (r, z + .05)], 'metal', 16) for r, z in ((.275, .1), (.32, .3), (.32, .58), (.275, .76))]
def basket(n, fill): a = Asset(n); a.lathe([(0, 0), (.20, 0), (.27, .2), (.31, .36), (.28, .36), (.25, .28)], 'straw', 16); a.lathe([(.27, .29), (.15, .37), (0, .40)], fill, 14)
for n, f in (('basket', 'straw'), ('basket_pepper', 'pepper'), ('basket_turmeric', 'turmeric'), ('basket_chili', 'chili'), ('basket_rice', 'rice'), ('basket_fish', 'fish')): basket(n, f)
a = Asset('pot'); a.lathe([(0, 0), (.10, 0), (.21, .14), (.22, .24), (.13, .34), (.11, .38), (.15, .42), (.12, .42), (.09, .36)], 'clay', 18)
a = Asset('pot_large'); a.lathe([(0, 0), (.16, 0), (.38, .3), (.40, .5), (.24, .72), (.20, .8), (.27, .86), (.22, .86), (.17, .76)], 'clay', 20)
a = Asset('sack'); a.lathe([(0, 0), (.26, .02), (.32, .2), (.28, .45), (.12, .6), (.08, .64), (.14, .72), (0, .70)], 'cloth_sail', 12)
def bundle(a, z=0, n=19, L=1.0):
    k = 0
    for i in range(3):
        for j in range(7 - i * 2): a.cyl((-L / 2, (j - (6 - i * 2) / 2) * .075, z + .045 + i * .066), (L / 2, (j - (6 - i * 2) / 2) * .075 + .01 * sin(k), z + .045 + i * .066), .036, .036, 'cinnamon', 7); k += 1
    [a.box((x, 0, z + .10), (.035, .54, .23), 'rope') for x in (-.28, .28)]
a = Asset('cinnamon_bundle'); bundle(a); a = Asset('cinnamon_stack'); [bundle(a, .22 * i) for i in range(3)]
a = Asset('ola'); a.box((0, 0, .03), (.46, .075, .016), 'wood'); a.box((0, 0, .055), (.44, .068, .036), 'ola'); a.box((0, 0, .081), (.46, .075, .016), 'wood'); [a.box((x, 0, .055), (.01, .08, .072), 'rope') for x in (-.1, .1)]
a = Asset('table'); a.box((0, 0, .74), (1.6, .8, .07), 'wood'); [a.box((x, y, .36), (.09, .09, .72), 'wood') for x in (-.7, .7) for y in (-.32, .32)]
a = Asset('stool'); a.box((0, 0, .38), (.5, .36, .06), 'wood'); [a.box((x, 0, .18), (.06, .32, .36), 'wood') for x in (-.2, .2)]
a = Asset('chest'); a.box((0, 0, .27), (.95, .55, .5), 'wood'); a.barrel((0, 0, .5), .95, .28, 'wood'); [a.box((x, 0, .32), (.06, .58, .6), 'metal') for x in (-.32, .32)]
a = Asset('mat'); a.box((0, 0, .012), (1.9, 1.1, .024), 'straw')
a = Asset('lamp'); a.lathe([(0, 0), (.19, 0), (.2, .04), (.08, .1), (.035, .2), (.05, .5), (.03, .55), (.045, .85), (.03, .9), (.19, .97), (.2, 1.0), (.04, .99), (.03, 1.1), (.0, 1.3)], 'gold', 16); [a.ball((.17 * cos(t), .17 * sin(t), 1.03), .022, 'flame', 6, 5) for t in np.linspace(0, 2 * pi, 6)[:-1]]
a = Asset('torch'); a.cyl((0, 0, 0), (0, 0, 1.7), .045, .04, 'wood', 6); a.cyl((0, 0, 1.6), (0, 0, 1.85), .08, .09, 'rope', 8); a.lathe([(.02, 1.82), (.09, 1.92), (.06, 2.05), (0, 2.25)], 'flame', 8)
a = Asset('cannon'); a.lathe2([(0, -.75), (.14, -.75), (.17, -.6), (.15, -.2), (.12, .7), (.15, .78), (.15, .86), (.07, .86), (.07, .3)], 'metal', 16, .62); [a.box((s * .22, .1, .42), (.1, 1.1, .34), 'wood') for s in (1, -1)]; [a.wheel((s * .34, y, .22), .22, 'wood') for s in (1, -1) for y in (-.25, .45)]
a = Asset('net_rack'); [a.cyl((x, 0, 0), (x, 0, 1.9), .05, .045, 'wood', 6) for x in (-1.6, 1.6)]; a.cyl((-1.8, 0, 1.8), (1.8, 0, 1.8), .04, .04, 'wood', 6); a.net((-1.6, 1.6), 1.78, .5)
a = Asset('fish_rack'); [a.cyl((x, y, 0), (x, y, 1.1), .04, .04, 'wood', 6) for x in (-1.2, 1.2) for y in (-.5, .5)]; a.box((0, 0, 1.1), (2.6, 1.2, .04), 'straw'); [a.fish((-1.05 + .3 * i, -.35 + .33 * j, 1.15), .24) for i in range(8) for j in range(3)]
a = Asset('loom'); [a.box((x, y, .8), (.09, .09, 1.6), 'wood') for x in (-.7, .7) for y in (-.8, .8)]; [a.box(c, s, 'wood') for c, s in (((0, -.8, .7), (1.5, .1, .1)), ((0, .8, .7), (1.5, .1, .1)), ((0, 0, 1.55), (1.5, .1, .1)))]; a.box((0, 0, .76), (1.1, 1.5, .012), 'cloth_sail'); a.box((0, -.55, .77), (1.1, .45, .016), 'cloth_red'); a.box((0, .1, 1.1), (1.1, .03, .7), 'rope')
a = Asset('potter_wheel'); a.lathe([(0, .0), (.1, 0), (.1, .25), (.45, .25), (.45, .33), (0, .33)], 'wood', 20); a.lathe([(0, .33), (.11, .33), (.16, .45), (.13, .56), (.10, .56)], 'clay', 14)
a = Asset('forge'); a.box((0, 0, .35), (1.3, 1.0, .7), 'mud'); a.lathe([(.36, .7), (.3, .72), (0, .70)], 'ember', 14); a.box((1.1, 0, .25), (.4, .4, .5), 'bark'); a.box((1.1, 0, .57), (.46, .2, .14), 'metal')
a = Asset('cart'); a.box((0, 0, .85), (1.4, 2.4, .08), 'wood'); [a.box((s * .7, 0, 1.1), (.06, 2.4, .45), 'wood') for s in (1, -1)]; [a.wheel((s * .82, 0, .62), .62, 'wood') for s in (1, -1)]; [a.box((s * .4, -2.1, .85), (.08, 2, .08), 'wood') for s in (1, -1)]; a.box((0, -3.0, .95), (1.7, .1, .12), 'wood')
a = Asset('well'); a.lathe([(1.0, 0), (1.0, .8), (.75, .8), (.75, .1), (0, .1)], 'stone', 18)
a = Asset('banner'); a.cyl((0, 0, 0), (0, 0, 4.2), .04, .03, 'wood', 6); a.sail((.45, .0, 2.5), .85, 1.6, .12, 'cloth_banner', False)
a = Asset('flagpole'); a.cyl((0, 0, 0), (0, 0, 8), .08, .04, 'wood', 7); a.sail((.95, 0, 6.6), 1.8, 1.2, .2, 'cloth_banner', False)
a = Asset('bo_platform'); a.box((0, 0, .5), (6, 6, 1), 'stone'); a.box((0, 0, 1.05), (6.4, 6.4, .12), 'stone'); a.box((0, -3.3, .3), (1.2, .7, .6), 'stone')
a = Asset('plough'); a.box((0, 0, .32), (.09, 1.7, .09), 'wood', 0); a.box((0, .75, .6), (.08, .08, .8), 'wood'); a.box((0, .55, .1), (.1, .5, .12), 'metal')

# ---------------------------------------------------------------- hand items: grip at origin, blade/shaft along +Z
def sword(n, L, curve, guard, w=.042):
    a = Asset(n); a.cyl((0, 0, -.085), (0, 0, .075), .016, .015, 'leather', 8); a.ball((0, 0, -.10), .027, guard, 8, 6); a.box((0, 0, .085), (.028, .17, .022), guard); P = [(0, -curve * t ** 2, .09 + L * t) for t in np.linspace(0, 1, 9)]; a.blade(P, [w * (1 - .15 * t) if t < .86 else w * (1 - t) / .14 * .86 for t in np.linspace(0, 1, 9)], 'steel'); return a
a = sword('kastane', .66, .11, 'gold'); a.tube([(0, -.075, .085), (0, -.10, 0), (0, -.045, -.085)], [.009, .009, .008], 'gold', 6)
a = sword('sidesword', .90, 0, 'metal', .034); a.tube([(0, -.08, .085), (0, -.085, .0), (0, -.03, -.095)], [.008, .008, .008], 'metal', 6)
sword('knife', .24, .02, 'wood', .034)
a = Asset('spear'); a.cyl((0, 0, -.9), (0, 0, 1.15), .016, .015, 'wood', 7); a.blade([(0, 0, 1.12), (0, 0, 1.2), (0, 0, 1.42)], [.02, .055, .002], 'steel')
a = Asset('bow'); a.tube([(0, .30 * (t * t) - .02 * (abs(t) > .95), .80 * t) for t in np.linspace(-1, 1, 13)], [.008 + .010 * (1 - abs(t)) for t in np.linspace(-1, 1, 13)], 'wood', 7); a.cyl((0, .28, -.80), (0, .28, .80), .0025, .0025, 'rope', 4)
a = Asset('arrow'); a.cyl((0, 0, -.38), (0, 0, .36), .005, .005, 'wood', 5); a.blade([(0, 0, .35), (0, 0, .37), (0, 0, .42)], [.006, .016, .001], 'steel'); a.box((0, 0, -.33), (.002, .04, .1), 'cloth')
a = Asset('matchlock'); a.cyl((0, 0, .02), (0, 0, 1.08), .017, .014, 'metal', 8); a.tube([(0, .02, .85), (0, .025, .0), (0, .05, -.18), (0, .10, -.42)], [.018, .028, .026, .045], 'wood', 8, 1.6); a.box((.025, .0, .04), (.02, .03, .10), 'metal')
a = Asset('shield'); a.lathe2([(0, -.06), (.08, -.055), (.22, -.025), (.29, .01), (.29, .025), (.0, -.03)], 'metal', 22, 0); a.lathe2([(0, -.095), (.05, -.08), (.075, -.055)], 'gold', 14, 0)
a = Asset('staff'); a.cyl((0, 0, -.9), (0, 0, .75), .017, .019, 'wood', 7)
a = Asset('hoe'); a.cyl((0, 0, -.5), (0, 0, .75), .018, .018, 'wood', 7); a.box((0, -.10, .70), (.18, .22, .015), 'metal')
a = Asset('oar'); a.cyl((0, 0, -.9), (0, 0, .7), .02, .02, 'wood', 7); a.box((0, 0, -1.2), (.03, .17, .65), 'wood')
a = Asset('drum'); a.lathe2([(0, -.30), (.13, -.30), (.17, -.14), (.18, 0), (.17, .14), (.13, .30), (0, .30)], 'wood', 18, 0, axis='x'); [a.lathe2([(.0, s * .302), (.128, s * .302), (.135, s * .28)], 'hide', 18, 0, axis='x') for s in (1, -1)]; [a.lathe2([(.172, x), (.18, x + .01), (.172, x + .02)], 'rope', 18, 0, axis='x') for x in (-.13, .11)]

# ---------------------------------------------------------------- animals (posed, not rigged)
E = Asset('elephant'); E.blob([((0, 0, 1.75), (.62, 1.05, .72)), ((0, -.95, 2.05), (.42, .45, .50)), ((0, -1.15, 2.35), (.30, .28, .26))] , [((s * .36, y, 1.5), (s * .38, y, .08), .24, .20) for s in (1, -1) for y in (-.62, .68)] + [((0, -1.3, 1.95), (0, -1.62, 1.35), .19, .13), ((0, -1.62, 1.35), (0, -1.66, .75), .13, .09), ((0, -1.66, .75), (0, -1.50, .40), .09, .065), ((0, 1.0, 1.95), (0, 1.15, 1.1), .06, .03)], 'elephant', .055)
[E.ribbon([(s * .36, -.95, 2.25), (s * .72, -.80, 2.1), (s * .86, -.72, 1.85)], .85, 'elephant', fold=-.1, plain=True) for s in (1, -1)]; [E.tube([(s * .20, -1.28, 1.78), (s * .25, -1.62, 1.52), (s * .22, -1.92, 1.58)], [.055, .045, .012], 'ivory', 8) for s in (1, -1)]; [E.ball((s * .335, -1.18, 2.12), .03, 'pepper', 6, 5) for s in (1, -1)]
def ox(n, mat, horn, hump):
    a = Asset(n); a.blob([((0, 0, 1.02), (.34, .78, .36)), ((0, -1.12, 1.22), (.145, .28, .165)), ((0, -.55, 1.18 + hump), (.20, .30, .24))], [((0, -.7, 1.12), (0, -1.0, 1.22), .20, .15)] + [((s * .19, y, .85), (s * .19, y, .05), .11, .06) for s in (1, -1) for y in (-.5, .58)] + [((0, .76, 1.18), (0, .88, .5), .03, .02)], mat, .035)
    [a.tube(h, [.045, .035, .008], 'horn', 7) for s in (1, -1) for h in ([[(s * .10, -1.0, 1.36), (s * .42, -.88, 1.42), (s * .52, -.6, 1.62)]] if horn else [[(s * .08, -1.0, 1.36), (s * .16, -1.02, 1.55), (s * .13, -1.0, 1.72)]])]; [a.ribbon([(s * .12, -.98, 1.28), (s * .32, -.95, 1.24)], .14, mat, plain=True) for s in (1, -1)]; [a.ball((s * .13, -1.22, 1.29), .02, 'pepper', 6, 5) for s in (1, -1)]
ox('buffalo', 'buffalo', True, 0); ox('cow', 'cow', False, .12)
a = Asset('egret'); a.blob([((0, 0, .42), (.07, .15, .075))], [((0, -.12, .46), (0, -.16, .70), .03, .02), ((0, -.16, .70), (0, -.20, .74), .024, .02)], 'rice', .014); a.tube([(0, -.21, .74), (0, -.33, .72)], [.012, .003], 'turmeric', 5); [a.cyl((s * .03, 0, 0), (s * .03, 0, .38), .006, .006, 'pepper', 4) for s in (1, -1)]
finish(OUT, os.path.join(HERE, '..', '..', 'public', 'assets', 'textures'), sys.argv[-1] if '--' in sys.argv else None)
