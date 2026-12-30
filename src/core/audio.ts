import { Howl, Howler } from 'howler';
import { settings } from './settings';
import { rng } from './math';

// The sea, and optional action sounds, are synthesised here. Speech is played by dialogue.ts.
const SR = 22050;
type Wave = (t: number, i: number) => number;
function wav(sec: number, f: Wave, loop = false) {
  const n = Math.floor(SR * sec), d = new Float32Array(n); let peak = .001;
  for (let i = 0; i < n; i++) { d[i] = f(i / SR, i); }
  if (loop) { const x = Math.floor(SR * Math.min(1, sec / 5)); for (let i = 0; i < x; i++) { const k = i / x; d[i] = d[i] * k + f((n + i) / SR, n + i) * (1 - k); } } // crossfade the seam
  for (const v of d) peak = Math.max(peak, Math.abs(v));
  const b = new DataView(new ArrayBuffer(44 + n * 2)), s = (o: number, t: string) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, SR, true); b.setUint32(28, SR * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, d[i] / peak * 30000, true);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
const lowpass = (seed: number, k: number) => { const r = rng(seed); let y = 0; return () => (y += k * (r() * 2 - 1 - y)); };
const env = (t: number, a: number, d: number) => t < a ? t / a : Math.exp(-(t - a) / d);
const S = (f: number, t: number) => Math.sin(6.28318 * f * t);

const SFX: Record<string, () => string> = {
  step: () => { const n = lowpass(1, .22); return wav(.16, t => n() * env(t, .008, .035)); },
  splash: () => { const n = lowpass(2, .5); return wav(.5, t => n() * env(t, .02, .13)); },
  swing: () => { const n = lowpass(3, .35); return wav(.26, t => n() * Math.sin(Math.min(1, t / .26) * 3.14) ** 2); },
  clang: () => wav(.6, t => (S(1870, t) + .7 * S(2790, t) + .5 * S(4310, t) + .3 * S(980, t)) * env(t, .002, .12)),
  hit: () => { const n = lowpass(4, .16); return wav(.22, t => (n() * 2 + S(95 - t * 160, t)) * env(t, .003, .05)); },
  thud: () => { const n = lowpass(5, .08); return wav(.4, t => (n() * 3 + S(70 - t * 60, t)) * env(t, .005, .09)); },
  door: () => { const n = lowpass(7, .3); return wav(.9, t => (S(140 + 40 * S(3, t), t) * .5 * Math.max(0, S(16, t)) + n() * .3) * Math.sin(t / .9 * 3.14)); },
  shot: () => { const n = lowpass(8, .45), m = lowpass(9, .05); return wav(1.6, t => n() * env(t, .001, .07) + m() * 3 * env(t, .01, .4)); },
  drum: () => { const n = lowpass(10, .4); return wav(.5, t => (S(92 + 60 * Math.exp(-t * 40), t) + n() * .25 * Math.exp(-t * 60)) * env(t, .002, .13)); },
};
const SEA = () => { const n = lowpass(20, .09), h = lowpass(21, .5); return wav(16, t => { const w = .35 + .65 * Math.max(0, Math.sin(t * 6.283 / 8)) ** 2 + .3 * Math.max(0, Math.sin(t * 6.283 / 5.333 + 2)) ** 2; return n() * 2.6 * w + h() * .16 * w * w; }, true); };

const sounds = new Map<string, Howl>();
function get(name: string) {
  let h = sounds.get(name); if (h) return h; const sea = name === 'sea', make = sea ? SEA : SFX[name]; if (!make) throw new Error(`Unknown sound "${name}"`);
  h = new Howl({ src: [make()], format: ['wav'], loop: sea, volume: 0 }); sounds.set(name, h); return h;
}
let coast = false, quiet = 1;
const level = () => settings.sea * .45 * quiet;

export const audio = {
  init() { Howler.volume(settings.master); },
  /** Sound of something the player or an enemy does. Silent unless Action sounds is turned up. */
  sfx(name: string, vol = 1, rate = 1) { const v = vol * settings.actions; if (v < .01) return; const h = get(name), id = h.play(); h.volume(v, id); h.rate(rate, id); },
  /** The same, fading with distance. */
  at(name: string, dist: number, vol = 1, rate = 1) { if (dist < 40) audio.sfx(name, vol / (1 + dist * .22), rate); },
  /** Waves on the coast; silence inland. */
  sea(on: boolean) { if (on === coast) return; coast = on; const h = get('sea'); if (on) { if (!h.playing()) h.play(); h.fade(h.volume(), level(), 1800); } else { h.fade(h.volume(), 0, 1200); setTimeout(() => { if (!coast) h.stop(); }, 1300); } },
  /** Lowers the sea while someone speaks. */
  duck(on: boolean) { quiet = on ? .4 : 1; if (coast) { const h = get('sea'); h.fade(h.volume(), level(), 350); } },
  refresh() { Howler.volume(settings.master); if (coast) get('sea').volume(level()); },
};
