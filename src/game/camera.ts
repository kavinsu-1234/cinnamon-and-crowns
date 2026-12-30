import * as THREE from 'three';
import type { Zone } from '../world/zone';
import { clamp, damp, lerp } from '../core/math';

export class FollowCamera {
  yaw = 0; pitch = .22; dist = 4.2; private cur = 4.2; private at = new THREE.Vector3(); private want = new THREE.Vector3(); private first = true;
  constructor(public cam: THREE.PerspectiveCamera) {}
  snap() { this.first = true; }
  update(dt: number, target: THREE.Vector3, zone: Zone, look: [number, number], low: boolean, close = 0) {
    this.yaw -= look[0]; this.pitch = clamp(this.pitch + look[1], -.55, 1.25);
    const head = this.want.copy(target); head.y += low ? 1.05 : 1.5; if (this.first) { this.at.copy(head); this.first = false; } else this.at.lerp(head, damp(16, dt));
    const cp = Math.cos(this.pitch), dir = new THREE.Vector3(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw)), from = this.at.clone().addScaledVector(right, close ? .55 : .28), d = close || this.dist;
    const hit = zone.hit(from, from.clone().addScaledVector(dir, d + .25)), max = hit === null ? d : Math.max(.5, hit - .25);
    this.cur = max < this.cur ? lerp(this.cur, max, damp(30, dt)) : lerp(this.cur, max, damp(5, dt)); this.cam.position.copy(from).addScaledVector(dir, this.cur);
    const g = zone.ground(this.cam.position.x, this.cam.position.z) + .25; if (this.cam.position.y < g) this.cam.position.y = g;
    this.cam.lookAt(from);
  }
}
