export type Lang = 'en' | 'si';
export interface Text { en: string; si: string }
export const T = (en: string, si: string): Text => ({ en, si });
