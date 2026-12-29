import type { Feature, UnavailableReason } from '../types.ts';

export class PairMoments {
  count = 0;
  private x = 0;
  private y = 0;
  private xx = 0;
  private yy = 0;
  private xy = 0;

  add(a: number, b: number) {
    this.count++;
    const da = a - this.x;
    const db = b - this.y;
    this.x += da / this.count;
    this.y += db / this.count;
    this.xx += da * (a - this.x);
    this.yy += db * (b - this.y);
    this.xy += da * (b - this.y);
  }

  correlation() {
    return this.count > 1 && this.xx > 0 && this.yy > 0
      ? Math.max(-1, Math.min(1, this.xy / Math.sqrt(this.xx * this.yy)))
      : null;
  }
}

export function moments(samples: Float64Array) {
  if (samples.length === 0) return null;
  let sum = 0;
  for (const value of samples) sum += value;
  const mean = sum / samples.length;
  let m2 = 0, m3 = 0, m4 = 0;
  for (const value of samples) {
    const d = value - mean;
    const square = d * d;
    m2 += square;
    m3 += square * d;
    m4 += square * square;
  }
  const variance = m2 / samples.length;
  return { mean, variance, deviation: Math.sqrt(variance),
    skewness: variance > 1e-24 ? m3 / samples.length / variance ** 1.5 : null,
    excessKurtosis: variance > 1e-24 ? m4 / samples.length / variance ** 2 - 3 : null };
}

export function medianSorted(sorted: Float64Array) {
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function normalized(counts: ArrayLike<number>, count: number) {
  return Array.from(counts, value => value / count);
}

export function quantize(value: number, bins: number) {
  return Math.max(0, Math.min(bins - 1, Math.floor(value * bins)));
}

export function featureWriter(features: Feature[], scale: string) {
  return (id: string, value: number | readonly number[] | null, unit: string, sampleCount: number,
    reason: UnavailableReason = 'no-samples', limitations: readonly string[] = []) => {
    const base = { id, scale, algorithmVersion: '1' as const, unit, sampleCount, limitations };
    if (value === null) {
      features.push({ ...base, status: 'unavailable', reason });
      return;
    }
    if (typeof value === 'number' ? !Number.isFinite(value) : value.some(v => !Number.isFinite(v))) {
      throw Error('Non-finite forensic feature: ' + id);
    }
    features.push({ ...base, status: 'valid', value });
  };
}

export type FeatureWriter = ReturnType<typeof featureWriter>;
