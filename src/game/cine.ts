import * as THREE from 'three';
import { kitBox, uTime } from '../engine/assets';
import type { Zone } from '../world/zone';
import { angleDelta, clamp, lerp, rng, smooth } from '../core/math';

type V = THREE.Vector3;
/** Where the camera is and what it looks at, for k from 0 to 1. */
interface Shot { time: number; /** Wanted angle to the sun: 1 looks into it, -1 has it behind. */ light: number; fov: readonly [number, number]; pose: (k: number, pos: V, look: V) => void }
interface Person { pos: V; yaw: number }
const HEAD = 1.5, LAND = 3.2, TURN = Array.from({ length: 16 }, (_, i) => i * Math.PI / 8);
const SIGHTS = ['gopuram', 'stupa', 'hall', 'church', 'ship_dutch', 'ship_portuguese', 'sluice', 'dhoni', 'shrine', 'mandapa', 'cinnamon_stack', 'buffalo', 'watchtower', 'house']; // what a region is remembered by, grandest first

/** The film behind a chapter's introduction: a sweep over the place, faces, low glides, then a move that ends behind Maya. */
export class Cinematic {
  private shots: Shot[] = []; private i = 0; private k = 0; private landing = false; private done: (() => void) | null = null;
  private pos = new THREE.Vector3(); private look = new THREE.Vector3(); private last = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 58 }; private started = false; private thread: Thread;
  constructor(scene: THREE.Scene, private zone: Zone, private sun: V, private hero: Person, people: Person[]) {
    const faces = people.map(p => this.portrait(p)).filter(s => s !== null).slice(0, 3), [first, second] = this.landmarks(), wide = this.best(TURN.flatMap(a => [1, .8, .62].map(n => this.reveal(first.at, a, n)))), low = this.best(TURN.flatMap(a => [1, .75].map(n => this.glide(hero.pos, a, n, 0)))), far = this.best(TURN.flatMap(a => [1, .75].map(n => this.glide(second.at, a + .2, n, second.wide))));
    this.shots = [wide, faces[0], low, faces[1], far, faces[2]].filter(s => s !== undefined && s !== null); this.thread = new Thread(scene);
  }
  private floor(x: number, z: number) { return Math.max(this.zone.ground(x, z), this.zone.waterAt(x, z)); }
  /** The two grandest sights of the region, a waterfall included; without any, where Maya stands. */
  private landmarks() {
    const { pos } = this.hero, { place, fall } = this.zone.def, near = [...place].sort((a, b) => Math.hypot(a[1] - pos.x, a[2] - pos.z) - Math.hypot(b[1] - pos.x, b[2] - pos.z)), found = SIGHTS.map(a => near.find(q => q[0] === a)).filter(p => p !== undefined).map(p => {
      const b = kitBox.get(p[0])!, s = p[4]?.s ?? 1; return { at: new THREE.Vector3(p[1], this.floor(p[1], p[2]) + Math.min(6, (b.max.y - b.min.y) * s * .4), p[2]), wide: Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * s / 2 }; });
    if (fall) found.splice(this.zone.def.id === 'kandy' ? 1 : 0, 0, { at: new THREE.Vector3(fall.pool[0], this.floor(...fall.pool) + 3, fall.pool[1]), wide: 4 }); if (!found.length) found.push({ at: pos.clone(), wide: 0 }); return [found[0], found[1] ?? found[0]];
  }
  private reveal(to: V, a: number, near: number): Shot {
    return { time: 9, light: .65, fov: [40, 47], pose: (k, p, l) => { const b = a + (k - .5) * .5, r = lerp(50, 27, k) * near; p.set(to.x + Math.sin(b) * r, 0, to.z + Math.cos(b) * r); p.y = Math.max(to.y + lerp(19, 6, smooth(0, 1, k)) * near, this.floor(p.x, p.z) + 2.5); l.copy(to).setY(to.y + 1); } };
  }
  private glide(to: V, a: number, near: number, wide: number): Shot {
    const s = Math.sin(a), c = Math.cos(a); return { time: 7.5, light: .65, fov: [38, 42], pose: (k, p, l) => { const r = lerp(29, 14, k) * near + wide, side = lerp(-4, 4, k); p.set(to.x + s * r + c * side, 0, to.z + c * r - s * side); p.y = this.floor(p.x, p.z) + lerp(.9, 1.7, k); l.set(to.x, Math.max(to.y, this.floor(to.x, to.z)) + 1.7, to.z); } };
  }
  private portrait(w: Person): Shot | null {
    const best = this.best([.5, -.5, .25, -.25, .8, -.8, 1.1, -1.1].map(a => ({ time: 6.5, light: -.5, fov: [31, 27] as const, pose: (k: number, p: V, l: V) => { const b = w.yaw + a + Math.sign(a) * (k - .5) * -.42, r = lerp(3.1, 2.4, k); p.set(w.pos.x + Math.sin(b) * r, w.pos.y + lerp(1.3, 1.52, k), w.pos.z + Math.cos(b) * r); l.set(w.pos.x - Math.cos(b) * .3 * Math.sign(a), w.pos.y + HEAD - .06, w.pos.z + Math.sin(b) * .3 * Math.sign(a)); /* room in front of the face */ } }))); return this.score(best) < 6 ? null : best;
  }
  /** 0 to 10 for a clear view along the whole move, plus a little for looking towards the light. */
  private score(s: Shot) {
    const p = new THREE.Vector3(), l = new THREE.Vector3(), was = new THREE.Vector3(); let ok = 0; for (let i = 0; i <= 8; i++) { s.pose(i / 8, p, l); const d = p.distanceTo(l), h = this.zone.hit(p, l), clear = h === null || h > Math.max(d * .72, d - 6), g = this.zone.ground(p.x, p.z), wl = this.zone.waterAt(p.x, p.z), high = p.y > Math.max(g, wl) + .45 && (g < wl || Math.max(Math.abs(p.x), Math.abs(p.z)) < this.zone.def.size / 2 - 5), /* above ground, and on the map */ path = !i || this.zone.hit(was, p) === null; ok += +(clear && high && path && !this.leafy(p, l, d)); was.copy(p); }
    const to = l.sub(p).setY(0).normalize(), sun = Math.hypot(this.sun.x, this.sun.z) || 1; return ok / 9 * 10 + 1 - Math.abs((to.x * this.sun.x + to.z * this.sun.z) / sun - s.light);
  }
  /** Is the camera in a tree, or looking straight into one? */
  private leafy(p: V, l: V, d: number) {
    if (this.zone.dynamics.some(q => q.obj.position.distanceTo(p) < 2.2)) return true; // a door or gate in the way
    const ux = (l.x - p.x) / d, uz = (l.z - p.z) / d, flat = Math.hypot(ux, uz) || 1; return this.zone.trees.some(t => {
      const x = t.x - p.x, z = t.z - p.z, off = Math.hypot(x, z); if (off < 1.6 || off < t.r + .6 && p.y > t.y + t.h * .06 && p.y < t.y + t.h + .5) return true; const along = (x * ux + z * uz) / flat; if (along < 0 || along > Math.min(d * flat, 24) - 1) return false;
      const side = Math.abs(x * uz - z * ux) / flat, y = lerp(p.y, l.y, along / (d * flat)); return side < 1 || side < t.r * .8 && y > t.y + t.h * .12 && y < t.y + t.h;
    });
  }
  private best(all: Shot[]) { return all.map(s => [this.score(s), s] as const).reduce((a, b) => b[0] > a[0] ? b : a)[1]; }

  /** Distance to the face in a portrait, for soft backgrounds; 0 in wide shots. */
  get near() { return this.landing ? this.pos.distanceTo(this.look) * (this.k < .55 ? 1 : 0) : this.shots[this.i % this.shots.length].light < 0 ? this.pos.distanceTo(this.look) : 0; }

  /** Ends the film: a last look at Maya that swings round to the player's own camera. */
  land() { this.landing = true; this.k = 0; this.started = false; return new Promise<void>(r => this.done = r); }
  skip() { if (this.landing) this.k = 1; }
  /** Expects cam at the player's view. grab() keeps a still of the old shot to dissolve from. */
  update(dt: number, cam: THREE.PerspectiveCamera, grab: () => void) {
    const { pos, look, last } = this, shot = this.shots[this.i % this.shots.length], end = !this.landing && this.k + dt / shot.time >= 1, home = cam.position.clone(), homeQ = cam.quaternion.clone(), cut = end || this.landing && !this.started;
    if (cut) { cam.position.copy(last.p); cam.quaternion.copy(last.q); this.lens(cam, last.fov); grab(); if (end) { this.i++; this.k = 0; } } this.started = true;
    let fov: number; if (this.landing) {
      this.k = Math.min(1, this.k + dt / LAND); const h = this.hero, e = smooth(0, 1, this.k), a0 = h.yaw + .6, a1 = Math.atan2(home.x - h.pos.x, home.z - h.pos.z), b = a0 + angleDelta(a0, a1) * e, r = lerp(2.4, Math.hypot(home.x - h.pos.x, home.z - h.pos.z), e); pos.set(h.pos.x + Math.sin(b) * r, lerp(h.pos.y + 1.45, home.y, e), h.pos.z + Math.cos(b) * r); look.set(h.pos.x, h.pos.y + HEAD, h.pos.z);
      const hit = this.zone.hit(look, pos); if (hit !== null) pos.sub(look).multiplyScalar(Math.max(.2, (hit - .25) / pos.distanceTo(look) || 1)).add(look); cam.position.copy(pos); cam.lookAt(look); const settle = smooth(.55, 1, this.k); cam.position.lerp(home, settle); cam.quaternion.slerp(homeQ, settle); fov = lerp(33, 58, e);
      if (this.k >= 1) { this.done?.(); this.done = null; }
    } else { const s = this.shots[this.i % this.shots.length]; this.k += dt / s.time; s.pose(clamp(this.k), pos, look); cam.position.copy(pos); cam.lookAt(look); fov = lerp(s.fov[0], s.fov[1], clamp(this.k)); }
    this.lens(cam, fov); last.p.copy(cam.position); last.q.copy(cam.quaternion); last.fov = fov; this.thread.update(dt, cam, cut);
  }
  private lens(cam: THREE.PerspectiveCamera, fov: number) { cam.fov = cam.aspect < 1 ? Math.min(75, fov * 1.35) : fov; cam.updateProjectionMatrix(); }
  dispose(cam: THREE.PerspectiveCamera) { cam.fov = 58; cam.updateProjectionMatrix(); this.thread.dispose(); this.done?.(); this.done = null; }
}

