// Loaded only with ?debug. Plays a chapter by driving the real mission, combat and dialogue code,
// so every step is checked for unreachable targets, missing NPCs and missing lines.
import type { Game } from './game';
import type { P2 } from './world/zone';

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
export interface Report { chapter: string; steps: number; ms: number; problems: string[] }

export async function auto(g: Game, o: { chapter?: string; limit?: number; sides?: boolean } = {}): Promise<Report> {
  const id = o.chapter ?? g.chapter!.id, problems: string[] = [], t0 = performance.now(), end = t0 + (o.limit ?? 40000); let done = false, last = -1, since = performance.now();
  if (o.chapter) void g.startChapter(id).catch(e => problems.push(String(e)));
  while (g.mode !== 'play' || g.chapter?.id !== id || !g.main?.step) { g.ui.skip(); if (performance.now() > end) return { chapter: id, steps: -1, ms: performance.now() - t0, problems: [...problems, 'never started'] }; await wait(40); }
  const run = g.main!, total = run.steps.length;
  // reachability: every NPC, foe and target must stand on dry ground inside the zone
  const dry = (p: P2, what: string, water = false) => { const y = g.zone.ground(p[0], p[1]), wl = g.zone.waterAt(p[0], p[1]), h = g.zone.def.size / 2 - 2; if (Math.abs(p[0]) > h || Math.abs(p[1]) > h) problems.push(`${what} is outside the zone`); if (!water && y < wl - .3) problems.push(`${what} is in deep water`); if (water && y > wl - .35) problems.push(`${what} is too shallow to sail`); };
  for (const c of g.civilians) dry([c.pos.x, c.pos.z], `NPC ${c.def.id}`); for (const [k, fs] of Object.entries(g.chapter!.groups)) fs.forEach((f, i) => dry(f.at, `${k}[${i}]`)); dry(g.chapter!.hidden, 'hidden leaf');
  for (const s of [...run.steps, ...(g.chapter!.sides ?? []).flatMap(x => x.steps)]) { if (s.t === 'go' || s.t === 'sneak' || s.t === 'use') dry(s.at, s.obj.en); if (s.t === 'collect') s.at.forEach(p => dry(p, s.obj.en)); if (s.t === 'escort') dry(s.to, s.obj.en); if (s.t === 'sail') s.via.forEach((p, i) => dry(p, `${s.obj.en} #${i}`, true)); if (s.t === 'talk' || s.t === 'escort' || s.t === 'craft') g.npc(s.npc); }
  const tp = (p: P2) => { const y = g.zone.ground(p[0], p[1]) + .3; g.player.mover.teleport(p[0], y, p[1]); g.follow.snap(); }, press = () => { g.input.enabled = true; dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' })); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE' })); };
  if (o.sides) { // play each side mission instead of the main one
    for (const side of g.chapter!.sides ?? []) { const n = g.npc(side.giver); for (let i = 0; i < 40 && !g.side; i++) { g.ui.skip(); if (g.ui.open === 'wide') document.querySelector<HTMLButtonElement>('.panel .text')?.click(); tp([n.pos.x + .9, n.pos.z + .6]); await wait(80); press(); } if (!g.side) problems.push(`side mission ${side.id} cannot be started`); else { await drive(() => g.side); if (!g.sides.has(side.id)) problems.push(`side mission ${side.id} did not finish`); } await wait(100); }
    return { chapter: id, steps: g.chapter!.sides?.length ?? 0, ms: Math.round(performance.now() - t0), problems };
  }
  await drive(() => g.main);
  async function drive(get: () => typeof g.main) { const run = get()!; last = -1; since = performance.now(); done = false; while (!done && performance.now() < end) {
    if (get() !== run) { done = true; break; } const s = run.step; g.player.health = 100; if (!s) { g.ui.skip(); await wait(40); continue; } if (run.i !== last) { last = run.i; since = performance.now(); } else if (performance.now() - since > 14000) { problems.push(`stuck at step ${run.i} (${s.t}: ${s.obj.en})`); break; }
    g.ui.skip(); if (g.ui.open === 'choice') { document.querySelector<HTMLButtonElement>('.choice .leaf')?.click(); await wait(60); continue; }
    if (g.ui.open === 'craft') { const z = document.querySelector<HTMLElement>('.zone')!, m = document.querySelector<HTMLElement>('.mark')!; if (Math.abs(parseFloat(m.style.left) - parseFloat(z.style.left) - 8) < 7) document.querySelector('.track')!.dispatchEvent(new PointerEvent('pointerdown')); await wait(12); continue; }
    if (g.ui.open === 'wide') { document.querySelector<HTMLButtonElement>('.panel .text')?.click(); await wait(60); continue; }
    const t = run.target();
    if (s.t === 'trade') { g.coins += 50; g.deal(s.good, 1, 0); } else if (s.t === 'fight' || s.t === 'survive') { const f = g.fighters.find(f => f.foe && f.alive); if (f) f.hurt(40, g.player.pos, null); }
    else if (s.t === 'push') { const d = g.zone.dynamics.find(d => d.name === s.name)!; d.body.setTranslation({ x: s.to[0], y: g.zone.ground(s.to[0], s.to[1]) + .3, z: s.to[1] }, true); }
    else if (s.t === 'sail' && g.boat && t) g.boat.obj.position.set(t[0], g.boat.obj.position.y, t[1]);
    else if (t) { tp([t[0] + (s.t === 'talk' || s.t === 'craft' ? .9 : .2), t[1] + .6]); if (s.t === 'escort') g.npc(s.npc).pos.set(t[0], g.zone.ground(t[0], t[1]), t[1]); await wait(60); if (s.t !== 'go' && s.t !== 'sneak') press(); }
    await wait(60);
  } }
  if (!done && performance.now() >= end) problems.push(`ran out of time at step ${run.i}`);
  return { chapter: id, steps: done ? total : run.i, ms: Math.round(performance.now() - t0), problems };
}
