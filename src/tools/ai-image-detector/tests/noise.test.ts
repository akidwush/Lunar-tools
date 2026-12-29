import test from 'node:test';
import assert from 'node:assert/strict';
import { gaussianResidual, noiseResidual } from '../core/noise-residual.ts';
import { scanImage } from '../core/preprocessing.ts';
import { featureWriter } from '../core/statistics.ts';
import type { Feature } from '../types.ts';
import { fixture } from './fixtures.ts';

test('binomial Gaussian residual has exact impulse gain and removes linear ramps', () => {
  assert.equal(gaussianResidual(Float64Array.of(0, 0, 0, 0, 1, 0, 0, 0, 0), 4, 3), 0.75);
  assert.equal(gaussianResidual(Float64Array.of(0, 1, 2, 0, 1, 2, 0, 1, 2), 4, 3), 0);
  assert.equal(gaussianResidual(new Float64Array(9).fill(0.1), 4, 3), 0);
});

test('mask and first-neighbor rules are explicit on seeded noise and alpha', async () => {
  for (const kind of ['noise', 'alpha', 'constant'] as const) {
    const image = (await scanImage(fixture(kind, 32, 24))).overview;
    const features: Feature[] = [];
    const { valid } = noiseResidual(image, featureWriter(features, 's'));
    const count = valid.reduce((a, b) => a + b, 0);
    assert.equal(count, (kind === 'alpha' ? 14 : 30) * 22);
    const histogram = features.find(f => f.id === 'residual.histogram');
    const deviation = features.find(f => f.id === 'residual.stddev');
    assert.ok(histogram?.status === 'valid' && Array.isArray(histogram.value));
    assert.ok(Math.abs(histogram.value.reduce((a, b) => a + b, 0) - 1) < 1e-12);
    assert.ok(deviation?.status === 'valid' && typeof deviation.value === 'number');
    if (kind === 'noise') assert.ok(deviation.value > 0.15);
    if (kind === 'constant') assert.equal(deviation.value, 0);
  }
});
