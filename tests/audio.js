// Checks that every synthesised sound is audible and valid, and that a supplied recording is played and drives the line's timing.
// The "recording" is a silent 1.2 s blob made here; nothing is written to the project. Run on the dev server.
(async () => {
  const out = {}, ctx = new AudioContext(), src = await (await fetch('/src/core/audio.ts')).text();
  const urls = []; const make = URL.createObjectURL; URL.createObjectURL = b => { const u = make.call(URL, b); if (b.type === 'audio/wav') urls.push(b); return u; };
  const { audio } = await import('/src/core/audio.ts?probe'), { settings } = await import('/src/core/settings.ts'), names = ['step', 'splash', 'swing', 'clang', 'hit', 'thud', 'door', 'shot', 'drum'];
  for (const n of names) audio.sfx(n, .2); audio.sea(true); out['only the sea by default'] = [urls.length === 1 && settings.actions === 0 ? 'ok' : 'FAIL', urls.length]; settings.actions = 1; for (const n of names) audio.sfx(n, .2); settings.actions = 0;
  const bad = []; let i = 0; for (const b of urls) { const d = (await ctx.decodeAudioData(await b.arrayBuffer())).getChannelData(0); let s = 0, nan = false; for (const v of d) { s += v * v; nan ||= !Number.isFinite(v); } const rms = Math.sqrt(s / d.length); if (nan || rms < .01) bad.push([i, +rms.toFixed(4)]); i++; }
  out['sounds generated'] = [urls.length === 10 && !bad.length ? 'ok' : 'FAIL', urls.length, bad]; audio.sea(false);
  const n = 22050 * 1.2, v = new DataView(new ArrayBuffer(44 + n * 2)); [...'RIFF'].forEach((c, k) => v.setUint8(k, c.charCodeAt(0))); v.setUint32(4, 36 + n * 2, true); [...'WAVEfmt '].forEach((c, k) => v.setUint8(8 + k, c.charCodeAt(0))); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 22050, true); v.setUint32(28, 44100, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); [...'data'].forEach((c, k) => v.setUint8(36 + k, c.charCodeAt(0))); v.setUint32(40, n * 2, true);
  const file = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(new Blob([v], { type: 'audio/wav' })); });
  const D = await import('/src/core/dialogue.ts?probe'), real = window.fetch; window.fetch = async () => new Response(JSON.stringify({ voice: { NPC_003: { si: file }, NPC_006: { si: 'audio/voice/si/missing.mp3', en: file }, NPC_009: { si: 'audio/voice/si/missing.mp3' } } })); await D.loadVoiceMap(); window.fetch = real;
  const time = async id => { const t = performance.now(); await D.speak(D.line(id)); return Math.round(performance.now() - t); };
  const [a, b, c, e] = [await time('NPC_003'), await time('NPC_012'), await time('NPC_009'), await time('NPC_006')];
  out['islander speaks Sinhala, for the length of the file'] = [a > 1000 && a < 1900 ? 'ok' : 'FAIL', a]; out['Portuguese captain speaks English'] = [e > 1000 && e < 1900 ? 'ok' : 'FAIL', e]; out['no voice file: timed subtitle'] = [b > 2200 ? 'ok' : 'FAIL', b]; out['broken file: falls back to subtitle'] = [c > 2200 ? 'ok' : 'FAIL', c]; void src; return out;
})()
