import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import { charParts, clips, kit, mats, patch, rig, rigSkeleton, tex } from './assets';
import { profile } from '../core/settings';
import { clamp, damp, lerp } from '../core/math';
import RIGS from '../data/rigs.json';
import GAIT from '../data/gait.json';

/** parts: "m" or "f", then a head and whatever is worn. age deepens skin lines (0 to 1). */
export interface Look { parts: string; skin: number; cloth1: number; cloth2?: number; trim?: number; hair?: number; metal?: number; scale?: number; age?: number }
const SKIN = 2, EYE = 4;
const RM: Record<string, [number, number, number]> = { // roughness, metalness, weave detail (2+ = skin map, 4 = eye)
  skin: [.56, 0, SKIN], eye: [.06, 0, EYE], teeth: [.3, 0, 0], tongue: [.45, 0, 0], scalp: [.8, 0, .2], cloth1: [.9, 0, 1], cloth2: [.9, 0, 1], trim: [.42, .75, .2], metal: [.38, .85, 0], leather: [.7, 0, .15],
};
/** Skin pieces that a garment hides completely are left out, so they cannot poke through. */
const COVERS: Record<string, string[]> = {
  thigh: ['dhoti', 'dhoti_short', 'skirt_f', 'robe_skirt', 'breeches', 'trousers'], torso: ['coat_m', 'tunic_m', 'jacket_f'], calf: ['dhoti', 'skirt_f', 'robe_skirt', 'boots', 'trousers'], low: ['boots'],
};
const OPEN = /^(drum|basket|ola|cinnamon|pot|sack)/; // carried on an open hand rather than gripped
let body: THREE.MeshStandardMaterial, hairMat: THREE.MeshStandardMaterial;
const cache = new Map<string, THREE.BufferGeometry[]>();

