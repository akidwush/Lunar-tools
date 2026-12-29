import test from 'node:test';
import assert from 'node:assert/strict';
import { runRobustness } from './robustness.ts';

test('controlled edits expose sensitivity without creating a verdict', async (t) => {
  const results = await runRobustness();
  const original = results.original, rotation = results.rotate90;
  assert.ok(original.lumaEntropy !== null && rotation.lumaEntropy !== null);
  assert.ok(Math.abs(original.lumaEntropy - rotation.lumaEntropy) < 1e-12);
  assert.ok(original.residualDeviation !== null && results.gaussianBlur.residualDeviation !== null);
  assert.ok(results.gaussianBlur.residualDeviation < original.residualDeviation);
  assert.ok(results.unsharp0p65.residualDeviation !== null && results.unsharp0p65.residualDeviation > original.residualDeviation);
  assert.ok(results.quantize64.lumaEntropy !== null && results.quantize64.lumaEntropy < original.lumaEntropy);
  assert.equal(results.alphaMask.spatialCoverage, 0.5);
  assert.ok(results.alphaMask.unavailableCount > original.unavailableCount);
  t.diagnostic('LIFE_ROBUSTNESS ' + JSON.stringify(results));
});
