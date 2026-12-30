import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeImage, LifeError, LIFE_LIMITS, type AnalysisProgress, type ErrorCode } from '../index.ts';
import { fixture, featureValue } from './fixtures.ts';
import { jpegHeader } from './container-fixtures.ts';

function error(code: ErrorCode) {
  return (e: unknown) => e instanceof LifeError && e.code === code;
}

test('checks dimensions, byte length, original file hints and budget before processing', async () => {
  const input = fixture('art', 9, 7);
  await assert.rejects(analyzeImage({ ...input, width: Number.MAX_SAFE_INTEGER + 1 }), error('INVALID_DIMENSIONS'));
  await assert.rejects(analyzeImage({ ...input, height: 0 }), error('INVALID_DIMENSIONS'));
  await assert.rejects(analyzeImage({ ...input, width: LIFE_LIMITS.maxSide + 1 }), error('RESOURCE_LIMIT'));
  await assert.rejects(analyzeImage({ ...input, rgba: input.rgba.subarray(2) }), error('INVALID_PIXELS'));
  await assert.rejects(analyzeImage({ ...input, rgba: new Uint8Array(new SharedArrayBuffer(input.rgba.length)) }), error('INVALID_PIXELS'));
  await assert.rejects(analyzeImage({ ...input, originalBytes: new Uint8Array(0) }), error('INVALID_FILE'));
  await assert.rejects(analyzeImage({ ...input, originalBytes: jpegHeader(), file: { byteLength: 3 } }), error('INVALID_FILE'));
  await assert.rejects(analyzeImage(input, { memoryLimitBytes: 1024 }), error('RESOURCE_LIMIT'));
});

test('cooperative cancellation observes an already-aborted signal and a queued task during scan', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(analyzeImage(fixture('noise'), { signal: controller.signal }), error('ABORTED'));
  const delayed = new AbortController();
  const seen: string[] = [];
  await assert.rejects(analyzeImage(fixture('gradient', 256, 256), {
    signal: delayed.signal,
    onProgress: ({ stage }) => {
      seen.push(stage);
      if (stage === 'color') setTimeout(() => delayed.abort(), 0);
    },
  }), error('ABORTED'));
  assert.deepEqual(seen, ['validate', 'color']);
});

test('classification never changes, output has no nonfinite numbers, and coverage is explicit', async () => {
  const input = fixture('benchmark', 513, 303);
  const bytes = input.rgba.slice();
  const progress: AnalysisProgress[] = [];
  const a = await analyzeImage(input, { onProgress: p => progress.push(p) });
  const b = await analyzeImage(input);
  const { performance: aPerformance, ...aReport } = a;
  const { performance: bPerformance, ...bReport } = b;
  assert.deepEqual(aReport, bReport);
  assert.ok(aPerformance.totalMs >= 0 && bPerformance.totalMs >= 0);
  assert.deepEqual(input.rgba, bytes);
  assert.equal(a.classification, 'not_evaluated');
  assert.equal(a.analysisCoverage.opaquePixels, 513 * 303);
  const marks = a.analysisCoverage.scales;
  assert.equal(marks.filter(x => x.method === 'native-patch').length, 4);
  assert.equal(marks.find(x => x.id === 'overview')?.width, 256);
  assert.deepEqual(progress.at(-1), { stage: 'complete', completed: 1, total: 1 });
  assert.equal(progress.filter(p => p.stage === 'features').length, 50);
  const unique = new Set<string>();
  for (const f of a.features) {
    const key = f.scale + '/' + f.id;
    assert.ok(!unique.has(key));
    unique.add(key);
    assert.ok(marks.some(m => m.id === f.scale));
    assert.ok(Number.isSafeInteger(f.sampleCount) && f.sampleCount >= 0);
    if (f.status === 'valid') {
      const values = typeof f.value === 'number' ? [f.value] : f.value;
      assert.ok(values.length > 0 && values.every(Number.isFinite), key);
    } else assert.ok(f.reason.length > 0 && !('value' in f), key);
  }
});

test('1×1, zero coverage, partial alpha, and metadata dimension mismatch are different cases', async () => {
  const single = await analyzeImage(fixture('constant', 1, 1));
  assert.equal(featureValue(single, 'entropy.luminance'), 0);
  assert.equal(featureValue(single, 'edges.density'), null);
  const transparent = await analyzeImage(fixture('transparent', 17, 13));
  assert.equal(transparent.analysisCoverage.opaquePixels, 0);
  assert.equal(transparent.analysisCoverage.transparentPixels, 17 * 13);
  assert.equal(featureValue(transparent, 'color.srgb-mean', 'source'), null);
  assert.equal(featureValue(transparent, 'spectrum.ac-energy'), null);
  const alpha = await analyzeImage({ ...fixture('alpha', 32, 24), originalBytes: jpegHeader() });
  assert.equal(alpha.analysisCoverage.partiallyTransparentPixels, 8 * 24);
  assert.equal(alpha.analysisCoverage.transparentPixels, 8 * 24);
  assert.equal(alpha.analysisCoverage.opaquePixels, 16 * 24);
  assert.ok(alpha.warnings.some(w => w.includes('orientation')));
  assert.equal(alpha.image.format, 'jpeg');
  assert.equal(alpha.classification, 'not_evaluated');
});
