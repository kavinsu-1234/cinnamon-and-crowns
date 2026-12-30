"""Generates the game's tileable PBR textures (original, no downloads).
Run: blender -b --factory-startup --python tools/blender/textures.py   (needs ffmpeg on PATH)
Each surface gets <name>.webp (albedo) and <name>_n.webp (normal). Foliage gets one RGBA cut-out."""
import os, subprocess
from concurrent.futures import ThreadPoolExecutor
import numpy as np

N = 512
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'assets', 'textures')
os.makedirs(OUT, exist_ok=True)
yy, xx = np.mgrid[0:N, 0:N] / N
jobs = []

def save(name, rgb, alpha=None):
    a = np.ones((N, N)) if alpha is None else alpha
    raw = (np.clip(np.dstack([rgb, a]), 0, 1) * 255).astype(np.uint8).tobytes()
    jobs.append((name, raw, alpha is not None, N))

def encode(job):
    name, raw, has_alpha, size = job
    fmt = 'yuva420p' if has_alpha else 'yuv420p'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{size}x{size}', '-i', '-',
                    '-frames:v', '1', '-c:v', 'libwebp', '-pix_fmt', fmt, '-quality', '88', os.path.join(OUT, name + '.webp')],
                   input=raw, check=True)

def noise(seed, beta=2.0, ax=1.0, ay=1.0, lo=1.0):
    """Power-law noise built in frequency space, so it tiles exactly."""
    f = np.fft.fft2(np.random.default_rng(seed).standard_normal((N, N)))
    k = np.fft.fftfreq(N) * N
    r = np.hypot(k[None, :] * ax, k[:, None] * ay)
    r[0, 0] = np.inf
    n = np.fft.ifft2(f * r ** (-beta / 2) * (r >= lo)).real
    a, b = np.percentile(n, [1, 99])
    return np.clip((n - a) / (b - a), 0, 1)

def voronoi(cells, seed):
    pts = np.random.default_rng(seed).random((cells, cells, 3))
    gx, gy = xx * cells, yy * cells
    ix, iy = gx.astype(int), gy.astype(int)
    d = []; ids = []
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            cx, cy = ix + ox, iy + oy
            p = pts[cy % cells, cx % cells]
            d.append(np.hypot(cx + p[..., 0] - gx, cy + p[..., 1] - gy)); ids.append(p[..., 2])
    d = np.array(d); order = np.argsort(d, 0)
    s = np.take_along_axis(d, order, 0)
    return s[0], s[1], np.take_along_axis(np.array(ids), order, 0)[0]

def ramp(t, *cols):
    c = np.array(cols) / 255
    p = np.linspace(0, 1, len(c))
    return np.dstack([np.interp(t, p, c[:, i]) for i in range(3)])

def surface(name, height, rgb, strength):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    n = np.dstack([-dx, dy, np.ones((N, N))])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    save(name, rgb)
    save(name + '_n', n * .5 + .5)

def shade(rgb, k):
    return rgb * k[..., None]

fine, mid, big = noise(1, 1.0), noise(2, 2.0), noise(3, 3.0)

h = .6 * noise(4, 1.6) + .15 * np.sin((yy * 9 + big * 1.2) * 2 * np.pi) + .4 * fine
surface('sand', h, shade(ramp(.6 * mid + .4 * fine, (182, 152, 110), (216, 188, 146), (234, 212, 174)), .9 + .15 * fine), 2.2)

f1, f2, vid = voronoi(26, 5)
peb = np.clip(1 - f1 * 2.2, 0, 1) * (vid > .72)
surface('soil', mid + peb * .8, shade(ramp(.7 * mid + .3 * fine, (84, 56, 36), (126, 88, 58), (156, 116, 80)), .85 + .3 * fine) + peb[..., None] * .12, 3)

g = noise(6, .9, 1.6, .7)
surface('grass', g + .5 * mid, shade(ramp(.55 * g + .45 * big, (46, 62, 24), (82, 102, 42), (124, 134, 66)), .75 + .4 * fine), 3)

