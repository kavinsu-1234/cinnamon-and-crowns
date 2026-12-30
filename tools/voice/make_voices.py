"""Speaks every line of the game in Sinhala and English, on this PC, with open voice models.
Setup:  pip install piper-tts kokoro-onnx, and onnxruntime-directml in place of onnxruntime to use the graphics card   (ffmpeg with rubberband and libopus, and node, on PATH)
Run:    python tools/voice/make_voices.py MODELS [si|en] [LINE_ID ...]   then: npm run manifest
MODELS is a folder holding:
  si.onnx, si.onnx.json        rhasspy/piper-voices  si_LK-google-medium            (women, Sinhala)
  sanjaya.onnx, .json          heyleydotdev/bedub-sinhala-sanjaya, from dialoglk    (man, Sinhala)
  roshan.onnx, .json           heyleydotdev/bedub-sinhala-roshan, from dialoglk     (man, Sinhala)
  kokoro.onnx, voices.bin      thewh1teagle/kokoro-onnx release model-files-v1.0    (English)
  asr_si.onnx, asr_vocab.json  hhettiarachchi/wav2vec2-xls-r-300m-sinhala-onnx      (listens to the Sinhala)
Each Sinhala phrase is spoken up to 16 ways, and the take the recogniser hears best is kept.
These are computer voices, not actors. A recording in resources/voices/ always replaces them."""
import json, os, re, subprocess, sys, zlib
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); OUT = os.path.join(ROOT, 'assets-src', 'voice')
# speaker: Sinhala (voice, semitones, slowness), English (blend of Kokoro voices, speed, semitones)
CAST = {
    'Narrator': (('sanjaya', -.6, 1.08), ('bm_george', .92, -.4)), 'Maya': ((1, 0, 1.02), ('bf_emma*.6+af_heart*.4', .97, 0)), 'Grandfather': (('roshan', -1.8, 1.16), ('bm_lewis*.6+hm_omega*.4', .84, -1.0)),
    'Village elder': ((2, -1.4, 1.12), ('bf_isabella*.5+hf_beta*.5', .87, -1.5)), 'Market woman': ((8, .3, .97), ('hf_alpha*.6+bf_alice*.4', 1.02, 0)), 'Weaver': ((9, -.4, 1.03), ('hf_beta*.5+bf_lily*.5', .95, 0)), 'Dona Catherina': ((4, .2, 1.06), ('bf_isabella*.7+pf_dora*.3', .92, .3)),
    'Coastal merchant': (('roshan', -.5, 1.0), ('bm_fable*.6+hm_psi*.4', .98, -.3)), 'Fisherman': (('sanjaya', .9, 1.03), ('hm_omega*.6+bm_daniel*.4', .97, .4)), 'Scribe': (('roshan', 1.0, 1.0), ('bm_daniel', .98, .3)), 'Captain': (('sanjaya', -1.6, .97), ('am_fenrir*.6+hm_psi*.4', 1.0, -.8)),
    'Farmer': (('roshan', .4, 1.06), ('hm_psi*.7+am_michael*.3', .93, 0)), 'Cinnamon worker': (('sanjaya', .3, 1.06), ('hm_omega*.7+am_puck*.3', .94, -.2)), 'Jaffna archivist': (('roshan', -1.2, 1.08), ('bm_lewis*.4+hm_psi*.6', .90, -.4)), 'Mayadunne': (('sanjaya', -2.2, 1.04), ('am_onyx*.6+hm_omega*.4', .92, -.8)),
    'Friar': (('roshan', .7, 1.09), ('pm_santa*.5+bm_fable*.5', .92, 0)), 'Lascarin': (('sanjaya', 1.4, .98), ('am_puck*.5+hm_psi*.5', 1.0, .5)), 'Drummer': (('roshan', 1.5, .97), ('am_echo*.5+hm_omega*.5', 1.0, .6)), 'Rajasinha II': (('roshan', -2.0, 1.04), ('am_michael*.5+hm_psi*.5', .92, -.9)),
    'Boatman': (('sanjaya', .6, 1.0), ('am_liam*.5+hm_omega*.5', .98, 0)), 'Smith': (('roshan', -1.5, .98), ('am_adam*.5+hm_psi*.5', .97, -1.2)), 'Priest': (('sanjaya', -.2, 1.12), ('hm_omega', .90, -.6)), 'Dharmapala': (('roshan', .2, 1.10), ('bm_daniel*.5+pm_alex*.5', .90, -.2)), 'Monk': (('sanjaya', .1, 1.15), ('hm_psi*.6+bm_george*.4', .87, 0)),
    'Potter': (('roshan', .8, 1.05), ('am_eric*.4+hm_omega*.6', .95, .2)), 'Senarat': (('sanjaya', -1.9, 1.09), ('bm_george*.5+hm_omega*.5', .89, -1.0)), 'Kandyan guard': (('sanjaya', -1.0, .97), ('am_fenrir*.5+hm_omega*.5', .98, -.5)), 'Portuguese captain': (('roshan', -.8, 1.03), ('pm_alex*.8+bm_george*.2', .95, -.5)), 'Temple attendant': (('roshan', 1.2, 1.09), ('hm_psi', .92, .5)),
    'Bhuvanekabahu VII': (('roshan', -1.0, 1.11), ('bm_lewis*.5+hm_omega*.5', .88, -.6)), 'Rajasinha I': (('sanjaya', -2.5, 1.02), ('am_onyx*.7+hm_psi*.3', .93, -1.2)), 'Tamil noble': (('sanjaya', .2, 1.05), ('bm_fable*.4+hm_omega*.6', .93, -.2)), 'Ethirimanna Cinkam': (('roshan', -1.6, 1.05), ('am_michael*.4+hm_omega*.6', .92, -.6)),
    'Vimaladharmasuriya I': (('sanjaya', -1.3, 1.03), ('am_fenrir*.4+hm_psi*.6', .94, -.7)), 'Sankili II': (('sanjaya', -1.8, 1.0), ('am_adam*.4+hm_omega*.6', .96, -.8)), 'Dutch commander': (('roshan', -.2, 1.01), ('am_michael*.6+bm_daniel*.4', .97, -.4)), 'Clerk': (('roshan', 1.7, .98), ('am_liam*.6+bm_fable*.4', 1.0, .5)),
}
# --- text the voices can read
SI_YEARS = {'1521': 'එක්දහස් පන්සිය විසිඑක', '1524': 'එක්දහස් පන්සිය විසිහතර', '1594': 'එක්දහස් පන්සිය අනූහතර', '1619': 'එක්දහස් හයසිය දහනවය', '1630': 'එක්දහස් හයසිය තිහ', '1638': 'එක්දහස් හයසිය තිස්අට', '1656': 'එක්දහස් හයසිය පනස්හය', '1658': 'එක්දහස් හයසිය පනස්අට'}
SI_IN = {'විසිඑක': 'විසිඑකේදී', 'විසිහතර': 'විසිහතරේදී', 'අනූහතර': 'අනූහතරේදී', 'දහනවය': 'දහනවයේදී', 'තිහ': 'තිහේදී', 'තිස්අට': 'තිස්අටේදී', 'පනස්හය': 'පනස්හයේදී', 'පනස්අට': 'පනස්අටේදී'}
def si_text(t):
    def year(m): w = SI_YEARS[m[1]]; return w if not m[2] else next(w[:-len(k)] + v for k, v in SI_IN.items() if w.endswith(k))
    t = re.sub(r'(\d{4})(දී)?', year, t); t = re.sub(r'\s*[—–]\s*', ', ', t); assert not re.search(r'\d', t), t; return t
