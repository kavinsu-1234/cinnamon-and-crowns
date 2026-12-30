import type { Step } from '../data/chapters';
import type { Game } from '../game';
import type { P2 } from '../world/zone';

/** Runs a list of steps. The main mission and one side mission each have their own runner. */
export class Runner {
  i = -1; got = new Set<number>(); time = 0; private busy = false; private start: P2 = [0, 0];
  constructor(private g: Game, public steps: Step[], public main: boolean, private done: () => void) {}
  get step(): Step | undefined { return this.steps[this.i]; }
  begin(i = 0) { this.i = i; this.enter(); }
  /** False once the player has left: a conversation cut short must not move a mission on. */
  private get live() { return this.g.main === this || this.g.side === this; }
  private next() { if (!this.live) return; this.busy = false; this.i++; if (this.i >= this.steps.length) { this.done(); return; } this.enter(); if (this.main) this.g.checkpoint(); }
  private enter() {
    const s = this.step!, g = this.g; this.got.clear(); this.time = 0; this.start = [g.player.pos.x, g.player.pos.z];
    if ('group' in s && s.group) g.spawnGroup(s.group);
    if (s.t === 'escort') g.npc(s.npc).state = 'follow';
    if (s.t === 'cut') { this.busy = true; void g.converse(s.lines).then(() => this.next()); }
    g.ui.objective();
  }
  /** Where the objective marker points. */
  target(): P2 | null {
    const s = this.step, g = this.g; if (!s) return null;
    switch (s.t) {
      case 'talk': case 'craft': { const p = g.npc(s.npc).pos; return [p.x, p.z]; }
      case 'go': case 'sneak': case 'use': return s.at;
      case 'collect': return s.at.find((_, i) => !this.got.has(i)) ?? null;
      case 'push': { const b = g.zone.dynamics.find(d => d.name === s.name)!.obj.position, p = g.player.pos; return Math.hypot(b.x - p.x, b.z - p.z) < 3 ? s.to : [b.x, b.z]; }
      case 'fight': case 'survive': { const f = g.fighters.filter(f => f.foe && f.alive).sort((a, b) => a.pos.distanceTo(g.player.pos) - b.pos.distanceTo(g.player.pos))[0]; return f ? [f.pos.x, f.pos.z] : null; }
      case 'escort': return s.to;
      case 'sail': return g.boat ? s.via[this.got.size] ?? null : s.from;
      case 'trade': { const n = g.civilians.find(c => c.def.trade); return n ? [n.pos.x, n.pos.z] : null; }
      default: return null;
    }
  }
  progress() { const s = this.step; if (!s) return ''; if (s.t === 'collect') return `${this.got.size}/${s.at.length}`; if (s.t === 'sail') return `${this.got.size}/${s.via.length}`; if (s.t === 'survive') return `${Math.max(0, Math.ceil(s.secs - this.time))} s`; if (s.t === 'fight') return `${this.g.foesLeft(s.group)}`; if (s.t === 'trade') return `${this.g.count(s.good)}/${s.n}`; return ''; }
  /** Interactions this step offers right now. */
  interact(add: (at: P2, r: number, label: { en: string; si: string }, run: () => void) => void) {
    const s = this.step, g = this.g; if (!s || this.busy) return;
    if (s.t === 'collect') s.at.forEach((p, i) => { if (!this.got.has(i)) add(p, 1.9, s.label, () => { this.got.add(i); g.refreshProps(); g.ui.objective(); if (this.got.size === s.at.length) this.next(); }); });
    if (s.t === 'use') add(s.at, s.at.length ? 2.2 : 2, s.label, () => { this.busy = true; void g.work(s.clip ?? 'work', s.secs ?? 2.5, s.sound).then(() => this.next()); });
    if (s.t === 'sail' && !g.boat) add(s.from, 5, { en: 'Board the boat', si: 'බෝට්ටුවට නගින්න' }, () => { g.board(s.from); g.ui.objective(); });
    if (s.t === 'craft') { const n = g.npc(s.npc); add([n.pos.x, n.pos.z], 2.6, { en: 'Begin', si: 'පටන් ගන්න' }, () => { this.busy = true; void g.craft(s.kind).then(ok => { if (ok) this.next(); else this.busy = false; }); }); }
  }
  /** Called when the player talks to an NPC. Returns true if this step used the conversation. */
  talk(id: string) {
    const s = this.step; if (!s || s.t !== 'talk' || s.npc !== id || this.busy) return false; this.busy = true;
    void this.g.converse(s.lines, id).then(async () => { if (s.choice && this.live) await this.g.choose(s.choice); this.next(); }); return true;
  }
  /** Seen while sneaking: go back to where the step began. */
  spotted() { const s = this.step; if (s?.t !== 'sneak' || this.busy) return; this.busy = true; void this.g.resetTo(this.start, s.group).then(() => { this.busy = false; }); }
  update(dt: number) {
    const s = this.step, g = this.g, p = g.player.pos; if (!s || this.busy) return; const near = (a: P2, r: number, q = p) => Math.hypot(a[0] - q.x, a[1] - q.z) < r;
    if (s.t === 'go' && near(s.at, s.r ?? 3)) return this.next();
    if (s.t === 'sneak' && near(s.at, s.r ?? 2.5)) return this.next();
    if (s.t === 'push' && near(s.to, s.r ?? 2, g.zone.dynamics.find(d => d.name === s.name)!.obj.position)) { g.audio.sfx('thud', .5); return this.next(); }
    if (s.t === 'fight' && g.foesLeft(s.group) === 0) return this.next();
    if (s.t === 'survive') { const was = Math.ceil(this.time); this.time += dt; if (Math.ceil(this.time) !== was) g.ui.objective(); if (this.time >= s.secs || g.foesLeft(s.group) === 0) return this.next(); }
    if (s.t === 'escort') { const n = g.npc(s.npc); if (near(s.to, 4) && near(s.to, 8, n.pos)) { n.state = 'routine'; n.def = { ...n.def, at: [n.pos.x, n.pos.z], routine: undefined }; return this.next(); } }
    if (s.t === 'sail' && g.boat && near(s.via[this.got.size], 9)) { this.got.add(this.got.size); g.ui.objective(); if (this.got.size === s.via.length) { g.land(); return this.next(); } }
    if (s.t === 'trade' && g.count(s.good) >= s.n) return this.next();
  }
}
