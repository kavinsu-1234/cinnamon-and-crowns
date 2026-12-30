import type { Look } from '../engine/character';
// Interpretations: no reliable portrait survives for most of these people. Costume follows docs/HISTORICAL_RESEARCH.md.
const SK = { a: 0x8a5a3c, b: 0x74482f, c: 0x9b6a48, d: 0x623b27, eu: 0xc99b7c }, face = 'brows ';
const man = (parts: string, skin: number, cloth1: number, o: Partial<Look> = {}): Look => ({ parts: `m ${face}${parts}`, skin, cloth1, ...o });
const woman = (parts: string, skin: number, cloth1: number, o: Partial<Look> = {}): Look => ({ parts: `f ${face}${parts}`, skin, cloth1, scale: .925, ...o });
const UNDYED = 0xc9b592, WHITE = 0xe4dcc8, INDIGO = 0x2c4663, MADDER = 0x8f2f26, OCHRE = 0xb9812f, MAROON = 0x5f1c22, GREEN = 0x44583a, BROWN = 0x6b4a33;

export const LOOKS: Record<string, Look> = {
  maya: woman('head_f1 hair_bun blouse_f skirt_f drape_f pallu cord sash', SK.c, UNDYED, { cloth2: INDIGO, trim: 0x8a6a45 }),
  grandfather: man('head_old hair_shoulder beard_full moustache dhoti drape_m cord', SK.b, WHITE, { age: 1, hair: 0xb9b4aa, trim: 0x9a8a68 }),
  bhuvanekabahu: man('head_m5 hair_shoulder beard_short moustache tunic_m dhoti drape_m belt necklace earrings turban', SK.b, 0xe2cf9f, { age: 0.55, cloth2: 0xdcc48c, hair: 0x6d6862 }),
  mayadunne: man('head_m2 hair_shoulder beard_full moustache dhoti drape_m belt armlets necklace earrings crown', SK.b, 0xd8c08e, { age: 0.35, hair: 0x3a3632 }),
  rajasinha1: man('head_m2 hair_shoulder beard_full moustache dhoti drape_m belt armlets necklace earrings crown', SK.a, MAROON, { scale: 1.04 }),
  dharmapala: man('head_m3 hair_shoulder beard_short moustache coat_m dhoti belt cross ruff cap_round', SK.b, 0x2e2320, { cloth2: WHITE }),
  vimaladharmasuriya: man('head_m1 hair_shoulder beard_short moustache coat_m dhoti sash belt necklace cap_kandy', SK.a, 0xd9bd7c, { cloth2: WHITE, scale: 1.04 }),
  catherina: woman('head_f2 hair_bun jacket_f skirt_f drape_f pallu necklace armlets_f earrings belt', SK.c, 0xe3d3ac),
  senarat: man('head_m5 hair_bun beard_full moustache coat_m dhoti sash necklace cap_kandy', SK.b, WHITE, { age: 0.55, cloth2: MADDER, hair: 0x4b4640 }),
  rajasinha2: man('head_m3 hair_shoulder beard_full moustache coat_m trousers sash belt necklace hat', SK.a, 0xc79a4a, { cloth2: MAROON, scale: 1.03 }),
  ethirimanna: man('head_m4 hair_bun moustache beard_short dhoti drape_m belt armlets necklace earrings turban', SK.d, 0xe0cfa2, { cloth2: MADDER }),
  sankili: man('head_m4 hair_shoulder moustache beard_short dhoti drape_m belt armlets necklace earrings turban', SK.d, MADDER, { cloth2: MADDER }),
  tamil_noble: man('head_m5 hair_bun moustache dhoti drape_m sash necklace earrings', SK.d, WHITE, { age: 0.5, cloth2: OCHRE }),
  tamil_woman: woman('head_f2 hair_bun blouse_f skirt_f drape_f pallu necklace earrings', SK.b, MADDER, { cloth2: OCHRE }),
  archivist: man('head_old hair_bun beard_short dhoti drape_m cord', SK.d, WHITE, { age: 1, hair: 0x7a756e, trim: 0xa8752e }),
  captain_pt: man('head_e1 hair_short beard_short moustache coat_m cuirass breeches boots belt_leather ruff', SK.eu, 0x2f2b2b, { age: 0.35, cloth2: 0x3c2a26, hair: 0x4a4038, trim: 0x3a3330 }),
  soldier_pt: man('head_e2 hair_short beard_short moustache coat_m cuirass breeches hose shoes belt_leather morion', SK.eu, 0x6d5a45, { cloth2: MADDER, hair: 0x33261c, trim: 0x5b4a38 }),
  gunner_pt: man('head_e1 hair_short moustache coat_m breeches hose shoes belt_leather hat', SK.eu, 0x7a6448, { cloth2: BROWN, hair: 0x2c1f16, trim: 0x5b4a38 }),
  friar: man('head_e3 hair_short beard_short coat_m robe_skirt cord cross', SK.eu, 0x4d3f33, { age: 0.7, trim: 0x4d3f33, hair: 0x50453b }),
  commander_nl: man('head_e3 hair_shoulder moustache coat_m breeches boots belt_leather sash hat ruff', SK.eu, 0x26282c, { age: 0.6, cloth2: 0xb5682a, hair: 0x7a5a38, trim: 0x3a3a3a }),
  soldier_nl: man('head_e2 hair_shoulder coat_m breeches hose shoes belt_leather hat', SK.eu, 0x54606a, { cloth2: 0x3d4650, hair: 0x8a6a42, trim: 0x54606a }),
  lascarin: man('head_m1 hair_bun moustache dhoti_short sash headcloth', SK.a, UNDYED, { cloth2: 0x7d3a2a }),
  warrior_kandy: man('head_m2 hair_bun beard_short moustache dhoti_short sash armlets headcloth', SK.a, WHITE, { cloth2: MADDER }),
  warrior_sitawaka: man('head_m1 hair_bun moustache dhoti_short sash headcloth cord', SK.b, 0xb6a27c, { cloth2: MAROON }),
  warrior_jaffna: man('head_m4 hair_bun moustache dhoti_short sash headcloth cord', SK.d, 0xd8c9a6, { cloth2: OCHRE }),
  warrior_kotte: man('head_m3 hair_bun moustache dhoti_short sash headcloth', SK.a, UNDYED, { cloth2: GREEN }),
  raider: man('head_m4 hair_shoulder beard_full moustache dhoti_short headcloth', SK.d, 0x6e5a44, { cloth2: 0x3b332b }),
  monk: man('head_m3 robe_monk robe_skirt', SK.b, 0xa85a1c), hindu_priest: man('head_m5 hair_bun beard_short dhoti beads cord', SK.d, WHITE, { age: 0.5, trim: 0xb8862f }),
  muslim_merchant: man('head_m2 beard_full tunic_m coat_m robe_skirt sash turban', SK.c, 0xd6c8a8, { cloth2: 0x35624f }), muslim_trader: man('head_m3 beard_full tunic_m robe_skirt sash cap_round', SK.a, 0xb7a584, { cloth2: 0x7a4a2a, trim: 0x9c8a64 }),
  scribe: man('head_m3 hair_bun dhoti drape_m cord', SK.a, 0xd9ccb0, { trim: 0x8c7348 }), noble: man('head_m1 hair_bun beard_short moustache dhoti drape_m belt necklace headcloth', SK.a, 0xe0d2ac, { cloth2: MADDER }),
  elder: woman('head_fold hair_bun blouse_f skirt_f drape_f cord', SK.b, 0x9d8767, { age: 1, hair: 0xa29c92, cloth2: UNDYED, trim: 0x7a6547 }), villager_f: woman('head_f3 hair_bun blouse_f skirt_f sash', SK.a, 0x8c5a3a, { cloth2: OCHRE, trim: 0x6d4a30 }), villager_f2: woman('head_f1 hair_long blouse_f skirt_f drape_f', SK.b, 0x55684f, { cloth2: MADDER, trim: 0x8c7a4a }),
  market_woman: woman('head_f3 hair_bun blouse_f skirt_f drape_f earrings', SK.a, OCHRE, { cloth2: MAROON, trim: 0x7a4a22 }), villager_m: man('head_m1 hair_bun moustache dhoti', SK.a, UNDYED, { trim: 0x9d8a68 }), farmer: man('head_m4 hair_bun moustache dhoti_short headcloth', SK.d, 0xbfae8c, { cloth2: UNDYED }),
  fisherman: man('head_m4 hair_bun beard_short dhoti_short headcloth', SK.d, 0x8e9a94, { cloth2: 0xb8ab92 }), boatman: man('head_m2 hair_shoulder moustache dhoti_short headcloth', SK.d, 0x6f7f86, { cloth2: MADDER }), cinnamon_worker: man('head_m1 hair_bun moustache dhoti_short sash', SK.b, 0xa88a62, { cloth2: BROWN }),
  drummer: man('head_m4 hair_bun moustache dhoti sash headcloth', SK.b, WHITE, { cloth2: MADDER }), dancer: man('head_m1 hair_bun moustache dhoti belt armlets necklace earrings headcloth', SK.a, WHITE, { cloth2: MADDER }), smith: man('head_m2 hair_bun beard_full moustache dhoti_short cord', SK.d, 0x5d4c3a), child: man('head_c hair_short dhoti_short', SK.c, UNDYED, { scale: .72 }),
};
