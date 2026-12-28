import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { checkRasterFile, matte, modelInput, MODEL_SIDE, processingSize, rasterDimensions, validSourceSize } from './raster.ts';

test('reads the three accepted raster headers before decoding pixels', async () => {
  for (const format of ['png', 'jpeg', 'webp'] as const) {
    const bytes = await sharp({
      create: { width: 32, height: 24, channels: 4, background: '#334455' },
    }).toFormat(format).toBuffer();
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    assert.deepEqual(rasterDimensions(view, `image/${format}`), [32, 24]);
    assert.equal(rasterDimensions(view, 'image/gif'), undefined);
  }
});

test('bounds source dimensions and preserves size for images already within the working budget', () => {
  assert.equal(validSourceSize(4032, 3024), true);
  assert.equal(validSourceSize(4001, 4000), false);
  assert.equal(validSourceSize(8193, 1), false);
  assert.equal(validSourceSize(0, 1), false);
  assert.deepEqual(processingSize(2000, 1500), [2000, 1500]);
  assert.deepEqual(processingSize(4032, 3024), [2000, 1500]);
  assert.deepEqual(processingSize(3024, 4032), [1500, 2000]);
  assert.deepEqual(processingSize(8192, 300), [8192, 300]);
  assert.equal(rasterDimensions(new DataView(new ArrayBuffer(16)), 'image/jpeg'), undefined);
});

test('reports a decodable-size hint separately from malformed file headers', async () => {
  const bytes = await sharp({ create: { width: 32, height: 24, channels: 4, background: '#334455' } }).png().toBuffer();
  bytes.writeUInt32BE(8192, 16);
  bytes.writeUInt32BE(2048, 20);
  await assert.rejects(checkRasterFile(new File([new Uint8Array(bytes)], 'large.png', { type: 'image/png' })), /16 MP/);
  await assert.rejects(checkRasterFile(new File(['invalid'], 'bad.png', { type: 'image/png' })), /yang valid/);
});

test('normalizes RGB to the model tensor layout and clamps its output to an alpha matte', () => {
  const rgba = new Uint8ClampedArray(MODEL_SIDE ** 2 * 4);
  rgba.set([100, 0, 50, 255]);
  const result = modelInput(rgba);
  assert.ok(Math.abs(result[0] - (1 - 0.485) / 0.229) < 0.00001);
  assert.ok(Math.abs(result[MODEL_SIDE ** 2] + 0.456 / 0.224) < 0.00001);
  const mask = new Float32Array(MODEL_SIDE ** 2).fill(0.25);
  mask[0] = 0.75;
  assert.deepEqual(matte(mask).slice(0, 8), new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 0]));
  assert.throws(() => matte(new Float32Array(MODEL_SIDE ** 2)), /memisahkan/);
  assert.throws(() => matte(new Float32Array(2)), /Ukuran mask/);
});
