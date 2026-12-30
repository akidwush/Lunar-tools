import test from 'node:test';
import assert from 'node:assert/strict';
import { dct1d, dct2d } from '../core/dct.ts';
import { blockBoundaries, blockDct } from '../core/compression-analysis.ts';
import { scanImage } from '../core/preprocessing.ts';
import { featureWriter } from '../core/statistics.ts';
import type { Feature } from '../types.ts';
import { fixture } from './fixtures.ts';

const TOLERANCE = 1e-10;
const sumSquares = (x: Float64Array) => x.reduce((a, b) => a + b * b, 0);

test('1D orthonormal DCT has known constant and two-sample coefficients', () => {
  const constant = dct1d(new Float64Array(8).fill(3));
  assert.ok(Math.abs(constant[0] - 3 * Math.sqrt(8)) < TOLERANCE);
  assert.ok(constant.subarray(1).every(x => Math.abs(x) < TOLERANCE));
  const two = dct1d(Float64Array.of(3, 1));
  assert.ok(Math.abs(two[0] - Math.sqrt(8)) < TOLERANCE);
  assert.ok(Math.abs(two[1] - Math.sqrt(2)) < TOLERANCE);
  assert.ok(dct1d(two, true).every((v, i) => Math.abs(v - [3, 1][i]) < TOLERANCE));
});

test('2D rectangular DCT preserves energy and reconstructs with the same basis', () => {
  const values = Float64Array.from({ length: 35 }, (_, i) => Math.sin(i * 0.7));
  const result = dct2d(values, 7, 5);
  const recovered = dct2d(result, 7, 5, true);
  assert.ok(Math.abs(sumSquares(result) - sumSquares(values)) < TOLERANCE);
  assert.ok(recovered.every((x, i) => Math.abs(x - values[i]) < TOLERANCE));
});

test('constant blocks separate AC from DC and the aligned block grid responds to known jumps', async () => {
  const flat = await scanImage(fixture('constant', 16, 16));
  const features: Feature[] = [];
  blockDct(flat.overview, featureWriter(features, 's'));
  const zero = features.find(x => x.id === 'dct.ac-zero-fraction');
  assert.ok(zero?.status === 'valid');
  assert.equal(zero.value, 1);
  const dc = features.find(x => x.id === 'dct.dc-energy');
  assert.ok(dc?.status === 'valid' && typeof dc.value === 'number' && dc.value > 0);
  const input = fixture('constant', 24, 16);
  for (let y = 0; y < input.height; y++) for (let x = 0; x < input.width; x++) {
    const at = (y * input.width + x) * 4, value = (Math.floor(x / 8) % 2) * 255;
    input.rgba.fill(value, at, at + 3);
  }
  const grid = await scanImage(input);
  blockBoundaries(grid.overview, featureWriter(features, 's'));
  const phases = features.find(x => x.id === 'compression.x-phase-means');
  assert.ok(phases?.status === 'valid');
  assert.deepEqual(phases.value, [1, 0, 0, 0, 0, 0, 0, 0]);
});