ridge = 1 - np.abs(noise(7, 2.4) * 2 - 1)
surface('rock', ridge + .4 * mid, shade(ramp(.5 * ridge + .5 * mid, (70, 66, 60), (112, 106, 96), (150, 144, 130)), .8 + .25 * fine), 5)

def blocks(rows, cols, seed, gap):
    r = yy * rows + (mid - .5) * .10
    row = np.floor(r).astype(int) % rows
    c = xx * cols + (row % 2) * .5 + (big - .5) * .12
    col = np.floor(c).astype(int) % cols
    fr, fc = r % 1, c % 1
    edge = np.minimum(np.minimum(fr, 1 - fr) / rows, np.minimum(fc, 1 - fc) / cols)
    tone = np.random.default_rng(seed).random((rows, cols))[row, col]
    return np.clip(edge / gap, 0, 1) ** .5, tone

e, tone = blocks(8, 4, 8, .008)
base = ramp(.55 * tone + .45 * mid, (104, 88, 70), (142, 122, 98), (172, 154, 126))
surface('stone', e * .9 + mid * .5 + fine * .2, shade(base, (.45 + .55 * e) * (.85 + .25 * fine)), 5)
e, tone = blocks(10, 5, 9, .007)  # kabook (laterite) blocks
f1, _, _ = voronoi(60, 10)
base = ramp(.5 * tone + .5 * mid, (112, 58, 34), (150, 84, 50), (182, 114, 70))
surface('laterite', e * .8 + np.clip(f1, 0, .5), shade(base, (.45 + .55 * e) * (.65 + .6 * np.clip(f1, 0, .6))), 5)

stain = noise(11, 2.6, .5, 2.2)
surface('plaster', mid * .6 + fine * .15, shade(ramp(stain, (166, 148, 118), (214, 202, 176), (234, 226, 206)), .92 + .1 * fine), 2)
f1, f2, _ = voronoi(9, 12)
crack = np.clip((f2 - f1) * 14, 0, 1)
surface('mud', mid * .7 + crack * .25, shade(ramp(.6 * stain + .4 * mid, (138, 96, 56), (176, 130, 82), (200, 158, 108)), (.8 + .2 * crack) * (.9 + .15 * fine)), 3)

pl = 5
grain = noise(13, 1.7, .45, 9)
gap = np.minimum((xx * pl) % 1, 1 - (xx * pl) % 1)
ptone = np.random.default_rng(14).random(pl)[np.floor(xx * pl).astype(int) % pl]
e = np.clip(gap / .035, 0, 1)
surface('wood', grain * .6 + e, shade(ramp(.6 * grain + .4 * ptone, (62, 40, 24), (104, 72, 46), (142, 104, 70)), .4 + .6 * e), 3)
bk = noise(15, 1.8, .8, 4)
surface('bark', bk, shade(ramp(bk, (58, 46, 36), (104, 88, 72), (142, 126, 106)), .8 + .3 * fine), 6)
rings = np.abs(((yy * 12 + big * .5) % 1) - .5) * 2
surface('palmbark', rings * .7 + bk * .4, shade(ramp(.5 * bk + .5 * rings, (86, 76, 62), (134, 122, 102), (166, 154, 132)), .8 + .25 * fine), 5)

straw = noise(16, 1.1, .6, 14)
lay = (yy * 5 + (mid - .5) * .25) % 1
surface('thatch', straw * .8 + lay * .9, shade(ramp(.7 * straw + .3 * mid, (84, 66, 42), (142, 116, 76), (188, 162, 112)), .5 + .5 * np.sqrt(lay)), 5)
rows, cols = 10, 10
r = yy * rows; row = np.floor(r).astype(int) % rows
c = xx * cols + (row % 2) * .5; col = np.floor(c).astype(int) % cols
hump = np.sin(np.pi * (c % 1)) ** .6
tone = np.random.default_rng(17).random((rows, cols))[row, col]
surface('tile', hump * .8 + (r % 1) * .8, shade(ramp(.6 * tone + .4 * mid, (108, 50, 32), (156, 78, 48), (190, 112, 74)), (.45 + .55 * hump) * (.6 + .4 * np.sqrt(r % 1))), 4)

