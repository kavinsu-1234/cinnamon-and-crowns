import * as THREE from 'three';
import { Character, type Look } from '../engine/character';
import { CHAR, PROP, Physics, RAPIER, STEP, WORLD, groups } from '../engine/physics';
import { angleDelta, damp, lerp } from '../core/math';

export const HALF = .52, RADIUS = .3, FOOT = HALF + RADIUS;

/** Kinematic capsule shared by the player and by NPCs that must respect walls. */
export class Mover {
  body: RAPIER.RigidBody; col: RAPIER.Collider; ctl: RAPIER.KinematicCharacterController;
  pos = new THREE.Vector3(); prev = new THREE.Vector3(); vel = new THREE.Vector3(); grounded = true;
  constructor(private phys: Physics, x: number, y: number, z: number, push: boolean) {
    const W = phys.world; this.pos.set(x, y, z); this.prev.copy(this.pos);
    this.body = W.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y + FOOT, z));
    this.col = W.createCollider(RAPIER.ColliderDesc.capsule(HALF, RADIUS).setCollisionGroups(groups(CHAR, WORLD | PROP | CHAR)), this.body);
    const c = this.ctl = W.createCharacterController(.02); c.setUp({ x: 0, y: 1, z: 0 }); c.enableAutostep(.42, .18, false); c.enableSnapToGround(.35);
    c.setMaxSlopeClimbAngle(50 * Math.PI / 180); c.setMinSlopeSlideAngle(56 * Math.PI / 180); c.setApplyImpulsesToDynamicBodies(push); c.setCharacterMass(62);
  }
  step() {
    this.prev.copy(this.pos); const v = this.vel; if (!this.grounded) v.y -= 16 * STEP; else if (v.y <= 0) v.y = -1.5;
    this.ctl.computeColliderMovement(this.col, { x: v.x * STEP, y: v.y * STEP, z: v.z * STEP }, undefined, groups(CHAR, WORLD | PROP | CHAR));
    const m = this.ctl.computedMovement(); this.pos.x += m.x; this.pos.y += m.y; this.pos.z += m.z; this.grounded = this.ctl.computedGrounded(); if (this.grounded && v.y < 0) v.y = 0;
    const wx = v.x * STEP, wz = v.z * STEP, want = Math.hypot(wx, wz); if (this.grounded && want > .008 && (m.x * wx + m.z * wz) / want < want * .5) this.stepUp(wx / want, wz / want);
    this.body.setNextKinematicTranslation({ x: this.pos.x, y: this.pos.y + FOOT, z: this.pos.z });
  }
  /** Climbs a low ledge ahead: up, forward, then down onto it. Rapier's own autostep refuses some mesh stairs. */
  private stepUp(dx: number, dz: number) {
    const W = this.phys.world, H = .44, F = .2, p = this.pos, rot = { x: 0, y: 0, z: 0, w: 1 }, shape = new RAPIER.Capsule(HALF, RADIUS - .03);
    const cast = (x: number, y: number, z: number, vx: number, vy: number, vz: number) => W.castShape({ x, y: y + FOOT + .02, z }, rot, { x: vx, y: vy, z: vz }, shape, 0, 1, true, undefined, groups(CHAR, WORLD), this.col);
    if (cast(p.x, p.y, p.z, 0, H, 0) || cast(p.x, p.y + H, p.z, dx * F, 0, dz * F)) return;
    const down = cast(p.x + dx * F, p.y + H, p.z + dz * F, 0, -H, 0); if (!down || Math.abs(down.normal1.y) < .7) return;
    const rise = H * (1 - down.time_of_impact); if (rise > .03) p.set(p.x + dx * F, p.y + rise + .01, p.z + dz * F);
  }
  teleport(x: number, y: number, z: number) { this.pos.set(x, y, z); this.prev.copy(this.pos); this.vel.set(0, 0, 0); this.body.setTranslation({ x, y: y + FOOT, z }, true); }
  free() { this.phys.world.removeCharacterController(this.ctl); this.phys.world.removeRigidBody(this.body); }
}

export interface Intent { x: number; z: number; sprint: boolean; sneak: boolean; jump: boolean }

