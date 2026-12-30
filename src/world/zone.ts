import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import { lively, stirs } from './alive';
import { FOLIAGE, kit, kitBox, mats, patch, tex, uTime } from '../engine/assets';
import { CHAR, PROP, Physics, RAPIER, WORLD, groups } from '../engine/physics';
import { profile } from '../core/settings';
import type { Text } from '../core/i18n';
import { clamp, lerp, noise, rng, segDist, smooth } from '../core/math';

export type P2 = readonly [number, number];
export interface PlaceOpts { s?: number; y?: number; dy?: number; dyn?: number; door?: boolean; name?: string; pad?: boolean; noCollide?: boolean }
export type Place = readonly [asset: string, x: number, z: number, deg?: number, o?: PlaceOpts];
export interface Scatter { a: string | string[]; n: number; in?: readonly [number, number, number]; not?: readonly (readonly [number, number, number])[]; min?: number; max?: number; s?: readonly [number, number]; wet?: boolean; /** Floats on the water. */ float?: boolean; /** Grows in drifts rather than evenly. */ patch?: boolean }
export interface ZoneDef {
  id: string; name: Text; size: number; sky: string; sound: string; seed: number; water?: number; waterIn?: (x: number, z: number) => boolean; calm?: boolean; /** Waterfall from the top of a slope down to a pool. */ fall?: { top: P2; pool: P2; w: number };
  height: (x: number, z: number) => number;
  flats?: readonly (readonly [x: number, z: number, r: number, y: number, edge?: number])[];
  roads?: readonly (readonly P2[])[]; roadWidth?: number; ground?: 'grass' | 'sand' | 'soil';
  place: Place[]; scatter: Scatter[]; spawn: readonly [number, number, number];
}
export interface Dynamic { name: string; obj: THREE.Object3D; body: RAPIER.RigidBody; asset: string }

const TRUNK: Record<string, [number, number]> = { ehela: [.22, 3], palm_a: [.22, 5], palm_b: [.22, 5], palmyra: [.28, 6], areca: [.13, 5], tree_a: [.34, 4], tree_b: [1.0, 5], tree_c: [.2, 3], banana: [.16, 2], bamboo: [.5, 4], rock_a: [1.05, 1.1], cinnamon_bush: [.25, 1.6] };
const SMALL = new Set(['grass', 'fern', 'bush', 'paddy', 'flowers', 'lily', 'lotus']);
const FLAME: Record<string, number> = { torch: 1.95, lamp: 1.05, lamp_clay: .08, forge: .8 };
const SOFT = new Set(['lamp_clay', 'mat', 'paddy', 'grass', 'fern', 'bush']);
const CELL = 48;

export class Zone {
  group = new THREE.Group();
  /** Every burning lamp or torch, for glow and light. */
  flames: THREE.Vector3[] = [];
  dynamics: Dynamic[] = [];
  /** Leafy trees, so the introduction camera can keep clear of them. */
  trees: { x: number; y: number; z: number; r: number; h: number }[] = [];
  bvh!: MeshBVH;
  private heights: Float32Array; private n: number; /** Height, grassiness and two spare values on the terrain grid, for the living grass. */ land!: { n: number; data: Float32Array };
  private afloat: { g: THREE.Object3D; y: number; q: THREE.Quaternion; big: boolean }[] = []; private tilt = new THREE.Quaternion(); private e = new THREE.Euler();
  private culled: { m: THREE.Object3D; c: THREE.Vector3; r: number; far: number; near?: number }[] = [];
  private geos: THREE.BufferGeometry[] = []; private own: THREE.Material[] = [];
  water?: THREE.Mesh;

