import test from 'node:test';
import assert from 'node:assert/strict';
import { fitsOcrImage, isOcrLanguage, MAX_OCR_BYTES, readOcrImage } from './input.ts';

function pngHeader(width: number, height: number) {
  const bytes = new Uint8Array(33);
  const view = new DataView(bytes.buffer);
  for (const [offset, value] of [[0, 0x89504e47], [4, 0x0d0a1a0a], [8, 13], [12, 0x49484452], [16, width], [20, height]]) {
    view.setUint32(offset, value);
  }
  return bytes;
}

test('OCR validates dimensions at both side and area limits', () => {
  assert.equal(fitsOcrImage(3000, 2000), true);
  assert.equal(fitsOcrImage(3000, 2001), false);
  assert.equal(fitsOcrImage(4097, 1), false);
  assert.equal(fitsOcrImage(0, 1), false);
  assert.equal(fitsOcrImage(Infinity, 1), false);
});

test('OCR checks real headers and rejects oversized metadata before decode', async () => {
  const file = new File([pngHeader(1080, 340)], 'sample.png', { type: 'image/png' });
  assert.deepEqual(await readOcrImage(file), { file, width: 1080, height: 340 });
  await assert.rejects(readOcrImage(new File([pngHeader(5000, 2)], 'large.png', { type: 'image/png' })), /6 MP/);
  await assert.rejects(readOcrImage(new File(['no PNG header'], 'bad.png', { type: 'image/png' })), /tidak dapat dibaca/);
  await assert.rejects(readOcrImage(new File([pngHeader(100, 100)], 'bad.png', { type: 'image/svg+xml' })), /Pilih gambar/);
  await assert.rejects(readOcrImage(new File([new Uint8Array(MAX_OCR_BYTES + 1)], 'large.jpg', { type: 'image/jpeg' })), /10 MiB/);
});

test('OCR allows only the three local language presets', () => {
  for (const value of ['ind', 'eng', 'ind+eng']) assert.equal(isOcrLanguage(value), true);
  for (const value of ['', 'auto', 'constructor', '__proto__', '../eng']) assert.equal(isOcrLanguage(value), false);
});