export class Player {
  char: Character; mover: Mover; yaw = 0;
  health = 100; stamina = 100; sneaking = false; busy: string | null = null; busyT = 0;
  private lastYaw = 0; private lunge = new THREE.Vector3(); private exhausted = false; private air = 0; private fallFrom = 0;
  onLand: (drop: number) => void = () => {};
  /** Metres from which the last fixed step could be heard. */
  noise = 0;
  constructor(phys: Physics, look: Look, x: number, y: number, z: number) { this.char = new Character(look); this.mover = new Mover(phys, x, y, z, true); }
  get pos() { return this.mover.pos; }
  /** Locks movement for an action clip; push moves the body forward over it. */
  act(clip: string, seconds: number, push = 0, yaw = this.yaw, speed = 1) { this.yaw = yaw; this.busy = clip; this.busyT = seconds; this.lunge.set(Math.sin(yaw) * push, 0, Math.cos(yaw) * push); this.char.play(clip, { once: true, fade: .08, speed, restart: true }); }
  spend(n: number) { if (this.exhausted || this.stamina < n * .5) return false; this.stamina = Math.max(0, this.stamina - n); return true; }
  fixed(i: Intent, guard: boolean, water: number) {
    const m = this.mover, v = m.vel, deep = m.pos.y < water - .55, moving = Math.hypot(i.x, i.z) > .1;
    if (this.stamina <= 0) this.exhausted = true; if (this.stamina > 25) this.exhausted = false;
    this.sneaking = i.sneak && m.grounded; const run = i.sprint && moving && !this.sneaking && !this.exhausted && !guard && !deep;
    this.stamina = Math.min(100, Math.max(0, this.stamina + (run ? -9 : guard ? 5 : this.busy ? 0 : 17) * STEP));
    let sp = guard ? 1.5 : this.sneaking ? 1.1 : run ? 4.75 : 1.95; if (deep) sp = 1.3;
    let tx = i.x * sp, tz = i.z * sp; if (this.busy) { tx = this.lunge.x; tz = this.lunge.z; }
    const k = damp(m.grounded ? (moving || this.busy ? 11 : 14) : 2.2, STEP); v.x = lerp(v.x, tx, k); v.z = lerp(v.z, tz, k);
    if (i.jump && m.grounded && !this.busy && !deep && this.spend(8)) { v.y = 5.6; m.grounded = false; this.char.play('jump', { once: true, fade: .06, restart: true }); }
    const was = m.grounded; if (was) this.fallFrom = m.pos.y; else this.fallFrom = Math.max(this.fallFrom, m.pos.y);
    m.step(); this.air = m.grounded ? 0 : this.air + STEP; if (!was && m.grounded) this.onLand(this.fallFrom - m.pos.y);
    if (moving && !this.busy && !guard) this.yaw += angleDelta(this.yaw, Math.atan2(i.x, i.z)) * damp(12, STEP);
    const s = Math.hypot(v.x, v.z); this.noise = this.busy ? 9 : s < .4 ? 0 : this.sneaking ? 1.3 : run ? 13 : 5.5;
  }
  update(dt: number, alpha: number, guard: boolean) {
    const m = this.mover, s = Math.hypot(m.vel.x, m.vel.z), c = this.char;
    c.root.position.lerpVectors(m.prev, m.pos, alpha); c.root.rotation.y = this.yaw;
    if (this.busy) { this.busyT -= dt; if (this.busyT <= 0) this.busy = null; }
    if (!this.busy) {
      if (this.air > .12) { if (c.current !== 'jump' || this.air > .55) c.play('fall', { fade: .25 }); }
      else if (guard) c.play('block'); else if (this.sneaking) s > .25 ? c.move(s, dt, 'sneak') : c.play('sneak_idle');
      else if (s > .25) c.move(s, dt); else c.play(c.talking ? 'talk' : 'idle', { fade: .3 });
    }
    c.turn = angleDelta(this.lastYaw, this.yaw) / Math.max(dt, .001); this.lastYaw = this.yaw; c.update(dt, 0);
  }
}
