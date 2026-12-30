"""Geometry helpers shared by the Blender build scripts."""
import math
import numpy as np
from math import radians as rad
from mathutils import Matrix

def ellipsoid(c, r, seg=20, rings=12, rot=None):
    v = [(0, 0, 1)]
    for i in range(1, rings):
        t = math.pi * i / rings
        v += [(math.sin(t) * math.cos(2 * math.pi * j / seg), math.sin(t) * math.sin(2 * math.pi * j / seg), math.cos(t)) for j in range(seg)]
    v.append((0, 0, -1)); v = np.array(v) * r
    if rot is not None: v = v @ np.array(Matrix.Rotation(rad(rot[0]), 3, rot[1])).T
    f = [(0, 1 + j, 1 + (j + 1) % seg) for j in range(seg)]
    for i in range(rings - 2):
        a, b = 1 + i * seg, 1 + (i + 1) * seg
        f += [(a + j, b + j, b + (j + 1) % seg, a + (j + 1) % seg) for j in range(seg)]
    a, e = 1 + (rings - 2) * seg, len(v) - 1
    f += [(a + j, e, a + (j + 1) % seg) for j in range(seg)]
    return v + np.array(c), f

def tube(pts, radii, seg=12, cap=True, flat=1.0):
    """Loft along a polyline."""
    pts = np.array(pts, float); v = []; f = []
    up = np.array((0, 1, 0.01))
    for i, p in enumerate(pts):
        d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]; d /= np.linalg.norm(d) + 1e-9
        a = np.cross(d, up)
        if np.linalg.norm(a) < .1: a = np.cross(d, (1, 0, 0))
        a /= np.linalg.norm(a); b = np.cross(d, a)
        for j in range(seg):
            t = 2 * math.pi * j / seg
            v.append(p + (a * math.cos(t) + b * math.sin(t) * flat) * radii[i])
    n = len(pts)
    for i in range(n - 1):
        f += [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for j in range(seg)]
    if cap:
        f += [tuple(range(seg - 1, -1, -1)), tuple(range((n - 1) * seg, n * seg))]
    return np.array(v), f

def capsule(a, b, ra, rb, seg=14):
    a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a); d = (b - a) / L
    ts = [-.98, -.7, -.3]; P = [a + d * ra * t for t in ts]; R = [ra * math.sqrt(1 - t * t) for t in ts]
    P += [a + (b - a) * t for t in (0, .33, .66, 1)]; R += [ra + (rb - ra) * t for t in (0, .33, .66, 1)]
    P += [b + d * rb * t for t in (.3, .7, .98)]; R += [rb * math.sqrt(1 - t * t) for t in (.3, .7, .98)]
    return tube(P, R, seg)

def join(parts):
    V = []; F = []; n = 0
    for v, f in parts:
        V.append(np.asarray(v)); F += [tuple(i + n for i in q) for q in f]; n += len(v)
    return np.vstack(V), F
