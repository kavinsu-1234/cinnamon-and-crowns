import RAPIER from '@dimforge/rapier3d-compat';
export { RAPIER };
export const STEP = 1 / 60;
/** Collision groups: world geometry, characters, loose props. */
export const WORLD = 1, CHAR = 2, PROP = 4;
export const groups = (is: number, hits: number) => (is << 16) | hits;

export class Physics {
  world = new RAPIER.World({ x: 0, y: -14, z: 0 });
  private acc = 0;
  constructor() { this.world.timestep = STEP; }
  /** Runs fixed steps; returns the interpolation factor for rendering. */
  advance(dt: number, fixed: () => void) {
    this.acc = Math.min(this.acc + dt, STEP * 5); // drop time rather than spiral on slow frames
    while (this.acc >= STEP) { fixed(); this.world.step(); this.acc -= STEP; }
    return this.acc / STEP;
  }
  free() { this.world.free(); }
}
