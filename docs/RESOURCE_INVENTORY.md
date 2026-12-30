# Resource inventory

Inspected 2026-12-30. `resources/` holds 17 files (17 MB). Originals are never modified; `npm run manifest` only reads them.

## Summary

| Type | Found | Notes |
|---|---|---|
| Reference images | 15 | 2 labelled collages, 9 portraits, 4 scenes. Concept art only. |
| Voiceover script | 1 | `voices/Cinnamon_Crowns_Bilingual_Voiceover_Pack.md` |
| Voiceover cue sheet | 1 | `voices/Cinnamon_Crowns_VO_Cues.csv`, 30 lines, Sinhala and English text |
| **Audio recordings** | **0** | No Sinhala or English audio was supplied; the game uses computer-generated voices from `assets-src/voice/` |
| 3D models | 0 | |
| Textures | 0 | |
| Blender files | 0 | |

## Images

The two collages carry their own labels. The other files have no captions, so their subjects below are **my reading of the picture**, not confirmed identities.

| File (`resources/images/`) | Size | Subject |
|---|---|---|
| `a_high_detail_concept_art_character_and_environmen.png` | 1672x941 | Labelled collage: characters, civilians, props, locations, ships, weapons |
| `a_wide_cinematic_high_detail_game_asset_collage (1).png` | 1672x941 | Labelled collage: characters, architecture, animals, ships |
| `Gemini_Generated_Image (5).jpeg` | 864x1152 | Maya writing on ola leaf |
| `Gemini_Generated_Image (6).jpeg` | 1344x756 | Harbour: Portuguese landing, jetty, cinnamon, outriggers |
| `Gemini_Generated_Image (7).jpeg` | 1344x756 | Royal audience hall with Portuguese envoy |
| `Gemini_Generated_Image (8).jpeg` | 1344x756 | Highland ambush of a Portuguese column |
| `Gemini_Generated_Image (9).jpeg` | 1344x756 | Jaffna kovil and market |
| `Gemini_Generated_Image (10).jpeg` | 864x1152 | Enthroned king with sword; probably Mayadunne or Rajasinha I |
| `Gemini_Generated_Image (11).jpeg` | 864x1152 | Noblewoman with rosary, highlands; probably Dona Catherina |
| `Gemini_Generated_Image (12).jpeg` | 864x1152 | Highland king; probably Vimaladharmasuriya I |
| `Gemini_Generated_Image (13).jpeg` | 864x1152 | Elder king by a lake; probably Bhuvanekabahu VII |
| `Gemini_Generated_Image (14).jpeg` | 864x1152 | King with map, Dutch visitors behind; probably Rajasinha II |
| `Gemini_Generated_Image (15).jpeg` | 864x1152 | Jaffna ruler; probably Sankili II or Ethirimanna Cinkam |
| `Gemini_Generated_Image (16).jpeg` | 864x1152 | Portuguese officer with map |
| `Gemini_Generated_Image (17).jpeg` | 864x1152 | King with cross and Portuguese arms; probably Dharmapala |

## Voice lines

30 line IDs in the CSV: `TR_001`-`TR_006`, `OP_001`-`OP_006`, `NPC_001`-`NPC_012`, and `HIST_1521`, `_1594`, `_1619`, `_1630`, `_1638`, `_1656_58`.

The CSV's `Language` column says `si` on every row although each row carries both texts, so the build ignores that column.

### Adding recordings

Put files anywhere under `resources/voices/`, with the language and line ID in the path, then run `npm run manifest`:

```
resources/voices/si/OP_002.mp3
resources/voices/en/OP_002.mp3
```

Files with no language, both languages, or an unknown ID are listed under `unmatchedAudio` in `public/assets/asset-manifest.json` and are not used.
