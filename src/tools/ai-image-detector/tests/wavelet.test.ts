import test from 'node:test';
import assert from 'node:assert/strict';
import { haar1d, haar2d, waveletLevels } from '../core/wavelet.ts';
import { fixture } from './fixtures.ts';

const TOLERANCE = 1e-10;
const energy = (a: Float64Array) => a.reduce((sum, x) => sum + x * x, 0);

test('orthonormal Haar passes the orphan coefficient through the low band', () => {
  const input = Float64Array.of(4, 2, 7);
  const result = haar1d(input);
  assert.ok(Math.abs(result[0] - 3 * Math.SQRT2) <= TOLERANCE);
  assert.equal(result[1], 7);
  assert.ok(Math.abs(result[2] - Math.SQRT2) <= TOLERANCE);
  assert.ok(haar1d(result, true).every((x, i) => Math.abs(x - input[i]) <= TOLERANCE));
});

test('Haar conserves total energy and reconstructs odd, square, non-square and strip images', () => {
  for (const [kind, width, height] of [
    ['constant', 8, 8], ['impulse', 7, 5], ['gradient', 8, 5], ['noise', 9, 10], ['edges', 1, 5], ['noise', 1, 1],
  ] as const) {
    const sample = fixture(kind, width, height);
    const values = Float64Array.from({ length: width * height }, (_, i) => sample.rgba[4 * i] / 255);
    const result = haar2d(values, width, height, 3);
    assert.ok(Math.abs(energy(result) - energy(values)) <= TOLERANCE);
    const recovered = haar2d(result, width, height, 3, true);
    assert.ok(recovered.every((x, i) => Math.abs(x - values[i]) <= TOLERANCE));
    if (kind === 'constant') assert.ok(result.subarray(1).every(x => Math.abs(x) <= TOLERANCE));
  }
  assert.deepEqual(waveletLevels(7, 5, 2), [
    { width: 7, height: 5, lowWidth: 4, lowHeight: 3 },
    { width: 4, height: 3, lowWidth: 2, lowHeight: 2 },
  ]);
});