w = 64
weave = .5 + .25 * np.sin(xx * w * 2 * np.pi) * np.where((np.floor(yy * w) % 2) > 0, 1, -1) + .25 * np.sin(yy * w * 2 * np.pi)
fold = noise(18, 3, .6, 3)
surface('cloth', weave * .35 + fold * 1.5, shade(np.ones((N, N, 3)), .74 + .14 * weave + .14 * fold), 2.4)
scr = noise(19, 1.2, .5, 10)
surface('metal', scr * .5 + mid * .4, shade(np.ones((N, N, 3)), .7 + .2 * scr + .12 * mid), 1.2)
surface('water', noise(21, 3.2, lo=3) + .35 * noise(22, 2.4, lo=9), ramp(mid, (20, 70, 80), (30, 100, 105)), 7)

# --- foliage cut-outs (u along the stem, v across) ---
def area(x0, y0, x1, y1, m):  # only the pixels a shape can touch
    c = lambda v: int(min(max(v * N, 0), N)); return slice(c(min(y0, y1) - m), c(max(y0, y1) + m) + 1), slice(c(min(x0, x1) - m), c(max(x0, x1) + m) + 1)
def leaf(rgb, a, x0, y0, x1, y1, width, c0, c1, power=.8):
    q = area(x0, y0, x1, y1, width); X, Y, rg, al = xx[q], yy[q], rgb[q], a[q]; L = np.hypot(x1 - x0, y1 - y0); dx, dy = (x1 - x0) / L, (y1 - y0) / L
    t = ((X - x0) * dx + (Y - y0) * dy) / L
    p = (X - x0) * -dy + (Y - y0) * dx
    prof = width * np.sin(np.pi * np.clip(t, 0, 1) ** power)
    m = (np.abs(p) < prof) & (t > 0) & (t < 1)
    s = (.72 + .28 * np.clip(np.abs(p) / np.maximum(prof, 1e-6), 0, 1)) * (.85 + .3 * fine[q])
    k = np.clip(t, 0, 1)[..., None]
    col = (np.array(c0) * (1 - k) + np.array(c1) * k) / 255 * s[..., None]
    rg[m] = col[m]; al[m] = 1

def sheet(name, bg, draw, n=512):
    global N, xx, yy, fine
    if n != N: N = n; yy, xx = np.mgrid[0:N, 0:N] / N; fine = np.kron(fine, np.ones((2, 2))) if n > 512 else fine[::2, ::2]
    rgb = np.ones((N, N, 3)) * np.array(bg) / 255; a = np.zeros((N, N))
    draw(rgb, a, np.random.default_rng(len(name)))
    save(name, rgb, a)

def frond(rgb, a, r):
    for i in range(46):
        x = .02 + i / 46 * .9; ln = .46 * np.sin(np.pi * (.12 + .8 * i / 46)) ** .6
        for s in (-1, 1):
            leaf(rgb, a, x, .5, min(x + .13 + r.random() * .03, .995), .5 + s * ln, .0085, (58, 82, 30), (120, 134, 58))
    leaf(rgb, a, 0, .5, .99, .5, .012, (140, 130, 70), (110, 124, 56), .3)
sheet('frond', (84, 104, 42), frond)

def broad(rgb, a, r):
    for i in range(430):
        th = r.random() * 2 * np.pi; q = .43 * np.sqrt(r.random())
        x, y = .5 + q * np.cos(th), .5 + q * np.sin(th); th += r.normal() * .7; ln = .045 + r.random() * .032
        g = r.random() * 40
        leaf(rgb, a, x, y, x + ln * np.cos(th), y + ln * np.sin(th), ln * .27, (36 + g, 62 + g, 22), (66 + g, 96 + g, 34))
