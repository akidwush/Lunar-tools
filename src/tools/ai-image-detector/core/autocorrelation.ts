import { PairMoments, type FeatureWriter } from './statistics.ts';

export const DIRECTIONS = [
  { name: 'horizontal', dx: 1, dy: 0 },
  { name: 'vertical', dx: 0, dy: 1 },
  { name: 'diagonal-down', dx: 1, dy: 1 },
  { name: 'diagonal-up', dx: -1, dy: 1 },
] as const;
const LAGS = [1, 2, 4, 8, 16] as const;

export function correlationAt(values: Float64Array, mask: Uint8Array, width: number, height: number, dx: number, dy: number) {
  const sums = new PairMoments();
  const xStart = Math.max(0, -dx), xEnd = Math.min(width, width - dx);
  const yStart = Math.max(0, -dy), yEnd = Math.min(height, height - dy);
  const offset = dy * width + dx;
  for (let y = yStart; y < yEnd; y++) for (let x = xStart; x < xEnd; x++) {
    const a = y * width + x, b = a + offset;
    if (mask[a] && mask[b]) sums.add(values[a], values[b]);
  }
  return { count: sums.count, correlation: sums.correlation() };
}

export function autocorrelation(values: Float64Array, mask: Uint8Array, width: number, height: number,
  write: FeatureWriter, prefix: 'autocorrelation' | 'residual-correlation') {
  const limits = ['Pearson normalization over valid pairs only. Repeated motifs, blur and smooth gradients can raise the value.'];
  let best: { value: number; lag: number; count: number; direction: number } | undefined;
  for (const [index, direction] of DIRECTIONS.entries()) for (const lag of LAGS) {
    const { count, correlation } = correlationAt(values, mask, width, height, direction.dx * lag, direction.dy * lag);
    write(prefix + '.' + direction.name + '-' + lag, correlation, 'Pearson r', count,
      count < 2 ? 'no-samples' : 'zero-variance', limits);
    if (lag > 1 && correlation !== null && (!best || Math.abs(correlation) > Math.abs(best.value))) {
      best = { value: correlation, lag, count, direction: index };
    }
  }
  write(prefix + '.periodicity-proxy', best ? [best.value, best.lag, best.direction] : null,
    'strongest signed r, pixel step, direction index H/V/D+/D−', best?.count ?? 0, 'no-samples', limits);
}
