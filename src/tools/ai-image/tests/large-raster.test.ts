import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { parseMetadata } from '../../ai-image-detector/core/metadata.ts';
import { MAX_OUTPUT_BYTES, prepareReference, validateOutput } from '../core/image-files.ts';
import { fixtureDimensions, largeRasterCases, paddedRaster } from './large-raster-fixture.ts';

function installDecoder(onDecode: (file: Blob) => unknown) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'createImageBitmap');
  Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true, value: onDecode });
  return () => {
    if (original) Object.defineProperty(globalThis, 'createImageBitmap', original);
    else Reflect.deleteProperty(globalThis, 'createImageBitmap');
  };
}

for (const { format, size } of largeRasterCases) {
  test(`AI Image accepts a valid ${format} result of ${size / (1024 * 1024)} MiB without raising the LIFE limit`, async (t) => {
    const bytes = await paddedRaster(format, size);
    const decoded = await sharp(bytes).raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([decoded.info.width, decoded.info.height], [fixtureDimensions.width, fixtureDimensions.height]);
    assert.equal(bytes.length, size);

    const life = parseMetadata(bytes);
    assert.equal(life.dimensions, undefined);
    assert.ok(life.issues.includes('file-parser-budget'));

    const blob = new Blob([new Uint8Array(bytes)], { type: `image/${format}` });
    let closed = false;
    t.after(installDecoder(() => ({
      width: decoded.info.width,
      height: decoded.info.height,
      close() { closed = true; },
    })));
    const output = await validateOutput(blob);
    assert.deepEqual(output, { blob, mime: `image/${format}`, ...fixtureDimensions });
    assert.equal(closed, true);
    await assert.rejects(prepareReference(blob), /Ukuran file gambar melampaui batas/);
  });
}

test('AI Image rejects output above 32 MiB or the side limit before browser decode', async (t) => {
  let decodes = 0;
  t.after(installDecoder(() => { decodes++; throw new Error('Unexpected decode'); }));
  const oversized = await paddedRaster('webp', MAX_OUTPUT_BYTES + 2);
  await assert.rejects(
    validateOutput(new Blob([new Uint8Array(oversized)], { type: 'image/webp' })),
    /Ukuran file gambar melampaui batas/,
  );
  const wide = await sharp({ create: { width: 8193, height: 1, channels: 3, background: 'white' } })
    .png().toBuffer();
  await assert.rejects(
    validateOutput(new Blob([new Uint8Array(wide)], { type: 'image/png' })),
    /Dimensi gambar melampaui batas memori perangkat/,
  );
  assert.equal(decodes, 0);
});
