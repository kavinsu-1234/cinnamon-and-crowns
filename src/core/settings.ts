import { dbGet, dbSet } from './db';
import type { Lang } from './i18n';

export const ACTIONS = ['forward', 'back', 'left', 'right', 'sprint', 'jump', 'sneak', 'interact', 'attack', 'block', 'dodge', 'weapon', 'map', 'journal', 'inventory', 'rewind', 'skip'] as const;
export type Action = typeof ACTIONS[number];
export type Quality = 'low' | 'medium' | 'high';

export const DEFAULT_KEYS: Record<Action, string> = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', jump: 'Space', sneak: 'KeyC', interact: 'KeyE',
  attack: 'Mouse0', block: 'Mouse2', dodge: 'KeyQ', weapon: 'KeyR', map: 'KeyM', journal: 'KeyJ', inventory: 'KeyI', rewind: 'BracketLeft', skip: 'BracketRight',
};
export const settings = {
  ui: 'en' as Lang, speech: 'cast' as Lang | 'cast', subs: 'en' as Lang | 'off',
  master: .8, dialogue: 1, sea: .7, actions: 0,
  quality: 'medium' as Quality, scale: 1, sensitivity: 1, invertY: false,
  keys: { ...DEFAULT_KEYS },
};
export type Settings = typeof settings;

export async function loadSettings() {
  const s = await dbGet<Partial<Settings>>('settings');
  if (s) Object.assign(settings, s, { keys: { ...DEFAULT_KEYS, ...s.keys } });
  return !!s;
}
export const saveSettings = () => dbSet('settings', structuredClone(settings));

export const PROFILES = {
  low: { shadow: 1024, shadowRadius: 24, draw: 130, veg: .35, grass: 26, turf: [0, 0], walkers: 2, normals: false, post: false, ao: false, rays: 0, lod: .6, aniso: 1, pixel: .8 },
  medium: { shadow: 2048, shadowRadius: 46, draw: 220, veg: .7, grass: 44, turf: [9000, 15], walkers: 5, normals: true, post: true, ao: true, rays: 24, lod: 1, aniso: 8, pixel: .95 },
  high: { shadow: 2560, shadowRadius: 58, draw: 340, veg: 1, grass: 74, turf: [20000, 23], walkers: 7, normals: true, post: true, ao: true, rays: 52, lod: 1.6, aniso: 8, pixel: 1 },
} as const;
export type Profile = typeof PROFILES[Quality];
export const profile = (): Profile => PROFILES[settings.quality];