EN_YEARS = {'1521': 'fifteen twenty-one', '1524': 'fifteen twenty-four', '1594': 'fifteen ninety-four', '1619': 'sixteen nineteen', '1630': 'sixteen thirty', '1638': 'sixteen thirty-eight', '1656': 'sixteen fifty-six', '1658': 'sixteen fifty-eight'}
# sounds of the island names, from the pronunciation guide in the voiceover pack
IPA = {'Kotte': 'kˈɒteɪ', 'Sitawaka': 'siːtˈɑːvəkə', 'Rayigama': 'ɹˈaɪɡəmə', 'Raigama': 'ɹˈaɪɡəmə', 'Danture': 'dˈantuːɹˌeɪ', 'Randeniwela': 'ɹˌʌndɛniːwˈɛlə', 'Gannoruwa': 'ɡˌʌnəʊɹˈuːwə', 'Vijayabahu': 'vˌɪdʒəjəbˈɑːhuː', 'Kusumasana Devi': 'kˌuːsuːmˈɑːsənə dˈeɪviː', 'Dona Catherina': 'dˈəʊnə kˌatəɹˈiːnə', 'Nallur': 'nʌlˈʊə', 'Thanjavur': 'tˈʌndʒɑːvˌʊə', 'Tikiri': 'tˈɪkɪɹi'}
def en_sounds(tok, t):
    t = re.sub(r'\b(\d{4})\b', lambda m: EN_YEARS[m[1]], t).replace('—', ', ').replace('“', '').replace('”', ''); assert not re.search(r'\d', t), t
    names = '|'.join(sorted(IPA, key=len, reverse=True)); parts = [p for p in re.split(rf"((?:{names})(?:['’]s)?)", t) if p.strip()]
    return ' '.join(IPA[n[0]] + 'z' * p.endswith('s') if (n := re.match(rf"(?:{names})(?=$|['’]s$)", p)) else tok.phonemize(p.strip(), 'en-gb') for p in parts).replace(' ,', ',').replace(' .', '.').replace(' ?', '?')