sheet('leaves', (56, 82, 30), broad, 1024)

def disc(rgb, a, x, y, rx, col, sq=1.):
    q = area(x, y, x, y, rx); rg, al = rgb[q], a[q]; d = np.hypot(xx[q] - x, (yy[q] - y) * sq) / rx; m = d < 1; rg[m] = (np.array(col) / 255 * (1.08 - .3 * d[m][:, None])); al[m] = 1
def blossom(rgb, a, r):  # ehela (Cassia fistula): hanging golden sprays among light leaves
    broad(rgb, a, r); keep = r.random((N, N)) * 0 + (np.sin(xx * 31) * np.sin(yy * 27) > -.55); a *= keep
    for i in range(34):
        x, y0 = .12 + r.random() * .76, .10 + r.random() * .45; L = .22 + r.random() * .22
        for k in range(34): t = k / 34; g = r.random() * 24; disc(rgb, a, x + r.normal() * .022 * (1.2 - t), y0 + L * t, .012 * (1.15 - .5 * t), (238 - g, 186 - g + 18 * t, 40), 1.1)
sheet('blossom', (196, 160, 48), blossom, 1024)
def flowers(rgb, a, r):  # low wild flowers in white, violet and pink
    for i in range(34): x = .06 + r.random() * .88; g = r.random() * 30; leaf(rgb, a, x, 1, np.clip(x + r.normal() * .12, .02, .98), .55 + r.random() * .3, .010, (52 + g, 78 + g, 30), (92 + g, 118 + g, 48), .5)
    for i in range(20):
        x, y = .08 + r.random() * .84, .10 + r.random() * .5; c = ((244, 238, 226), (170, 130, 214), (236, 140, 168), (246, 214, 96))[r.integers(4)]; leaf(rgb, a, x, 1, x + r.normal() * .02, y, .004, (60, 88, 34), (92, 120, 50), .5); s_ = .015 + r.random() * .010
        for k in range(5): q = k * 1.2566 + r.random() * .2; disc(rgb, a, x + np.cos(q) * s_, y + np.sin(q) * s_ * .8, s_ * .85, c)
        disc(rgb, a, x, y, s_ * .5, (226, 170, 40))
sheet('flowers', (98, 116, 60), flowers)
def fern(rgb, a, r):
    for i in range(30):
        x = .03 + i / 30 * .9; ln = .42 * (1 - i / 32) ** .8
        for s in (-1, 1):
            leaf(rgb, a, x, .5, min(x + .07, .99), .5 + s * ln, .013, (44, 78, 28), (86, 122, 46))
    leaf(rgb, a, 0, .5, .97, .5, .007, (90, 80, 40), (70, 100, 40), .3)
sheet('fern', (62, 96, 36), fern)

def blades(rgb, a, r):
    for i in range(60):
        x = .06 + r.random() * .88; ln = .4 + r.random() * .55; g = r.random() * 36
        leaf(rgb, a, x, 1, np.clip(x + r.normal() * .13, .02, .98), 1 - ln, .009, (58 + g, 76 + g, 30), (118 + g, 130 + g, 62), .45)
sheet('blades', (92, 106, 48), blades)

def banana(rgb, a, r):
    leaf(rgb, a, .0, .5, 1, .5, .42, (64, 106, 36), (96, 136, 52), .62)
    for i in range(26):
        if r.random() < .35:
            x = .1 + i / 30; m = (np.abs((xx - x) - np.abs(yy - .5) * .35) < .004) & (np.abs(yy - .5) > .08); a[m] = 0
    m = (np.abs(yy - .5) < .011) & (a > 0); rgb[m] = np.array((168, 176, 96)) / 255
sheet('banana', (78, 118, 42), banana)

with ThreadPoolExecutor(4) as ex:
    list(ex.map(encode, jobs))
print('TEXTURES', len(jobs))
