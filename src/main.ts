import './ui/style.css';
import { Game } from './game';
import { loadVoiceMap } from './core/dialogue';
import { loadSettings, settings } from './core/settings';
import { loadAssets } from './engine/assets';
import { RAPIER } from './engine/physics';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const returning = await loadSettings();
let game: Game | undefined;
try {
  game = new Game(canvas); game.ui.lang();
  if (!returning) { // first visit: integrated graphics start on Low
    const gl = game.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (/Intel|SwiftShader|Basic Render/i.test(String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))) settings.quality = 'low';
  } game.ui.loading(0);
  await Promise.all([RAPIER.init(), loadVoiceMap(), loadAssets(f => game!.ui.loading(f))]);
  await game.boot();
  if (new URLSearchParams(location.search).has('debug')) { const { auto } = await import('./debug'); Object.assign(window, { game, auto: (o?: object) => auto(game!, o) }); }
} catch (e) {
  console.error(e);
  const msg = canvas.getContext('webgl2') || game ? `Loading failed: ${(e as Error).message}. Reload the page to try again.` : 'This game needs WebGL 2. Turn on hardware acceleration in your browser settings, then reload.';
  if (game) game.ui.fatal(msg); else document.getElementById('ui')!.textContent = msg;
}
