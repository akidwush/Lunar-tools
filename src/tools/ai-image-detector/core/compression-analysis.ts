import { dct8 } from './dct.ts';
import type { Plane } from './preprocessing.ts';
import { normalized, type FeatureWriter } from './statistics.ts';

const MAGNITUDE_CUTS = [0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256, 512];
const DCT_LIMITS = ['8×8 orthonormal DCT recomputed on analysis pixels. These are not original JPEG coefficients.'];

export function blockDct(plane: Plane, write: FeatureWriter) {
  const { width, height, y, mask, scale } = plane;
  const src = new Float64Array(64), out = new Float64Array(64), scratch = new Float64Array(64);
  const histogram = new Uint32Array(MAGNITUDE_CUTS.length + 1);
  const bands = new Float64Array(3), coefficientEnergy = new Float64Array(64);
  let blocks = 0, dc = 0, ac = 0, exactZero = 0, nearZero = 0;
  const ox = scale.method === 'box-average' ? 0 : (8 - scale.source.x % 8) % 8;
  const oy = scale.method === 'box-average' ? 0 : (8 - scale.source.y % 8) % 8;
  for (let top = oy; top + 8 <= height; top += 8) for (let left = ox; left + 8 <= width; left += 8) {
    let dense = true;
    for (let row = 0; row < 8; row++) for (let x = 0; x < 8; x++) {
      const i = (top + row) * width + left + x;
      if (!mask[i]) dense = false;
      src[row * 8 + x] = 255 * y[i] - 128;
    }
    if (!dense) continue;
    dct8(src, out, scratch);
    blocks++;
    dc += out[0] * out[0]; coefficientEnergy[0] += out[0] * out[0];
    for (let k = 1; k < 64; k++) {
      const magnitude = Math.abs(out[k]), e = magnitude * magnitude;
      const frequency = Math.floor(k / 8) + (k % 8);
      ac += e; coefficientEnergy[k] += e;
      bands[frequency <= 3 ? 0 : frequency <= 7 ? 1 : 2] += e;
      if (magnitude <= 1e-9) exactZero++;
      if (magnitude <= 0.5) nearZero++;
      let bin = 0;
      while (bin < MAGNITUDE_CUTS.length && magnitude >= MAGNITUDE_CUTS[bin]) bin++;
      histogram[bin]++;
    }
  }
  const n = 63 * blocks;
  const add = (id: string, value: number | number[] | null, unit: string, count: number) =>
    write('dct.' + id, value, unit, count, blocks ? 'zero-variance' : 'no-samples', DCT_LIMITS);
  add('dc-energy', blocks ? dc / blocks : null, 'mean squared DC coefficient', blocks);
  add('ac-energy', blocks ? ac / blocks : null, 'mean total AC energy per block', blocks);
  add('coefficient-energy', blocks ? normalized(coefficientEnergy, blocks) : null, 'mean energy by row-major coefficient', blocks);
  add('ac-magnitude-histogram', n ? normalized(histogram, n) : null, 'probability, magnitude cutoffs 0.5,1,2,4,8,16,32,64,128,256,512', n);
  add('ac-zero-fraction', n ? exactZero / n : null, 'fraction with |AC| ≤1e−9', n);
  add('ac-near-zero-fraction', n ? nearZero / n : null, 'fraction with |AC| ≤0.5', n);
  add('ac-band-fractions', ac > 1e-18 ? normalized(bands, ac) : null, 'AC energy fractions for u+v ≤3 / ≤7 / remaining', n);
  add('ac-high-low-ratio', bands[0] > 1e-18 ? bands[2] / bands[0] : null, 'high/low AC energy', n);
}

export function blockBoundaries(plane: Plane, write: FeatureWriter) {
  const { width, height, y, mask, scale } = plane;
  const resampled = scale.method === 'box-average';
  const limits = ['Absolute decoded luminance jumps. Source alignment can change with crop, rotation or prior editing.'];
  for (const axis of ['x', 'y'] as const) {
    const sums = new Float64Array(8), counts = new Uint32Array(8);
    if (!resampled) {
      const dx = axis === 'x' ? 1 : 0, dy = axis === 'y' ? 1 : 0;
      for (let row = dy; row < height; row++) for (let x = dx; x < width; x++) {
        const a = row * width + x, b = a - (dy * width + dx);
        if (!mask[a] || !mask[b]) continue;
        const phase = (axis === 'x' ? scale.source.x + x : scale.source.y + row) % 8;
        sums[phase] += Math.abs(y[a] - y[b]); counts[phase]++;
      }
    }
    let offCount = 0, offSum = 0;
    for (let i = 1; i < 8; i++) { offCount += counts[i]; offSum += sums[i]; }
    const on = counts[0] ? sums[0] / counts[0] : null;
    const off = offCount ? offSum / offCount : null;
    const add = (id: string, value: number | number[] | null, unit: string, count: number) =>
      write('compression.' + axis + '-' + id, value, unit, count,
        resampled ? 'resampled-grid' : value === null && on !== null && off === 0 ? 'zero-variance' : 'no-samples', limits);
    add('phase-means', counts.every(n => n > 0) ? Array.from(sums, (value, i) => value / counts[i]) : null,
      'mean absolute jump by source-coordinate phase 0–7', counts[0] + offCount);
    add('on-block', on, 'mean absolute aligned phase-0 jump', counts[0]);
    add('off-block', off, 'mean absolute nonaligned jump', offCount);
    add('block-ratio', on !== null && off !== null && off > 0 ? on / off : null,
      'aligned/nonaligned mean jump', counts[0] + offCount);
  }
}
