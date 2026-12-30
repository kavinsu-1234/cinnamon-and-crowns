import * as THREE from 'three';
import { Character } from '../engine/character';
import { CHAR, Physics, RAPIER, STEP, groups } from '../engine/physics';
import type { Zone, P2 } from '../world/zone';
import { LOOKS } from '../data/looks';
import { audio } from '../core/audio';
import { angleDelta, damp } from '../core/math';
import { Mover, type Player } from './player';
import type { Text } from '../core/i18n';

export type WeaponId = 'staff' | 'kastane' | 'sidesword' | 'spear' | 'bow' | 'matchlock';
export interface WeaponDef { item: string; reach: [number, number]; range: number; damage: number; attacks: { clip: string; from: number; to: number; len: number; push: number }[]; guard: string; ranged?: boolean }
const slash = [{ clip: 'attack1', from: .24, to: .5, len: .8, push: 1.7 }, { clip: 'attack2', from: .24, to: .52, len: .83, push: 1.5 }];
const stab = [{ clip: 'thrust', from: .26, to: .5, len: .86, push: 1.9 }];
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  staff: { item: 'staff', reach: [-.1, .75], range: 1.7, damage: 15, attacks: slash, guard: 'guard' },
  kastane: { item: 'kastane', reach: [.1, .78], range: 1.65, damage: 26, attacks: slash, guard: 'guard' },
  sidesword: { item: 'sidesword', reach: [.1, 1], range: 1.8, damage: 24, attacks: slash, guard: 'guard' },
  spear: { item: 'spear', reach: [.2, 1.42], range: 2.35, damage: 28, attacks: stab, guard: 'spear_guard' },
  bow: { item: 'bow', reach: [0, 0], range: 26, damage: 34, attacks: [], guard: 'guard', ranged: true },
  matchlock: { item: 'matchlock', reach: [0, 0], range: 24, damage: 42, attacks: [], guard: 'aim', ranged: true },
};
export type State = 'patrol' | 'observe' | 'suspicious' | 'investigate' | 'pursue' | 'attack' | 'search' | 'return' | 'stagger' | 'dead';
export interface FighterDef { look: string; at: P2; patrol?: P2[]; weapon: WeaponId; hp?: number; ally?: boolean; name?: Text; alert?: boolean; deg?: number }
export interface Body { pos: THREE.Vector3; hurt: (dmg: number, from: THREE.Vector3, by: Fighter | null) => 'hit' | 'blocked' | 'parried' | 'missed'; alive: boolean; handle: number }
export interface Ctx { player: Player; you: Body; zone: Zone; phys: Physics; fighters: Fighter[]; puff: (p: THREE.Vector3) => void; tracer: (a: THREE.Vector3, b: THREE.Vector3) => void; dark: boolean; onSeen: () => void; floor: (x: number, y: number, z: number) => number }

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
/** Tests the blade's real position against character capsules with a Rapier shape query. */
export function bladeHits(char: Character, w: WeaponDef, phys: Physics, own: number, fn: (handle: number) => void) {
  const item = char.held.hand_R; if (!item) return;
  item.updateWorldMatrix(true, false); const a = item.localToWorld(v1.set(0, w.reach[0], 0)), b = item.localToWorld(v2.set(0, w.reach[1], 0)), len = a.distanceTo(b);
  q1.setFromUnitVectors(UP, b.clone().sub(a).normalize()); a.lerp(b, .5);
  phys.world.intersectionsWithShape(a, q1, new RAPIER.Capsule(len / 2, .16), c => { if (c.handle !== own) fn(c.handle); return true; }, undefined, groups(CHAR, CHAR));
}

