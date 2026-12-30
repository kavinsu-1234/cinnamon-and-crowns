import test from 'node:test';
import assert from 'node:assert/strict';
import { matchVoice, parseCsv } from '../scripts/build-manifest.mjs';

const ids = ['C01_1', 'C01_12', 'S_pot', 'OP_002', 'NPC_001', 'NPC_012', 'HIST_1656_58'];

test('csv keeps quoted commas, quotes and newlines', () => {
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n1,"x, ""y""\nz"\r\n'), [{ a: '1', b: 'x, "y"\nz' }]);
});

test('recordings map to the right line and language', () => {
  assert.deepEqual(matchVoice('voices/si/OP_002.mp3', ids), { id: 'OP_002', lang: 'si' });
  assert.deepEqual(matchVoice('voices\\HIST_1656_58_en.wav', ids), { id: 'HIST_1656_58', lang: 'en' });
  assert.deepEqual(matchVoice('voices/si/s_pot.mp3', ids), { id: 'S_pot', lang: 'si' });
  assert.deepEqual(matchVoice('voices/en/C01_12.wav', ids), { id: 'C01_12', lang: 'en' });
  assert.deepEqual(matchVoice('voices/English/npc_012-take2.ogg', ids), { id: 'NPC_012', lang: 'en' });
});

test('ambiguous recordings are rejected, not guessed', () => {
  assert.equal(matchVoice('voices/OP_002.mp3', ids), null); // no language
  assert.equal(matchVoice('voices/si/en/OP_002.mp3', ids), null); // both languages
  assert.equal(matchVoice('voices/si/OP_0021.mp3', ids), null); // unknown ID
});
