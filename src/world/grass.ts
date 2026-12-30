import * as THREE from 'three';
import { patch, tex, uTime } from '../engine/assets';
import { profile } from '../core/settings';
import { rng } from '../core/math';
import type { Zone } from './zone';

/** Living grass around the camera, wherever the ground is grassy: one draw call that follows the player, bends in the wind and parts at their feet. */
export class Grass {
  private mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshStandardMaterial>; private land: THREE.DataTexture; private mid = { value: new THREE.Vector3() }; private who = { value: new THREE.Vector3() }; private ahead = new THREE.Vector3();
  constructor(scene: THREE.Scene, zone: Zone, private radius = profile().turf[1]) {
    const n = profile().turf[0], r = rng(3), blades = 5, pos: number[] = [], idx: number[] = [], w = zone.land.n + 1;
    for (let b = 0; b < blades; b++) { // x: across the blade, y: up it, z: which blade
      const o = b * 5; for (const [x, y] of [[-1, 0], [1, 0], [-.7, .5], [.7, .5], [0, 1]]) pos.push(x, y, b); idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
    }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(idx); g.setAttribute('r', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, r), 4)); g.instanceCount = n;
    this.land = new THREE.DataTexture(Uint16Array.from(zone.land.data, THREE.DataUtils.toHalfFloat), w, w, THREE.RGBAFormat, THREE.HalfFloatType); this.land.minFilter = this.land.magFilter = THREE.LinearFilter; this.land.needsUpdate = true;
    const m = new THREE.MeshStandardMaterial({ roughness: .85, side: THREE.DoubleSide }); patch(m, 'turf', s => {
      Object.assign(s.uniforms, { uTime, uLand: { value: this.land }, uTurf: { value: tex.get('grass') }, uMid: this.mid, uWho: this.who, uSize: { value: new THREE.Vector2(zone.def.size, zone.land.n) } });
      s.vertexShader = `attribute vec4 r; uniform float uTime; uniform sampler2D uLand, uTurf; uniform vec3 uMid, uWho; uniform vec2 uSize; varying vec3 vCol;\n` + s.vertexShader
        .replace('#include <begin_vertex>', `float T = uMid.z * 2.; vec2 at = r.xy * T; at += T * floor((uMid.xy - at) / T + .5);
          float a = r.w * 6.283 + position.z * 1.257, tall = .5 + .5 * sin(at.x * .19 + sin(at.y * .13) * 2.); vec2 out2 = vec2(cos(a), sin(a)); at += out2 * (.05 + .13 * fract(r.z * 7. + position.z * .37));
          vec4 L = texture2D(uLand, (at / uSize.x + .5) * uSize.y / (uSize.y + 1.) + .5 / (uSize.y + 1.)); float dist = length(at - uMid.xy) / uMid.z;
          float h = (.10 + .17 * fract(r.w * 13. + position.z * .41) + .12 * tall) * step(r.z, L.g * (.55 + .6 * tall)) * smoothstep(.05, .75, L.g) * smoothstep(1., .7, dist), y = position.y;
          float gust = .5 + .5 * sin(dot(at, vec2(.31, .19)) - uTime * 1.7 + sin(at.y * .21) * 1.5), flick = sin(uTime * (4. + r.w * 3.) + r.z * 40.);
          vec2 lean = out2 * (.18 + .3 * r.z) + vec2(.85, .4) * (.10 + .55 * gust + .08 * flick), d = at - uWho.xy; float foot = exp(-dot(d, d) * 4.5) * uWho.z; lean += normalize(d + .001) * foot * 2.2;
          vec3 transformed = vec3(at.x, L.r - .02, at.y); transformed.xz += vec2(-out2.y, out2.x) * position.x * .0085 * (1. + dist) * step(.001, h) + lean * y * y * h; transformed.y += y * h * (1. - .55 * foot) * (1. - .16 * gust * y);
          vec3 under = textureLod(uTurf, at * .42, 3.).rgb * (.68 + .52 * dot(textureLod(uTurf, at * .071, 3.).rgb, vec3(1.2))); vCol = under * mix(vec3(.72), mix(vec3(1.55, 1.6, 1.05), vec3(2.1, 1.85, 1.1), r.z * r.z), y) * (.9 + .3 * gust * y);`);
      s.fragmentShader = 'varying vec3 vCol;\n' + s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb = vCol;').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;') // lit like the ground it grows from
        .replace('#include <opaque_fragment>', `#if NUM_DIR_LIGHTS > 0
          outgoingLight += diffuseColor.rgb * vec3(1.1, 1.15, .5) * directionalLights[0].color * pow(max(0., dot(normalize(vViewPosition), -directionalLights[0].direction)), 3.) * .2;
        #endif
        #include <opaque_fragment>`);
    }); this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; scene.add(this.mesh);
  }
  /** The field sits ahead of the camera, where it is seen. push: 0 when nobody stands in it. */
  update(cam: THREE.Camera, feet: THREE.Vector3, push: number) { cam.getWorldDirection(this.ahead).setY(0).normalize(); const f = this.radius * .62; this.mid.value.set(cam.position.x + this.ahead.x * f, cam.position.z + this.ahead.z * f, this.radius); this.who.value.set(feet.x, feet.z, push); }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.land.dispose(); }
}