  constructor(public def: ZoneDef, private phys: Physics) {
    const { size } = def, n = this.n = Math.round(size / 1.75);
    const pads: { x: number; z: number; r: number; y: number }[] = [];
    const base = (x: number, z: number) => { let h = def.height(x, z); for (const [fx, fz, r, y, e = 8] of def.flats ?? []) h = lerp(y, h, smooth(r, r + e, Math.hypot(x - fx, z - fz))); return h; };
    for (const [a, x, z, , o] of def.place) {
      const b = kitBox.get(a); if (!b) throw new Error(`Zone ${def.id}: unknown asset "${a}"`);
      const w = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * (o?.s ?? 1);
      if (w > 3.2 && o?.y === undefined && o?.pad !== false && !a.startsWith('ship')) pads.push({ x, z, r: w * .52, y: base(x, z) });
    }
    if (def.fall) { const [x, z] = def.fall.pool; let y = base(x, z); for (let a = 0; a < 6.3; a += .4) y = Math.min(y, base(x + Math.cos(a) * 9, z + Math.sin(a) * 9) + .25); pads.push({ x, z, r: 6, y }); } // cut into the slope, level with its lower side
    this.heights = new Float32Array((n + 1) ** 2);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const x = (j / n - .5) * size, z = (i / n - .5) * size; let h = base(x, z);
      for (const p of pads) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.r + 4) h = lerp(p.y, h, smooth(p.r, p.r + 4, d)); }
      this.heights[i * (n + 1) + j] = h;
    }
    this.terrain(); if (def.water !== undefined) this.sea(def.water);
    this.structures(); this.plants(pads); if (def.fall) this.waterfall(def.fall); this.bounds();
  }
  /** Water level at a point, or -99 where there is none. */
  waterAt(x: number, z: number) { const d = this.def; return d.water !== undefined && (!d.waterIn || d.waterIn(x, z)) ? d.water : -99; }
  /** Height of the drawn ground, using the same triangles as the mesh. */
  ground(x: number, z: number) {
    const { n, heights: H } = this, s = this.def.size, u = clamp((x / s + .5) * n, 0, n - 1e-4), v = clamp((z / s + .5) * n, 0, n - 1e-4), j = Math.floor(u), i = Math.floor(v), fx = u - j, fz = v - i, w = n + 1;
    const a = H[i * w + j], b = H[(i + 1) * w + j], c = H[(i + 1) * w + j + 1], d = H[i * w + j + 1];
    return fx + fz < 1 ? a + (d - a) * fx + (b - a) * fz : c + (b - c) * (1 - fx) + (d - c) * (1 - fz);
  }
  private road(x: number, z: number) {
    let d = 1e9; for (const r of this.def.roads ?? []) for (let i = 1; i < r.length; i++) d = Math.min(d, segDist(x, z, r[i - 1], r[i])); return d;
  }
  private terrain() {
    const { def, n } = this, s = def.size, geo = new THREE.PlaneGeometry(s, s, n, n).rotateX(-Math.PI / 2), pos = geo.attributes.position as THREE.BufferAttribute;
    const W = new Float32Array(pos.count * 4), rw = def.roadWidth ?? 2.2;
    for (let i = 0; i < pos.count; i++) pos.setY(i, this.heights[i]);
    geo.computeVertexNormals();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), wl = this.waterAt(x, z), k = noise(x * .13, z * .13), up = geo.attributes.normal.getY(i);
      const rock = smooth(.86, .72, up + (k - .5) * .1), sand = def.ground === 'sand' ? .9 : def.calm ? 0 : smooth(wl + 2.0 + k, wl + .9, y);
      const soil = Math.max(1 - smooth(rw * .6, rw + 1, this.road(x, z) + (k - .5) * 1.6), def.ground === 'soil' ? .75 : def.calm && y < 1 ? .7 : smooth(.62, .8, k) * .55);
      let r = 1; const a = rock; r -= a; const b = Math.min(r, sand * r); r -= b; const c = Math.min(r, soil * r); r -= c;
      W.set([b, r, c, a], i * 4);
    }
    geo.setAttribute('splat', new THREE.BufferAttribute(W, 4)); this.land = { n, data: new Float32Array(pos.count * 4) };
    const built = def.place.flatMap(([a, x, z, deg = 0, o]) => { const b = kitBox.get(a)!, s = o?.s ?? 1, q = deg * Math.PI / 180; return a.startsWith('tree') || Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * s < 1.6 ? [] : [{ x, z, c: Math.cos(q), s: Math.sin(q), b, k: s }]; }); // nothing grows through floors
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), inside = built.some(p => { const dx = x - p.x, dz = z - p.z, u = dx * p.c - dz * p.s, v = dx * p.s + dz * p.c, e = 1; return u > p.b.min.x * p.k - e && u < p.b.max.x * p.k + e && v > p.b.min.z * p.k - e && v < p.b.max.z * p.k + e; }); this.land.data.set([y, inside || y < this.waterAt(x, z) + .12 ? 0 : W[i * 4 + 1], 0, 0], i * 4); }
    const m = new THREE.MeshStandardMaterial({ roughness: 1 }), nm = profile().normals;
    patch(m, `terrain${nm}${def.waterIn ? '' : def.water}`, sh => {
      for (const t of ['sand', 'grass', 'soil', 'rock']) { sh.uniforms['t_' + t] = { value: tex.get(t) }; sh.uniforms['n_' + t] = { value: tex.get(t + '_n') }; }
      sh.vertexShader = 'attribute vec4 splat; varying vec4 vS; varying vec3 vW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vS = splat; vW = position;');
      sh.fragmentShader = `varying vec4 vS; varying vec3 vW; uniform sampler2D t_sand, t_grass, t_soil, t_rock, n_sand, n_grass, n_soil, n_rock; vec4 gW;\n` + sh.fragmentShader
        .replace('#include <map_fragment>', `vec2 uv1 = vW.xz * .42, uv2 = vW.xz * .071; gW = vS / max(dot(vS, vec4(1.)), .001);
          vec3 ga = texture2D(t_sand, uv1).rgb * gW.x + texture2D(t_grass, uv1).rgb * gW.y + texture2D(t_soil, uv1).rgb * gW.z + texture2D(t_rock, uv1 * .5).rgb * gW.w;
          float mac = dot(texture2D(t_grass, uv2).rgb, vec3(1.2)); diffuseColor.rgb = ga * (.68 + .52 * mac); float close = smoothstep(16., 1.5, vViewPosition.z); if (close > 0.) { vec2 uv3 = vW.xz * 1.63; float grit = dot(texture2D(t_soil, uv3).rgb, vec3(.333)) / max(.02, dot(textureLod(t_soil, uv3, 9.).rgb, vec3(.333))); diffuseColor.rgb *= mix(1., clamp(grit, .45, 1.6), close * .62); } // pebbles and crumbs underfoot${def.water !== undefined && !def.waterIn ? ` diffuseColor.rgb *= mix(.55, 1., smoothstep(${(def.water - .1).toFixed(2)}, ${(def.water + .35).toFixed(2)}, vW.y));` : ''}`)
        .replace('#include <normal_fragment_maps>', nm ? `vec3 gn = texture2D(n_sand, uv1).xyz * gW.x + texture2D(n_grass, uv1).xyz * gW.y + texture2D(n_soil, uv1).xyz * gW.z + texture2D(n_rock, uv1 * .5).xyz * gW.w;
          gn = gn * 2. - 1.; gn.xy += (texture2D(n_rock, vW.xz * 1.63).xy * 2. - 1.) * smoothstep(12., 1.5, vViewPosition.z) * .55; normal = normalize(normal + (viewMatrix * vec4(gn.x, 0., -gn.y, 0.)).xyz * 1.05);` : '');
    });
    const mesh = new THREE.Mesh(geo, m); mesh.receiveShadow = true; this.group.add(mesh); this.geos.push(geo); this.own.push(m);
    const col = new Float32Array((n + 1) ** 2); for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) col[j * (n + 1) + i] = this.heights[i * (n + 1) + j]; // Rapier wants column-major
    this.phys.world.createCollider(RAPIER.ColliderDesc.heightfield(n, n, col, { x: s, y: 1, z: s }).setCollisionGroups(groups(WORLD, 0xffff)).setFriction(.9));
  }
  private sea(level: number) {
    const s = this.def.size * 3, k = 150, g = new THREE.PlaneGeometry(s, s, k, k).rotateX(-Math.PI / 2), p = g.attributes.position, d = new Float32Array(p.count), half = this.def.size / 2;
    // squeeze the grid so vertices are dense near the playable area
    for (let i = 0; i < p.count; i++) { const f = (v: number) => { const t = v / (s / 2); return Math.sign(t) * (Math.abs(t) < .66 ? Math.abs(t) / .66 * half : half + (Math.abs(t) - .66) / .34 * (s * 1.2 - half)); }; const x = f(p.getX(i)), z = f(p.getZ(i)); p.setX(i, x); p.setZ(i, z); d[i] = this.def.waterIn && !this.def.waterIn(x, z) ? -1 : level - (Math.max(Math.abs(x), Math.abs(z)) <= half ? this.ground(x, z) : this.def.height(clamp(x, -half, half), clamp(z, -half, half))); }
    g.setAttribute('depth', new THREE.BufferAttribute(d, 1));
    const m = new THREE.MeshStandardMaterial({ roughness: .08, metalness: 0, transparent: true, normalMap: tex.get('water_n'), envMapIntensity: 1.2 });
    const foam = this.def.calm || this.def.waterIn ? '0.' : '.75'; patch(m, 'water' + foam, sh => {
      sh.uniforms.uTime = uTime;
      sh.vertexShader = 'attribute float depth; varying float vD; varying vec3 vP; uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vD = depth; vP = position; transformed.y += (sin(position.x * .35 + uTime * 1.1) + sin(position.z * .28 + uTime * .85) + .8 * sin((position.x + position.z) * .52 - uTime * 1.5)) * ' + (this.def.calm || this.def.waterIn ? '.012' : '.062') + ' * smoothstep(0., 2.5, depth) + sin(uTime * .55) * ' + (this.def.calm || this.def.waterIn ? '0.' : '.035') + ';');
      sh.fragmentShader = 'varying float vD; varying vec3 vP; uniform float uTime;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', `float dd = max(vD, 0.); diffuseColor.rgb = mix(vec3(.10, .30, .30), vec3(.012, .085, .13), smoothstep(.2, 6., dd)); diffuseColor.a = smoothstep(-.02, .5, dd) * mix(.62, .97, smoothstep(.3, 4., dd));
          float fw = sin(dd * 9. - uTime * 1.6 + sin(vP.x * .7 + vP.z * .9) * 1.3); float foam = smoothstep(.75, .0, dd) * smoothstep(.35, .95, fw) * ${foam}; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.9), foam); diffuseColor.a = max(diffuseColor.a, foam);`)
        .replace('#include <normal_fragment_maps>', `vec3 wa = texture2D(normalMap, vP.xz * .06 + uTime * vec2(.016, .011)).xyz + texture2D(normalMap, vP.xz * .15 - uTime * vec2(.022, .015)).xyz - 1.; wa.xy += (texture2D(normalMap, vP.xz * .47 + uTime * vec2(-.03, .05)).xy * 2. - 1.) * .6 * smoothstep(45., 4., vViewPosition.z); normal = normalize((viewMatrix * vec4(wa.x * .72, 1., -wa.y * .72, 0.)).xyz);`);
    });
    m.normalMapType = THREE.TangentSpaceNormalMap; this.water = new THREE.Mesh(g, m); this.water.position.y = level; this.water.receiveShadow = true; this.group.add(this.water); this.geos.push(g); this.own.push(m);
  }
  private structures() {
    const cells = new Map<string, THREE.BufferGeometry[]>(), solid: THREE.BufferGeometry[] = [], up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion();
    for (const [a, x, z, deg = 0, o = {}] of this.def.place) {
      const s = o.s ?? 1, y = (o.y ?? this.ground(x, z)) + (o.dy ?? 0), b = kitBox.get(a)!; Q.setFromAxisAngle(up, deg * Math.PI / 180);
      if (FLAME[a]) this.flames.push(new THREE.Vector3(x, y + FLAME[a] * s, z));
      if (o.dyn || o.door) { this.dynamic(a, new THREE.Vector3(x, y, z), Q.clone(), o); continue; }
      M.compose(new THREE.Vector3(x, y, z), Q, one.setScalar(s)); const phys: THREE.BufferGeometry[] = [];
      const wl = this.waterAt(x, z), float = /^(oruwa|dhoni|ship)/.test(a) && wl > this.ground(x, z) && Math.abs(y - wl) < 1.2, live = float || stirs(a);
      if (live) { const g = new THREE.Group(); for (const p of kit.get(a)!) { const m = new THREE.Mesh(p.geo, lively(a, p.mat)); m.castShadow = m.receiveShadow = true; g.add(m); } g.position.set(x, y, z); g.quaternion.copy(Q); g.scale.setScalar(s); this.group.add(g); this.culled.push({ m: g, c: b.getCenter(new THREE.Vector3()).applyMatrix4(M), r: b.getSize(new THREE.Vector3()).length() / 2 * s, far: 1 }); if (float) this.afloat.push({ g, y, q: Q.clone(), big: a.startsWith('ship') }); }
      for (const p of kit.get(a)!) {
        const g = p.geo.clone().applyMatrix4(M), key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}|${p.mat}`;
        if (!live) { if (!cells.has(key)) cells.set(key, []); cells.get(key)!.push(g); }
        if (!FOLIAGE.has(p.mat) && p.mat !== 'rope' && p.mat !== 'flame') { const q = new THREE.BufferGeometry(); q.setAttribute('position', g.attributes.position); q.setIndex(g.index); phys.push(q); }
      }
      if (o.noCollide || SOFT.has(a) || !phys.length) continue;
      const w = b.getSize(new THREE.Vector3()).multiplyScalar(s), big = Math.max(w.x, w.z) > 2.2;
      if (big) { const m = mergeGeometries(phys)!; solid.push(m); this.phys.world.createCollider(RAPIER.ColliderDesc.trimesh(m.attributes.position.array as Float32Array, Uint32Array.from(m.index!.array)).setCollisionGroups(groups(WORLD, 0xffff))); }
      else { const c = b.getCenter(new THREE.Vector3()).multiplyScalar(s).applyQuaternion(Q); this.phys.world.createCollider(RAPIER.ColliderDesc.cuboid(w.x / 2, w.y / 2, w.z / 2).setTranslation(x + c.x, y + c.y, z + c.z).setRotation(Q).setCollisionGroups(groups(WORLD, 0xffff))); }
    }
    for (const [key, list] of cells) {
      const mat = key.split('|')[1], g = mergeGeometries(list)!; list.forEach(q => q.dispose()); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats.get(mat)); m.castShadow = mat !== 'flame'; m.receiveShadow = true; this.group.add(m); this.geos.push(g);
      this.culled.push({ m, c: g.boundingSphere!.center, r: g.boundingSphere!.radius, far: 1 });
    }
    // one simplified solid for camera and line-of-sight rays
    const t = this.geos[0], tg = new THREE.BufferGeometry(); tg.setAttribute('position', t.attributes.position); tg.setIndex(t.index);
    const all = mergeGeometries([tg, ...solid].map(g => { const c = new THREE.BufferGeometry(); c.setAttribute('position', new THREE.BufferAttribute(new Float32Array(g.attributes.position.array), 3)); c.setIndex(Array.from(g.index!.array)); return c; }))!;
    this.bvh = new MeshBVH(all); this.geos.push(all);
  }
  private dynamic(a: string, pos: THREE.Vector3, q: THREE.Quaternion, o: PlaceOpts) {
    const g = new THREE.Group(), b = kitBox.get(a)!, w = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), W = this.phys.world;
    for (const p of kit.get(a)!) { const m = new THREE.Mesh(p.geo, mats.get(p.mat)); m.castShadow = m.receiveShadow = true; g.add(m); }
    const body = W.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y + (o.door ? .02 : .05), pos.z).setRotation(q).setLinearDamping(o.door ? .2 : 1.6).setAngularDamping(o.door ? 2.5 : 1.8));
    W.createCollider(RAPIER.ColliderDesc.cuboid(w.x / 2 - .01, w.y / 2 - (o.door ? .04 : .005), w.z / 2 - .01).setTranslation(c.x, c.y, c.z).setMass(o.dyn ?? 14).setFriction(.55).setCollisionGroups(groups(PROP, o.door ? CHAR : 0xffff)), body);
    if (o.door) { // hinged on its local origin
      const post = W.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(pos.x, pos.y + .02, pos.z).setRotation(q)), z = { x: 0, y: 0, z: 0 };
      const j = W.createImpulseJoint(RAPIER.JointData.revolute(z, z, { x: 0, y: 1, z: 0 }), post, body, true) as RAPIER.RevoluteImpulseJoint; j.setLimits(-1.9, 1.9);
    }
    g.position.copy(pos); g.quaternion.copy(q); this.group.add(g); this.dynamics.push({ name: o.name ?? a, obj: g, body, asset: a });
  }
  private tree(a: string, x: number, y: number, z: number, s: number) { const b = kitBox.get(a); if (b) this.trees.push({ x, y, z, r: Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2 * s, h: b.max.y * s }); }
  private plants(pads: { x: number; z: number; r: number }[]) {
    for (const [a, x, z, , o] of this.def.place) if (a.startsWith('tree')) this.tree(a, x, this.ground(x, z), z, o?.s ?? 1);
    const { def } = this, r = rng(def.seed), P = profile(), half = def.size / 2 - 2, by = new Map<string, { a: string; m: THREE.Matrix4[] }>(), up = new THREE.Vector3(0, 1, 0);
    for (const sc of def.scatter) {
      const list = Array.isArray(sc.a) ? sc.a : [sc.a], small = SMALL.has(list[0]), n = Math.round(sc.n * (small ? P.veg : Math.max(.6, P.veg)));
      for (let k = 0, tries = 0; k < n && tries < n * (sc.float || sc.patch ? 40 : 6); tries++) {
        let x: number, z: number; if (sc.in) { const t = r() * 6.283, q = Math.sqrt(r()) * sc.in[2]; x = sc.in[0] + Math.cos(t) * q; z = sc.in[1] + Math.sin(t) * q; } else { x = (r() * 2 - 1) * half; z = (r() * 2 - 1) * half; }
        const pick = list[Math.floor(r() * list.length)], sz = lerp(sc.s?.[0] ?? .8, sc.s?.[1] ?? 1.25, r()), rot = r() * 6.283;
        if (Math.abs(x) > half || Math.abs(z) > half) continue;
        if (sc.float) { const wl = this.waterAt(x, z), g = this.ground(x, z); if (wl < -50 || g > wl - .22 || g < wl - 3.6 || noise(x * .07, z * .07) < .45) continue; k++; const key = `${pick}|${Math.floor(x / CELL)}|${Math.floor(z / CELL)}`; if (!by.has(key)) by.set(key, { a: pick, m: [] }); by.get(key)!.m.push(new THREE.Matrix4().compose(new THREE.Vector3(x, wl + .02, z), new THREE.Quaternion().setFromAxisAngle(up, rot), new THREE.Vector3(sz, sz, sz))); continue; }
        const y = this.ground(x, z), sl = Math.abs(this.ground(x + 1, z) - y) + Math.abs(this.ground(x, z + 1) - y), gap = small ? .3 : 1.6;
        if ((!sc.wet && y < this.waterAt(x, z) + .55) || y < (sc.min ?? -99) || y > (sc.max ?? 999) || sl > (pick.startsWith('rock') ? 3 : 1.3) || this.road(x, z) < (def.roadWidth ?? 2.2) + gap) continue;
        if (sc.patch && noise(x * .09 + 40, z * .09) < .60) continue;
        const wf = def.fall; if (wf && (Math.hypot(x - wf.pool[0], z - wf.pool[1]) < (small ? 5.6 : 13) || segDist(x, z, wf.top, wf.pool) < wf.w * (small ? .7 : 1.7))) continue;
        if (pads.some(p => Math.hypot(x - p.x, z - p.z) < p.r + gap) || sc.not?.some(q => Math.hypot(x - q[0], z - q[1]) < q[2])) continue;
        k++; const key = `${pick}|${Math.floor(x / CELL)}|${Math.floor(z / CELL)}`; if (!by.has(key)) by.set(key, { a: pick, m: [] });
        by.get(key)!.m.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - .05, z), new THREE.Quaternion().setFromAxisAngle(up, rot), new THREE.Vector3(sz, sz, sz)));
        const t = TRUNK[pick]; if (t) this.tree(pick, x, y, z, sz); if (t) this.phys.world.createCollider(RAPIER.ColliderDesc.cylinder(t[1] / 2 * sz, t[0] * sz).setTranslation(x, y + t[1] / 2 * sz, z).setCollisionGroups(groups(WORLD, 0xffff)));
      }
    }
    for (const { a, m } of by.values()) {
      const small = SMALL.has(a) && a !== 'bush', far = small ? P.grass * (a === 'paddy' || a.startsWith('l') ? 1.7 : 1) / P.draw : a === 'bush' ? .6 : 1, lo = kit.get(a + '_lo'), split = 46 * P.lod;
      const add = (parts: typeof lo, near?: number, end?: number) => { for (const p of parts!) { const im = new THREE.InstancedMesh(p.geo, mats.get(p.mat), m.length); m.forEach((q, i) => im.setMatrixAt(i, q)); im.computeBoundingSphere(); im.castShadow = !small; im.receiveShadow = true; this.group.add(im); this.culled.push({ m: im, c: im.boundingSphere!.center, r: im.boundingSphere!.radius, far: end ?? far, near }); } };
      if (lo) { add(kit.get(a), undefined, split / P.draw); add(lo, split); } else add(kit.get(a)); // big trees swap to a light version with distance
    }
  }
  private waterfall({ top, pool, w }: NonNullable<ZoneDef['fall']>) {
    const n = 46, m = 7, P: number[] = [], U: number[] = [], I: number[] = [], dx = pool[0] - top[0], dz = pool[1] - top[1], L = Math.hypot(dx, dz), sx = -dz / L, sz = dx / L; let run = 0, last = 0;
    for (let i = 0; i <= n; i++) { const t = i / n, x = top[0] + dx * t, z = top[1] + dz * t, y = this.ground(x, z); if (i) run += Math.hypot(L / n, y - last); last = y; for (let j = 0; j <= m; j++) { const q = j / m - .5, a = w * (.7 + .5 * t) * q, px = x + sx * a, pz = z + sz * a; P.push(px, Math.max(this.ground(px, pz), y - .3) + .16 + .22 * (1 - 4 * q * q), pz); U.push(q + .5, run); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j; I.push(a, a + m + 1, a + 1, a + 1, a + m + 1, a + m + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    const noise = 'float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }';
    const flow = (key: string, body: string) => { const q = new THREE.MeshStandardMaterial({ transparent: true, roughness: .25, side: THREE.DoubleSide, depthWrite: false }); patch(q, key, s => { s.uniforms.uTime = uTime; s.vertexShader = 'varying vec2 vF;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vF = uv;'); s.fragmentShader = `varying vec2 vF; uniform float uTime; ${noise}\n` + s.fragmentShader.replace('#include <map_fragment>', body); }); return q; };
    const f = new THREE.Mesh(g, flow('fall', `float t = uTime; float a = n(vec2(vF.x * 9., vF.y * .55 - t * 2.6)) * .6 + n(vec2(vF.x * 23., vF.y * 1.3 - t * 3.8)) * .4; float edge = smoothstep(0., .22, vF.x) * smoothstep(1., .78, vF.x); diffuseColor.rgb = mix(vec3(.52, .68, .72), vec3(1.), smoothstep(.35, .7, a)); diffuseColor.a = edge * smoothstep(.12, .5, a) * smoothstep(0., 3., vF.y) * .95;`)); f.renderOrder = 1;
    const disc = new THREE.CircleGeometry(5.4, 40).rotateX(-Math.PI / 2), pl = new THREE.Mesh(disc, flow('pool', `vec2 c = (vF - .5) * 2.; float r = length(c); float a = n(c * 7. + uTime * .35) * .5 + n(c * 17. - uTime * .5) * .5; float foam = smoothstep(.55, .15, r) * smoothstep(.35, .7, a) + .35 * smoothstep(.55, .9, sin(r * 26. - uTime * 3.) * .5 + .5) * smoothstep(1., .4, r); diffuseColor.rgb = mix(vec3(.05, .20, .20), vec3(.9), foam); diffuseColor.a = smoothstep(1., .82, r) * .86;`)); pl.position.set(pool[0], this.ground(pool[0], pool[1]) + .10, pool[1]); pl.receiveShadow = true;
    this.group.add(pl, f); this.geos.push(g, disc); this.own.push(f.material as THREE.Material, pl.material as THREE.Material); const r = rng(9), up = new THREE.Vector3(0, 1, 0);
    for (const p of kit.get('rock_a')!) { const im = new THREE.InstancedMesh(p.geo, mats.get(p.mat), 26); for (let i = 0; i < 26; i++) { const side = i < 14, a = i / 14 * 6.283, t = r(), e = (r() < .5 ? -1 : 1) * w * (.62 + r() * .35), x = side ? pool[0] + Math.cos(a) * 5.3 : top[0] + dx * t + sx * e, z = side ? pool[1] + Math.sin(a) * 5.3 : top[1] + dz * t + sz * e, k = .45 + r() * .7; im.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, this.ground(x, z) - .25, z), new THREE.Quaternion().setFromAxisAngle(up, r() * 6), new THREE.Vector3(k, k, k))); } im.castShadow = im.receiveShadow = true; this.group.add(im); }
  }
  private bounds() { // invisible walls at the edge
    const h = this.def.size / 2 - 1.5; for (const [x, z, a, b] of [[h, 0, .5, h], [-h, 0, .5, h], [0, h, h, .5], [0, -h, h, .5]]) this.phys.world.createCollider(RAPIER.ColliderDesc.cuboid(a, 60, b).setTranslation(x, 0, z).setCollisionGroups(groups(WORLD, CHAR | PROP)));
  }
  private ray = new THREE.Ray(); private d = new THREE.Vector3();
  /** Distance to the first solid surface between two points, or null when clear. */
  hit(from: THREE.Vector3, to: THREE.Vector3) { const l = this.d.subVectors(to, from).length(); this.ray.set(from, this.d.divideScalar(l || 1)); const h = this.bvh.raycastFirst(this.ray, THREE.DoubleSide, 0, l); return h ? h.distance : null; }
  private fa = new THREE.Vector3(); private fb = new THREE.Vector3();
  /** Surface a foot would rest on near height y: ground, step or floor. */
  floor(x: number, y: number, z: number) { const g = this.ground(x, z), h = this.hit(this.fa.set(x, y + .5, z), this.fb.set(x, y - .5, z)); return h === null ? g : Math.max(g, y + .5 - h); }
  update(cam: THREE.Vector3) {
    const far = profile().draw; for (const c of this.culled) { const d = cam.distanceTo(c.c) - c.r; c.m.visible = d < far * c.far && (c.near === undefined || d >= c.near); }
    for (const { g, y, q, big } of this.afloat) { const t = uTime.value * (big ? .55 : 1) + g.position.x; g.position.y = y + Math.sin(t * 1.1) * (big ? .16 : .05); g.quaternion.copy(q).multiply(this.tilt.setFromEuler(this.e.set(Math.sin(t * .8) * (big ? .012 : .022), 0, Math.sin(t + 1) * (big ? .022 : .05)))); }
    for (const d of this.dynamics) { const t = d.body.translation(), q = d.body.rotation(); d.obj.position.set(t.x, t.y, t.z); d.obj.quaternion.set(q.x, q.y, q.z, q.w); }
  }
  dispose() { this.group.removeFromParent(); this.group.traverse(o => { if (o instanceof THREE.InstancedMesh) o.dispose(); }); this.geos.forEach(g => g.dispose()); this.own.forEach(m => m.dispose()); }
}
