// With default settings: every text on screen is English, and each speaker's file is in the right language. Run: node scripts/play.mjs eval tests/language.js
(async () => {
  const w = ms => new Promise(r => setTimeout(r, ms)), found = new Set(), played = {}, sinhala = /[\u0d80-\u0dff]+/g, out = {}, H = window.Howler;
  const scan = where => { for (const s of document.body.innerText.match(sinhala) ?? []) if (s !== 'සිංහල') found.add(`${where}: ${s}`); };
  const listen = () => { for (const h of H._howls) { const m = /voice\/(si|en)\/(\w+)\.ogg/.exec([].concat(h._src).join()); if (m) played[m[2]] = m[1]; } };
  const u = game.ui, menu = () => u.main(); for (const [n, f] of [['main', menu], ['settings', () => u.settings(menu)], ['codex', () => u.codex(menu)], ['chapters', () => u.chapters()], ['credits', () => u.credits()]]) { f(); await w(60); scan(n); }
  for (const c of ['c1506', 'c1580', 'c1638b', 'c1656']) {
    const was = game.main; void game.startChapter(c); for (let i = 0; i < 400 && (game.main === was || game.mode !== 'play' || !game.main?.step); i++) { scan(c); listen(); if (i % 6 === 5) u.skip(); await w(40); }
    await w(300); scan(c); for (const k of ['KeyM', 'KeyJ', 'KeyI']) { game.input.enabled = true; dispatchEvent(new KeyboardEvent('keydown', { code: k })); await w(150); dispatchEvent(new KeyboardEvent('keyup', { code: k })); await w(150); scan(c + ' ' + k); u.close(false); await w(80); }
  }
  out['English text everywhere'] = [found.size ? 'FAIL' : 'ok', [...found].slice(0, 12)]; out['spoken'] = played; return out;
})()
