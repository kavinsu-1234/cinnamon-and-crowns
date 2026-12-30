import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { profile } from '../core/settings';

const BASE = 'assets/';
export interface Part { geo: THREE.BufferGeometry; mat: string }
export const kit = new Map<string, Part[]>();
export const kitBox = new Map<string, THREE.Box3>();
export const mats = new Map<string, THREE.Material>();
export const tex = new Map<string, THREE.Texture>();
export const charParts = new Map<string, Part[]>();
export let rig: THREE.Object3D, clips = new Map<string, THREE.AnimationClip>(), rigSkeleton: THREE.Skeleton;
export const uTime = { value: 0 };
/** Shadows of drifting clouds on everything the sun lights. xy: drift, w: how dark. One shared vector, so it is not copied per material. */
export const clouds = new THREE.Vector4(); clouds.clone = () => clouds; THREE.ShaderLib.physical.uniforms.uCloud = { value: clouds };
{
  const C = THREE.ShaderChunk as Record<string, string>, sun = 'getDirectionalLightInfo( directionalLight, directLight );'; if (!C.lights_fragment_begin.includes(sun)) console.warn('three.js changed its lights; cloud shadows are off');
  C.lights_pars_begin += `\nuniform vec4 uCloud; float cloudH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float cloudN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(cloudH(i), cloudH(i + vec2(1, 0)), f.x), mix(cloudH(i + vec2(0, 1)), cloudH(i + vec2(1, 1)), f.x), f.y); }`;
  C.lights_fragment_begin = C.lights_fragment_begin.replace(sun, `${sun} if (uCloud.w > 0.) { vec2 cp = (cameraPosition + (vec4(geometryPosition, 0.) * viewMatrix).xyz).xz * .021 + uCloud.xy; directLight.color *= 1. - uCloud.w * smoothstep(.40, .68, cloudN(cp) * .68 + cloudN(cp * 2.3 + 7.) * .32); }`);
}
export const FOLIAGE = new Set(['leaves', 'frond', 'fern', 'blades', 'banana', 'blossom', 'flowers']);

const SURFACE = ['sand', 'soil', 'grass', 'rock', 'stone', 'laterite', 'plaster', 'mud', 'wood', 'bark', 'palmbark', 'thatch', 'tile', 'cloth', 'metal', 'water'];
const COLOUR: Record<string, [number, number, number?]> = { // colour, roughness, metalness
  pad: [0x55823a, .5], petal_blue: [0xb3aef0, .6], petal_pink: [0xf0a6bd, .6],
  coconut: [0x5a4a24, .8], stem: [0x7f9a4a, .7], cinnamon: [0xa9713f, .8], clay: [0xb4623a, .85], straw: [0xbf9f66, .9], rope: [0xa58f6b, .95], gold: [0xd9ab4e, .38, .9],
  metal: [0x55565a, .5, .8], steel: [0xc4c6ca, .3, .95], leather: [0x5a3d28, .7], cloth: [0xece4d2, .95], cloth_sail: [0xdccaa2, .95], cloth_red: [0x9c2f26, .9], cloth_orange: [0xc96a25, .9],
  cloth_banner: [0xc08a2e, .9], pepper: [0x2a2622, .9], turmeric: [0xd99a1e, .9], chili: [0xa8291a, .8], rice: [0xefe9d8, .9], fish: [0x9fb0b8, .35], ola: [0xd2b980, .8],
  elephant: [0x6f6962, .95], buffalo: [0x3f3a38, .9], cow: [0xcab79c, .9], ivory: [0xeee3c8, .5], horn: [0x45403a, .6], hide: [0xd9c6a2, .8],
};

export function patch(m: THREE.Material, key: string, fn: (s: THREE.WebGLProgramParametersWithUniforms) => void) {
  m.onBeforeCompile = fn; m.customProgramCacheKey = () => key;
}
/** Wind moves foliage more the higher it is above its root; leaves also let sunlight through and vary a little in colour. */
export function windy(m: THREE.Material, amount: number, leafy = false) {
  patch(m, `wind${amount}${leafy}`, s => {
    s.uniforms.uTime = uTime;
    s.vertexShader = 'uniform float uTime; varying float vTint;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vTint = .5;
      #ifdef USE_INSTANCING
        vec3 wp = instanceMatrix[3].xyz; vTint = fract(sin(dot(wp.xz, vec2(12.99, 78.23))) * 43758.5);
        float gust = .55 + .45 * sin(uTime * .45 + wp.x * .05 + wp.z * .03);
        float w = ${amount.toFixed(3)} * pow(max(position.y, 0.) * .16, 1.4) * gust;
        transformed.x += w * (sin(uTime * 1.1 + wp.x * .15 + position.y * .4) + .4 * sin(uTime * 2.7 + position.x * 2.));
        transformed.z += w * .6 * cos(uTime * .9 + wp.z * .15 + position.z * 1.5);
        ${leafy ? 'transformed.y += .02 * sin(uTime * 3.1 + position.x * 4. + position.z * 3. + wp.x) * gust;' : ''}
      #endif`);
    if (leafy) s.fragmentShader = 'varying float vTint;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb *= mix(vec3(.80, .88, .78), vec3(1.18, 1.08, .92), vTint);
      if (vViewPosition.z < 2.2 && fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) > smoothstep(.7, 2.2, vViewPosition.z)) discard; // leaves against the lens fade out`)
      .replace('#include <opaque_fragment>', `#if NUM_DIR_LIGHTS > 0
        float through = pow(max(0., dot(normalize(vViewPosition), -directionalLights[0].direction)), 3.); outgoingLight += diffuseColor.rgb * vec3(1.15, 1.2, .55) * directionalLights[0].color * through * .22;
      #endif
      #include <opaque_fragment>`);
  });
}

