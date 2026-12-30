# Cinnamon & Crowns: The Island Between Empires

A third-person historical adventure for desktop browsers, set in Sri Lanka between 1506 and 1658. Maya reads her grandfather's ola-leaf manuscripts, and each one opens a memory of the Portuguese period.

20 chapters, 16 regions, 13 side missions, 31 codex entries, English and Sinhala text. It runs as a static site with no server.

## Run it

Needs Node 20.19+ or 22.12+.

```
npm install
npm run dev        # development, http://localhost:5173
npm run build      # production build in dist/
npm run preview    # serve dist/, http://localhost:4173
npm test           # data and manifest checks
```

**Laptops with two graphics chips:** Chrome and Edge often pick the slower one. In Windows, open Settings > System > Display > Graphics, add your browser, and choose High performance. On integrated graphics, use the Low setting. The game also lowers its own sharpness for a while if frames run slow.

## Controls

| Action | Key | Gamepad |
|---|---|---|
| Move, look | WASD, mouse | Sticks |
| Sprint, jump, sneak | Shift, Space, C | L3, A, B |
| Interact, skip a line | E | X |
| Attack, block or parry, dodge | Left mouse, right mouse, Q | RT, LT, Y |
| Change weapon | R | RB |
| Map, journal, inventory | M, J, I | D-pad up, Back, D-pad down |
| Rewind mission, skip mission | [, ] or the buttons at the top right | |

Skip ends the mission and keeps its rewards. Rewind restarts it; at the very start it goes back one mission. While the mouse is captured, use the keys, or press Escape and click.

Keys can be changed in Settings. Block just before a blow lands to parry. A strike from behind on a guard who has not noticed you does triple damage.

## Voices and sound

The game plays the sea (on the coast) and speech, nothing else. Footsteps, blades and other action sounds are off; raise **Action sounds** in Settings to hear them.

Every line has a voice file in Sinhala and in English. The voices are computer-generated, not actors, and play without an internet connection. By default all text and instructions are English; islanders and the narrator speak Sinhala with English subtitles, and the Portuguese and Dutch speak English. The text, voice and subtitle languages can each be changed in Settings.

### Add recordings

A recording always replaces the computer voice for that line. Put files under `resources/voices/` with the language and line ID in the path, such as `resources/voices/si/OP_002.mp3`, then run `npm run manifest` and rebuild. Line IDs are in the CSV and in `src/data/script.ts`.

### Regenerate the computer voices

After changing a line in `src/data/script.ts`, regenerate its two files, then run `npm run manifest`. `tools/voice/make_voices.py` lists the free models to download (four that speak and one that listens) and holds the voice chosen for each character.

```powershell
python tools/voice/make_voices.py C:\path\to\models C01_1
```

## Deploy

Live at https://cinnamon-and-crowns.vercel.app

The site is static, needs no server and has no API keys. Publish the current folder with:

```powershell
npx.cmd vercel deploy --prod
```

To publish on every push instead, install [Vercel's GitHub app](https://github.com/apps/vercel) for this repository and run `npx.cmd vercel git connect`. Any other static host works too: build with `npm run build` and upload `dist/`.

## Project layout

| Path | Contents |
|---|---|
| `src/data/` | Chapters, dialogue, codex, costumes, goods |
| `src/world/` | Regions, terrain, water, sky |
| `src/game/` | Player, camera, AI, combat, missions |
| `src/engine/`, `src/core/` | Rendering assets, physics, input, audio, saves |
| `tools/blender/` | Scripts that build every model and texture |
| `tools/voice/` | Script that speaks every line |
| `assets-src/` | Generated voice files and raw Blender exports, plus the free human, motion and animation data they are built from |
| `resources/` | Supplied originals, never modified |

### Rebuild the art

Needs Blender 5.3 and ffmpeg. Everything it reads is already in `assets-src/`.

```
blender -b --factory-startup --python tools/blender/textures.py     # surfaces, leaves, flowers
blender -b --factory-startup --python tools/blender/skin.py         # skin, eyes, hair strands
blender -b --factory-startup --python tools/blender/retarget.py     # motion capture onto the game skeleton
blender -b --factory-startup --python tools/blender/characters.py   # people and costumes (about a minute)
blender -b --factory-startup --python tools/blender/kit.py          # buildings, ships, props
node scripts/build-trees.mjs                                        # trees
node scripts/optimize-assets.mjs
```

To add a face, add a line to `HEADS` in `characters.py`, then use its name in `src/data/looks.ts`.

### Test by playing

With a server running, `scripts/play.mjs` drives a separate Chrome or Edge with a temporary profile:

```
node scripts/play.mjs smoke                       # first minutes with real mouse and keyboard
node scripts/play.mjs chapters c1506,c1518        # play whole chapters
node scripts/play.mjs sides c1593                 # play side missions
node scripts/play.mjs perf --size=1920x1080       # frame rates
node scripts/play.mjs eval tests/gameplay-a.js    # movement and physics
node scripts/play.mjs eval tests/gameplay-b.js    # combat, stealth, sailing, saves
```

Adding `?debug` to the address shows frame statistics and unlocks every chapter.

## Documents

[Resource inventory](docs/RESOURCE_INVENTORY.md) · [Asset gaps](docs/ASSET_GAPS.md) · [Historical research](docs/HISTORICAL_RESEARCH.md) · [Performance](docs/PERFORMANCE_REPORT.md) · [QA](docs/QA_REPORT.md) · [Third-party notices](docs/THIRD_PARTY_NOTICES.md)