function materials() {
  if (body) return [body, hairMat];
  body = new THREE.MeshStandardMaterial({ vertexColors: true, map: tex.get('cloth'), normalMap: tex.get('cloth_n'), side: THREE.DoubleSide });
  patch(body, 'character2', s => {
    s.uniforms.skinMap = { value: tex.get('skin_map') }; s.uniforms.skinNormal = { value: tex.get('skin_map_n') };
    s.vertexShader = 'attribute vec3 aRM; varying vec3 vRM;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRM = aRM;');
    const swap = (chunk: string, from: string, to: string) => { const c = (THREE.ShaderChunk as Record<string, string>)[chunk]; if (!c.includes(from)) console.warn(`three.js changed ${chunk}; skin shading is simplified`); return c.replaceAll(from, to); };
    s.fragmentShader = 'varying vec3 vRM; uniform sampler2D skinMap, skinNormal;\n' + s.fragmentShader
      .replace('#include <map_fragment>', 'diffuseColor.rgb *= vRM.z > 1.5 ? texture2D(skinMap, vMapUv).rgb * 2. : mix(vec3(1.), texture2D(map, vMapUv).rgb * 1.12, vRM.z);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;')
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replaceAll('texture2D( normalMap, vNormalMapUv )', '(vRM.z > 1.5 ? texture2D(skinNormal, vNormalMapUv) : texture2D(normalMap, vNormalMapUv))').replaceAll('mapN.xy *= normalScale;', 'mapN.xy *= vRM.z > 3.5 ? 0. : vRM.z > 1.5 ? .55 + (vRM.z - 2.) * 1.6 : vRM.z;'))
      // light bleeds a little past the shadow edge on skin, redder than it arrived
      .replace('#include <lights_physical_pars_fragment>', swap('lights_physical_pars_fragment', 'reflectedLight.directDiffuse += irradiance *', 'reflectedLight.directDiffuse += (vRM.z > 1.5 && vRM.z < 3.5 ? clamp((vec3(dot(geometryNormal, directLight.direction)) + vec3(.30, .10, .05)) / vec3(1.30, 1.10, 1.05), 0., 1.) * directLight.color : irradiance) *'));
  });
  hairMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: tex.get('hair'), alphaTest: .32, side: THREE.DoubleSide, roughness: .42 });
  patch(hairMat, 'hair', s => { // strands keep their thickness when the texture shrinks with distance
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb *= 1.5; vec2 td = fwidth(vMapUv * 1024.); diffuseColor.a *= 1. + max(0., .5 * log2(max(dot(td, td), 1e-6))) * .42;`);
  });
  return [body, hairMat];
}

interface Parsed { sex: 'm' | 'f'; head: string; names: string[] }
function parse(look: Look): Parsed { const names = look.parts.split(' '), sex = names.shift() as 'm' | 'f', head = names.find(n => n.startsWith('head_')); if (!head) throw new Error(`Character without a head: ${look.parts}`); return { sex, head, names }; }

function geometry(look: Look, gripL: boolean, gripR: boolean) {
  const key = JSON.stringify([look, gripL, gripR]), hit = cache.get(key); if (hit) return hit;
  const { sex, head, names } = parse(look), who = head.slice(5);
  const skin = [...['torso', 'arms', 'thigh', 'calf', 'low'].filter(p => !COVERS[p]?.some(g => names.includes(g))), `hand${gripL ? 'grip' : 'open'}L`, `hand${gripR ? 'grip' : 'open'}R`].map(p => `skin_${p}_${sex}`);
  const find = (n: string) => { const q = [who === 'c' ? `${n}_c` : '', n, `${n}_${sex}`, `${n}_${who}`].find(x => charParts.has(x)); if (!q) throw new Error(`Unknown character part "${n}" for ${head}`); return charParts.get(q)!; };
  const all = [...skin, ...names].flatMap(find), src = [...all.filter(p => p.mat !== 'hair'), ...all.filter(p => p.mat === 'hair')];
  const n = src.reduce((s, p) => s + p.geo.attributes.position.count, 0), ni = src.reduce((s, p) => s + p.geo.index!.count, 0), solid = src.reduce((s, p) => s + (p.mat === 'hair' ? 0 : p.geo.index!.count), 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), rm = new Float32Array(n * 3), uv = new Float32Array(n * 2), sw = new Float32Array(n * 4), si = new Uint16Array(n * 4), idx = new Uint32Array(ni);
  const hair = new THREE.Color(look.hair ?? 0x17110e), tint: Record<string, THREE.Color> = {
    skin: new THREE.Color(look.skin).offsetHSL(0, -.07, 0), eye: new THREE.Color().setRGB(.5, .5, .5), teeth: new THREE.Color(0xd9cdb4), tongue: new THREE.Color(0x8d443c), hair, scalp: hair.clone().multiplyScalar(.75), cloth1: new THREE.Color(look.cloth1),
    cloth2: new THREE.Color(look.cloth2 ?? look.cloth1), trim: new THREE.Color(look.trim ?? 0xc99a45), metal: new THREE.Color(look.metal ?? 0x9a9da2), leather: new THREE.Color(0x4a3121),
  };
  let v = 0, k = 0;
  for (const { geo, mat } of src) {
    const a = geo.attributes, c = tint[mat], r = mat === 'skin' ? [RM.skin[0], 0, SKIN + (look.age ?? 0) * .9] : RM[mat] ?? [.5, 0, 0], m = a.position.count;
    pos.set(a.position.array, v * 3); nor.set(a.normal.array, v * 3); uv.set(a.uv.array, v * 2); sw.set(a.skinWeight.array, v * 4); si.set(a.skinIndex.array, v * 4);
    for (let i = 0; i < m; i++) { col.set([c.r, c.g, c.b], (v + i) * 3); rm.set(r, (v + i) * 3); }
    const ix = geo.index!.array; for (let i = 0; i < ix.length; i++) idx[k++] = ix[i] + v;
    v += m;
  }
  const base = new THREE.BufferGeometry(), add = (name: string, arr: THREE.TypedArray, size: number) => base.setAttribute(name, new THREE.BufferAttribute(arr, size));
  add('position', pos, 3); add('normal', nor, 3); add('color', col, 3); add('aRM', rm, 3); add('uv', uv, 2); add('skinWeight', sw, 4); add('skinIndex', si, 4);
  const thin = (part: Uint32Array, q: number, err: number) => MeshoptSimplifier.simplify(part, pos, 3, Math.floor(part.length * q / 3) * 3, err)[0];
  const lods = ([[1, 1], [.42, .55], [.13, .22]] as const).map(([q, h], i) => { // LODs share vertex data and differ only by index
    const g = i ? new THREE.BufferGeometry() : base; if (i) for (const [name, at] of Object.entries(base.attributes)) g.setAttribute(name, at);
    const a = i ? thin(idx.subarray(0, solid), q, .05) : idx.subarray(0, solid), b = i ? thin(idx.subarray(solid), h, .3) : idx.subarray(solid), out = new Uint32Array(a.length + b.length); out.set(a); out.set(b, a.length);
    g.setIndex(new THREE.BufferAttribute(out, 1)); g.addGroup(0, a.length, 0); if (b.length) g.addGroup(a.length, b.length, 1);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .9, 0), 1.6); return g;
  });
  cache.set(key, lods); return lods;
}
/** Drops merged meshes nobody is using (called between chapters). */
export function trimCharacters() { for (const l of cache.values()) l.forEach(g => g.dispose()); cache.clear(); }

// ---------- skeletons: one set of resting directions, but every sex and face has its own joint positions
type V3 = [number, number, number];
const bind = new Map<string, THREE.Quaternion>(), skeletons = new Map<string, { pos: Map<string, THREE.Vector3>; inv: THREE.Matrix4[] }>(), hipClips = new Map<string, THREE.AnimationClip>();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion();
function skeleton(sex: 'm' | 'f', head: string) {
  if (!bind.size) { rig.updateMatrixWorld(true); for (const b of rigSkeleton.bones) bind.set(b.name, b.getWorldQuaternion(new THREE.Quaternion())); }
  const key = sex + head, hit = skeletons.get(key); if (hit) return hit;
  const world = { ...(RIGS.bones[sex] as unknown as Record<string, V3>), ...((RIGS.heads as unknown as Record<string, Record<string, V3>>)[head]) }, at = (n: string) => { const [x, y, z] = world[n]; return new THREE.Vector3(x, z, -y); }, pos = new Map<string, THREE.Vector3>();
  for (const b of rigSkeleton.bones) { const p = b.parent as THREE.Bone; pos.set(b.name, p?.isBone ? at(b.name).sub(at(p.name)).applyQuaternion(q1.copy(bind.get(p.name)!).invert()) : at(b.name)); }
  const s = { pos, inv: rigSkeleton.bones.map(b => new THREE.Matrix4().compose(at(b.name), bind.get(b.name)!, new THREE.Vector3(1, 1, 1)).invert()) }; skeletons.set(key, s); return s;
}
/** Clips move the hips of the man they were made for; shift that to this skeleton. */
function clipFor(name: string, sex: string, hips: THREE.Vector3) {
  const c = clips.get(name); if (!c) throw new Error(`Unknown clip "${name}"`); const key = name + sex, hit = hipClips.get(key); if (hit) return hit;
  const [mx, my, mz] = RIGS.bones.m.hips, base = new THREE.Vector3(mx, mz, -my), out = c.clone(); out.tracks = out.tracks.filter(t => !/^(jaw|lid|eye)/.test(t.name) && !(t.name.endsWith('.position') && !t.name.startsWith('hips')) && !t.name.endsWith('.scale'));
  for (const t of out.tracks) if (t.name === 'hips.position') { t.values = t.values.slice(); for (let i = 0; i < t.values.length; i += 3) { t.values[i] += hips.x - base.x; t.values[i + 1] += hips.y - base.y; t.values[i + 2] += hips.z - base.z; } }
  hipClips.set(key, out); return out;
}
const FRONT = new THREE.Quaternion().setFromAxisAngle(X, Math.PI / 2 - .25);
const GAITS = { walk: ['walk', 'jog', 'run'], casual: ['stroll', 'walk', 'jog', 'run'], sneak: ['sneak'] } as const; type Gait = keyof typeof GAITS;
const NEAR = 24;

export class Character {
  root = new THREE.Group(); mesh: THREE.SkinnedMesh; mixer: THREE.AnimationMixer; bones = new Map<string, THREE.Bone>(); current = '';
  held: Record<string, THREE.Object3D | undefined> = {}; private actions = new Map<string, THREE.AnimationAction>(); private lods: THREE.BufferGeometry[]; private lod = 0; private skip = 0; private who: Parsed; private rest: Map<string, THREE.Vector3>;
  /** Speaking: the jaw moves. */ talking = false; /** World point the head and eyes turn to. */ lookAt: THREE.Vector3 | null = null; /** Height of the floor under a foot; enables foot planting. */ floor: ((x: number, y: number, z: number) => number) | null = null; /** Turning speed in radians per second, for leaning. */ turn = 0;
  private phase = Math.random(); private moving = 0; private gaitOn: THREE.AnimationAction[] = []; private saved: [THREE.Bone, THREE.Quaternion, THREE.Vector3][] = []; private blink = Math.random() * 4; private voice = 0; private yaw = 0; private pitch = 0; private lean = 0; private feet = [0, 0]; private glance = [0, 0, 0]; private speed = 0;

  constructor(private look: Look) {
    this.who = parse(look); const sk = skeleton(this.who.sex, this.who.head), arm = rig.clone(true); this.rest = sk.pos; // the rig holds only bones once its meshes are split off
    arm.traverse(o => { if ((o as THREE.Bone).isBone) { this.bones.set(o.name, o as THREE.Bone); o.position.copy(sk.pos.get(o.name)!); } });
    this.lods = geometry(look, false, false); this.mesh = new THREE.SkinnedMesh(this.lods[0], materials()); this.mesh.castShadow = this.mesh.receiveShadow = true; arm.add(this.mesh);
    this.mesh.bind(new THREE.Skeleton(rigSkeleton.bones.map(b => this.bones.get(b.name)!), sk.inv.map(m => m.clone())), new THREE.Matrix4());
    this.root.add(arm); this.root.scale.setScalar(look.scale ?? 1); this.mixer = new THREE.AnimationMixer(arm); this.play('idle', { fade: 0 }); this.mixer.update(Math.random() * 2);
  }
  private action(name: string) { let a = this.actions.get(name); if (!a) { a = this.mixer.clipAction(clipFor(name, this.who.sex, this.rest.get('hips')!)); this.actions.set(name, a); } return a; }
  play(name: string, o: { fade?: number; once?: boolean; speed?: number; restart?: boolean } = {}) {
    const a = this.action(name); a.timeScale = o.speed ?? 1; if (this.current === name && !o.restart) return a;
    const fade = o.fade ?? .18, prev = this.gaitOn.length ? null : this.actions.get(this.current); for (const g of this.gaitOn) if (g !== a) g.fadeOut(fade); this.gaitOn = []; this.moving = 0;
    a.reset(); a.setLoop(o.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = !!o.once; a.enabled = true; a.setEffectiveWeight(1); a.play(); if (fade) a.fadeIn(fade); if (prev && prev !== a) prev.fadeOut(fade); this.current = name; return a;
  }
  /** Walks or runs at a real speed: recorded gaits are blended in step with each other so the feet match the ground. */
  move(speed: number, dt: number, gait: Gait = 'walk') {
    const s = speed / (this.look.scale ?? 1), names = GAITS[gait]; this.speed = speed;
    if (this.current !== gait) { const prev = this.actions.get(this.current); if (this.gaitOn.length) this.gaitOn.forEach(a => a.fadeOut(.2)); else prev?.fadeOut(.2); this.moving = 0; this.current = gait; this.gaitOn = names.map(n => { const a = this.action(n); a.reset(); a.setLoop(THREE.LoopRepeat, Infinity); a.enabled = true; a.timeScale = 0; a.setEffectiveWeight(0); a.play(); return a; }); }
    this.moving = Math.min(1, this.moving + dt / .2); const g = names.map(n => GAIT[n]); let i = 0; while (i < g.length - 2 && s > g[i + 1].speed) i++; const j = Math.min(i + 1, g.length - 1), w = j === i ? 0 : clamp((s - g[i].speed) / (g[j].speed - g[i].speed));
    const stride = lerp(g[i].speed * g[i].secs, g[j].speed * g[j].secs, w); this.phase = (this.phase + s / stride * dt) % 1; this.gaitOn.forEach((a, k) => { a.time = this.phase * a.getClip().duration; a.setEffectiveWeight((k === i ? 1 - w : k === j ? w : 0) * this.moving); });
  }
  /** Current clip position in seconds. */
  get time() { return this.actions.get(this.current)?.time ?? 0; }
  hold(item: string | null, hand: 'R' | 'L' = 'R') {
    const slot = 'hand_' + hand; this.held[slot]?.removeFromParent(); this.held[slot] = undefined; const bone = this.bones.get(slot)!;
    if (item) {
      const g = new THREE.Group(), open = OPEN.test(item); for (const p of kit.get(item)!) { const m = new THREE.Mesh(p.geo, mats.get(p.mat)); m.castShadow = true; g.add(m); }
      g.quaternion.copy(bind.get(slot)!).invert().multiply(open ? q1.identity() : FRONT); g.position.copy(v1.set(hand === 'R' ? .016 : -.016, -.086, .012).applyQuaternion(q2.copy(bind.get(slot)!).invert())); if (item === 'drum') g.position.set(0, .02, .16); g.name = item; bone.add(g); this.held[slot] = g;
    }
    const grip = (s: string) => !!this.held[s] && !OPEN.test(this.held[s]!.name); this.lods = geometry(this.look, grip('hand_L'), grip('hand_R')); this.mesh.geometry = this.lods[this.lod];
  }
  /** Turns a bone about a body axis on top of the clip; undone before the next clip update. */
  private add(name: string, axis: THREE.Vector3, angle: number) { const b = this.bones.get(name)!, r = bind.get(name)!; b.quaternion.multiply(q1.copy(r).invert().multiply(q2.setFromAxisAngle(axis, angle)).multiply(r)); }
  private keep(name: string) { const b = this.bones.get(name)!; this.saved.push([b, b.quaternion.clone(), b.position.clone()]); }
  private face(dt: number) {
    const set = (n: string, pitch: number, yaw = 0) => { const b = this.bones.get(n)!, r = bind.get(n)!; b.quaternion.copy(q1.copy(r).invert().multiply(q2.setFromAxisAngle(Y, yaw)).multiply(q3.setFromAxisAngle(X, pitch)).multiply(r)); };
    this.blink -= dt; if (this.blink < -.17) this.blink = Math.random() < .15 ? .12 : 1.6 + Math.random() * 4.2; const shut = this.blink < 0 ? Math.sin(Math.min(1, -this.blink / .17) * Math.PI) : 0;
    this.voice += dt; const t = this.voice, open = this.talking ? Math.max(0, .5 + .5 * Math.sin(t * 17 + 2 * Math.sin(t * 5.3))) * (.35 + .65 * Math.max(0, Math.sin(t * 3.1 + Math.sin(t * 1.7)))) : 0; set('jaw', .015 + open * .20);
    // eyes lead, the head follows, and small glances break up a stare
    let yaw = 0, pitch = 0; if (this.lookAt) { const h = this.bones.get('head')!; h.getWorldPosition(v1); v2.copy(this.lookAt).sub(v1); const a = Math.atan2(v2.x, v2.z) - this.root.rotation.y, d = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(d) < 1.9 && v2.length() < 9) { yaw = clamp(d, -1.15, 1.15); pitch = clamp(-Math.atan2(v2.y, Math.hypot(v2.x, v2.z)), -.5, .5); } }
    const k = damp(4.5, dt); this.yaw += (yaw - this.yaw) * k; this.pitch += (pitch - this.pitch) * k; this.glance[2] -= dt; if (this.glance[2] < 0) this.glance = [(Math.random() - .5) * .22, (Math.random() - .5) * .10, .5 + Math.random() * 2.2];
    if (Math.abs(this.yaw) + Math.abs(this.pitch) > .01) { this.keep('neck'); this.keep('head'); this.add('neck', Y, this.yaw * .32); this.add('head', Y, this.yaw * .45); this.add('head', X, this.pitch * .6); }
    const ey = clamp(yaw - this.yaw * .77 + this.glance[0], -.45, .45), ep = clamp(pitch - this.pitch * .6 + this.glance[1], -.25, .25); for (const s of ['_L', '_R']) { set('eye' + s, ep, ey); set('lid' + s, .05 + ep * .7 + shut * .60); }
  }
  private calm = 0;
  /** Standing people breathe, shift their weight and let their arms hang. */
  private breathe(dt: number) {
    this.calm += ((/^(idle|listen|talk)$/.test(this.current) ? 1 : 0) - this.calm) * damp(4, dt); const k = this.calm; if (k < .02) return; const t = this.voice + this.phase * 20;
    for (const b of ['chest', 'upperarm_L', 'upperarm_R']) this.keep(b); this.add('chest', X, -.018 * k * Math.sin(t * 1.5)); this.add('chest', Z, .024 * k * Math.sin(t * .43)); this.add('chest', Y, .05 * k * Math.sin(t * .27)); const hang = (.11 + .015 * Math.sin(t * 1.5)) * k; this.add('upperarm_L', Z, -hang); this.add('upperarm_R', Z, hang);
  }
  /** Bends the legs so both feet meet uneven ground. */
  private plant(dt: number) {
    const ry = this.root.position.y, sc = this.root.scale.x, S = ['_L', '_R'], hips = this.bones.get('hips')!; this.root.updateWorldMatrix(true, true);
    const ank = S.map(s => this.bones.get('foot' + s)!.getWorldPosition(new THREE.Vector3())); ank.forEach((a, i) => { const g = clamp(this.floor!(a.x, ry, a.z) - ry, -.34, .34); this.feet[i] += (g - this.feet[i]) * damp(16, dt); });
    const drop = Math.min(0, this.feet[0], this.feet[1]); if (Math.max(Math.abs(this.feet[0]), Math.abs(this.feet[1])) < .008) return;
    this.keep('hips'); hips.position.y += drop / sc; this.root.updateWorldMatrix(false, true);
    S.forEach((s, i) => {
      const th = this.bones.get('thigh' + s)!, sh = this.bones.get('shin' + s)!, ft = this.bones.get('foot' + s)!; this.keep('thigh' + s); this.keep('shin' + s); this.keep('foot' + s); const footQ = ft.getWorldQuaternion(new THREE.Quaternion());
      const A = th.getWorldPosition(new THREE.Vector3()), B = sh.getWorldPosition(new THREE.Vector3()), C = ft.getWorldPosition(new THREE.Vector3()), T = ank[i].clone(); T.y += this.feet[i]; const a = A.distanceTo(B), b = B.distanceTo(C), dir = T.clone().sub(A), d = clamp(dir.length(), .2, (a + b) * .999); dir.normalize();
      const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x)), pole = B.clone().sub(A); pole.addScaledVector(dir, -pole.dot(dir)); if (pole.lengthSq() < 1e-6) pole.set(Math.sin(this.root.rotation.y), 0, Math.cos(this.root.rotation.y)); pole.normalize(); const K = A.clone().addScaledVector(dir, x).addScaledVector(pole, h);
      const aim = (bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3) => { bone.getWorldQuaternion(q1); q2.setFromUnitVectors(from.normalize(), to.normalize()).multiply(q1); bone.quaternion.copy(bone.parent!.getWorldQuaternion(q3).invert().multiply(q2)); bone.updateWorldMatrix(false, true); };
      aim(th, B.clone().sub(A), K.clone().sub(A)); aim(sh, ft.getWorldPosition(v1).sub(sh.getWorldPosition(v2)), v3.copy(A).addScaledVector(dir, d).sub(sh.getWorldPosition(v2)).clone()); ft.quaternion.copy(sh.getWorldQuaternion(q3).invert().multiply(footQ));
    });
  }
  update(dt: number, dist: number) {
    const q = profile().lod, l = dist < 9 * q ? 0 : dist < 26 * q ? 1 : 2; if (this.lod !== l) { this.lod = l; this.mesh.geometry = this.lods[l]; }
    this.mesh.castShadow = dist < 45 * q; this.skip += dt; // distant characters animate at a lower rate
    if (this.skip < (dist < 30 ? 0 : dist < 60 ? .05 : .12)) return; const t = this.skip; this.skip = 0;
    for (const [b, r, p] of this.saved) { b.quaternion.copy(r); b.position.copy(p); } this.saved.length = 0; this.mixer.update(t); if (dist > NEAR) return;
    this.lean += (clamp(this.turn * this.speed * -.022, -.16, .16) * (this.gaitOn.length ? 1 : 0) - this.lean) * damp(6, t); if (Math.abs(this.lean) > .004) { this.keep('spine'); this.add('spine', Z, this.lean); }
    this.breathe(t); this.face(t); if (this.floor && dist < 14) this.plant(t);
  }
  dispose() { this.mixer.stopAllAction(); this.root.removeFromParent(); this.mesh.skeleton.dispose(); }
}