function makeMaterials() {
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  const rough: Record<string, number> = { stone: .92, laterite: .95, plaster: .9, mud: 1, wood: .8, bark: 1, palmbark: 1, thatch: 1, tile: .85, rock: .95, soil: 1, sand: 1 };
  for (const [n, r] of Object.entries(rough)) mats.set(n, std({ map: tex.get(n), normalMap: tex.get(n + '_n'), roughness: r }));
  mats.set('hull', std({ map: tex.get('wood'), normalMap: tex.get('wood_n'), color: 0xb09a86, roughness: .75, side: THREE.DoubleSide }));
  for (const [n, [c, r, me]] of Object.entries(COLOUR)) mats.set(n, std({ color: c, roughness: r, metalness: me ?? 0, side: n.startsWith('cloth') ? THREE.DoubleSide : THREE.FrontSide }));
  for (const n of FOLIAGE) {
    const m = std({ map: tex.get(n), alphaTest: .42, side: THREE.DoubleSide, roughness: .8 });
    windy(m, n === 'blades' || n === 'flowers' ? 2.2 : .15, true); mats.set(n, m);
  }
  for (const n of ['palmbark', 'bark', 'coconut', 'stem']) windy(mats.get(n)!, .15); // trunks keep up with their leaves
  mats.set('flame', new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.7, .4) }));
  mats.set('ember', std({ color: 0x441108, emissive: 0xff4a10, emissiveIntensity: 1.6 }));
}

const toFloat = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
  const out = new Float32Array(a.count * a.itemSize);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
  return new THREE.BufferAttribute(out, a.itemSize);
};
function collect(root: THREE.Object3D, skin: boolean): Part[] {
  const parts: Part[] = [];
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = new THREE.BufferGeometry(), src = o.geometry as THREE.BufferGeometry;
    for (const n of ['position', 'normal', 'uv', ...(skin ? ['skinWeight'] : [])]) g.setAttribute(n, toFloat(src.attributes[n]));
    if (skin) g.setAttribute('skinIndex', new THREE.BufferAttribute(Uint16Array.from({ length: src.attributes.skinIndex.count * 4 }, (_, i) => src.attributes.skinIndex.getComponent(i >> 2, i & 3)), 4));
    g.setIndex(Array.from(src.index!.array));
    if (!skin) g.applyMatrix4(o.matrixWorld);
    parts.push({ geo: g, mat: (o.material as THREE.Material).name });
  });
  return parts;
}

export async function loadAssets(onProgress: (f: number) => void) {
  let done = 0; const total = SURFACE.length * 2 + FOLIAGE.size + 7;
  const tick = <V>(v: V) => { onProgress(++done / total); return v; };
  const tl = new THREE.TextureLoader();
  const load = async (n: string, colour: boolean) => {
    const t = await tl.loadAsync(`${BASE}textures/${n}.webp`);
    t.wrapS = t.wrapT = FOLIAGE.has(n) ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.flipY = false; // the models use glTF texture coordinates
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = profile().aniso; tex.set(n, t); tick(0);
  };
  const gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [chars, kitGltf, trees] = await Promise.all([
    gl.loadAsync(`${BASE}models/characters.glb`).then(tick), gl.loadAsync(`${BASE}models/kit.glb`).then(tick), gl.loadAsync(`${BASE}models/trees.glb`).then(tick), MeshoptSimplifier.ready.then(tick),
    ...SURFACE.flatMap(n => [load(n, true), load(n + '_n', false)]), ...[...FOLIAGE].map(n => load(n, true)), load('skin_map', true), load('skin_map_n', false), load('hair', true),
  ]);
  makeMaterials();
  for (const node of [...kitGltf.scene.children, ...trees.scene.children]) {
    const parts = collect(node, false), box = new THREE.Box3();
    for (const p of parts) { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox!); if (!mats.has(p.mat)) throw new Error(`Kit material ${p.mat} is undefined`); }
    for (const p of parts) if (p.mat === 'blades' || p.mat === 'flowers') { const n = p.geo.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); } // lit like the ground they grow from
    kit.set(node.name, parts); kitBox.set(node.name, box);
  }
  rig = chars.scene.getObjectByName('Rig')!;
  const skinned: THREE.Object3D[] = [];
  for (const c of [...rig.children]) if (!(c as THREE.Bone).isBone) { skinned.push(c); rig.remove(c); }
  for (const c of skinned) {
    c.traverse(o => { if (o instanceof THREE.SkinnedMesh) rigSkeleton ??= o.skeleton; });
    charParts.set(c.name, collect(c, true));
  }
  if (!rigSkeleton) throw new Error('Character rig has no skeleton');
  clips = new Map(chars.animations.map(c => [c.name, c]));
}
