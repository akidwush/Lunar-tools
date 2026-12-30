import { normalized, type FeatureWriter } from './statistics.ts';

export const srgbToLinear = (x: number) => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
export const LINEAR_8 = Float64Array.from({ length: 256 }, (_, i) => srgbToLinear(i / 255));
export const luminance = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
export const encodedLuma = (r: number, g: number, b: number) => (299 * r + 587 * g + 114 * b) / 1000;
export function yCbCr(r: number, g: number, b: number) {
  const y = encodedLuma(r, g, b);
  return [y, 0.5 + (b - y) / 1.772, 0.5 + (r - y) / 1.402];
}
export function shannon(counts: ArrayLike<number>, count: number): number | null {
  if (count === 0) return null;
  let entropy = 0;
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] === 0) continue;
    const p = counts[i] / count;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

/** Alpha-weighted Welford covariance. Encoded RGB means are stored in byte units. */
export class ColorAccumulator {
  readonly histogram = new Float64Array(3 * 256);
  readonly mean = new Float64Array(3);
  readonly linear = new Float64Array(3);
  readonly m2 = new Float64Array(6);
  readonly min = new Uint8Array(3).fill(255);
  readonly max = new Uint8Array(3);
  weight = 0;
  visible = 0;

  add(r: number, g: number, b: number, alpha: number) {
    this.visible++;
    const w = alpha / 255;
    this.weight += w;
    const f = w / this.weight;
    const dr = r - this.mean[0], dg = g - this.mean[1], db = b - this.mean[2];
    this.mean[0] += f * dr; this.mean[1] += f * dg; this.mean[2] += f * db;
    this.m2[0] += w * dr * (r - this.mean[0]);
    this.m2[1] += w * dg * (g - this.mean[1]);
    this.m2[2] += w * db * (b - this.mean[2]);
    this.m2[3] += w * dr * (g - this.mean[1]);
    this.m2[4] += w * dr * (b - this.mean[2]);
    this.m2[5] += w * dg * (b - this.mean[2]);
    this.linear[0] += f * (LINEAR_8[r] - this.linear[0]);
    this.linear[1] += f * (LINEAR_8[g] - this.linear[1]);
    this.linear[2] += f * (LINEAR_8[b] - this.linear[2]);
    this.min[0] = Math.min(this.min[0], r); this.max[0] = Math.max(this.max[0], r);
    this.min[1] = Math.min(this.min[1], g); this.max[1] = Math.max(this.max[1], g);
    this.min[2] = Math.min(this.min[2], b); this.max[2] = Math.max(this.max[2], b);
    this.histogram[r] += w;
    this.histogram[256 + g] += w;
    this.histogram[512 + b] += w;
  }

  report(write: FeatureWriter) {
    const n = this.visible;
    const limits = ['Straight-alpha decoder assumption. Partially transparent colors are opacity-weighted.'];
    const add = (id: string, value: number | number[] | null, unit: string) =>
      write('color.' + id, value, unit, n, 'no-samples', limits);
    const mean = n ? Array.from(this.mean, x => x / 255) : null;
    const linear = n ? Array.from(this.linear) : null;
    const cov = n ? normalized(this.m2, this.weight * 255 ** 2) : null;
    add('srgb-mean', mean, 'R′,G′,B′ in [0,1]');
    add('linear-rgb-mean', linear, 'R,G,B in [0,1]');
    add('linear-luminance-mean', linear && luminance(linear[0], linear[1], linear[2]), 'relative luminance');
    add('ycbcr-mean', mean && yCbCr(mean[0], mean[1], mean[2]), 'full-range Y′,Cb,Cr in [0,1]');
    add('variance', cov?.slice(0, 3) ?? null, 'R′,G′,B′ population variance');
    add('covariance', cov?.slice(3) ?? null, 'R′G′,R′B′,G′B′ population covariance');
    for (const [i, x, y] of [[3, 0, 1], [4, 0, 2], [5, 1, 2]]) {
      const value = cov && cov[x] > 0 && cov[y] > 0
        ? Math.max(-1, Math.min(1, cov[i] / Math.sqrt(cov[x] * cov[y]))) : null;
      write('color.channel-correlation-' + ['rg', 'rb', 'gb'][i - 3], value, 'Pearson r', n,
        n === 0 ? 'no-samples' : 'zero-variance', limits);
    }
    add('dynamic-range', n ? Array.from(this.max, (max, i) => (max - this.min[i]) / 255) : null, 'encoded channel max-min');
    add('clipping', n ? [0, 256, 512].flatMap(i => [this.histogram[i], this.histogram[i + 255]].map(v => v / this.weight)) : null,
      'opacity-weighted fractions at byte 0 and 255, per channel');
    for (const [channel, offset] of [['red', 0], ['green', 256], ['blue', 512]] as const) {
      write('entropy.' + channel, shannon(this.histogram.subarray(offset, offset + 256), this.weight),
        'bits, 256 encoded bins', n, 'no-samples', limits);
    }
  }
}
