// Drives the game in a separate Chrome or Edge with a throwaway profile (no extra dependencies).
//   node scripts/play.mjs chapters c1506,c1518      play chapters through and report problems
//   node scripts/play.mjs shots shots.json out/      photograph chapters: [{name, chapter, step?, view?: [x,y,z, lookx,looky,lookz], js?}]
//   node scripts/play.mjs sides c1506,c1518         play the side missions of those chapters
//   node scripts/play.mjs smoke                     first minutes with real mouse and keyboard, no debug hooks
//   node scripts/play.mjs perf --size=1920x1080     frame rates for all three profiles in four heavy scenes
//   node scripts/play.mjs eval file.js [shot.png]   run a script in the page, optionally take a screenshot
// Options: --url=http://localhost:5173/ --browser=edge --size=1280x720 --gpu=low (integrated) --quality=low|medium|high
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2), opt = (k, d) => args.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d, [mode, a1, a2] = args.filter(a => !a.startsWith('--'));
const exe = opt('browser') === 'edge' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = mkdtempSync(join(tmpdir(), 'cc-play-')), size = opt('size', '1280x720').replace('x', ',');
const child = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${size}`, '--no-first-run', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync', opt('gpu') === 'low' ? '--force_low_power_gpu' : '--force_high_performance_gpu', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const problems = []; let ws, id = 0; const pending = new Map();
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const n = ++id; pending.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
async function main() {
  const url = await new Promise((res, rej) => { let s = ''; child.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) res(m[0]); }); child.on('exit', () => rej(new Error('Browser closed early'))); setTimeout(() => rej(new Error('Browser did not start')), 15000); });
  ws = new WebSocket(url); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = e => { // X3595 is a harmless Direct3D compiler note from the light-shaft shader
    const m = JSON.parse(e.data); if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); return; }
    if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type) && !m.params.args.some(a => String(a.value).includes('X3595'))) problems.push(m.params.args.map(a => a.value ?? a.description).join(' ').slice(0, 600));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
  };
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId: S } = await send('Target.attachToTarget', { targetId, flatten: true });
  await Promise.all(['Runtime.enable', 'Log.enable', 'Page.enable'].map(m => send(m, {}, S)));
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }, S); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const shot = async f => writeFileSync(f, Buffer.from((await send('Page.captureScreenshot', { format: 'png' }, S)).data, 'base64'));
  if (mode === 'smoke') {
    const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (x, what, ms = 20000) => { for (const t = Date.now(); !(await ev(x).catch(() => false));) { if (Date.now() - t > ms) throw new Error('Timed out: ' + what); await wait(80); } };
    const mouse = (type, x, y, o = {}) => send('Input.dispatchMouseEvent', { type, x, y, ...o }, S), click = async (x, y) => { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, { button: 'left', clickCount: 1 }); await mouse('mouseReleased', x, y, { button: 'left', clickCount: 1 }); };
    const key = (type, code, k) => send('Input.dispatchKeyEvent', { type, code, key: k ?? code }, S), tap = async (c, k) => { await key('keyDown', c, k); await wait(60); await key('keyUp', c, k); }, leaf = async n => { const p = await ev(`(() => { const r = document.querySelectorAll('.leaf')[${n}].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`); await click(...p); };
    let bad = 0; const check = (n, ok, v = '') => { bad += ok ? 0 : 1; console.log(ok ? 'ok  ' : 'FAIL', n, v); }, marker = () => ev(`[document.querySelector('.marker').style.transform, document.querySelector('.marker').textContent]`);
    await send('Page.navigate', { url: opt('url', 'http://localhost:5173/') }, S); await until(`document.querySelector('.leaf')`, 'main menu', 120000); check('main menu', true, await ev(`[...document.querySelectorAll('.leaf')].map(b => b.textContent).join(', ')`)); await wait(900);
    await leaf(0); await until(`!document.querySelector('.subs').hidden`, 'opening narration'); check('narration starts', true); for (let i = 0; i < 12 && await ev(`document.querySelector('.hud').hidden`); i++) { await tap('KeyE', 'e'); await wait(250); } await until(`!document.querySelector('.hud').hidden && !document.querySelector('.marker').hidden`, 'HUD'); await wait(900);
    const c = [500, 300]; await click(...c); await wait(400); check('pointer locks on click', await ev('!!document.pointerLockElement')); const m0 = await marker(); for (let i = 1; i <= 12; i++) await mouse('mouseMoved', c[0] - i * 16, c[1]); await wait(500); const m1 = await marker(); check('mouse turns the camera', m0[0] !== m1[0], `${m0[0]} -> ${m1[0]}`);
    const state = () => ev(`JSON.stringify({ menu: document.querySelector('.menu').hidden ? '' : document.querySelector('.menu').className + ' ' + document.querySelector('.menu h2')?.textContent, subs: !document.querySelector('.subs').hidden, lock: !!document.pointerLockElement, focus: document.hasFocus(), stamina: document.querySelector('.bar.st i').style.width, prompt: document.querySelector('.prompt').hidden ? '' : document.querySelector('.prompt').textContent })`); if (opt('trace')) console.log('     before W', await state());
    await key('keyDown', 'KeyW', 'w'); await wait(1300); if (opt('trace')) console.log('     during W', await state()); await key('keyUp', 'KeyW', 'w'); const m2 = await marker(); check('W walks', m1[1] !== m2[1], `${m1[1]} -> ${m2[1]}`); await tap('Escape'); await wait(400); if (!(await ev(`!document.querySelector('.menu').hidden`))) { await ev('document.exitPointerLock()'); await wait(400); } check('Escape pauses', await ev(`document.querySelector('.menu.small h2')?.textContent === 'Paused'`)); if (a1) await shot(a1);
    await send('Page.reload', {}, S); await wait(500); await until(`document.querySelector('.leaf')`, 'menu after reload'); check('Continue offered after reload', await ev(`document.querySelector('.leaf').textContent === 'Continue'`)); await wait(900); await leaf(0); await until(`!document.querySelector('.hud').hidden`, 'continue'); check('Continue resumes', await ev(`document.querySelector('.objective').textContent.length > 5`), await ev(`document.querySelector('.objective').textContent`)); check('no console errors', !problems.length, [...new Set(problems)].slice(0, 4).join(' | ')); return bad;
  }
  const t0 = Date.now(); await send('Page.navigate', { url: opt('url', 'http://localhost:5173/') + '?debug' }, S);
  for (let i = 0; ; i++) { if (await ev('!!window.game && game.mode === "menu"').catch(() => false)) break; if (i > 200) throw new Error('Game did not reach the menu: ' + await ev('document.body.innerText').catch(() => '')); await new Promise(r => setTimeout(r, 100)); }
  console.log(`menu in ${((Date.now() - t0) / 1000).toFixed(1)} s on`, await ev(`(() => { const g = game.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); })()`));
  if (opt('quality')) await ev(`(async () => { const { settings } = await import('/src/core/settings.ts').catch(() => ({ settings: game.settings })); settings.quality = '${opt('quality')}'; game.applySettings(); })()`);
  let bad = 0;
  if (mode === 'chapters' || mode === 'sides') for (const c of a1.split(',')) { const n = problems.length, r = await ev(`auto({ chapter: '${c}', limit: 45000, sides: ${mode === 'sides'} })`), all = [...r.problems, ...problems.slice(n)]; bad += all.length ? 1 : 0; console.log(all.length ? 'FAIL' : 'ok  ', c, `${r.steps} steps ${(r.ms / 1000).toFixed(1)} s`, ...all); }
  else if (mode === 'perf') for (const [c, step] of [['c1506', 0], ['c1565', 0], ['c1594', 1], ['c1638a', 2]]) for (const q of ['low', 'medium', 'high']) console.log(c.padEnd(7), q.padEnd(7), JSON.stringify(await ev(`(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), was = game.main; if (game.settings.quality !== '${q}' || game.chapter?.id !== '${c}') { game.settings.quality = '${q}'; game.applySettings(); game.startChapter('${c}', ${step}); while (game.main === was || game.mode !== 'play' || !game.main?.step) { game.ui.skip(); await w(30); } } const heal = setInterval(() => game.player.health = 100, 100); await w(900); game.resetStats(); await w(2600); clearInterval(heal); return { ...game.stats(), buffer: game.renderer.domElement.width + 'x' + game.renderer.domElement.height }; })()`)));
  else if (mode === 'shots') for (const s of JSON.parse(readFileSync(a1, 'utf8'))) {
    await ev(`(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); game.view = null; if (game.chapter?.id !== '${s.chapter}' || ${s.step ?? 0} !== game.main?.i) { game.startChapter('${s.chapter}', ${s.step ?? 0}); await w(300); while (game.mode !== 'play' || game.chapter?.id !== '${s.chapter}' || !game.main?.step) { game.ui.skip(); await w(30); } } game.view = ${JSON.stringify(s.view ?? null)}; ${s.js ?? ''}; for (const q of ['.hud', '.toasts', '.perf']) document.querySelector(q).style.opacity = ${s.view ? 0 : 1}; await w(900); })()`);
    await shot(join(a2, s.name + '.png')); console.log(s.name, JSON.stringify(await ev('(async () => { game.resetStats(); await new Promise(r => setTimeout(r, 1200)); return game.stats(); })()')));
  }
  else { const r = await ev(readFileSync(a1, 'utf8')); console.log(typeof r === 'string' ? r : JSON.stringify(r, null, 1)); if (a2) await shot(a2); if (problems.length) console.log('CONSOLE', [...new Set(problems)].slice(0, 8)); }
  if (mode === 'shots' && problems.length) console.log('CONSOLE', [...new Set(problems)].slice(0, 6));
  return bad;
}
const stop = async code => { child.kill(); await new Promise(r => setTimeout(r, 400)); try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the OS clears temp files later */ } process.exit(code); };
main().then(bad => stop(bad ? 1 : 0), e => { console.error('ERROR', e.message, problems.slice(0, 5)); return stop(1); });
