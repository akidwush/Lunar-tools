import assert from 'node:assert/strict';
import { test } from 'node:test';
import { combineMasks, cropMask } from './mask.ts';

const mask = (...values: number[]) => ({ width: 4, height: 2, alpha: Uint8Array.from(values) });

test('adds multiple model masks and removes the positive overlap', () => {
  const merged = combineMasks([
    { kind: 'add', mask: mask(255, 0, 0, 0, 0, 0, 0, 0) },
    { kind: 'add', mask: mask(0, 255, 255, 0, 0, 0, 0, 0) },
    { kind: 'remove', mask: mask(0, 255, 0, 0, 0, 0, 0, 0) },
  ]);
  assert.deepEqual(merged?.alpha, Uint8Array.of(255, 0, 255, 0, 0, 0, 0, 0));
  assert.equal(combineMasks([]), undefined);
});

test('maps the padded mask bounds independently to each output axis', () => {
  const alpha = new Uint8Array(40 * 20);
  alpha[10 * 40 + 20] = 255;
  assert.deepEqual(cropMask({ width: 40, height: 20, alpha }, 80, 60, true), {
    x: 36, y: 24, width: 10, height: 15,
  });
});
