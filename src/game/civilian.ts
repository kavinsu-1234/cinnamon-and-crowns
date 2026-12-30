import * as THREE from 'three';
import { Character } from '../engine/character';
import { CHAR, Physics, RAPIER, groups } from '../engine/physics';
import type { P2, Zone, ZoneDef } from '../world/zone';
import { LOOKS } from '../data/looks';
import type { Text } from '../core/i18n';
import { angleDelta, damp } from '../core/math';
import { profile } from '../core/settings';
import { FOOT, HALF, RADIUS } from './player';

/** routine entries: x, z, clip on arrival, seconds there. */
export interface NpcDef { id: string; look: string; name?: Text; at: P2; deg?: number; clip?: string; item?: string; item2?: string; routine?: readonly (readonly [number, number, string, number])[]; says?: string[]; trade?: boolean; craft?: string }

const QUIET = new Set(['forest', 'highlands', 'colombo_fort', 'c1562', 'c1565', 'c1619', 'c1656']); // wild country, battlefields, sieges and the city being abandoned
/** Villagers going about their day along the roads. */
export function strollers(zone: ZoneDef, chapter: string): NpcDef[] {
  if (QUIET.has(zone.id) || QUIET.has(chapter)) return []; const looks = ['jaffna', 'mannar'].includes(zone.id) ? ['tamil_woman', 'fisherman', 'villager_m', 'child'] : ['villager_f', 'farmer', 'villager_m', 'child', 'market_woman'], edge = zone.size / 2 - 14;
  const roads = (zone.roads ?? []).map(r => r.filter(([x, z]) => Math.abs(x) < edge && Math.abs(z) < edge)).filter(r => r.length > 1); if (!roads.length) return [];
  return Array.from({ length: profile().walkers }, (_, i) => {
    const r = roads[i % roads.length], side = (i % 2 ? .9 : -.9) * (1 + (i >> 2) * .3), stops = r.map(([x, z], j) => { const [a, b] = r[Math.min(j + 1, r.length - 1)], [c, d] = r[Math.max(0, j - 1)], l = Math.hypot(a - c, b - d) || 1; return [x + (b - d) / l * side, z - (a - c) / l * side, 'idle', j === 0 || j === r.length - 1 ? 3 + i * 1.7 : 0] as const; }), there = i % 2 ? [...stops].reverse() : stops, at = there[0];
    return { id: 'walker' + i, look: looks[i % looks.length], at: [at[0], at[1]] as P2, routine: [...there, ...there.slice(1, -1).reverse()] };
  });
}
export class Civilian {
  char: Character; pos = new THREE.Vector3(); yaw: number; body: RAPIER.RigidBody; state: 'routine' | 'talk' | 'flee' | 'follow' = 'routine';
  private gaze = new THREE.Vector3(); private foot = (x: number, y: number, z: number) => this.zone.floor(x, y, z); private leg = 0; private wait = 0; private acc = 0; private flee = new THREE.Vector3(); private fleeT = 0; private gap = 0; said = 0;
  constructor(public def: NpcDef, private phys: Physics, private zone: Zone) {
    this.char = new Character(LOOKS[def.look]); if (def.item) this.char.hold(def.item); if (def.item2) this.char.hold(def.item2, 'L'); this.pos.set(def.at[0], 0, def.at[1]); this.pos.y = this.floor(); this.yaw = (def.deg ?? 0) * Math.PI / 180;
    this.body = phys.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(this.pos.x, this.pos.y + FOOT, this.pos.z)); phys.world.createCollider(RAPIER.ColliderDesc.capsule(HALF, RADIUS).setCollisionGroups(groups(CHAR, CHAR)), this.body);
    this.char.play(def.clip ?? 'idle', { fade: 0 }); this.char.mixer.update(Math.random() * 3);
  }
  /** Walkable surface below (floors, jetties), falling back to the terrain. */
  private floor() { const a = new THREE.Vector3(this.pos.x, (this.pos.y || this.zone.ground(this.pos.x, this.pos.z)) + 1.6, this.pos.z), g = this.zone.ground(this.pos.x, this.pos.z); if (a.y < g) a.y = g + 2.2; const h = this.zone.hit(a, a.clone().setY(g - .5)); return h === null ? g : a.y - h; }
  scare(from: THREE.Vector3) { if (this.state === 'talk' || this.state === 'follow' || this.fleeT > 0) return; this.state = 'flee'; this.fleeT = 7; this.flee.copy(this.pos).sub(from).setY(0).normalize().multiplyScalar(14).add(this.pos); }
  update(dt: number, player: THREE.Vector3, cam: THREE.Vector3) {
    const d = cam.distanceTo(this.pos); this.char.root.visible = d < 100; if (d > 120) return;
    this.acc += dt; if (this.acc < (d < 25 ? 0 : d < 55 ? .1 : .4)) { this.char.update(dt, d); return; } const t = this.acc; this.acc = 0; // far NPCs think less often
    let to: { x: number; z: number } | null = null, speed = 1.18; const { def } = this, r = def.routine;
    if (this.state === 'talk') { this.yaw += angleDelta(this.yaw, Math.atan2(player.x - this.pos.x, player.z - this.pos.z)) * damp(6, t); }
    else if (this.state === 'flee') { this.fleeT -= t; to = this.flee; speed = 3.6; if (this.fleeT <= 0) this.state = 'routine'; }
    else if (this.state === 'follow') { const q = Math.hypot(player.x - this.pos.x, player.z - this.pos.z); this.gap = this.gap ? (q > 2.2 ? 1 : 0) : q > 3.4 ? 1 : 0; if (this.gap) { to = player; speed = q > 7 ? 4.6 : 2.4; } }
    else if (r) { let p = r[this.leg]; if (!p[3] && Math.hypot(p[0] - this.pos.x, p[1] - this.pos.z) < .5) p = r[this.leg = (this.leg + 1) % r.length]; /* passing through, no stop */ if (Math.hypot(p[0] - this.pos.x, p[1] - this.pos.z) > .35) to = { x: p[0], z: p[1] }; else { if (this.wait <= 0) this.wait = p[3]; this.wait -= t; if (this.wait <= 0) this.leg = (this.leg + 1) % r.length; } }
    else if (Math.hypot(def.at[0] - this.pos.x, def.at[1] - this.pos.z) > .4) to = { x: def.at[0], z: def.at[1] };
    if (to) {
      const a = Math.atan2(to.x - this.pos.x, to.z - this.pos.z), s = Math.min(speed * t, Math.hypot(to.x - this.pos.x, to.z - this.pos.z)); this.yaw += angleDelta(this.yaw, a) * damp(8, t);
      const nx = this.pos.x + Math.sin(a) * s, nz = this.pos.z + Math.cos(a) * s, wl = this.zone.waterAt(nx, nz); if (!(this.state === 'flee' && this.zone.ground(nx, nz) < wl)) { this.pos.x = nx; this.pos.z = nz; }
      this.pos.y += (this.floor() - this.pos.y) * damp(14, t); this.char.move(speed, t, 'casual'); this.body.setNextKinematicTranslation({ x: this.pos.x, y: this.pos.y + FOOT, z: this.pos.z });
    } else { const clip = this.state === 'talk' ? (['sit', 'craft'].includes(def.clip ?? '') ? 'sit' : this.char.talking ? 'talk' : 'listen') : this.state === 'follow' ? 'idle' : r ? r[this.leg][2] : def.clip ?? 'idle'; this.char.play(clip, { fade: .3 }); if (!r && this.state === 'routine' && def.deg !== undefined) this.yaw += angleDelta(this.yaw, def.deg * Math.PI / 180) * damp(3, t); }
    this.char.lookAt = this.state === 'talk' || Math.hypot(player.x - this.pos.x, player.z - this.pos.z) < 4.5 ? this.gaze.copy(player).setY(player.y + 1.45) : null; this.char.floor = this.foot;
    this.char.root.position.copy(this.pos); this.char.root.rotation.y = this.yaw; this.char.update(t, d);
  }
  dispose() { this.char.dispose(); this.phys.world.removeRigidBody(this.body); }
}
