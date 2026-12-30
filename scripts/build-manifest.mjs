// Scans resources/ (read-only), maps recordings to line IDs, writes the asset manifest and dialogue data.
// Drop recordings anywhere under resources/voices/ named with language and line ID,
// e.g. si/OP_002.mp3 or OP_002_en.wav, then re-run: npm run manifest
// Lines without a recording use the computer-generated clip in assets-src/voice/ (made by tools/voice/make_voices.py).
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const AUDIO = new Set(['.mp3', '.ogg', '.wav', '.m4a', '.webm', '.flac']);
const MODEL = new Set(['.glb', '.gltf', '.fbx', '.obj', '.blend']);
const IMAGE = new Set(['.png', '.jpg', '.jpeg', '.webp']);

export function parseCsv(text) {
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  if (cell || rows.at(-1).length) rows.at(-1).push(cell); else rows.pop();
  const [head, ...body] = rows;
  return body.map(r => Object.fromEntries(head.map((h, i) => [h.replace(/^\uFEFF/, ''), r[i] ?? ''])));
}

// Longest ID wins so HIST_1656_58 is never mistaken for a shorter ID.
export function matchVoice(path, ids) {
  const p = path.replaceAll('\\', '/');
  const stem = basename(p, extname(p)).toUpperCase();
  const id = [...ids].sort((a, b) => b.length - a.length)
    .find(i => new RegExp(`(^|[^A-Z0-9])${i.toUpperCase()}($|[^A-Z0-9])`).test(stem));
  const tokens = p.toLowerCase().split(/[^a-z]+/);
  const si = tokens.some(t => ['si', 'sin', 'sinhala'].includes(t));
  const en = tokens.some(t => ['en', 'eng', 'english'].includes(t));
  return id && si !== en ? { id, lang: si ? 'si' : 'en' } : null;
}

const walk = dir => readdirSync(dir, { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);

function main() {
  const files = walk(join(root, 'resources'));
  const rel = f => relative(root, f).replaceAll('\\', '/');
  const csvs = files.filter(f => extname(f).toLowerCase() === '.csv');
  const lines = csvs.flatMap(f => parseCsv(readFileSync(f, 'utf8'))).filter(r => r.Line_ID);
  const written = [...readFileSync(join(root, 'src/data/script.ts'), 'utf8').matchAll(/\['([CS]\w*_\w+)', '/g)].map(m => m[1]); // lines added for the game
  const ids = [...lines.map(l => l.Line_ID), ...written];
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dupes.length) throw new Error(`Duplicate line IDs: ${dupes}`);

  const voice = {}, unmatched = [];
  const out = join(root, 'public/audio/voice');
  rmSync(out, { recursive: true, force: true }); // generated copies only; originals stay in resources/
  for (const f of files.filter(f => AUDIO.has(extname(f).toLowerCase()))) {
    const m = matchVoice(relative(join(root, 'resources'), f), ids);
    if (!m || voice[m.id]?.[m.lang]) { unmatched.push(rel(f)); continue; }
    const url = `audio/voice/${m.lang}/${m.id}${extname(f).toLowerCase()}`;
    mkdirSync(join(out, m.lang), { recursive: true });
    copyFileSync(f, join(root, 'public', url));
    (voice[m.id] ??= {})[m.lang] = url;
  }

  const recorded = lang => ids.filter(i => voice[i]?.[lang]).length, coverage = { lines: ids.length, recorded: { si: recorded('si'), en: recorded('en') }, generated: { si: 0, en: 0 } };
  for (const lang of ['si', 'en']) for (const id of ids) {
    const f = join(root, 'assets-src/voice', lang, id + '.ogg'); if (voice[id]?.[lang] || !existsSync(f)) continue;
    const url = `audio/voice/${lang}/${id}.ogg`; mkdirSync(join(out, lang), { recursive: true }); copyFileSync(f, join(root, 'public', url)); (voice[id] ??= {})[lang] = url; coverage.generated[lang]++;
  }

  const pick = set => files.filter(f => set.has(extname(f).toLowerCase())).map(f => ({ path: rel(f), bytes: statSync(f).size }));
  const manifest = {
    conceptArt: pick(IMAGE),
    suppliedModels: pick(MODEL),
    voice,
    voiceCoverage: coverage,
    unmatchedAudio: unmatched,
  };
  mkdirSync(join(root, 'public/assets'), { recursive: true });
  writeFileSync(join(root, 'public/assets/asset-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  mkdirSync(join(root, 'src/data'), { recursive: true });
  writeFileSync(join(root, 'src/data/lines.json'), JSON.stringify(Object.fromEntries(lines.map(l => [l.Line_ID, {
    speaker: l.Speaker, section: l.Section, si: l.Sinhala, en: l.English, cue: l.Sound_Cue,
  }])), null, 2) + '\n');
  console.log(manifest.voiceCoverage, `images ${manifest.conceptArt.length}, models ${manifest.suppliedModels.length}, unmatched audio ${unmatched.length}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
