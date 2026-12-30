import * as THREE from 'three';
import { uTime } from '../engine/assets';
import { profile } from '../core/settings';
import { rng } from '../core/math';
import { SKIES } from './sky';
import type { Zone } from './zone';

// Small moving things around the player: drifting dust, fireflies, butterflies, birds, falling leaves, mist and lamp glow.
// Each kind is one draw call, animated on the graphics card, in a box that follows the player.
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const WRAP = 'vec3 wrap(vec3 p, vec3 b){ return mod(p - uC + b * .5, b) - b * .5 + uC; }';

export class Life {
  private group = new THREE.Group(); private centre = { value: new THREE.Vector3() }; private base = { value: 0 }; private lights: THREE.PointLight[] = []; private wait = 0; private near: THREE.Vector3[] = [];
  constructor(scene: THREE.Scene, private zone: Zone, sky: string) {
    const p = profile(), full = p.post, k = full ? 1 : .45, r = rng(77), S = SKIES[sky], dark = sky === 'dusk' || sky === 'night', woods = zone.def.sound === 'forest', light = new THREE.Color(S.light), hor = new THREE.Color(S.horizon);
    if (sky !== 'night') this.motes(Math.round(260 * k), light.clone().multiplyScalar(dark ? 1.1 : .9), 5, [26, 7, 26], .16, 0);
    if (dark) this.motes(Math.round(340 * k), new THREE.Color(2.2, 3.4, .6), 11, [40, 3.4, 40], .30, 1);
    if (!dark && zone.def.ground !== 'sand') this.butterflies(Math.round(26 * k), r);
    if (sky !== 'night') this.birds(Math.round(22 * k), r, dark ? 0x2a2320 : 0xe9e6dc);
    if (woods) this.leaves(Math.round(90 * k), r);
    if (full && (sky === 'mist' || sky === 'dawn' || dark)) this.mist(sky === 'mist' ? 26 : 14, hor, sky === 'mist' ? .11 : .07);
    if (zone.flames.length) { this.glow(zone.flames, dark ? 1 : .45); if (dark && full) for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xff9a45, 0, 11, 1.8); this.lights.push(l); this.group.add(l); } }
    scene.add(this.group);
  }
  private material(vertex: string, fragment: string, o: THREE.ShaderMaterialParameters & { u?: Record<string, { value: unknown }> } = {}) {
    const { u, ...rest } = o; return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, ...rest, uniforms: { uTime, uC: this.centre, uBase: this.base, ...u }, vertexShader: `uniform float uTime, uBase; uniform vec3 uC;\n${WRAP}\n${vertex}`, fragmentShader: `${fragment.replace('OUT', OUT)}` });
  }
  private put(o: THREE.Object3D) { o.frustumCulled = false; o.renderOrder = 3; this.group.add(o); }
  private points(n: number, m: THREE.Material) { const r = rng(n), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, r), 3)); g.setAttribute('s', new THREE.BufferAttribute(Float32Array.from({ length: n }, r), 1)); this.put(new THREE.Points(g, m)); }
  /** Dust in sunlight, or fireflies when blink is on. */
  private motes(n: number, colour: THREE.Color, size: number, box: [number, number, number], drift: number, blink: number) {
    this.points(n, this.material(`attribute float s; varying float a; uniform vec3 uBox; uniform float uSize;
      void main(){ vec3 b = uBox; float t = uTime * ${drift.toFixed(2)}; vec3 q = position * b + vec3(sin(t * (1. + s) + s * 40.) * 1.6, sin(t * 1.7 + s * 23.) * .7, cos(t * (1.2 + s) + s * 17.) * 1.6); q.xz = wrap(q, b).xz; q.y = uBase + .15 + position.y * b.y + sin(t * 2.1 + s * 9.) * .3;
        vec4 mv = viewMatrix * vec4(q, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = uSize * (.5 + s) * 60. / max(1., -mv.z) * .1 * 10.; gl_PointSize = min(gl_PointSize, 26.);
        float e = max(abs(q.x - uC.x) / b.x, abs(q.z - uC.z) / b.z) * 2.; a = smoothstep(1., .7, e) * smoothstep(.4, 2., -mv.z) * ${blink ? 'smoothstep(.25, .9, sin(uTime * (1.1 + s) + s * 50.))' : '(.35 + .35 * sin(uTime * .8 + s * 30.))'}; }`,
    'varying float a; uniform vec3 uCol; void main(){ float d = length(gl_PointCoord - .5) * 2.; float k = pow(max(0., 1. - d), 2.2); if (k * a < .01) discard; gl_FragColor = vec4(uCol, k * a);OUT}', { blending: THREE.AdditiveBlending, u: { uCol: { value: colour }, uBox: { value: new THREE.Vector3(...box) }, uSize: { value: size * .16 } } }));
  }
  private flock(shape: number[], n: number, r: () => number, m: THREE.Material) { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(shape), 3)); g.setAttribute('s', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, r), 4)); g.instanceCount = n; this.put(new THREE.Mesh(g, m)); }
  private butterflies(n: number, r: () => number) {
    const w = [0, 0, -.5, 0, 0, .5, 1, 0, .8, 0, 0, -.5, 1, 0, .8, .9, 0, -.7, 0, 0, .5, 0, 0, -.5, -1, 0, .8, -1, 0, .8, 0, 0, -.5, -.9, 0, -.7];
    this.flock(w, n, r, this.material(`attribute vec4 s; varying vec3 c; varying float e;
      void main(){ float t = uTime * (.35 + s.x * .3) + s.y * 40.; vec3 b = vec3(30., 1., 30.); vec3 q = vec3(s.x * 30. + sin(t) * 2.4 + sin(t * 2.7) * .8, 0., s.z * 30. + cos(t * .9) * 2.4 + cos(t * 3.1) * .7); q.xz = wrap(q, b).xz; q.y = uBase + .55 + s.w * .9 + sin(t * 4.) * .22; float f = sin(uTime * (15. + s.w * 7.) + s.y * 9.) * 1.1; vec3 p = position; p.y = abs(p.x) * sin(f); p.x *= cos(f); float y = t * 1.3 + s.z * 6.; p.xz = mat2(cos(y), -sin(y), sin(y), cos(y)) * p.xz; gl_Position = projectionMatrix * viewMatrix * vec4(q + p * (.045 + .03 * s.w), 1.);
        c = s.w < .34 ? vec3(.95, .62, .12) : s.w < .67 ? vec3(.32, .52, .95) : vec3(.96, .94, .82); e = abs(position.x); }`, 'varying vec3 c; varying float e; void main(){ gl_FragColor = vec4(c * (e > .82 ? .25 : 1.), 1.);OUT}', { transparent: false, depthWrite: true, side: THREE.DoubleSide }));
  }
  private birds(n: number, r: () => number, colour: number) {
    const b = [0, 0, .55, -.07, 0, 0, .07, 0, 0, -.07, 0, 0, 0, 0, -.5, .07, 0, 0, .05, 0, .16, .05, 0, -.14, .55, 0, .04, .55, 0, .04, .05, 0, -.14, .60, 0, -.16, .55, 0, .04, .60, 0, -.16, 1.15, 0, -.20, -.05, 0, .16, -.55, 0, .04, -.05, 0, -.14, -.55, 0, .04, -.60, 0, -.16, -.05, 0, -.14, -.55, 0, .04, -1.15, 0, -.20, -.60, 0, -.16];
    this.flock(b, n, r, this.material(`attribute vec4 s; varying float l;
      void main(){ float g = floor(s.w * 3.), a = uTime * (.045 + g * .012) + g * 2.1 + s.x * .22, R = 34. + g * 17. + s.y * 9.; vec3 q = vec3(sin(a) * R, 15. + g * 6. + s.z * 4. + sin(uTime * .4 + s.x * 9.) * .8, cos(a) * R) + vec3(uC.x, uBase, uC.z); float glide = smoothstep(.1, .6, sin(uTime * .5 + s.y * 20.)), f = sin(uTime * (7. + s.z * 2.) + s.x * 30.) * (1. - glide * .85) * .75 + .12; vec3 p = position; float x = abs(p.x); p.y = x * f + max(0., x - .55) * f * .5; float y = a + 1.5708; p.xz = mat2(cos(y), -sin(y), sin(y), cos(y)) * p.xz; gl_Position = projectionMatrix * viewMatrix * vec4(q + p * (.55 + s.y * .25), 1.); l = .8 + .2 * sign(f); }`, 'varying float l; uniform vec3 uCol; void main(){ gl_FragColor = vec4(uCol * l, 1.);OUT}', { transparent: false, depthWrite: true, side: THREE.DoubleSide, u: { uCol: { value: new THREE.Color(colour) } } }));
  }
  private leaves(n: number, r: () => number) {
    this.flock([-.5, 0, 0, 0, 0, .9, .5, 0, 0, -.5, 0, 0, .5, 0, 0, 0, 0, -.9], n, r, this.material(`attribute vec4 s; varying vec3 c;
      void main(){ vec3 b = vec3(36., 11., 36.); float t = uTime * (.55 + s.w * .35); vec3 q = vec3(s.x * 36. + sin(t + s.y * 20.) * 1.3 + uTime * .25, 0., s.z * 36. + cos(t * .8 + s.x * 20.) * 1.3); q.xz = wrap(q, b).xz; q.y = uBase + mod(s.y * 11. - t * .75, 11.); float a = t * 2.2 + s.x * 20., e = t * 1.7 + s.z * 20.; vec3 p = position; p.yz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.yz; p.xz = mat2(cos(e), -sin(e), sin(e), cos(e)) * p.xz; gl_Position = projectionMatrix * viewMatrix * vec4(q + p * (.045 + .035 * s.w), 1.); c = mix(vec3(.32, .38, .10), vec3(.62, .40, .10), s.w); }`, 'varying vec3 c; void main(){ gl_FragColor = vec4(c, 1.);OUT}', { transparent: false, depthWrite: true, side: THREE.DoubleSide }));
  }
  private mist(n: number, colour: THREE.Color, alpha: number) {
    this.flock([-1, -.32, 0, 1, -.32, 0, 1, .32, 0, -1, -.32, 0, 1, .32, 0, -1, .32, 0], n, rng(5), this.material(`attribute vec4 s; varying vec2 u; varying float a, z;
      void main(){ vec3 b = vec3(90., 1., 90.); vec3 q = vec3(s.x * 90. + uTime * (.25 + s.w * .3), 0., s.z * 90. + sin(uTime * .05 + s.y * 9.) * 4.); q.xz = wrap(q, b).xz; q.y = uBase + 1.1 + s.y * 2.6; vec4 mv = viewMatrix * vec4(q, 1.); float S = 9. + s.w * 8.; mv.xy += position.xy * S; gl_Position = projectionMatrix * mv; u = position.xy * vec2(1., 3.1); z = s.w * 30.; float e = max(abs(q.x - uC.x), abs(q.z - uC.z)) / 45.; a = smoothstep(4., 15., -mv.z) * smoothstep(1., .75, e); }`,
    `varying vec2 u; varying float a, z; uniform vec3 uCol; uniform float uA, uTime; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){ float d = 1. - smoothstep(.15, 1., length(u)); float k = d * (.35 + .65 * n(u * 2.2 + z + uTime * .06)) * (.5 + .5 * n(u * 5. - z)); gl_FragColor = vec4(uCol, k * a * uA * 2.2);OUT}`, { u: { uCol: { value: colour }, uA: { value: alpha } } }));
  }
  private glow(at: THREE.Vector3[], power: number) {
    const g = new THREE.BufferGeometry().setFromPoints(at); this.put(new THREE.Points(g, this.material('varying float f; void main(){ vec4 mv = viewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = min(420., 760. / max(1., -mv.z)); float h = position.x * 3. + position.z * 5.; f = .82 + .12 * sin(uTime * 11. + h) + .08 * sin(uTime * 23. + h * 2.); }', 'varying float f; uniform float uP; void main(){ float d = length(gl_PointCoord - .5) * 2.; float k = pow(max(0., 1. - d), 3.); gl_FragColor = vec4(vec3(1., .52, .16) * f * uP, k * .55);OUT}', { blending: THREE.AdditiveBlending, u: { uP: { value: power } } })));
  }
  update(dt: number, player: THREE.Vector3) {
    this.centre.value.copy(player); this.base.value = this.zone.ground(player.x, player.z); if (!this.lights.length) return;
    if ((this.wait -= dt) < 0) { this.wait = .3; this.near = [...this.zone.flames].sort((a, b) => a.distanceToSquared(player) - b.distanceToSquared(player)).slice(0, this.lights.length); }
    this.lights.forEach((l, i) => { const f = this.near[i]; if (!f) return; const small = f.y - this.zone.ground(f.x, f.z) < .8; l.position.copy(f).setY(f.y + (small ? .45 : .15)); l.intensity = (small ? 1.6 : 9) * (.85 + .1 * Math.sin(uTime.value * 11 + i * 4) + .07 * Math.sin(uTime.value * 27 + i)) * Math.max(0, 1 - f.distanceTo(player) / 34); });
  }
  dispose() { this.group.removeFromParent(); this.group.traverse(o => { if (o instanceof THREE.Mesh || o instanceof THREE.Points) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); this.lights.forEach(l => l.dispose()); }
}
