import test from 'node:test';
import assert from 'node:assert/strict';
import { correlationAt } from '../core/autocorrelation.ts';
import { shannon, srgbToLinear, yCbCr } from '../core/color-space.ts';
import { edgeAnalysis, sobelAt } from '../core/edge-analysis.ts';
import { cooccurrence, glcm } from '../core/glcm.ts';
import { isUniform, localBinaryPattern } from '../core/lbp.ts';
import { scanImage } from '../core/preprocessing.ts';
import { featureWriter, medianSorted, moments } from '../core/statistics.ts';
import type { Feature } from '../types.ts';
import { fixture } from './fixtures.ts';

const TOLERANCE = 1e-12;
test('Shannon entropy matches exact point, binary and uniform distributions', () => {
  assert.equal(shannon(new Uint32Array(8), 0), null);
  assert.equal(shannon([32, 0, 0, 0], 32), 0);
  assert.equal(shannon([16, 16], 32), 1);
  assert.equal(shannon(new Uint32Array(256).fill(1), 256), 8);
  const histogram = new Uint32Array(16);
  const { rgba } = fixture('noise', 128, 128);
  for (let i = 0; i < rgba.length; i += 4) histogram[rgba[i] >> 4]++;
  const score = shannon(histogram, 128 ** 2);
  assert.ok(score !== null && score <= 4 + TOLERANCE && score > 3.98);
});

test('RGB and YCbCr conventions and population moments match simple cases', () => {
  assert.equal(srgbToLinear(0), 0);
  assert.equal(srgbToLinear(1), 1);
  assert.ok(Math.abs(srgbToLinear(0.5) - 0.21404114048223255) < TOLERANCE);
  assert.deepEqual(yCbCr(0, 0, 0), [0, 0.5, 0.5]);
  assert.deepEqual(yCbCr(1, 1, 1), [1, 0.5, 0.5]);
  const stats = moments(Float64Array.of(1, 2, 3, 4));
  assert.ok(stats);
  assert.equal(stats.mean, 2.5); assert.equal(stats.variance, 1.25);
  assert.equal(stats.skewness, 0);
  assert.equal(medianSorted(Float64Array.of(0, 1, 2, 3)), 1.5);
  assert.equal(moments(Float64Array.of(1, 1, 1))?.excessKurtosis, null);
  assert.equal(moments(new Float64Array(0)), null);
  assert.equal(medianSorted(new Float64Array(0)), null);
});

test('Pearson on valid pairs finds periodic sign reversal and excludes zero variance', () => {
  const mask = new Uint8Array(8).fill(1);
  const values = Float64Array.of(0, 1, 0, 1, 0, 1, 0, 1);
  assert.equal(correlationAt(values, mask, 8, 1, 1, 0).correlation, -1);
  assert.equal(correlationAt(values, mask, 8, 1, 2, 0).correlation, 1);
  assert.equal(correlationAt(new Float64Array(8), mask, 8, 1, 1, 0).correlation, null);
  mask[0] = 0;
  assert.equal(correlationAt(values, mask, 8, 1, 1, 0).count, 6);
});

test('LBP uniform patterns, GLCM directional contrast, and Sobel edge energy', async () => {
  assert.ok(isUniform(0) && isUniform(255) && isUniform(0b01110000));
  assert.ok(!isUniform(0b01010101));
  const { overview } = await scanImage(fixture('checker', 8, 8));
  const pairs = cooccurrence(overview, 1, 0);
  assert.equal(pairs.count, 56);
  assert.equal(pairs.matrix[15], 56);
  assert.equal(pairs.matrix[15 * 16], 56);
  const features: Feature[] = [];
  const write = featureWriter(features, 's');
  glcm(overview, write); localBinaryPattern(overview, write);
  const contrast = features.find(f => f.id === 'glcm.horizontal-contrast');
  const correlation = features.find(f => f.id === 'glcm.horizontal-correlation');
  assert.ok(contrast?.status === 'valid' && correlation?.status === 'valid');
  assert.equal(contrast.value, 225);
  assert.equal(correlation.value, -1);
  const derivatives = new Float64Array(2);
  sobelAt(Float64Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1), 4, 3, 1, derivatives);
  assert.deepEqual(Array.from(derivatives), [4, 0]);
  edgeAnalysis((await scanImage(fixture('edges', 32, 32))).overview, write);
  const density = features.find(f => f.id === 'edges.density');
  assert.ok(density?.status === 'valid' && typeof density.value === 'number');
  assert.ok(Math.abs(density.value - 2 / 30) < TOLERANCE);
});
