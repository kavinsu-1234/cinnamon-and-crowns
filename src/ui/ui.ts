import type { Game } from '../game';
import { CHAPTERS, type Choice } from '../data/chapters';
import { CODEX, STATUS } from '../data/codex';
import { GOODS, GOOD_IDS, ITEM_NAMES, priceOf } from '../data/goods';
import { SPEAKERS, line, skipLine, type Line } from '../core/dialogue';
import { ACTIONS, DEFAULT_KEYS, saveSettings, settings, type Action, type Quality } from '../core/settings';
import { storageFailed } from '../core/db';
import { T, type Lang, type Text } from '../core/i18n';

export const t = (x: Text) => x[settings.ui];
type Child = Node | string | null | undefined | false;
function h(tag: string, props: Record<string, unknown> = {}, ...kids: Child[]): HTMLElement {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener); else if (k === 'class') e.className = v as string; else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, String(v)); }
  e.append(...kids.filter((c): c is Node | string => !!c)); return e;
}
const L = {
  title: T('Cinnamon & Crowns', 'කුරුඳු සහ කිරුළු'), sub: T('The Island Between Empires', 'අධිරාජ්‍ය අතර දිවයින'), new: T('New game', 'නව ක්‍රීඩාව'), cont: T('Continue', 'ඉදිරියට'), chapters: T('Chapter selection', 'පරිච්ඡේද'), settings: T('Settings', 'සැකසුම්'), codex: T('Historical codex', 'ඉතිහාස පොත'), credits: T('Credits', 'දායකත්වය'),
  back: T('Back', 'ආපසු'), resume: T('Resume', 'නැවත අරඹන්න'), restart: T('Restart from checkpoint', 'පරීක්ෂණ ලක්ෂ්‍යයෙන් අරඹන්න'), quit: T('Quit to main menu', 'ප්‍රධාන මෙනුවට'), paused: T('Paused', 'නවතා ඇත'), journal: T('Journal', 'සටහන් පොත'), inventory: T('Inventory', 'භාණ්ඩ'), map: T('Map', 'සිතියම'),
  health: T('Health', 'සෞඛ්‍යය'), stamina: T('Stamina', 'ශක්තිය'), leave: T('Leave', 'යන්න'), buy: T('Buy', 'මිලදී ගන්න'), sell: T('Sell', 'විකුණන්න'), coins: T('larins', 'ලාරින්'), have: T('Held', 'ඇති'), locked: T('Finish the earlier chapter to open this one', 'මෙය විවෘත කිරීමට පෙර පරිච්ඡේදය අවසන් කරන්න'), unread: T('Not found yet', 'තවම හමු වී නැත'),
  main: T('Main mission', 'ප්‍රධාන මෙහෙයුම'), side: T('Side mission', 'අතුරු මෙහෙයුම'), leaves: T('Manuscript leaves found', 'හමු වූ පුස්කොළ'), standing: T('Standing', 'කීර්තිය'), weapons: T('Weapons', 'ආයුධ'), goods: T('Goods', 'වෙළෙඳ භාණ්ඩ'), none: T('Nothing yet', 'තවම කිසිවක් නැත'),
  skip: T('skip', 'මඟ හරින්න'), press: T('Press a key', 'යතුරක් ඔබන්න'), reset: T('Reset keys', 'යතුරු යළි සකසන්න'), nosave: T('This browser is blocking storage, so progress will be lost when you close the tab.', 'මෙම බ්‍රවුසරය ගබඩාව අවහිර කරයි. පටිත්ත වැසූ විට ප්‍රගතිය නැති වේ.'), overwrite: T('Start again? Your saved position will be replaced.', 'නැවත අරඹනවාද? සුරැකි ස්ථානය ප්‍රතිස්ථාපනය වේ.'), yes: T('Start again', 'නැවත අරඹන්න'), no: T('Keep my save', 'සුරැකුම තබාගන්න'),
};
const SET = { ui: T('Interface language', 'අතුරුමුහුණත් භාෂාව'), speech: T('Voice language', 'හඬ භාෂාව'), cast: T('Islanders Sinhala, Europeans English', 'දිවයින්වාසීන් සිංහල, යුරෝපීයයන් ඉංග්‍රීසි'), subs: T('Subtitle language', 'උපසිරැසි භාෂාව'), master: T('Master volume', 'ප්‍රධාන ශබ්දය'), dialogue: T('Dialogue', 'දෙබස්'), sea: T('Sea', 'මුහුදේ හඬ'), actions: T('Action sounds', 'ක්‍රියා ශබ්ද'), quality: T('Graphics quality', 'රූප ගුණත්වය'), scale: T('Resolution', 'විභේදනය'), sens: T('Mouse sensitivity', 'මූසික සංවේදීතාව'), invert: T('Invert vertical look', 'සිරස් බැල්ම පෙරළන්න'), off: T('Off', 'අක්‍රිය'), novoice: T('Voices are computer-generated until actors record the lines.', 'නළුවන් පටිගත කරන තුරු හඬ පරිගණකයෙන් නිපදවා ඇත.') };
const ACT: Record<Action, Text> = { forward: T('Forward', 'ඉදිරියට'), back: T('Back', 'පසුපසට'), left: T('Left', 'වමට'), right: T('Right', 'දකුණට'), sprint: T('Sprint', 'දුවන්න'), jump: T('Jump', 'පනින්න'), sneak: T('Sneak', 'රහසින් යන්න'), interact: T('Interact', 'ක්‍රියා කරන්න'), attack: T('Attack', 'පහර දෙන්න'), block: T('Block / parry', 'වළක්වන්න'), dodge: T('Dodge', 'මග හරින්න'), weapon: T('Change weapon', 'ආයුධය මාරු කරන්න'), map: T('Map', 'සිතියම'), journal: T('Journal', 'සටහන් පොත'), inventory: T('Inventory', 'භාණ්ඩ'), rewind: T('Rewind mission', 'මෙහෙයුම ආපසු'), skip: T('Skip mission', 'මෙහෙයුම මඟ හරින්න') };
export const FACTIONS: Record<string, Text> = { kotte: T('Kotte', 'කෝට්ටේ'), sitawaka: T('Sitawaka', 'සීතාවක'), kandy: T('Kandy', 'කන්ද උඩරට'), jaffna: T('Jaffna', 'යාපනය'), portuguese: T('Portuguese', 'පෘතුගීසි'), dutch: T('Dutch', 'ඕලන්ද'), villagers: T('Villagers', 'ගම්වැසියෝ') };
const CRAFTS: Record<string, { name: Text; hint: Text; beats: number; speed: number; sound: string }> = {
  cinnamon: { name: T('Peeling cinnamon', 'කුරුඳු තැලීම'), hint: T('Draw the knife when the mark crosses the pale band.', 'ලකුණ සුදුමැලි තීරුව හරහා යන විට පිහිය අදින්න.'), beats: 5, speed: .8, sound: '' }, drum: { name: T('Drumming', 'බෙර වාදනය'), hint: T('Strike on the band to hold the rhythm.', 'රිද්මය රැකගැනීමට තීරුව මත ගහන්න.'), beats: 8, speed: 1.25, sound: 'drum' }, dance: { name: T('Dance steps', 'නැටුම් පද'), hint: T('Step on the band, with the drum.', 'බෙරයත් සමඟ තීරුව මත පියවර තබන්න.'), beats: 7, speed: 1.15, sound: 'drum' }, pottery: { name: T('Throwing a pot', 'මැටි බඳුන් සෑදීම'), hint: T('Press as the wheel turns through the band.', 'සක පෝරුව තීරුව හරහා යන විට ඔබන්න.'), beats: 5, speed: .7, sound: 'step' }, weaving: { name: T('Weaving', 'රෙදි විවීම'), hint: T('Pass the shuttle on the band.', 'තීරුව මත නඩාව යවන්න.'), beats: 6, speed: .95, sound: '' }, smith: { name: T('Metalwork', 'ලෝහ වැඩ'), hint: T('Strike while the iron is in the band.', 'යකඩය තීරුවේ ඇති විට පහර දෙන්න.'), beats: 6, speed: .9, sound: 'clang' }, plough: { name: T('Ploughing with buffalo', 'මී හරකුන් සමඟ සී සෑම'), hint: T('Turn the plough at the band.', 'තීරුවේදී නගුල හරවන්න.'), beats: 5, speed: .65, sound: 'splash' }, fishing: { name: T('Hauling the net', 'දැල ඇදීම'), hint: T('Pull with the others, on the band.', 'අනිත් අයත් සමඟ තීරුව මත අදින්න.'), beats: 6, speed: .75, sound: 'splash' }, jewel: { name: T('Setting a stone', 'මැණික් ඇල්ලීම'), hint: T('Press gently as the mark meets the band.', 'ලකුණ තීරුවට හමුවන විට සෙමින් ඔබන්න.'), beats: 4, speed: .6, sound: '' }, manuscript: { name: T('Inscribing an ola leaf', 'පුස්කොළ ලිවීම'), hint: T('Lift the stylus on the band.', 'තීරුව මත පන්හිඳ ඔසවන්න.'), beats: 6, speed: .7, sound: '' }, sluice: { name: T('Opening the sluice', 'සොරොව්ව විවෘත කිරීම'), hint: T('Heave on the band.', 'තීරුව මත ඔසවන්න.'), beats: 4, speed: .6, sound: 'door' },
};
export const keyName = (c: string) => ({ Mouse0: 'LMB', Mouse1: 'MMB', Mouse2: 'RMB', ShiftLeft: 'Shift', Space: 'Space', BracketLeft: '[', BracketRight: ']' } as Record<string, string>)[c] ?? c.replace(/^(Key|Digit)/, '');

