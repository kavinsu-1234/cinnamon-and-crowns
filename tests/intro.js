// Every chapter's introduction film: clear camera views, title gone in time, one sentence at a time, and control handed back. Run: node scripts/play.mjs eval tests/intro.js
(async () => {
  const w = ms => new Promise(r => setTimeout(r, ms)), out = {}, el = s => document.querySelector(s), ids = ['c1506', 'c1518', 'c1521', 'c1545', 'c1562', 'c1565', 'c1580', 'c1591', 'c1593', 'c1594', 'c1597', 'c1617', 'c1619', 'c1630', 'c1638a', 'c1638b', 'c1640', 'c1641', 'c1656', 'c1658'];
  for (const id of ids) {
    void game.startChapter(id); for (let i = 0; i < 700 && !(game.mode === 'play' && game.chapter?.id === id); i++) await w(20); await w(120); const c = game.cine; if (!c) { out[id] = 'FAIL no film'; continue; }
    const score = c.shots.map(s => c.score(s)), p = game.cam.position, bad = []; if (score[0] < 8 || score.slice(0, 4).some(s => s < 7)) bad.push('blocked view ' + score.map(s => s.toFixed(1))); if (!p.toArray().every(Number.isFinite)) bad.push('camera lost');
    if (id === 'c1562') { await w(1500); if (el('.subs').querySelectorAll('span.on').length !== 1) bad.push('sentences'); if (+getComputedStyle(el('.card')).opacity < .9) bad.push('title missing'); await w(3000); if (+getComputedStyle(el('.card')).opacity > .05) bad.push('title still there'); }
    for (let i = 0; i < 200 && game.cine; i++) { game.ui.skip(); await w(25); } await w(60); if (game.cine || Math.abs(game.cam.fov - 58) > .01 || !el('.card').hidden || el('#ui').classList.contains('film') || !game.main?.step || !game.input.enabled) bad.push('no hand-over');
    out[id] = bad.length ? 'FAIL ' + bad.join(', ') : 'ok ' + c.shots.length + ' shots';
  }
  return out;
})()
