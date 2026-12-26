export const MAX_TEXT_LENGTH = 400;
export const MAX_FONT_BYTES = 8 * 1024 ** 2;
export const VECTOR_SIZE = 1080;
export const FONTS = { sans: 'Noto Sans', serif: 'Noto Serif Bold' } as const;

export type Settings = {
  text: string;
  font: keyof typeof FONTS;
  fontSize: number;
  tracking: number;
  padding: number;
  mode: 'character' | 'word';
  paint: 'fill' | 'stroke' | 'both';
  fill: string;
  stroke: string;
  strokeWidth: number;
  fps: number;
  duration: number;
};

export const DEFAULTS: Settings = {
  text: '', font: 'sans', fontSize: 180, tracking: 0, padding: 64, mode: 'character',
  paint: 'fill', fill: '#af78e8', stroke: '#f2deff', strokeWidth: 2, fps: 30, duration: 5000,
};
