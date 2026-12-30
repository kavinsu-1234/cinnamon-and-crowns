import * as THREE from 'three';
import { mats, patch, uTime } from '../engine/assets';

// Small movements for things that stand in one place. Models face +z; p is a point in model space, t runs at its own offset for each animal.
const TAIL = (z: string, top: string) => `{ float k = smoothstep(${z}, ${z} - .12, p.z) * smoothstep(${top}, ${top} - .7, p.y); p.x += sin(t * 1.9 + sin(t * .6) * 2.) * .22 * k; }`;
const GRAZE = `{ float k = smoothstep(.50, .86, p.z) * smoothstep(.50, .80, p.y), a = (smoothstep(.30, .75, .5 + .5 * sin(t * .27)) * 1.05 + sin(t * 2.3) * .025) * k, y = p.y - 1.12, z = p.z - .58; p.y = 1.12 + y * cos(a) - z * sin(a); p.z = .58 + z * cos(a) + y * sin(a); p.x += sin(t * .41) * .10 * k; p.x *= 1. + .014 * sin(t * 1.5) * step(.7, p.y); }`;
const FLAG = 'if (p.x > .05) { float k = min(1., p.x); p.z += (sin(p.x * 6.5 - t * 6.) * .11 + sin(p.x * 3. - t * 3.7 + p.y * 2.) * .08) * k; p.y += sin(p.x * 5. - t * 5.) * .03 * k; }';
const MOVES: Record<string, string> = {
  elephant: `{ float k = smoothstep(1.95, .45, p.y) * smoothstep(1.24, 1.5, p.z); p.x += sin(t * .8) * .26 * k; p.z += sin(t * .63 + 1.) * .20 * k; p.y += .10 * k * (.5 + .5 * sin(t * .63)); }
    { float k = smoothstep(.46, .84, abs(p.x)) * smoothstep(.55, .72, p.z) * smoothstep(1.15, 1.5, p.y); p.z -= k * (.5 + .5 * sin(t * 1.6 + sin(t * .4) * 2.)) * .34; }
    { float k = smoothstep(.70, 1.1, p.z) * smoothstep(1.2, 1.6, p.y); p.y += sin(t * .7) * .05 * k; p.x += sin(t * .35) * .07 * k; } p.x *= 1. + .012 * sin(t * 1.1) * step(1.1, p.y); ${TAIL('-.98', '1.95')}`,
  buffalo: GRAZE + TAIL('-.72', '1.4'), cow: GRAZE + TAIL('-.72', '1.5'),
  egret: '{ float s = pow(max(0., sin(t * .55)), 14.) + .12 * sin(t * 1.3), k = smoothstep(.10, .16, p.z) * smoothstep(.40, .55, p.y), a = s * 1.2 * k, y = p.y - .46, z = p.z - .11; p.y = .46 + y * cos(a) - z * sin(a); p.z = .11 + z * cos(a) + y * sin(a); }',
  banner: FLAG, flagpole: FLAG,
};
// skin and coat: h is the height of wrinkles or hair, c tints the colour
const HIDE: Record<string, string> = {
  elephant: 'h = abs(hn(q * vec3(11., 17., 11.)) - .5) * 1.0 + abs(hn(q * 37.) - .5) * .7; c = vec3(.74 + .42 * hn(q * 3.)) * (.80 + .35 * h) + vec3(.05, .02, .01) * hn(q * 1.7);',
  buffalo: 'h = hn(q * vec3(16., 60., 16.)) * .5 + abs(hn(q * 12.) - .5) * .5; c = vec3(.72 + .55 * hn(q * 4.)) * (.86 + .25 * h);',
  cow: 'h = hn(q * vec3(24., 80., 24.)) * .5; float m = smoothstep(.50, .56, hn(q * 2.6 + 3.) * .8 + hn(q * 7.) * .2); c = mix(vec3(1.12, 1.08, 1.), vec3(.50, .32, .20), m) * (.88 + .24 * h);',
};
const SAIL = 'p += normal * (sin(t * .9 + p.y * .35) * .5 + sin(t * 2.3 + p.y * 1.1 + p.x) * .14) * .16;';
export const stirs = (asset: string) => asset in MOVES;

const made = new Map<string, THREE.Material>();
/** The material of one part, with the movement of its asset. */
export function lively(asset: string, mat: string): THREE.Material {
  const move = (MOVES[asset] ?? '') + (/^cloth/.test(mat) && !MOVES[asset] ? SAIL : ''), base = mats.get(mat)!; if (!move || base instanceof THREE.MeshBasicMaterial) return base; const key = asset + mat, hit = made.get(key); if (hit) return hit;
  const m = base.clone(); patch(m, 'live' + key, s => { s.uniforms.uTime = uTime; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `vec3 p = position; { float t = uTime + fract(dot(modelMatrix[3].xz, vec2(.137, .271))) * 60.; ${move} } vec3 transformed = p;`);
    if (HIDE[mat]) { s.vertexShader = 'varying vec3 vHide;\n' + s.vertexShader.replace('vec3 transformed = p;', 'vec3 transformed = p; vHide = position;'); s.fragmentShader = `varying vec3 vHide; float hh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5); } float hn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 o = vec2(0., 1.); return mix(mix(mix(hh(i), hh(i + o.yxx), f.x), mix(hh(i + o.xyx), hh(i + o.yyx), f.x), f.y), mix(mix(hh(i + o.xxy), hh(i + o.yxy), f.x), mix(hh(i + o.xyy), hh(i + o.yyy), f.x), f.y), f.z); }\n` + s.fragmentShader
      .replace('#include <map_fragment>', `vec3 q = vHide, c = vec3(1.); float h = 0.; ${HIDE[mat]} diffuseColor.rgb *= c;`)
      .replace('#include <normal_fragment_maps>', 'vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), ra = cross(sy, normal), rb = cross(normal, sx); float dt = dot(sx, ra); normal = normalize(abs(dt) * normal - sign(dt) * (dFdx(h) * ra + dFdy(h) * rb) * .013 * smoothstep(14., 4., vViewPosition.z));'); }
  }); made.set(key, m); return m;
}
