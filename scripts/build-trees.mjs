// Grows the game's broadleaf trees with ez-tree (MIT) and saves them as models. Each has a light "_lo" version for distance.
import { statSync } from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
// ez-tree loads its own textures through the page; the game supplies its own, so a stand-in document is enough
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, style: {} }) }; globalThis.window = globalThis;
const { Tree } = await import('@dgreenheck/ez-tree');

const SPECIES = {
  tree_a: { height: 10, leaf: 'leaves', seed: 21, card: 2.3, trunk: .27, o: { levels: 2, children: [8, 6], angle: [58, 50], start: [.36, .22], length: [16, 13, 7], radius: [1.25, .62, .55], gnarl: [.10, .18, .22], force: .010, count: 5 }, lo: { levels: 1, children: [9, 0], count: 7, card: 1.75 } },
  tree_b: { height: 14, leaf: 'leaves', seed: 7, card: 2.9, trunk: .85, o: { levels: 2, children: [11, 7], angle: [68, 55], start: [.24, .20], length: [11, 19, 8], radius: [3.1, .62, .5], gnarl: [.16, .20, .24], force: .012, count: 6 }, lo: { levels: 1, children: [12, 0], count: 9, card: 1.7 } },
  tree_c: { height: 6.4, leaf: 'leaves', seed: 33, card: 1.6, trunk: .15, o: { levels: 2, children: [6, 5], angle: [50, 46], start: [.40, .25], length: [15, 9, 5], radius: [.95, .6, .55], gnarl: [.12, .2, .2], force: .014, count: 4 }, lo: { levels: 1, children: [7, 0], count: 5, card: 1.8 } },
  ehela: { height: 7.6, leaf: 'blossom', seed: 14, card: 2.0, trunk: .19, o: { levels: 2, children: [8, 5], angle: [55, 60], start: [.34, .25], length: [14, 11, 6], radius: [1.05, .58, .5], gnarl: [.14, .22, .26], force: -.004, count: 5 }, lo: { levels: 1, children: [9, 0], count: 7, card: 1.7 } },
};
await MeshoptEncoder.ready;
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(), mats = new Map(), mat = n => mats.get(n) ?? (mats.set(n, doc.createMaterial(n)), mats.get(n));
function grow(sp, far) {
  const t = new Tree(), o = t.options, c = { ...sp.o, ...(far ? sp.lo : {}) }; o.seed = sp.seed; o.type = 'deciduous'; const b = o.branch; b.levels = c.levels;
  [0, 1].forEach(i => { b.children[i] = c.children[i]; b.angle[i + 1] = c.angle[i]; b.start[i + 1] = c.start[i]; }); [0, 1, 2].forEach(i => { b.length[i] = c.length[i]; b.radius[i] = c.radius[i]; b.gnarliness[i] = c.gnarl[i]; b.sections[i] = far ? [5, 3, 2][i] : [9, 6, 4][i]; b.segments[i] = far ? [5, 3, 3][i] : [9, 5, 4][i]; b.taper[i] = .72; });
  b.force.strength = c.force; o.leaves.count = c.count; o.leaves.size = 1; o.leaves.sizeVariance = .35; o.leaves.start = far ? .25 : .1; o.leaves.angle = 45; t.generate(); return t;
}
const report = {};
for (const [name, sp] of Object.entries(SPECIES)) for (const far of [false, true]) {
  const t = grow(sp, far), bg = t.branchesMesh.geometry, lg = t.leavesMesh.geometry; let top = 0; for (let i = 0; i < lg.attributes.position.count; i++) top = Math.max(top, lg.attributes.position.getY(i));
  const k = sp.height / top, card = sp.card * (far ? sp.lo.card : 1), mesh = doc.createMesh(name + (far ? '_lo' : ''));
  const acc = (a, type) => doc.createAccessor().setArray(a).setType(type).setBuffer(buf), prim = (P, N, U, I, m) => mesh.addPrimitive(doc.createPrimitive().setAttribute('POSITION', acc(P, 'VEC3')).setAttribute('NORMAL', acc(N, 'VEC3')).setAttribute('TEXCOORD_0', acc(U, 'VEC2')).setIndices(acc(I, 'SCALAR')).setMaterial(mat(m)));
  { // branches: thicken to the wanted trunk and lay the bark texture in metres
    const p = Float32Array.from(bg.attributes.position.array, v => v * k), u = Float32Array.from(bg.attributes.uv.array); let r = 0; for (let i = 0; i < p.length; i += 3) if (p[i + 1] < .3) r = Math.max(r, Math.hypot(p[i], p[i + 2]));
    const w = sp.trunk / r; for (let i = 0; i < p.length; i += 3) { const f = 1 + (w - 1) * Math.max(0, 1 - p[i + 1] / (sp.height * .42)), flare = 1 + .7 * Math.max(0, 1 - p[i + 1] / .7) ** 2; p[i] *= f * flare; p[i + 2] *= f * flare; if (p[i + 1] < .05) p[i + 1] = -.3; }
    for (let i = 0; i < u.length; i += 2) { u[i] *= 2; u[i + 1] *= 2; } prim(p, Float32Array.from(bg.attributes.normal.array), u, Uint32Array.from(bg.index.array), 'bark');
  }
  { // leaves: ez-tree gives one unit quads; grow each about its centre and light the crown as one soft volume
    const p = lg.attributes.position, n = p.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = Float32Array.from(lg.attributes.uv.array), c = [0, 0, 0]; for (let i = 0; i < n; i++) { c[0] += p.getX(i) * k / n; c[1] += p.getY(i) * k / n; c[2] += p.getZ(i) * k / n; } c[1] -= sp.height * .16;
    for (let q = 0; q < n; q += 4) { const m = [0, 1, 2].map(a => (p.getComponent(q, a) + p.getComponent(q + 1, a) + p.getComponent(q + 2, a) + p.getComponent(q + 3, a)) / 4); const e = Math.hypot(...[0, 1, 2].map(a => p.getComponent(q, a) - p.getComponent(q + 1, a))) || 1; for (let j = 0; j < 4; j++) { const v = [0, 1, 2].map(a => m[a] * k + (p.getComponent(q + j, a) - m[a]) / e * card * (.8 + .4 * ((q * 7919 % 97) / 97))), d = v.map((x, a) => x - c[a]), l = Math.hypot(...d) || 1; P.set(v, (q + j) * 3); N.set([d[0] / l, d[1] / l * .85 + .25, d[2] / l], (q + j) * 3); } }
    prim(P, N, U, Uint32Array.from(lg.index.array), sp.leaf);
  }
  scene.addChild(doc.createNode(name + (far ? '_lo' : '')).setMesh(mesh)); report[name + (far ? '_lo' : '')] = (bg.index.count + lg.index.count) / 3;
}
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }), out = 'public/assets/models/trees.glb';
await doc.transform(weld(), reorder({ encoder: MeshoptEncoder }), quantize({ pattern: /^NORMAL$/ })); doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE }); await io.write(out, doc);
console.log('triangles', report, statSync(out).size >> 10, 'KB');
