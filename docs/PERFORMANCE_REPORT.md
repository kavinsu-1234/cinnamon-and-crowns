# Performance report

Measured 2026-12-30 on the development PC: i5-10300H, 8 GB RAM, Windows 11, headless Chrome, 1920x1080 window. Production targets: 30 fps on Low, 60 fps as a goal.

Every figure is the cost of a whole frame, with the script waiting for the GPU to finish. 16.7 ms is 60 fps and 33.3 ms is 30 fps.

## GTX 1650 4 GB

| Scene, median / 95th percentile | Low | Medium | High |
|---|---|---|---|
| Colombo harbour market | 4.8 / 7.7 ms | 11.2 / 22.0 | 15.0 / 21.3 |
| Danture ambush, 12 fighters | 6.8 / 10.3 | 14.6 / 19.1 | 20.5 / 29.2 |
| Gannoruwa battle, 12 fighters | 6.3 / 8.7 | 16.2 / 20.2 | 24.0 / 35.0 |

- **Low** meets the 60 fps goal everywhere measured.
- **Medium** is around 60 fps, with dips to about 50 in battles.
- **High** runs from about 65 fps in quiet scenes down to about 40 in battles.

### After the living grass, moving scenery and new light

Measured back to back on a warm card (84 °C, already slowing itself down), so compare the columns with each other, not with the table above.

| Scene, median ms / frames per second | Medium before | Medium now | High before | High now |
|---|---|---|---|---|
| Colombo harbour market | 11.8 / 86 | 10.1 / 75 | 15.1 / 66 | 16.5 / 53 |
| Gannoruwa battle, 12 fighters | 17.2 / 57 | 15.4 / 56 | 22.2 / 46 | 22.4 / 44 |

## Integrated Intel UHD

The chip Chrome may choose by default on this laptop.

| Scene, median / 95th percentile | Low | Medium |
|---|---|---|
| Harbour market | 17.8 / 56.7 ms | 59.8 / 159.4 |
| Danture ambush | 17.0 / 59.7 | 91.8 / 199.9 |

Low is playable with uneven frames. Medium is not. The game starts on Low when it detects Intel graphics.

## What the new look costs

The realistic people, denser planting and light effects made Medium and High slower than the previous version, which ran Medium at 8 to 11 ms in the same scenes. In a battle on Medium, before tuning, contact shadows took 3.1 ms, plants 3.7, sun shadows 1.8, and all game logic 0.8.

Medium was then trimmed to 90% resolution with lighter contact shadows, shorter grass distance and fewer light-shaft samples.

## What keeps it fast

- Sharpness drops in steps, to 60% at most, when frames stay below 46 fps, and returns after a calm spell.
- Trees swap to versions with about a tenth of the triangles beyond roughly 45 m.
- People have three detail levels, one body material and one hair material.
- One region in memory at a time, merged structures, instanced plants, and wildlife drawn in one call per kind.
- Light effects load only on Medium and High.

## Load and size

- `dist/` is 31 MB: models 10.4 MB, voices 9.7 MB, textures 4.9 MB, code 6 MB before compression. Each voice file loads only when its line is spoken.
- Main menu in 5 to 9 seconds from a local server.
- JavaScript memory about 130 MB after several chapters.

## Not measured

Long sessions, real network loading, other GPUs, GPU memory use, and heat throttling.
