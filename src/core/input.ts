import { settings, type Action } from './settings';

const PAD: Partial<Record<Action, number>> = { jump: 0, sneak: 1, interact: 2, dodge: 3, block: 6, attack: 7, weapon: 5, sprint: 10, journal: 8, inventory: 13, map: 12 };

export class Input {
  private held = new Set<string>();
  private hits = new Set<string>();
  private padHeld = new Set<Action>();
  private padHits = new Set<Action>();
  private mx = 0; private my = 0;
  private stick = [0, 0, 0, 0];
  enabled = false;
  /** When set, the next key or button is handed over instead of played (key remapping). */
  capture: ((code: string) => void) | null = null;
  onPause = () => {};
  private padStart = false;

  constructor(private canvas: HTMLElement) {
    const press = (code: string, e: Event) => {
      if (this.capture) { e.preventDefault(); const c = this.capture; this.capture = null; c(code); return; }
      if (!this.held.has(code)) this.hits.add(code);
      this.held.add(code);
    };
    addEventListener('keydown', e => {
      if (e.repeat) return;
      if (this.enabled && ['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      press(e.code, e);
    });
    addEventListener('keyup', e => this.held.delete(e.code));
    addEventListener('mousedown', e => { if (this.capture || this.enabled) press('Mouse' + e.button, e); });
    addEventListener('mouseup', e => this.held.delete('Mouse' + e.button));
    addEventListener('contextmenu', e => { if (this.enabled) e.preventDefault(); });
    addEventListener('blur', () => this.held.clear());
    addEventListener('mousemove', e => { if (this.enabled && document.pointerLockElement) { this.mx += e.movementX; this.my += e.movementY; } });
    canvas.addEventListener('click', () => { if (this.enabled) this.lock(); });
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && this.enabled) this.onPause(); });
  }
  lock() { this.canvas.requestPointerLock?.()?.catch?.(() => {}); } // refused without a click; the player can click again
  release() { this.held.clear(); this.hits.clear(); if (document.pointerLockElement) document.exitPointerLock(); }

  poll() {
    const p = navigator.getGamepads?.().find(g => g?.connected && g.mapping === 'standard');
    this.stick = p ? p.axes.slice(0, 4).map(v => Math.abs(v) < .15 ? 0 : v) : [0, 0, 0, 0];
    for (const [a, b] of Object.entries(PAD) as [Action, number][]) {
      const on = !!p?.buttons[b]?.pressed;
      if (on && !this.padHeld.has(a)) this.padHits.add(a);
      if (on) this.padHeld.add(a); else this.padHeld.delete(a);
    }
    const start = !!p?.buttons[9]?.pressed;
    if (start && !this.padStart) this.onPause();
    this.padStart = start;
  }
  down(a: Action) { return this.enabled && (this.held.has(settings.keys[a]) || this.padHeld.has(a)); }
  hit(a: Action) { return this.enabled && (this.hits.has(settings.keys[a]) || this.padHits.has(a)); }
  move(): [number, number] {
    if (!this.enabled) return [0, 0];
    const x = +this.down('right') - +this.down('left') + this.stick[0], y = +this.down('forward') - +this.down('back') - this.stick[1];
    const l = Math.hypot(x, y); return l > 1 ? [x / l, y / l] : [x, y];
  }
  look(dt: number): [number, number] {
    const s = settings.sensitivity, inv = settings.invertY ? -1 : 1;
    const r: [number, number] = [this.mx * .0023 * s + this.stick[2] * 2.6 * dt * s, (this.my * .0023 * s + this.stick[3] * 1.8 * dt * s) * inv];
    this.mx = this.my = 0;
    return this.enabled ? r : [0, 0];
  }
  endFrame() { this.hits.clear(); this.padHits.clear(); }
}
