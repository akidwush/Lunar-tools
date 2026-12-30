import { DIRECTIONS } from './autocorrelation.ts';
import type { Plane } from './preprocessing.ts';
import { quantize, type FeatureWriter } from './statistics.ts';

const LEVELS = 16;

export function cooccurrence(plane: Plane, dx: number, dy: number) {
  const { width, height, y, mask } = plane;
  const matrix = new Uint32Array(LEVELS ** 2);
  let count = 0;
  for (let row = Math.max(0, -dy); row < Math.min(height, height - dy); row++) {
    for (let x = Math.max(0, -dx); x < Math.min(width, width - dx); x++) {
      const a = row * width + x, b = a + dy * width + dx;
      if (!mask[a] || !mask[b]) continue;
      const i = quantize(y[a], LEVELS), j = quantize(y[b], LEVELS);
      matrix[i * LEVELS + j]++;
      matrix[j * LEVELS + i]++;
      count++;
    }
  }
  return { matrix, count };
}

export function glcm(plane: Plane, write: FeatureWriter) {
  for (const direction of DIRECTIONS) {
    const { matrix, count } = cooccurrence(plane, direction.dx, direction.dy);
    let contrast = 0, homogeneity = 0, asm = 0, mean = 0, second = 0, product = 0;
    if (count) for (let i = 0; i < LEVELS; i++) for (let j = 0; j < LEVELS; j++) {
      const probability = matrix[i * LEVELS + j] / (2 * count), d = i - j;
      contrast += d * d * probability;
      homogeneity += probability / (1 + d * d);
      asm += probability * probability;
      mean += i * probability; second += i * i * probability; product += i * j * probability;
    }
    const varLevel = second - mean ** 2;
    const limits = ['Symmetric 16-level matrix on valid lag-1 pairs. Direction and quantization affect the result.'];
    const add = (id: string, value: number | null, unit: string) => write('glcm.' + direction.name + '-' + id,
      count ? value : null, unit, count, count ? 'zero-variance' : 'no-samples', limits);
    add('contrast', contrast, 'squared quantized gray-level difference');
    add('homogeneity', homogeneity, 'inverse square difference probability');
    add('asm', asm, 'sum of squared probabilities');
    add('energy', Math.sqrt(asm), 'sqrt ASM');
    add('correlation', varLevel > 1e-12 ? Math.max(-1, Math.min(1, (product - mean ** 2) / varLevel)) : null,
      'Pearson r on level pairs');
  }
}