// a lotus between two curling vines, drawn stroke by stroke
const HALF = '<path pathLength="1" d="M196 47C180 43 172 31 175 18c13 4 21 15 21 29M192 48c-18 4-33-4-38-15 13-3 28 3 38 15M150 42c-30 18-50-14-78-2-18 8-14 26 0 23 11-3 8-15-1-12M78 38C54 26 34 46 6 36M112 38c-2-12 8-18 16-14M50 36c0-10-8-15-15-11"/>';
const VINE = `<svg viewBox="0 0 400 66" aria-hidden="true"><path pathLength="1" d="M200 49c-12-12-12-28 0-43 12 15 12 31 0 43"/>${HALF}<g transform="matrix(-1 0 0 1 400 0)">${HALF}</g></svg>`;
export class UI {
  root = document.getElementById('ui')!; private menu = h('div', { class: 'menu', hidden: true }); private hud = h('div', { class: 'hud', hidden: true });
  private hp = h('i'); private st = h('i'); private obj = h('div', { class: 'objective' }); private prompt = h('div', { class: 'prompt', hidden: true }); private subs = h('div', { class: 'subs', hidden: true, 'aria-live': 'polite' }); private marker = h('div', { class: 'marker', hidden: true }); private marker2 = h('div', { class: 'marker side', hidden: true });
  private eye = h('div', { class: 'eye', hidden: true }); private wpn = h('div', { class: 'weapon' }); private toasts = h('div', { class: 'toasts', 'aria-live': 'polite' }); private veil = h('div', { class: 'veil on' }); private card = h('div', { class: 'card', hidden: true }); private hurt = h('div', { class: 'hurt' }); private mini = h('canvas', { class: 'mini', width: 150, height: 150 }) as HTMLCanvasElement; private perf = h('div', { class: 'perf', hidden: true });
  /** Always at hand: clickable whenever the mouse is free, and on keys while it is captured. */
  private jumps = h('div', { class: 'jumps', hidden: true }); private still = h('canvas', { class: 'still' }) as HTMLCanvasElement; private beats: number[] = [];
  private back: (() => void) | null = null; open = ''; private mapImg: HTMLCanvasElement | null = null;
  constructor(private g: Game) {
    this.hud.append(h('div', { class: 'bars' }, h('div', { class: 'bar hp', role: 'img', 'aria-label': 'health' }, this.hp), h('div', { class: 'bar st', role: 'img', 'aria-label': 'stamina' }, this.st), this.wpn), this.obj, this.mini, this.eye, this.prompt, this.marker, this.marker2, this.hurt);
    this.root.append(this.still, h('div', { class: 'glow' }), h('div', { class: 'edge top' }), h('div', { class: 'edge' }), this.hud, this.toasts, this.veil, this.card, this.subs, this.menu, this.jumps, this.perf);
    addEventListener('keydown', e => { if (e.code === 'Escape' && this.open && this.back && !g.input.capture) { e.preventDefault(); this.back(); } });
  }
  lang() { document.documentElement.lang = settings.ui; document.title = t(L.title); }
  // ---------- frame updates
  loading(f: number) { this.card.hidden = false; this.card.replaceChildren(h('h1', {}, t(L.title)), h('p', {}, t(L.sub)), h('div', { class: 'load', role: 'progressbar', 'aria-valuenow': Math.round(f * 100) }, h('i', { style: `width:${f * 100}%` }))); }
  fatal(msg: string) { this.card.hidden = false; this.card.replaceChildren(h('h2', {}, T('The game could not start', 'ක්‍රීඩාව ආරම්භ කළ නොහැක')[settings.ui]), h('p', {}, msg)); }
  title(c: { year: string; title: Text }) { this.card.hidden = false; const vine = h('div', { class: 'vine' }); vine.innerHTML = VINE; this.card.replaceChildren(h('p', { class: 'year' }, c.year), h('h1', {}, t(c.title)), vine); }
  hideCard() { this.card.hidden = true; }
  /** Introduction film: wide bars, one sentence at a time, and the title fading over the first shot. */
  film(on: boolean) { this.root.classList.toggle('film', on); if (!on) this.hideCard(); }
  /** Melts from a still of the last shot into the next one. */
  dissolve(from: HTMLCanvasElement) { const c = this.still; c.width = from.width; c.height = from.height; c.getContext('2d')!.drawImage(from, 0, 0); c.getAnimations().forEach(a => a.cancel()); c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1500, easing: 'ease-in-out' }); }
  fade(on: boolean) { this.veil.classList.toggle('on', on); return new Promise<void>(r => setTimeout(r, 650)); }
  showHud(on: boolean) { this.hud.hidden = !on; }
  frame() {
    const g = this.g, p = g.player; this.hp.style.width = p.health + '%'; this.st.style.width = p.stamina + '%';
    let a = 0, chase = false; for (const f of g.fighters) if (f.foe && f.alive) { a = Math.max(a, f.alert); chase ||= f.state === 'pursue'; } this.eye.hidden = a < .05 && !p.sneaking; this.eye.className = 'eye' + (chase ? ' chase' : ''); this.eye.style.setProperty('--a', String(a));
    this.place(this.marker, g.main?.target() ?? null); this.place(this.marker2, g.side?.target() ?? null);
  }
  private jump(a: 'rewind' | 'skip', run: () => void) { const label = t(ACT[a]), key = keyName(settings.keys[a]); return h('button', { type: 'button', title: `${label} (${key})`, 'aria-label': label, onclick: (e: Event) => { (e.currentTarget as HTMLElement).blur(); run(); } }, h('span', { 'aria-hidden': 'true' }, a === 'skip' ? '⏭\uFE0E' : '⏮\uFE0E'), h('b', {}, a === 'skip' ? T('Skip', 'මඟ හරින්න')[settings.ui] : T('Rewind', 'ආපසු')[settings.ui]), h('kbd', {}, key)); }
  /** Shows the two mission buttons during a mission and in its pause menu. */
  mission(on: boolean) { this.jumps.hidden = !on; if (on) this.jumps.replaceChildren(this.jump('rewind', () => this.g.rewindMission()), this.jump('skip', () => this.g.skipMission())); }
  private place(m: HTMLElement, at: readonly [number, number] | null) {
    if (!at || this.open) { m.hidden = true; return; } const s = this.g.project(at); m.hidden = s.d < 2.2; m.style.transform = `translate(${s.x}px, ${s.y}px)`; m.textContent = `${Math.round(s.d)} m`; m.classList.toggle('edge', s.edge);
  }
  setPrompt(text: Text | null) { if (!text) { this.prompt.hidden = true; return; } this.prompt.hidden = false; const s = t(text); if (this.prompt.dataset.s !== s + settings.keys.interact) { this.prompt.dataset.s = s + settings.keys.interact; this.prompt.replaceChildren(h('kbd', {}, keyName(settings.keys.interact)), s); } }
  weapon(id: string | null, arrows: number) { this.wpn.textContent = id ? t(ITEM_NAMES[id]) + (id === 'bow' ? ` · ${arrows}` : '') : ''; }
  damage() { this.hurt.classList.remove('on'); void this.hurt.offsetWidth; this.hurt.classList.add('on'); }
  objective() { const r = this.g.main, s = r?.step; const row = (x: typeof r, c: string) => x?.step && h('p', { class: c }, t(x.step.obj), ' ', h('b', {}, x.progress())); this.obj.replaceChildren(...[s && row(r, 'main'), this.g.side && row(this.g.side, 'side')].filter(Boolean) as Node[]); }
  toast(x: Text | string) { const e = h('div', {}, typeof x === 'string' ? x : t(x)); this.toasts.append(e); setTimeout(() => e.remove(), 4200); }
  subtitle(l: Line | null) {
    this.beats.forEach(clearTimeout); this.beats = []; if (!l || settings.subs === 'off') { this.subs.hidden = true; return; } this.subs.hidden = false; const s = settings.subs; this.subs.lang = s;
    this.subs.replaceChildren(h('b', {}, SPEAKERS[l.speaker]?.[s] ?? l.speaker), h('p', {}, ...(l[s].match(/[^.!?]+[.!?]*/g) ?? []).map((x, i) => h('span', { class: i ? '' : 'on' }, x))), h('small', {}, `${keyName(settings.keys.interact)}: ${t(L.skip)}`));
  }
  /** In a film, brings up each sentence as it is spoken. */
  pace(sec: number) {
    const s = [...this.subs.querySelectorAll('span')], all = this.subs.querySelector('p')?.textContent?.length || 1; let at = 0;
    this.beats = s.map((e, i) => { const t = at / all * sec * 1000; at += e.textContent!.length; return window.setTimeout(() => s.forEach((x, j) => x.classList.toggle('on', i === j)), t); });
  }
  minimap() {
    const g = this.g, c = this.mini.getContext('2d')!, z = g.zone, S = z.def.size, k = 150 / 70; if (!this.mapImg) this.mapImg = this.drawMap(256);
    c.save(); c.clearRect(0, 0, 150, 150); c.beginPath(); c.arc(75, 75, 73, 0, 7); c.clip(); c.fillStyle = '#16333a'; c.fillRect(0, 0, 150, 150); c.translate(75, 75); c.rotate(g.follow.yaw + Math.PI); c.scale(k, k); const p = g.player.pos; c.translate(-p.x, -p.z); c.drawImage(this.mapImg, -S / 2, -S / 2, S, S);
    const dot = (x: number, y: number, r: number, col: string) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }; for (const f of g.fighters) if (f.alive && (f.alert > .3 || !f.foe)) dot(f.pos.x, f.pos.z, 1.1, f.foe ? '#d8573c' : '#8fc7a2'); for (const n of g.civilians) if (n.def.trade) dot(n.pos.x, n.pos.z, 1.1, '#cbb27a');
    for (const [r, col] of [[g.side, '#8fc7d6'], [g.main, '#f0bd4f']] as const) { const a = r?.target(); if (a) { const dx = a[0] - p.x, dz = a[1] - p.z, q = Math.min(1, 31 / Math.hypot(dx, dz)); dot(p.x + dx * q, p.z + dz * q, 1.9, col); } }
    c.restore(); c.save(); c.translate(75, 75); c.rotate(-(g.player.yaw - g.follow.yaw)); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -7); c.lineTo(5, 6); c.lineTo(0, 3); c.lineTo(-5, 6); c.fill(); c.restore();
  }
  newZone() { this.mapImg = null; }
  private drawMap(n: number) {
    const e = document.createElement('canvas'); e.width = e.height = n; const c = e.getContext('2d')!, z = this.g.zone, S = z.def.size, d = c.createImageData(n, n);
    for (let i = 0; i < n * n; i++) { const x = (i % n / n - .5) * S, y = (Math.floor(i / n) / n - .5) * S, a = z.ground(x, y), wl = z.waterAt(x, y), sl = (z.ground(x + 1.5, y) - a) * 26, w = a < wl; const col = w ? [38 + a * 2, 84 + a * 5, 92 + a * 4] : a < wl + 1 ? [198, 176, 128] : [126 + sl + a * 1.6, 136 + sl + a, 88 + sl]; d.data.set([...col, 255], i * 4); }
    c.putImageData(d, 0, 0); const q = (x: number) => (x / S + .5) * n; c.strokeStyle = 'rgba(196,164,112,.9)'; c.lineWidth = 2.6; c.lineJoin = 'round'; for (const r of z.def.roads ?? []) { c.beginPath(); r.forEach((p, i) => i ? c.lineTo(q(p[0]), q(p[1])) : c.moveTo(q(p[0]), q(p[1]))); c.stroke(); }
    c.fillStyle = '#5a3324'; for (const [a, x, y] of z.def.place) { const r = /house|hall|church|shrine|stupa|mandapa|gopuram|gate/.test(a) ? 3.2 : /hut|shed|fort|bastion|palisade|ship|jetty/.test(a) ? 2 : 0; if (r) c.fillRect(q(x) - r, q(y) - r, r * 2, r * 2); } return e;
  }
  // ---------- menus
  private show(name: string, back: (() => void) | null, ...kids: Child[]) {
    this.open = name; this.back = back; this.g.input.enabled = false; this.g.input.release(); this.menu.hidden = false; this.menu.className = 'menu ' + name; this.menu.replaceChildren(h('div', { class: 'panel', role: 'dialog', 'aria-modal': 'true' }, ...kids)); this.menu.querySelector<HTMLElement>('button:not([disabled])')?.focus();
  }
  close(relock = true) { this.open = ''; this.back = null; this.menu.hidden = true; this.menu.replaceChildren(); if (this.g.mode === 'play') { this.g.input.enabled = true; if (relock) this.g.input.lock(); } }
  private leaf(text: Text | string, run: () => void, o: Record<string, unknown> = {}) { return h('button', { class: 'leaf', type: 'button', onclick: run, ...o }, h('span', {}, typeof text === 'string' ? text : t(text))); }
  main() {
    const s = this.g.save; this.show('main', null, h('header', {}, h('h1', {}, t(L.title)), h('p', {}, t(L.sub), h('span', {}, '1506–1658'))),
      h('nav', { class: 'stack' }, s && this.leaf(L.cont, () => void this.g.resume()), this.leaf(L.new, () => s ? this.confirm() : void this.g.newGame()), this.leaf(L.chapters, () => this.chapters()), this.leaf(L.settings, () => this.settings(() => this.main())), this.leaf(L.codex, () => this.codex(() => this.main())), this.leaf(L.credits, () => this.credits())),
      h('div', { class: 'langs' }, ...(['en', 'si'] as Lang[]).map(l => h('button', { type: 'button', 'aria-pressed': settings.ui === l, onclick: () => { settings.ui = settings.subs = l; void saveSettings(); this.lang(); this.main(); } }, l === 'en' ? 'English' : 'සිංහල'))), storageFailed() && h('p', { class: 'warn' }, t(L.nosave)));
  }
  private confirm() { this.show('small', () => this.main(), h('h2', {}, t(L.overwrite)), h('nav', { class: 'stack' }, this.leaf(L.yes, () => void this.g.newGame()), this.leaf(L.no, () => this.main()))); }
  pause() { this.show('small', () => this.close(), h('h2', {}, t(L.paused)), h('nav', { class: 'stack' }, this.leaf(L.resume, () => this.close()), this.leaf(L.journal, () => this.journal()), this.leaf(L.settings, () => this.settings(() => this.pause())), this.leaf(L.codex, () => this.codex(() => this.pause())), this.leaf(L.restart, () => { this.close(); void this.g.resume(); }), this.leaf(L.quit, () => void this.g.toMenu()))); }
  private bar(title: Text, back: () => void) { return h('header', { class: 'top' }, h('h2', {}, t(title)), h('button', { class: 'text', type: 'button', onclick: back }, t(L.back))); }
  chapters() {
    const back = () => this.main(), open = this.g.unlocked(); this.show('wide', back, this.bar(L.chapters, back), h('ol', { class: 'chapters' }, ...CHAPTERS.map((c, i) => h('li', {}, h('button', { type: 'button', disabled: i > open, title: i > open ? t(L.locked) : false, onclick: () => void this.g.startChapter(c.id) }, h('b', {}, c.year), h('span', {}, t(c.title)))))), open < CHAPTERS.length - 1 && h('p', { class: 'note' }, t(L.locked)));
  }
  codex(back: () => void, sel?: string) {
    const got = this.g.codex, id = sel ?? [...got][0] ?? 'maya', e = CODEX[id];
    this.show('wide', back, this.bar(L.codex, back), h('div', { class: 'split' }, h('ul', {}, ...Object.entries(CODEX).map(([k, c]) => { const on = got.has(k) || c.status === 'fiction'; return h('li', {}, h('button', { type: 'button', disabled: !on, 'aria-current': k === id, onclick: () => this.codex(back, k) }, on ? t(c.title) : t(L.unread))); })), h('article', {}, h('h3', {}, t(e.title)), h('p', { class: 'tag ' + e.status }, t(STATUS[e.status])), h('p', {}, t(e.body)))));
  }
  credits() { const back = () => this.main(); this.show('wide', back, this.bar(L.credits, back), h('div', { class: 'prose' }, h('p', {}, 'Story, dialogue pack and concept art: supplied by the project owner.'), h('p', {}, 'People are shaped from the MakeHuman base mesh and face data (CC0). Walking and running come from the Carnegie Mellon motion capture database, and several idle and crouching motions from Mesh2Motion (CC0). Broadleaf trees were grown with ez-tree.'), h('p', {}, 'The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.'), h('p', {}, 'Code, buildings, costumes, textures and sounds: made for this game with Claude Code, Blender and Web Audio.'), h('p', {}, 'The voices are computer-generated, not actors. Sinhala men: SinhalaVITS by Dialog Axiata and the Dialog–UoM Research Lab, trained on recordings by Sanjaya Nirodh and Roshan Ranasinghe. Sinhala women: Piper, trained on the OpenSLR 30 recordings (CC BY-SA 4.0). English: Kokoro.'), h('p', {}, 'Built with three.js, Rapier, three-mesh-bvh, Howler.js, meshoptimizer, glTF Transform, postprocessing, N8AO, three-good-godrays and Vite.'), h('p', {}, h('a', { href: 'third-party-licenses.txt', target: '_blank', rel: 'noopener' }, 'Open-source licences')), h('p', {}, 'The historical codex says which entries are documented, reconstructed or invented.'))); }
  settings(back: () => void) {
    const again = () => this.settings(back), apply = () => { void saveSettings(); this.g.applySettings(); };
    const pick = (label: Text, cur: string, opts: [string, string][], set: (v: string) => void) => h('label', {}, h('span', {}, t(label)), h('select', { onchange: (e: Event) => { set((e.target as HTMLSelectElement).value); apply(); again(); } }, ...opts.map(([v, n]) => h('option', { value: v, selected: v === cur }, n))));
    const range = (label: Text, cur: number, min: number, max: number, set: (v: number) => void) => { const out = h('output', {}, Math.round(cur * 100) + '%'); return h('label', {}, h('span', {}, t(label)), h('input', { type: 'range', min, max, step: .05, value: cur, oninput: (e: Event) => { const v = +(e.target as HTMLInputElement).value; set(v); out.textContent = Math.round(v * 100) + '%'; this.g.audio.refresh(); }, onchange: apply }), out); };
    const langs: [string, string][] = [['si', 'සිංහල'], ['en', 'English']];
    this.show('wide', back, this.bar(L.settings, back), h('div', { class: 'form' },
      h('section', {}, pick(SET.ui, settings.ui, langs, v => { settings.ui = v as Lang; this.lang(); }), pick(SET.speech, settings.speech, [['cast', t(SET.cast)], ...langs], v => settings.speech = v as Lang | 'cast'), pick(SET.subs, settings.subs, [...langs, ['off', t(SET.off)]], v => settings.subs = v as Lang | 'off'), h('p', { class: 'note' }, t(SET.novoice))),
      h('section', {}, range(SET.master, settings.master, 0, 1, v => settings.master = v), range(SET.dialogue, settings.dialogue, 0, 1, v => settings.dialogue = v), range(SET.sea, settings.sea, 0, 1, v => settings.sea = v), range(SET.actions, settings.actions, 0, 1, v => settings.actions = v)),
      h('section', {}, pick(SET.quality, settings.quality, [['low', settings.ui === 'si' ? 'අඩු' : 'Low'], ['medium', settings.ui === 'si' ? 'මධ්‍යම' : 'Medium'], ['high', settings.ui === 'si' ? 'ඉහළ' : 'High']], v => settings.quality = v as Quality), range(SET.scale, settings.scale, .5, 1, v => settings.scale = v), range(SET.sens, settings.sensitivity, .2, 3, v => settings.sensitivity = v), h('label', {}, h('span', {}, t(SET.invert)), h('input', { type: 'checkbox', checked: settings.invertY, onchange: (e: Event) => { settings.invertY = (e.target as HTMLInputElement).checked; apply(); } }))),
      h('section', { class: 'keys' }, ...ACTIONS.map(a => h('label', {}, h('span', {}, t(ACT[a])), h('button', { type: 'button', class: 'key', onclick: (e: Event) => { (e.currentTarget as HTMLElement).textContent = t(L.press); this.g.input.capture = code => { if (code !== 'Escape') { const o = ACTIONS.find(b => settings.keys[b] === code); if (o) settings.keys[o] = settings.keys[a]; settings.keys[a] = code; apply(); } again(); }; } }, keyName(settings.keys[a])))), h('button', { type: 'button', class: 'text', onclick: () => { settings.keys = { ...DEFAULT_KEYS }; apply(); again(); } }, t(L.reset)))));
  }
  journal() {
    const g = this.g, back = () => this.close(), r = g.main, c = g.chapter!; this.show('wide', back, this.bar(L.journal, back), h('div', { class: 'prose' }, h('h3', {}, `${c.year} · ${t(c.title)}`), h('ol', { class: 'steps' }, ...(r?.steps ?? []).slice(0, (r?.i ?? 0) + 1).filter(s => s.t !== 'cut').map(s => h('li', { class: s === r!.step ? 'now' : 'past' }, t(s.obj)))),
      g.side?.step && h('p', {}, h('b', {}, t(L.side) + ': '), t(g.side.step.obj)), h('p', {}, `${t(L.leaves)}: ${g.leaves.size}/${CHAPTERS.length}`), h('h3', {}, t(L.standing)), h('dl', { class: 'rep' }, ...Object.entries(FACTIONS).flatMap(([k, n]) => [h('dt', {}, t(n)), h('dd', {}, String(g.rep[k] ?? 0))]))));
  }
  inventory() {
    const g = this.g, back = () => this.close(), goods = GOOD_IDS.filter(k => g.count(k)); this.show('wide', back, this.bar(L.inventory, back), h('div', { class: 'prose' }, h('p', { class: 'purse' }, `${g.coins} ${t(L.coins)}`), h('h3', {}, t(L.weapons)), h('ul', { class: 'items' }, ...g.weapons.map(w => h('li', {}, h('button', { type: 'button', 'aria-pressed': g.weapon === w, onclick: () => { g.equip(w); this.inventory(); } }, t(ITEM_NAMES[w]))))), h('h3', {}, t(L.goods)), goods.length ? h('ul', { class: 'items' }, ...goods.map(k => h('li', {}, `${t(GOODS[k].name)} × ${g.count(k)}`, k === 'medicine' && h('button', { type: 'button', onclick: () => { g.heal(); this.inventory(); } }, t(T('Use', 'භාවිතා කරන්න')))))) : h('p', { class: 'note' }, t(L.none))));
  }
  map() {
    const g = this.g, back = () => this.close(), m = this.drawMap(512), c = m.getContext('2d')!, S = g.zone.def.size, q = (x: number) => (x / S + .5) * 512, pin = (x: number, z: number, r: number, col: string) => { c.fillStyle = col; c.strokeStyle = '#1b1510'; c.lineWidth = 2; c.beginPath(); c.arc(q(x), q(z), r, 0, 7); c.fill(); c.stroke(); };
    for (const n of g.civilians) if (n.def.trade) pin(n.pos.x, n.pos.z, 5, '#cbb27a'); for (const [r, col] of [[g.side, '#8fc7d6'], [g.main, '#f0bd4f']] as const) { const a = r?.target(); if (a) pin(a[0], a[1], 8, col); } pin(g.player.pos.x, g.player.pos.z, 7, '#fff'); m.setAttribute('role', 'img'); m.setAttribute('aria-label', t(g.zone.def.name)); this.show('wide mapview', back, this.bar(g.zone.def.name, back), m);
  }
  choose(c: Choice): Promise<number> { return new Promise(res => this.show('choice', null, h('h2', {}, t(c.prompt)), h('nav', { class: 'stack' }, ...c.options.map((o, i) => this.leaf(o.text, () => { this.close(); res(i); }))))); }
  trade(rep: number) {
    const g = this.g, back = () => this.close(), rows = GOOD_IDS.map(k => { const p = priceOf(k, g.zone.def.id, rep); return h('tr', {}, h('td', {}, t(GOODS[k].name)), h('td', {}, String(g.count(k))), h('td', {}, h('button', { type: 'button', disabled: g.coins < p.buy, onclick: () => { g.deal(k, 1, -p.buy); this.trade(rep); } }, `${t(L.buy)} ${p.buy}`)), h('td', {}, h('button', { type: 'button', disabled: !g.count(k), onclick: () => { g.deal(k, -1, p.sell); this.trade(rep); } }, `${t(L.sell)} ${p.sell}`))); });
    this.show('wide', back, this.bar(T('Trade', 'වෙළෙඳාම'), back), h('p', { class: 'purse' }, `${g.coins} ${t(L.coins)}`), h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, t(L.goods)), h('th', {}, t(L.have)), h('th', {}), h('th', {}))), h('tbody', {}, ...rows)));
  }
  /** Timing activity shared by the crafts. Resolves false if the player leaves. */
  craft(kind: string): Promise<boolean> {
    const k = CRAFTS[kind]; if (!k) throw new Error(`Unknown craft "${kind}"`);
    return new Promise(res => {
      let x = 0, hits = 0, miss = 0, at = .5, last = performance.now(), live = true; const mark = h('i', { class: 'mark' }), zone = h('i', { class: 'zone' }), dots = h('div', { class: 'dots' }), paint = () => { zone.style.left = `${(at - .08) * 100}%`; dots.replaceChildren(...Array.from({ length: k.beats }, (_, i) => h('span', { class: i < hits ? 'on' : '' }))); };
      const end = (ok: boolean) => { if (!live) return; live = false; removeEventListener('keydown', key); this.close(); res(ok); };
      const strike = () => { const p = x < 1 ? x : 2 - x; if (Math.abs(p - at) < .095) { hits++; if (k.sound) this.g.audio.sfx(k.sound, .8, .95 + Math.random() * .1); at = .2 + Math.random() * .6; if (hits >= k.beats) return end(true); } else { miss++; hits = Math.max(0, hits - 1); } paint(); };
      const key = (e: KeyboardEvent) => { if (!e.repeat && (e.code === 'Space' || e.code === settings.keys.interact)) { e.preventDefault(); strike(); } };
      this.show('craft', () => end(false), h('h2', {}, t(k.name)), h('p', {}, t(k.hint)), h('button', { class: 'track', type: 'button', onpointerdown: strike, 'aria-label': t(k.hint) }, zone, mark), dots, h('button', { class: 'text', type: 'button', onclick: () => end(false) }, t(L.leave))); addEventListener('keydown', key); paint();
      const tick = (n: number) => { if (!live) return; x = (x + (n - last) / 1000 * k.speed) % 2; last = n; mark.style.left = `${(x < 1 ? x : 2 - x) * 100}%`; requestAnimationFrame(tick); }; requestAnimationFrame(tick); void miss;
    });
  }
  // ---------- gamepad navigation in menus
  private padWas = 0;
  pad() {
    if (!this.open) return; const p = navigator.getGamepads?.().find(q => q?.connected); if (!p) return; const b = (i: number) => p.buttons[i]?.pressed; const dir = b(12) || p.axes[1] < -.5 ? -1 : b(13) || p.axes[1] > .5 ? 1 : 0, now = dir + (b(0) ? 4 : 0) + (b(1) ? 8 : 0); if (now === this.padWas) return; this.padWas = now; const f = [...this.menu.querySelectorAll<HTMLElement>('button:not([disabled]),select,input')], i = f.indexOf(document.activeElement as HTMLElement);
    if (dir) f[(i + dir + f.length) % f.length]?.focus(); if (b(0)) (document.activeElement as HTMLElement)?.click(); if (b(1)) this.back?.();
  }
  skip() { skipLine(); this.g.cine?.skip(); } line = line; showPerf(s: string) { this.perf.hidden = false; this.perf.textContent = s; }
}
