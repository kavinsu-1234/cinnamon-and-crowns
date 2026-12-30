# QA report

Tested 2026-12-30 on Windows 11 with Chrome and Edge, GTX 1650. Unless noted, every result is from the final production build.

## Results

| Check | How | Result |
|---|---|---|
| Campaign data | `npm test`: every line, speaker, costume, region, codex entry and craft resolves | 8 of 8 pass |
| 20 chapters, start to finish | Test driver, first ten in Chrome, last ten in Edge | 20 of 20 pass, no console errors |
| 13 side missions | Test driver, 8 in Chrome and 5 in Edge | 13 of 13 pass |
| First run | Real mouse and keyboard: new game, skip, look, walk, pause, reload, continue | 9 of 9 pass in Chrome and in Edge |
| Movement, physics, faces | Real key events: walk, sprint, jump, stairs, walls, jetty, crate, hinged gate; blinking, speech, gaze, planted feet | 18 of 18 pass |
| Combat, stealth, sailing, trade, saves | Real input events | 16 of 16 pass |
| Sound | Only the sea is created with default settings; all 10 sounds decode at an audible level; recording, missing and broken-file paths | Pass (development server) |
| Voice files, English | All 137 made; 125 transcribed by speech recognition and compared with the script | Median letter error 0%, worst 22% (one line) |
| Voice files, Sinhala | Each phrase spoken up to 16 ways; the clearest kept, judged by one recogniser and spot-checked by another | Misheard letters per line, on average: 9.6% before, 7.0% now; lines above 15%: 23 before, 7 now. The second recogniser, on 24 lines: 16.3% before, 13.3% now. A listener is still needed |
| Skip and rewind | `tests/missions.js`: keys, clicks, pause menu, in mid-conversation, during an introduction, first and last mission | 12 of 12 pass in Chrome and in Edge |
| Introductions | `tests/intro.js`: 20 films, clear views, title fades, one sentence at a time, control handed back | 20 of 20 pass |
| Language | `tests/language.js` and `tests/audio.js`: on-screen text is English, islanders and narrator speak Sinhala, Portuguese speak English | Pass |

The chapter driver uses the real mission, dialogue and combat code but teleports between objectives and strikes enemies directly. It proves that chapters can be completed, not that they are well paced or fairly balanced.

## Bugs found and fixed

Found while adding the mission buttons:

- A conversation cut short by restarting or quitting let the old mission carry on in the background, where it could finish the next one.
- Two mission changes within half a second stopped the game.

Found while making the introductions:

- The Dutch envoy in Kandy stood inside a pillar, and the friar at Galle inside a door.
- On a PC with Windows animation effects turned off, the chapter title would not have faded.

Found while adding the realistic people and scenery:

- Guards could see through a solid fence when the sight line met a crack between two stakes. They now need a clear view of most of the body.
- The map drew the whole tank region as water.
- Skin showed through long skirts when running, and through clothing at the shoulders.
- Lamp light burned out one evening scene.

Found earlier:

- Narration could not be skipped although the screen offered it.
- Continuing at the first step replayed the introduction.
- Boats were launched on dry sand and could not move.
- Stairs blocked the player; a step-climbing check was added.
- Quest characters could run away from a fight and become unreachable.
- Walls, roofs and leaves had swapped materials after optimisation.

## Not tested

- **Gamepad**: written to the standard mapping, never tried with hardware.
- **By ear**: nobody has listened to the sea or judged how the computer voices pronounce Sinhala, names and years. The clips were checked only by speech-recognition software.
- **By people**: no human has played the campaign. Difficulty, pacing and stealth fairness need playtests.
- Firefox, Safari, touch devices and screen readers.
- Real voice recordings, because none exist yet.

## Known limits

- Mouths open and close with speech but do not form the shapes of particular words.
- Faces are not likenesses of the people in the concept portraits. No reliable portrait survives for most of the rulers.
- The voices are computer-generated. In Sinhala, two men's voices and five women's cover all 37 speakers, varied in pitch and pace.
- Skirts and robes follow the legs; they are not simulated cloth.
- Animals sway, graze and flick their tails and ears, but do not walk about.
- Villagers on the roads walk straight along them and do not step around each other.
- Combat, dance, drumming and craft movements are still hand-made rather than captured.
- Animals are posed models and do not walk.
- Characters walk straight between points and can brush against objects; there is no path-finding.
- Leaves close to the camera fade out in a visible dot pattern.
- After a defeat it takes about four seconds to return to play.
- Sinhala written for the game has not been reviewed by a fluent editor.
- Leaving a chapter ends any unfinished side mission.
