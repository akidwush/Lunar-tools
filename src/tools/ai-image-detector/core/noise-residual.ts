import { shannon } from './color-space.ts';
import type { Plane } from './preprocessing.ts';
import { medianSorted, moments, normalized, PairMoments, quantize, type FeatureWriter } from './statistics.ts';

export function gaussianResidual(values: Float64Array, i: number, stride: number) {
  const center = values[i];
  // Differences first give exactly zero on a constant neighborhood.
  return ((center - values[i - stride - 1]) + (center - values[i - stride + 1]) +
    (center - values[i + stride - 1]) + (center - values[i + stride + 1]) +
    2 * ((center - values[i - stride]) + (center - values[i + stride]) +
      (center - values[i - 1]) + (center - values[i + 1]))) / 16;
}

export function noiseResidual(plane: Plane, write: FeatureWriter) {
  const { width, height, y, mask, rgb } = plane;
  const values = new Float64Array(y.length), valid = new Uint8Array(y.length);
  const samples = new Float64Array(y.length), histogram = new Uint32Array(64);
  const localCounts = new Uint32Array(4), localSquares = new Float64Array(4);
  const rg = new PairMoments(), rb = new PairMoments(), gb = new PairMoments();
  let n = 0, sumSquare = 0, quietCount = 0, quietSquare = 0;
  for (let row = 1; row < height - 1; row++) for (let x = 1; x < width - 1; x++) {
    const i = row * width + x;
    if (!(mask[i] && mask[i - width - 1] && mask[i - width] && mask[i - width + 1] &&
        mask[i - 1] && mask[i + 1] && mask[i + width - 1] && mask[i + width] && mask[i + width + 1])) continue;
    const value = gaussianResidual(y, i, width), energy = value * value;
    values[i] = value; valid[i] = 1; samples[n++] = value;
    sumSquare += energy;
    histogram[quantize((value + 1) / 2, histogram.length)]++;
    const r = gaussianResidual(rgb[0], i, width), g = gaussianResidual(rgb[1], i, width), b = gaussianResidual(rgb[2], i, width);
    rg.add(r, g); rb.add(r, b); gb.add(g, b);
    const q = (row >= height / 2 ? 2 : 0) + (x >= width / 2 ? 1 : 0);
    localCounts[q]++; localSquares[q] += energy;
    if (Math.abs(y[i - width] - y[i + width]) + Math.abs(y[i - 1] - y[i + 1]) < 0.12) {
      quietCount++; quietSquare += energy;
    }
  }
  const limits = ['Gaussian [1,2,1]²/16 residual on opaque neighborhoods. Contains fine detail and compression artifacts.'];
  const add = (id: string, value: number | number[] | null, unit: string, count = n) =>
    write('residual.' + id, value, unit, count, count > 0 ? 'zero-variance' : 'no-samples', limits);
  const observed = samples.subarray(0, n);
  const stats = moments(observed);
  let mad: number | null = null;
  if (n) {
    observed.sort();
    const median = medianSorted(observed);
    if (median !== null) {
      for (let i = 0; i < n; i++) observed[i] = Math.abs(observed[i] - median);
      mad = medianSorted(observed.sort());
    }
  }
  add('mean', stats?.mean ?? null, 'normalized luminance');
  add('stddev', stats?.deviation ?? null, 'normalized luminance');
  add('mad', mad, 'unscaled median absolute deviation');
  add('skewness', stats?.skewness ?? null, 'standardized population moment');
  add('excess-kurtosis', stats?.excessKurtosis ?? null, 'standardized population moment minus 3');
  add('energy', n ? sumSquare / n : null, 'mean squared residual');
  add('quiet-energy', quietCount ? quietSquare / quietCount : null, 'mean squared residual, axial gradient sum <0.12', quietCount);
  add('histogram', n ? normalized(histogram, n) : null, 'probability, 64 equal bins over [-1,1]');
  write('entropy.residual', shannon(histogram, n), 'bits, 64 residual bins', n, 'no-samples', limits);
  for (const [label, pair] of [['rg', rg], ['rb', rb], ['gb', gb]] as const) {
    add('channel-correlation-' + label, pair.correlation(), 'Pearson r');
  }
  const spatial: number[] = [];
  for (let q = 0; q < 4; q++) {
    const energy = localCounts[q] ? localSquares[q] / localCounts[q] : null;
    if (energy !== null) spatial.push(energy);
    add('quadrant-energy-' + q, energy, 'mean squared residual, TL/TR/BL/BR', localCounts[q]);
  }
  add('spatial-energy-variance', spatial.length > 1 ? moments(Float64Array.from(spatial))?.variance ?? null : null,
    'population variance across populated quadrant mean squares', spatial.length);
  return { values, valid };
}