/** A thread of golden light that wanders ahead of the camera and leaves sparks behind it. */
class Thread {
  private n = 260; private at = 0; private debt = 0; private r = rng(5); private p = new THREE.BufferAttribute(new Float32Array(this.n * 3), 3); private b = new THREE.BufferAttribute(new Float32Array(this.n * 2).fill(-99), 2); private head = new THREE.Vector3(); private obj: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  constructor(scene: THREE.Scene) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', this.p); g.setAttribute('b', this.b); this.obj = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime }, vertexShader: `attribute vec2 b; uniform float uTime; varying float a;
      void main(){ float t = (uTime - b.x) / 3.2; vec3 q = position + vec3(sin(b.y * 40. + t * 5.), t * 1.3, cos(b.y * 31. + t * 4.)) * t * .45; vec4 mv = modelViewMatrix * vec4(q, 1.); gl_Position = projectionMatrix * mv; a = t < 0. || t > 1. ? 0. : pow(1. - t, 1.6) * smoothstep(.6, 2., -mv.z) * (.55 + .45 * sin(uTime * 9. + b.y * 60.)); gl_PointSize = min(22., (1. - t * .6) * (.35 + b.y) * 130. / max(1., -mv.z)); }`,
    fragmentShader: 'varying float a; void main(){ float d = length(gl_PointCoord - .5) * 2., k = pow(max(0., 1. - d), 2.4); if (k * a < .01) discard; gl_FragColor = vec4(vec3(3.4, 1.9, .55), k * a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); this.obj.frustumCulled = false; this.obj.renderOrder = 4; scene.add(this.obj);
  }
  private spark(cam: THREE.Camera, born: number) {
    const j = () => (this.r() - .5) * .22; this.head.set(Math.sin(born * .62) * 2.9 + Math.sin(born * 1.7) * .5, Math.sin(born * .93) * 1.05 - .15, -7.5 + Math.cos(born * .5) * 2).applyMatrix4(cam.matrixWorld); this.p.setXYZ(this.at, this.head.x + j(), this.head.y + j(), this.head.z + j()); this.b.setXY(this.at, born, this.r()); this.at = (this.at + 1) % this.n;
  }
  update(dt: number, cam: THREE.Camera, cut: boolean) {
    cam.updateMatrixWorld(); const now = uTime.value; if (cut) for (let i = 0; i < this.n; i++) this.spark(cam, now - 3.2 * (1 - i / this.n)); // each new shot opens with the thread already there
    for (this.debt += dt * 78; this.debt > 1; this.debt--) this.spark(cam, now); this.p.needsUpdate = this.b.needsUpdate = true;
  }
  dispose() { this.obj.removeFromParent(); this.obj.geometry.dispose(); this.obj.material.dispose(); }
}