export class Fighter implements Body {
  char: Character; mover: Mover; hp: number; max: number; state: State; yaw: number; alert = 0; alive = true; w: WeaponDef;
  private home: THREE.Vector3; private route: THREE.Vector3[]; private leg = 0; private wait = 0; private think = Math.random() * .3; private seen = new THREE.Vector3(); private lost = 0;
  private go: THREE.Vector3 | null = null; private run = false; private t = 0; private atk: WeaponDef['attacks'][number] | null = null; private struck = false; private cool = 0; private aimT = 0; private stuck = 0; private side = 1; private target: Body | null = null;
  ghost = 0; private gaze = new THREE.Vector3();
  constructor(public def: FighterDef, phys: Physics, zone: Zone) {
    const [x, z] = def.at; this.w = WEAPONS[def.weapon]; this.char = new Character(LOOKS[def.look]); this.char.hold(this.w.item); if (def.weapon === 'kastane' && !def.look.startsWith('maya')) this.char.hold('shield', 'L');
    this.mover = new Mover(phys, x, zone.ground(x, z) + .3, z, false); this.home = this.mover.pos.clone(); this.route = (def.patrol ?? [def.at]).map(p => new THREE.Vector3(p[0], 0, p[1]));
    this.hp = this.max = def.hp ?? 70; this.yaw = (def.deg ?? Math.random() * 360) * Math.PI / 180; this.state = def.alert || def.ally ? 'pursue' : 'patrol'; this.alert = this.state === 'pursue' ? 1 : 0;
  }
  get pos() { return this.mover.pos; } get handle() { return this.mover.col.handle; } get foe() { return !this.def.ally; }
  hurt(dmg: number, from: THREE.Vector3, by: Fighter | null) {
    if (!this.alive) return 'missed' as const;
    const front = Math.abs(angleDelta(this.yaw, Math.atan2(from.x - this.pos.x, from.z - this.pos.z))) < 1.1, unaware = this.foe && this.alert < 1 && !by;
    if (!unaware && front && this.state !== 'stagger' && !this.atk && !this.w.ranged && Math.random() < .28) { this.char.play('parry', { once: true, restart: true, fade: .05 }); this.cool = .5; return 'blocked' as const; }
    this.hp -= unaware ? dmg * 3 : dmg; this.alert = 1; this.seen.copy(from);
    if (this.hp <= 0) { this.alive = false; this.state = 'dead'; this.char.play('death', { once: true, fade: .12, speed: 1.7 }); this.mover.col.setEnabled(false); this.mover.vel.set(0, 0, 0); audio.sfx('thud', .5); }
    else this.stagger(.42, 'hit');
    return 'hit' as const;
  }
  stagger(t: number, clip = 'hit') { this.state = 'stagger'; this.t = t; this.atk = null; this.aimT = 0; this.char.play(clip, { once: true, restart: true, fade: .05, speed: t > 1 ? .45 : 1 }); }
  /** Something was heard at a place. */
  hear(p: THREE.Vector3) { if (this.foe && this.alive && this.alert < 1 && this.state !== 'stagger') { this.seen.copy(p); this.alert = Math.max(this.alert, .55); this.state = 'investigate'; } }
  /** Forget the player (after a stealth reset). */
  calm() { if (!this.alive) return; this.alert = 0; this.state = 'patrol'; this.atk = null; this.go = null; this.mover.teleport(this.home.x, this.home.y, this.home.z); }