# --- the male Sinhala voices read a romanised spelling
CONS = dict(zip('ඛඨඝඡඣඦඪඬථධඵභඹඳඟඥකගචජඤටඩණතදනපබමයරලවශෂසහළෆ', 'kh ṭh gh ch jh ñj ḍh ṇḍ th dh ph bh mb ṉd ṉg gn k g c j ñ ṭ ḍ ṇ t d n p b m y r l v ś ş s h ḷ f'.split()))
SIGN = {'්': '', 'ා': 'ā', 'ැ': 'æ', 'ෑ': 'ǣ', 'ි': 'i', 'ී': 'ī', 'ු': 'u', 'ූ': 'ū', 'ෙ': 'e', 'ේ': 'ē', 'ෛ': 'ai', 'ො': 'o', 'ෝ': 'ō', 'ෞ': 'au', 'ෘ': 'ṛ', 'ෲ': 'ṝ'}
VOWEL = {'ඓ': 'ai', 'ඖ': 'au', 'ඍ': 'ṛ', 'අ': 'a', 'ආ': 'ā', 'ඇ': 'æ', 'ඈ': 'ǣ', 'ඉ': 'i', 'ඊ': 'ī', 'උ': 'u', 'ඌ': 'ū', 'එ': 'e', 'ඒ': 'ē', 'ඔ': 'o', 'ඕ': 'ō', 'ං': 'ṁ', 'ඃ': 'ḥ'}
def roman(t):
    t = t.replace('\u200d', '').replace('\u200c', ''); out = []
    for i, c in enumerate(t):
        if c in CONS: out.append(CONS[c] + ('' if t[i + 1:i + 2] in SIGN and t[i + 1:i + 2] else 'a'))
        elif c in SIGN: out.append(SIGN[c])
        else: out.append(VOWEL.get(c, c))
    return ''.join(out)
class Male:
    def __init__(s, path):
        import onnxruntime as ort
        s.s = ort.InferenceSession(path + '.onnx', providers=ort.get_available_providers()); c = json.load(open(path + '.json', encoding='utf-8'))['characters']; v = [c['pad'], *c['punctuations'], *c['characters'], c['blank']]; s.ids = {x: i for i, x in enumerate(v)}; s.blank = len(v) - 1; 
    def say(s, t, slow, rng, noise=.35, timing=.4):
        ids = [s.blank]; [ids.extend((s.ids[c], s.blank)) for c in roman(t)]; n = len(ids); f = np.float32 # a blank between all characters, as in training
        return s.s.run(None, {'x': np.array([ids]), 'x_lengths': np.array([n]), 'sdp_noise': rng.standard_normal((1, 2, n), f), 'z_noise': rng.standard_normal((1, 192, n * 24), f), 'noise_scale': np.array(noise, f), 'noise_scale_dp': np.array(timing, f), 'length_scale': np.array(slow, f)})[0].reshape(-1), 22050

class Listener:
    """Counts the sounds a Sinhala speech recogniser hears wrongly. Letters that sound alike today count as the same."""
    ALIKE = str.maketrans('ණළෂඨඪථධඵභඛඝඡඣඥඦෲඞ', 'නලශටඩතදපබකගචජඤජෘං')
    def __init__(s, models):
        import onnxruntime as ort
        s.s = ort.InferenceSession(os.path.join(models, 'asr_si.onnx'), providers=ort.get_available_providers()); s.v = {i: c for c, i in json.load(open(os.path.join(models, 'asr_vocab.json'), encoding='utf-8')).items()}; s.pad = next(i for i, c in s.v.items() if c == '[PAD]')
    def sounds(s, t): return re.sub(r'[^\u0d80-\u0dff]', '', t).translate(s.ALIKE).replace('නැහැ', 'නෑ')
    def wrong(s, x, sr, t):
        n = int(len(x) * 16000 / sr); x = np.interp(np.arange(n) * sr / 16000, np.arange(len(x)), x).astype(np.float32); x = (x - x.mean()) / (x.std() + 1e-7)
        ids = s.s.run(None, {s.s.get_inputs()[0].name: x[None]})[0][0].argmax(-1); h = s.sounds(''.join(s.v[int(c)] for i, c in enumerate(ids) if c != s.pad and (i == 0 or c != ids[i - 1]) and len(s.v[int(c)]) == 1)); t = s.sounds(t); row = list(range(len(h) + 1))
        for i, c in enumerate(t, 1):
            new = [i]
            for j, d in enumerate(h, 1): new.append(min(row[j] + 1, new[-1] + 1, row[j - 1] + (c != d)))
            row = new
        return row[-1] / max(1, len(t))
