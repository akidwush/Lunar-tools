import type { Plane } from './preprocessing.ts';
import { normalized, type FeatureWriter } from './statistics.ts';

const DX = [0, 1, 1, 1, 0, -1, -1, -1];
const DY = [-1, -1, 0, 1, 1, 1, 0, -1];

export function isUniform(code: number) {
  const diff = (code ^ ((code << 1) | (code >>> 7))) & 255;
  let transitions = 0;
  for (let bits = diff; bits; bits &= bits - 1) transitions++;
  return transitions <= 2;
}

export function localBinaryPattern(plane: Plane, write: FeatureWriter) {
  const { width, height, y, mask } = plane;
  const histogram = new Uint32Array(256), local = new Uint32Array(4), totals = new Uint32Array(4);
  let n = 0, uniform = 0;
  for (let row = 1; row < height - 1; row++) for (let x = 1; x < width - 1; x++) {
    const i = row * width + x;
    if (!mask[i]) continue;
    let code = 0, valid = true;
    for (let k = 0; k < 8; k++) {
      const j = i + DY[k] * width + DX[k];
      if (!mask[j]) { valid = false; break; }
      if (y[j] >= y[i]) code |= 1 << k;
    }
    if (!valid) continue;
    const quadrant = (row >= height / 2 ? 2 : 0) + (x >= width / 2 ? 1 : 0);
    n++; totals[quadrant]++; histogram[code]++;
    if (isUniform(code)) { uniform++; local[quadrant]++; }
  }
  const limits = ['Opaque 3×3 neighborhoods. Ties set the bit. Bit 0 starts north, clockwise. Rotation changes bin labels.'];
  write('lbp.histogram', n ? normalized(histogram, n) : null, 'probability, 256 patterns', n, 'no-samples', limits);
  write('lbp.uniform-fraction', n ? uniform / n : null, 'fraction with ≤2 circular bit transitions', n, 'no-samples', limits);
  for (let q = 0; q < 4; q++) {
    write('lbp.uniform-quadrant-' + q, totals[q] ? local[q] / totals[q] : null,
      'uniform fraction by TL/TR/BL/BR position', totals[q], 'no-samples', limits);
  }
}
