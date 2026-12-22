import { Avatar, Style } from '@dicebear/core';
import shapes from '@dicebear/styles/shapes.json' with { type: 'json' };
import initials from '@dicebear/styles/initials.json' with { type: 'json' };
import identicon from '@dicebear/styles/identicon.json' with { type: 'json' };
import lorelei from '@dicebear/styles/lorelei.json' with { type: 'json' };
import pixelArt from '@dicebear/styles/pixel-art.json' with { type: 'json' };

const STYLES = {
  shapes: new Style(shapes),
  initials: new Style(initials),
  identicon: new Style(identicon),
  lorelei: new Style(lorelei),
  'pixel-art': new Style(pixelArt),
};
export const STYLE_NAMES = { shapes: 'Shapes', initials: 'Initials', identicon: 'Identicon', lorelei: 'Lorelei', 'pixel-art': 'Pixel Art' };
export type AvatarStyle = keyof typeof STYLES;
export type Config = { version: 1; style: AvatarStyle; seed: string; size: number; background: string; transparent: boolean; radius: number };
export const DEFAULT: Config = { version: 1, style: 'lorelei', seed: 'Lunar', size: 512, background: '#e2d5fa', transparent: false, radius: 0 };
export const CONFIG_LIMIT = 16 * 1024;

export function isStyle(value: unknown): value is AvatarStyle {
  return typeof value === 'string' && Object.hasOwn(STYLES, value);
}

export function parseConfig(value: unknown): Config {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !('version' in value) || value.version !== 1 ||
      !('style' in value) || !isStyle(value.style) ||
      !('seed' in value) || typeof value.seed !== 'string' || !value.seed.trim() || value.seed.length > 80 ||
      !('size' in value) || typeof value.size !== 'number' || !Number.isInteger(value.size) || value.size < 64 || value.size > 1024 ||
      !('background' in value) || typeof value.background !== 'string' || !/^#[a-f0-9]{6}$/i.test(value.background) ||
      !('transparent' in value) || typeof value.transparent !== 'boolean' ||
      !('radius' in value) || typeof value.radius !== 'number' || !Number.isInteger(value.radius) || value.radius < 0 || value.radius > 50) {
    throw new Error('Pilih JSON konfigurasi Avatar Studio yang valid.');
  }
  const { style, seed, size, background, transparent, radius } = value;
  return { version: 1, style, seed, size, background, transparent, radius };
}

export function avatar(config: Config) {
  return new Avatar(STYLES[config.style], {
    seed: config.seed,
    size: config.size,
    borderRadius: config.radius,
    backgroundColor: config.transparent ? '00000000' : config.background.slice(1),
  }).toString();
}