TAKES = ((.35, .4, 1), (.5, .6, 1.04), (.2, .3, 1.06), (.6, .8, 1), (.35, .4, 1.12), (.5, .3, 1.08), (.3, .7, 1.02), (.45, .5, 1.15))  # noise, timing noise, slowness

def phrases(t):
    """Short pieces come out clearer; very short ones join the next."""
    out = ['']
    for p in re.findall(r'[^.!?,]+[.!?,]*', t): out[-1] += p; out += [''] if len(out[-1].strip()) > 11 or p[-1] != ',' else []
    return [p.strip() for p in out if p.strip()]
def edges(x, sr):
    """Cuts the silence before the first and after the last sound, leaving a short tail."""
    loud = np.flatnonzero(np.abs(x) > .012 * max(1e-6, np.abs(x).max()) + .002); return x[max(0, loud[0] - sr // 50): loud[-1] + sr // 12]
def save(x, sr, semis, path):
    w = sr // 40; r = np.sqrt((x[:len(x) // w * w].reshape(-1, w) ** 2).mean(1)); gain = .1 / r[r > .15 * r.max()].mean()  # same loudness for every speaker
    os.makedirs(os.path.dirname(path), exist_ok=True)
    pitch = f'rubberband=pitch={2 ** (semis / 12):.5f}:pitchq=quality,' if semis else ''
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-af', f'{pitch}volume={gain:.4f},alimiter=limit=.89:level=0', '-c:a', 'libopus', '-b:a', '36k', path], input=x.astype('<f4').tobytes(), check=True)

def main():
    models, *rest = sys.argv[1:]; langs = [a for a in rest if a in ('si', 'en')] or ['si', 'en']; only = {a for a in rest if a not in ('si', 'en')}
    lines = json.loads(subprocess.run(['node', '--no-warnings', '-e', "import('./src/data/script.ts').then(m=>console.log(JSON.stringify({...require('./src/data/lines.json'),...m.SCRIPT})))"], cwd=ROOT, capture_output=True, encoding='utf-8', check=True).stdout)
    m = lambda f: os.path.join(models, f)
    if 'si' in langs:
        from piper_tts import PiperVoice, SynthesisConfig
        women = PiperVoice.load(m('si.onnx')); men = {n: Male(m(n)) for n in ('sanjaya', 'roshan')}; ear = Listener(models)
    if 'en' in langs:
        from kokoro_onnx import Kokoro
        from kokoro_onnx.tokenizer import Tokenizer
        kokoro = Kokoro(m('kokoro.onnx'), m('voices.bin')); tok = Tokenizer()
    for id, l in lines.items():
        if only and id not in only: continue
        (who, semis, slow), (blend, speed, shift) = CAST[l['speaker']]
        for lang in langs:
            if lang == 'si':
                out = []; score = []; rng = np.random.default_rng(zlib.crc32(id.encode()))
                for part in phrases(si_text(l['si'])):
                    best = None
                    for k, (noise, timing, pace) in enumerate(TAKES * 2, 1):
                        if isinstance(who, int): c = list(women.synthesize(part, syn_config=SynthesisConfig(speaker_id=who, length_scale=slow * pace, noise_scale=noise, noise_w_scale=timing))); x, sr = np.concatenate([k.audio_float_array for k in c]), c[0].sample_rate
                        else: x, sr = men[who].say(part, slow * pace, rng, noise, timing)
                        x = edges(x, sr); e = ear.wrong(x, sr, part)
                        if best is None or e < best[0]: best = e, x
                        if best[0] <= .01 * k: break  # the longer it takes, the less we ask
                    score.append(best[0]); out += [best[1], np.zeros(int(sr * (.12 if part[-1] == ',' else .3)))]
                x = np.concatenate(out[:-1])
            else:
                style = sum(kokoro.get_voice_style(v.split('*')[0]) * float((v.split('*') + [1])[1]) for v in blend.split('+')).astype(np.float32)
                x, sr = kokoro.create(en_sounds(tok, l['en']), voice=style, speed=speed, is_phonemes=True); x = edges(x, sr); semis = shift
            save(x, sr, semis, os.path.join(OUT, lang, id + '.ogg')); print(lang, id, l['speaker'], f'{len(x) / sr:.1f} s', f'misheard {np.mean(score):.0%}' if lang == 'si' else '', flush=True)
if __name__ == '__main__': main()