  private sees(c: Ctx, dist: number) {
    const p = c.player.pos, range = (c.dark ? 13 : 21) * (c.player.sneaking ? .7 : 1); if (dist > range) return 0;
    const ang = Math.abs(angleDelta(this.yaw, Math.atan2(p.x - this.pos.x, p.z - this.pos.z))); if (ang > 1.0 && !(dist < 1.6 && !c.player.sneaking)) return 0;
    v1.copy(this.pos).y += 1.55; const sx = (p.z - this.pos.z) / (dist || 1) * .22, sz = (this.pos.x - p.x) / (dist || 1) * .22; let open = 0; // three points across the body, so a crack in a fence gives nothing away
    for (const k of [-1, 0, 1]) { v2.set(p.x + sx * k, p.y + (c.player.sneaking ? .85 : 1.4), p.z + sz * k); if (c.zone.hit(v1, v2) === null) open++; } if (open < 2) return 0;
    return (1.15 - dist / range) * (c.player.sneaking ? .9 : 2.4);
  }
  private pick(c: Ctx) { // nearest hostile
    let best: Body | null = null, d = 1e9; const look = (b: Body, bias = 0) => { const q = b.pos.distanceTo(this.pos) + bias; if (b.alive && q < d) { d = q; best = b; } };
    if (this.foe) look(c.you); for (const f of c.fighters) if (f.foe !== this.foe) look(f, 1.5); return best as Body | null;
  }
  private decide(c: Ctx, dt: number) {
    const d = this.pos.distanceTo(c.player.pos); this.go = null; this.run = false;
    if (this.foe && this.alert < 1) {
      const s = c.you.alive ? this.sees(c, d) : 0;
      if (s > 0) { this.alert += s * dt; this.seen.copy(c.player.pos); if (this.alert >= 1) { this.alert = 1; this.state = 'pursue'; c.onSeen(); for (const f of c.fighters) if (f !== this && f.foe && f.pos.distanceTo(this.pos) < 14) f.hear(c.player.pos); } else if (this.alert > .5) this.state = this.state === 'investigate' ? 'investigate' : 'suspicious'; else if (this.alert > .15 && this.state === 'patrol') this.state = 'observe'; }
      else { this.alert = Math.max(0, this.alert - .12 * dt); if (d < c.player.noise && c.you.alive) this.hear(c.player.pos); }
    }
    switch (this.state) {
      case 'patrol': if (this.wait > 0) { this.wait -= dt; break; } { const p = this.route[this.leg]; if (Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < .8) { this.leg = (this.leg + 1) % this.route.length; this.wait = 1.5 + Math.random() * 3; } else this.go = p; } break;
      case 'observe': this.face(this.seen); if (this.alert <= .1) this.state = 'patrol'; break;
      case 'suspicious': this.face(this.seen); if (this.alert > .7) this.state = 'investigate'; else if (this.alert <= .3) this.state = 'patrol'; break;
      case 'investigate': this.go = this.seen; if (Math.hypot(this.seen.x - this.pos.x, this.seen.z - this.pos.z) < 1.3) { this.state = 'search'; this.t = 6; } break;
      case 'search': this.t -= dt; if (this.wait > 0) { this.wait -= dt; this.yaw += Math.sin(this.t * 2) * .12; } else { this.go = v2.set(this.seen.x + Math.sin(this.t * 3.1 + this.home.x) * 4, 0, this.seen.z + Math.cos(this.t * 2.3 + this.home.z) * 4).clone(); this.wait = Math.random() < .3 ? 1.2 : 0; } if (this.t <= 0) { this.state = 'return'; this.alert = Math.min(this.alert, .3); } break;
      case 'return': this.go = this.route[this.leg]; if (Math.hypot(this.go.x - this.pos.x, this.go.z - this.pos.z) < 1) this.state = 'patrol'; break;
      case 'pursue': {
        const t = this.target = this.pick(c); if (!t) { if (this.foe) { this.state = 'return'; this.alert = 0; } break; } const q = t.pos.distanceTo(this.pos);
        if (t === c.you && !this.def.alert) { this.lost = this.sees(c, q) > 0 || q < 5 ? 0 : this.lost + dt; if (this.lost > 5) { this.state = 'search'; this.t = 8; this.alert = .6; this.seen.copy(t.pos); this.lost = 0; break; } }
        if (this.w.ranged) { v1.copy(this.pos).y += 1.5; v2.copy(t.pos).y += 1.2; if (q < this.w.range && c.zone.hit(v1, v2) === null) { this.face(t.pos); if (this.cool <= 0 && this.aimT <= 0) this.aimT = this.def.weapon === 'bow' ? .87 : 1.9; } else { this.go = t.pos; this.run = true; } }
        else if (q > this.w.range * .82) { this.go = t.pos; this.run = q > 4; }
      }
    }
  }
  private face(p: THREE.Vector3) { this.yaw += angleDelta(this.yaw, Math.atan2(p.x - this.pos.x, p.z - this.pos.z)) * .5; }
  fixed(c: Ctx) {
    const far = this.pos.distanceTo(c.player.pos); if (!this.alive || far > 90) return;
    const m = this.mover; this.cool -= STEP; this.think -= STEP;
    if (this.state === 'stagger') { this.t -= STEP; if (this.t <= 0) this.state = 'pursue'; }
    else if (!this.atk && this.aimT <= 0 && this.think <= 0) { const every = far < 30 ? .1 : .35; this.decide(c, every); this.think = every; }
    let sx = 0, sz = 0; const T = this.target;
    if (this.state === 'pursue' && !this.atk && T?.alive && !this.w.ranged) {
      const d = T.pos.distanceTo(this.pos), near = c.fighters.reduce((n, f) => n + (f !== this && f.atk && f.target === T ? 1 : 0), 0);
      if (d < this.w.range * .95) { this.face(T.pos); if (this.cool <= 0 && near < 2) { this.atk = this.w.attacks[Math.floor(Math.random() * this.w.attacks.length)]; this.t = 0; this.struck = false; this.char.play(this.atk.clip, { once: true, restart: true, fade: .1, speed: .82 }); } }
    }
    if (this.atk) { this.t += STEP * .82; const a = this.atk; if (this.t < a.to) { const k = this.t > a.from - .1 ? a.push * .7 : 0; sx = Math.sin(this.yaw) * k; sz = Math.cos(this.yaw) * k; } if (this.t >= a.len) { this.atk = null; this.cool = .7 + Math.random() * 1.3; } }
    else if (this.go && this.state !== 'stagger') {
      let a = Math.atan2(this.go.x - this.pos.x, this.go.z - this.pos.z); const moved = m.pos.distanceTo(m.prev) / STEP;
      if (moved < .4) { this.stuck += STEP; if (this.stuck > 1.6) { this.side = -this.side; this.stuck = .35; } } else this.stuck = Math.max(0, this.stuck - STEP * .5);
      if (this.stuck > .3) a += this.side * 1.25; for (const f of c.fighters) if (f !== this && f.alive) { const dx = this.pos.x - f.pos.x, dz = this.pos.z - f.pos.z, q = Math.hypot(dx, dz); if (q < 1.2 && q > .01) { sx += dx / q * .9; sz += dz / q * .9; } }
      const s = this.run ? 4 : this.state === 'investigate' ? 1.8 : 1.35; sx += Math.sin(a) * s; sz += Math.cos(a) * s; this.yaw += angleDelta(this.yaw, a) * damp(8, STEP);
    }
    const k = damp(10, STEP); m.vel.x += (sx - m.vel.x) * k; m.vel.z += (sz - m.vel.z) * k; m.step();
  }
  update(dt: number, alpha: number, c: Ctx, cam: THREE.Vector3) {
    const m = this.mover, d = cam.distanceTo(this.pos), ch = this.char; ch.root.position.lerpVectors(m.prev, m.pos, alpha); ch.root.rotation.y = this.yaw; ch.root.visible = d < 110;
    ch.floor = c.floor; ch.lookAt = this.alive && this.alert > .3 ? this.gaze.copy(c.player.pos).setY(c.player.pos.y + 1.5) : null; if (!this.alive) { this.ghost += dt; ch.floor = null; ch.update(dt, d); return; }
    if (this.atk && !this.struck && this.t > this.atk.from && this.t < this.atk.to) {
      bladeHits(ch, this.w, c.phys, this.handle, h => { if (this.struck) return; const b = h === c.you.handle && this.foe ? c.you : c.fighters.find(f => f.handle === h && f.foe !== this.foe); if (!b || !b.alive) return; this.struck = true; const r = b.hurt(this.w.damage * .6, this.pos, this); audio.at(r === 'hit' ? 'hit' : r === 'missed' ? 'swing' : 'clang', d, .9); if (r === 'parried') this.stagger(1.4); });
    }
    if (this.aimT > 0) { this.aimT -= dt; const bow = this.def.weapon === 'bow', T = this.target; if (T) this.face(T.pos); ch.play(bow ? 'bow' : 'aim', { once: bow }); if (this.aimT <= 0 && T) this.shoot(c, T, d); }
    else if (!this.atk && this.state !== 'stagger') { const s = Math.hypot(m.vel.x, m.vel.z); if (s > .3) ch.move(s, dt); else if (this.cool > 0 && ch.current === 'parry') { /* finish the parry */ } else ch.play(this.state === 'pursue' && !this.w.ranged ? this.w.guard : 'idle', { fade: .25 }); }
    ch.update(dt, d);
  }
  private shoot(c: Ctx, T: Body, d: number) {
    const bow = this.def.weapon === 'bow'; this.cool = bow ? 2.6 : 7.5; this.char.play(bow ? 'bow' : 'shoot', { once: true, restart: !bow }); if (!bow) audio.at('shot', d, 1.4);
    const a = this.pos.clone().setY(this.pos.y + 1.45), miss = T.pos.distanceTo(a) * (bow ? .028 : .042), b = T.pos.clone().add(new THREE.Vector3((Math.random() - .5) * miss * 2, 1.1 + (Math.random() - .5) * miss, (Math.random() - .5) * miss * 2)); if (!bow) c.puff(a.clone().add(v1.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)))); else c.tracer(a, b);
    const q = Math.hypot(b.x - T.pos.x, b.z - T.pos.z); if (q < .42 && c.zone.hit(a, b) === null) T.hurt(this.w.damage * (T === c.you ? .55 : .8), this.pos, this);
  }
  dispose() { this.char.dispose(); this.mover.free(); }
}
