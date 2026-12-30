// Checks the campaign data: every line, speaker, look, zone, codex entry and craft must exist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const load = p => server.ssrLoadModule(p);
const [{ CHAPTERS }, { SCRIPT }, { CODEX }, { LOOKS }, { ZONES }, { GOODS }] = await Promise.all(['chapters', 'script', 'codex', 'looks'].map(n => load(`/src/data/${n}.ts`)).concat(load('/src/world/zones.ts'), load('/src/data/goods.ts')));
const supplied = JSON.parse(readFileSync('src/data/lines.json', 'utf8')), ui = readFileSync('src/ui/ui.ts', 'utf8');
const speakers = new Set([...readFileSync('src/core/dialogue.ts', 'utf8').matchAll(/'?([\w ]+)'?: T\(/g)].map(m => m[1].trim()));
test.after(() => server.close());

test('all references in the campaign resolve', () => {
  const used = new Set();
  for (const c of CHAPTERS) {
    const at = m => `${c.id}: ${m}`, npcs = new Set(c.npcs.map(n => n.id));
    assert.ok(ZONES[c.zone], at(`zone ${c.zone}`));
    assert.equal(npcs.size, c.npcs.length, at('duplicate NPC id'));
    for (const n of c.npcs) { assert.ok(LOOKS[n.look], at(`look ${n.look}`)); n.says?.forEach(l => used.add(l)); }
    for (const f of Object.values(c.groups).flat()) assert.ok(LOOKS[f.look], at(`look ${f.look}`));
    for (const k of c.codex) assert.ok(CODEX[k], at(`codex ${k}`));
    [...c.intro, ...c.outro].forEach(l => used.add(l));
    for (const s of [...c.steps, ...(c.sides ?? []).flatMap(x => { assert.ok(npcs.has(x.giver), at(`giver ${x.giver}`)); return x.steps; })]) {
      s.lines?.forEach(l => used.add(l)); s.choice?.options.forEach(o => o.reply && used.add(o.reply));
      if (s.npc) assert.ok(npcs.has(s.npc), at(`npc ${s.npc}`));
      if (s.group) assert.ok(c.groups[s.group], at(`group ${s.group}`));
      if (s.kind) assert.ok(ui.includes(`${s.kind}: { name: T(`), at(`craft ${s.kind}`));
      if (s.good) assert.ok(GOODS[s.good], at(`good ${s.good}`));
      if (s.name) assert.ok(ZONES[c.zone].place.some(p => p[4]?.name === s.name), at(`prop ${s.name}`));
      assert.ok(s.obj.en && s.obj.si, at('objective text'));
    }
  }
  used.add('NPC_008');
  for (const l of used) assert.ok(supplied[l] ?? SCRIPT[l], `missing line ${l}`);
  assert.deepEqual(Object.keys(supplied).filter(l => !used.has(l)), [], 'supplied lines never played');
  assert.deepEqual(Object.keys(SCRIPT).filter(l => !used.has(l)), [], 'written lines never played');
});
test('every line has both languages and a known speaker', () => {
  for (const [id, l] of Object.entries({ ...supplied, ...SCRIPT })) { assert.ok(l.en && l.si, id); assert.ok(speakers.has(l.speaker), `${id}: ${l.speaker}`); }
});
test('every line has a voice file in Sinhala and English', () => {
  const { voice } = JSON.parse(readFileSync('public/assets/asset-manifest.json', 'utf8')), silent = [];
  for (const id of [...Object.keys(supplied), ...Object.keys(SCRIPT)]) for (const lang of ['si', 'en']) { const f = voice[id]?.[lang]; if (!f || !existsSync('public/' + f) || statSync('public/' + f).size < 2000) silent.push(`${id} ${lang}`); }
  assert.deepEqual(silent, []);
});
test('every region is used by a chapter', () => assert.deepEqual(Object.keys(ZONES).filter(z => !CHAPTERS.some(c => c.zone === z)), []));
test('chapters run in date order', () => { const y = CHAPTERS.map(c => +c.year.match(/\d+/)[0]); assert.deepEqual(y, [...y].sort((a, b) => a - b)); });
