import { T, type Text } from '../core/i18n';
/** Base prices in larins (hook-shaped silver coin used in the island's trade). The figures are for play, not history. */
export const GOODS: Record<string, { name: Text; price: number }> = {
  cinnamon_bundle: { name: T('Cinnamon', 'කුරුඳු'), price: 14 }, basket_pepper: { name: T('Pepper', 'ගම්මිරිස්'), price: 10 }, basket_rice: { name: T('Rice', 'සහල්'), price: 4 }, basket_fish: { name: T('Dried fish', 'කරවල'), price: 5 },
  basket_turmeric: { name: T('Turmeric', 'කහ'), price: 7 }, cloth: { name: T('Cotton cloth', 'කපු රෙදි'), price: 12 }, salt: { name: T('Salt', 'ලුණු'), price: 3 }, areca: { name: T('Areca nut', 'පුවක්'), price: 6 }, pot: { name: T('Clay pot', 'මැටි කළය'), price: 3 }, medicine: { name: T('Herbal medicine', 'බෙහෙත් පැළ'), price: 8 },
};
export const GOOD_IDS = Object.keys(GOODS);
export const ITEM_NAMES: Record<string, Text> = { arrows: T('Arrows', 'ඊතල'), staff: T('Staff', 'පොල්ල'), kastane: T('Kastane', 'කස්තානය'), spear: T('Spear', 'හෙල්ලය'), bow: T('Bow', 'දුන්න'), sidesword: T('Side sword', 'කඩුව'), matchlock: T('Matchlock', 'තුවක්කුව') };
/** Local multipliers make carrying goods between regions worthwhile. */
export function priceOf(good: string, zone: string, rep: number) {
  let h = 7; for (const c of good + zone) h = (h * 31 + c.charCodeAt(0)) % 997; const local = .65 + h / 997 * .8, trust = 1 - Math.max(-5, Math.min(5, rep)) * .02;
  const buy = Math.max(2, Math.round(GOODS[good].price * local * trust * 1.12)); return { buy, sell: Math.max(1, Math.round(GOODS[good].price * local * .88)) };
}
