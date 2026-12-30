import { Howl } from 'howler';
import supplied from '../data/lines.json';
import { SCRIPT } from '../data/script';
import { audio } from './audio';
import { settings } from './settings';
import { T, type Text } from './i18n';

export interface Line { id: string; speaker: string; en: string; si: string }
/** Voice files found by the manifest build: line ID -> language -> URL. */
let voice: Record<string, Partial<Record<'si' | 'en', string>>> = {};
export async function loadVoiceMap() {
  try { voice = (await (await fetch('assets/asset-manifest.json')).json()).voice ?? {}; } catch (e) { console.warn('No voice manifest; using subtitles only', e); }
}
export function line(id: string): Line {
  const l = (supplied as Record<string, { speaker: string; en: string; si: string }>)[id] ?? SCRIPT[id];
  if (!l) throw new Error(`Unknown dialogue line "${id}"`);
  return { id, speaker: l.speaker, en: l.en, si: l.si };
}
export const SPEAKERS: Record<string, Text> = {
  Narrator: T('Narrator', 'කථකයා'), Maya: T('Maya', 'මායා'), Grandfather: T('Grandfather', 'සීයා'), 'Village elder': T('Village elder', 'ගම්මුලාදෑනිය'), 'Cinnamon worker': T('Cinnamon worker', 'කුරුඳු කම්කරුවා'),
  'Coastal merchant': T('Merchant', 'වෙළෙන්දා'), 'Kandyan guard': T('Kandyan guard', 'උඩරට මුරකරුවා'), 'Jaffna archivist': T('Jaffna archivist', 'යාපනයේ ලේඛනාරක්ෂක'), 'Portuguese captain': T('Portuguese captain', 'පෘතුගීසි කපිතාන්'),
  Fisherman: T('Fisherman', 'ධීවරයා'), 'Market woman': T('Market woman', 'වෙළෙඳ කාන්තාව'), 'Temple attendant': T('Temple attendant', 'විහාර සේවකයා'), Boatman: T('Boatman', 'ඔරුකරු'),
  Scribe: T('Court scribe', 'රාජ ලේඛකයා'), Monk: T('Monk', 'භික්ෂුව'), Priest: T('Temple priest', 'කෝවිල් පූජකයා'), Friar: T('Friar', 'පියතුමා'), Lascarin: T('Lascarin', 'ලස්කිරිඤ්ඤ'), Captain: T('War captain', 'සෙන්පතියා'), Drummer: T('Drummer', 'බෙර වාදකයා'),
  Potter: T('Potter', 'කුඹල්කරු'), Weaver: T('Weaver', 'වියන්නිය'), Smith: T('Smith', 'ආචාරියා'), Farmer: T('Farmer', 'ගොවියා'), Clerk: T('Dutch clerk', 'ඕලන්ද ලිපිකරු'),
  'Bhuvanekabahu VII': T('Bhuvanekabahu VII', 'හත්වන බුවනෙකබාහු'), Mayadunne: T('Mayadunne', 'මායාදුන්නේ'), 'Rajasinha I': T('Rajasinha I', 'පළමුවන රාජසිංහ'), Dharmapala: T('Dharmapala', 'ධර්මපාල'), 'Vimaladharmasuriya I': T('Vimaladharmasuriya I', 'පළමුවන විමලධර්මසූරිය'),
  'Dona Catherina': T('Dona Catherina', 'දෝන කතරිනා'), Senarat: T('Senarat', 'සෙනරත්'), 'Rajasinha II': T('Rajasinha II', 'දෙවන රාජසිංහ'), 'Ethirimanna Cinkam': T('Ethirimanna Cinkam', 'එතිරිමන්න සිංගම්'), 'Sankili II': T('Sankili II', 'දෙවන සංකිලි'),
  'Dutch commander': T('Dutch commander', 'ඕලන්ද අණදෙන නිලධාරියා'), 'Tamil noble': T('Tamil noble', 'දෙමළ රදළයා'),
};
/** They speak English; islanders and the narrator speak Sinhala. */
const EUROPEANS = new Set(['Portuguese captain', 'Friar', 'Dutch commander', 'Clerk']);
let current: { stop: () => void } | null = null;
const readTime = (s: string) => Math.max(2.2, 1.1 + s.length * .058);

/** Plays one line: its voice file if there is one, otherwise a timed subtitle. paced() hears how many seconds it lasts. */
export function speak(l: Line, paced?: (sec: number) => void): Promise<void> {
  current?.stop();
  return new Promise(resolve => {
    let done = false, timer = 0, howl: Howl | undefined;
    const finish = () => { if (done) return; done = true; clearTimeout(timer); howl?.unload(); audio.duck(false); current = null; resolve(); };
    const timed = () => { const sec = readTime(l[settings.subs === 'off' ? settings.ui : settings.subs]); timer = window.setTimeout(finish, sec * 1000); paced?.(sec); };
    current = { stop: finish }; audio.duck(true);
    const src = voice[l.id]?.[settings.speech !== 'cast' ? settings.speech : EUROPEANS.has(l.speaker) ? 'en' : 'si'];
    if (!src) return timed();
    howl = new Howl({ src: [src], volume: settings.dialogue, onplay: () => paced?.(howl!.duration()), onend: finish, onloaderror: timed, onplayerror: timed }); howl.play();
  });
}
export const skipLine = () => current?.stop();
