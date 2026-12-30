import * as THREE from 'three';
import { clouds } from '../engine/assets';

export interface SkyPreset { sun: [number, number]; top: number; horizon: number; light: number; power: number; ambient: number; fog: number; cloud: number }
/** sun = [elevation, azimuth] in degrees; fog = density. */
export const SKIES: Record<string, SkyPreset> = {
  dawn: { sun: [24, 100], top: 0x3f7fc0, horizon: 0xf0dcbc, light: 0xffe2bd, power: 4.9, ambient: 1.0, fog: .0036, cloud: .45 },
  day: { sun: [52, 140], top: 0x2f74b8, horizon: 0xc9dfe8, light: 0xfff1d8, power: 5.1, ambient: 1.0, fog: .0030, cloud: .45 },
  haze: { sun: [40, 210], top: 0x5b91b8, horizon: 0xe3dcc6, light: 0xffecc8, power: 4.7, ambient: 1.0, fog: .0043, cloud: .35 },
  mist: { sun: [30, 120], top: 0x7d98a8, horizon: 0xc5d0d0, light: 0xf0eee2, power: 3.2, ambient: 1.2, fog: .0098, cloud: .85 },
  dusk: { sun: [9, 265], top: 0x3b4f86, horizon: 0xf0a873, light: 0xffab6b, power: 4.0, ambient: 1.18, fog: .0054, cloud: .55 },
  night: { sun: [38, 160], top: 0x0b1730, horizon: 0x25364f, light: 0x9db8e6, power: 3.3, ambient: 2.2, fog: .0075, cloud: .5 },
};

export class Sky {
  dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  sun = new THREE.DirectionalLight();
  dir = new THREE.Vector3();
  constructor(scene: THREE.Scene, private renderer: THREE.WebGLRenderer) {
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, dir: { value: this.dir }, t: { value: 0 }, cl: { value: 0 }, st: { value: 0 } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 top, hor, sunC, dir; uniform float t, cl, st;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        float fb(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a*n(p); p = p*2.1 + 9.; a *= .5; } return s; }
        void main(){ vec3 v = normalize(d); float y = max(v.y, 0.); vec3 c = mix(hor, top, pow(y, .40));
          float s = max(dot(v, dir), 0.); c += sunC * (pow(s, 900.) * 8. * (1. - st) + pow(s, 24.) * .24 + pow(s, 5.) * .10);
          if (st > 0. && v.y > 0.) { vec3 g = floor(v * 150.); float k = fract(sin(dot(g, vec3(12.9, 78.2, 37.7))) * 43758.5); vec3 f = fract(v * 150.) - .5; c += vec3(.85, .92, 1.) * st * step(.9935, k) * smoothstep(.42, .0, length(f)) * (.6 + .4 * sin(t * 3. + k * 900.)) * smoothstep(0., .25, v.y); vec2 mw = v.xz * 3.; c += vec3(.10, .12, .20) * st * smoothstep(.5, .9, fb(mw + 3.)) * smoothstep(.75, .1, abs(v.x * .8 + v.z * .5)) * .35; c += vec3(.95, .97, 1.) * st * smoothstep(.99955, .9997, s) * 2.2; }
          if (v.y > .015) { vec2 p = v.xz / (v.y + .12) * 1.3 + t * .010; float k = smoothstep(1.02 - cl * .75, 1.3 - cl * .5, fb(p) * 1.3); c = mix(c, mix(hor * .85, vec3(1.25) * max(sunC.g, .2), .6 + .4 * s), k * smoothstep(.015, .16, v.y) * .85); }
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }));
    this.dome.renderOrder = -1; this.dome.frustumCulled = false;
    this.sun.castShadow = true; this.sun.shadow.bias = -.0004; this.sun.shadow.normalBias = .05;
    scene.add(this.dome, this.sun, this.sun.target);
  }
  private envKey = '';
  apply(scene: THREE.Scene, name: string, shadowSize: number, radius: number) {
    const p = SKIES[name], [e, a] = p.sun.map(x => x * Math.PI / 180), u = this.dome.material.uniforms;
    this.dir.set(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
    u.top.value.set(p.top); u.hor.value.set(p.horizon); u.sunC.value.set(p.light); u.cl.value = p.cloud; u.st.value = name === 'night' ? 1 : 0;
    this.sun.color.set(p.light); this.sun.intensity = p.power; clouds.w = ({ day: .62, haze: .5, dawn: .4, dusk: .3, mist: .3, night: .35 } as Record<string, number>)[name] ?? 0;
    scene.fog = new THREE.FogExp2(p.horizon, p.fog); scene.environmentIntensity = p.ambient;
    const s = this.sun.shadow, c = s.camera;
    if (s.mapSize.x !== shadowSize) { s.mapSize.setScalar(shadowSize); s.map?.dispose(); s.map = null; }
    c.left = c.bottom = -radius; c.right = c.top = radius; c.near = 1; c.far = 180; c.updateProjectionMatrix();
    if (this.envKey !== name) { // image-based light from the same sky, with the ground bounced in
      const gen = new THREE.PMREMGenerator(this.renderer), tmp = new THREE.Scene(), dome = this.dome.clone();
      const ground = new THREE.Mesh(new THREE.CircleGeometry(50, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.horizon).multiplyScalar(.32) })); ground.position.y = -1;
      tmp.add(dome, ground); scene.environment?.dispose(); scene.environment = gen.fromScene(tmp, 0, .1, 100).texture; gen.dispose(); ground.geometry.dispose(); this.envKey = name;
    }
  }
  follow(p: THREE.Vector3, radius: number, size: number) { // snap to texels so shadows do not shimmer
    const t = radius * 2 / size * 4, x = Math.round(p.x / t) * t, z = Math.round(p.z / t) * t;
    this.sun.target.position.set(x, p.y, z); this.sun.position.copy(this.dir).multiplyScalar(90).add(this.sun.target.position);
  }
}
