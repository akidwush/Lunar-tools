import type { ImageInput, LifeReport } from '../types.ts';

export type Fixture = 'constant' | 'transparent' | 'alpha' | 'gradient' | 'impulse' | 'checker' |
  'horizontal' | 'vertical' | 'diagonal' | 'noise' | 'art' | 'edges' | 'benchmark';

export function fixture(kind: Fixture, width = 32, height = 24): ImageInput {
  const rgba = new Uint8ClampedArray(width * height * 4);
  let state = 0x6a92e51b;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const offset = 4 * (y * width + x);
    let r = 100, g = 100, b = 100, a = 255;
    switch (kind) {
      case 'transparent': r = 255; b = 15; a = 0; break;
      case 'alpha':
        r = x < width / 2 ? 230 : 30; g = 120; b = 80;
        if (x < width / 4) a = 0;
        else if (x < width / 2) a = 128;
        break;
      case 'gradient': r = g = b = 255 * x / Math.max(1, width - 1); break;
      case 'impulse': r = g = b = x === Math.floor(width / 2) && y === Math.floor(height / 2) ? 255 : 0; break;
      case 'checker': r = g = b = ((x + y) % 2) * 255; break;
      case 'horizontal': r = g = b = 127.5 + 100 * Math.sin(2 * Math.PI * y / 8); break;
      case 'vertical': r = g = b = 127.5 + 100 * Math.sin(2 * Math.PI * x / 8); break;
      case 'diagonal': r = g = b = 127.5 + 100 * Math.sin(2 * Math.PI * (x + y) / 8); break;
      case 'noise':
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        r = g = b = state >>> 24;
        break;
      case 'art': {
        const u = x / width, v = y / height;
        if ((u - 0.50) ** 2 + (v - 0.44) ** 2 < 0.092) { r = 245; g = 169; b = 74; }
        else if (v > 0.59 + 0.17 * u) { r = 53; g = 98; b = 115; }
        else { r = 76; g = 50; b = 117; }
        break;
      }
      case 'edges': r = g = b = x < width / 2 ? 30 : 220; break;
      case 'benchmark':
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        r = (x * 3 + y + (state >>> 28)) & 255;
        g = (x + 2 * y + (state >>> 27)) & 255;
        b = ((x ^ (y * 3)) + (state >>> 27)) & 255;
        break;
      case 'constant': break;
    }
    rgba[offset] = r; rgba[offset + 1] = g; rgba[offset + 2] = b; rgba[offset + 3] = a;
  }
  return { width, height, rgba };
}

export function featureValue(report: LifeReport,
  id: string, scale = 'overview') {
  const feature = report.features.find(item => item.id === id && item.scale === scale);
  if (!feature) throw Error('Missing feature ' + scale + '/' + id);
  return feature.status === 'valid' ? feature.value : null;
}
