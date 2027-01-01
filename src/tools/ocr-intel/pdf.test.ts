import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_PDF_BYTES, MAX_PDF_PIXELS, MAX_PDF_SIDE, inspectPdf, pdfTextExport, renderScale, type WordBox } from './pdf-types.ts';
import { canExportSearchable, wordTextMatrix } from './pdf-overlay.ts';
import { positionedWords } from './word-boxes.ts';

test('PDF input checks signatures and byte limits before reading', async () => {
  await assert.rejects(inspectPdf(new File(['invalid'], 'fake.pdf')), /Header PDF/);
  await assert.rejects(inspectPdf(new File([], 'empty.pdf')), /12 MiB/);
  await assert.rejects(inspectPdf(new File([new Uint8Array(MAX_PDF_BYTES + 1)], 'large.pdf')), /12 MiB/);
  assert.equal((await inspectPdf(new File(['%PDF-1.7'], 'file.pdf'))).kind, 'pdf');
});

test('page raster scale bounds area and side without changing aspect', () => {
  for (const [width, height] of [[612, 792], [792, 612], [20000, 80], [10000, 11000]]) {
    const scale = renderScale(width, height);
    assert.ok(Math.floor(width * scale) * Math.floor(height * scale) <= MAX_PDF_PIXELS);
    assert.ok(Math.floor(Math.max(width, height) * scale) <= MAX_PDF_SIDE);
    assert.ok(scale <= 200 / 72);
  }
  assert.throws(() => renderScale(0, 100), /Dimensi/);
  assert.throws(() => renderScale(Infinity, 50), /Dimensi/);
});

test('translates a rotated and offset viewport back to the original PDF page', () => {
  const word: WordBox = { text: 'Word', x0: 60, x1: 100, y0: 40, y1: 55, baseline: 50, slope: 0 };
  assert.deepEqual(wordTextMatrix([0, 2, 2, 0, 10, -14], word, 4, 1).map(value => value + 0), [0, 5, -5, 0, 32, 25]);
  assert.throws(() => wordTextMatrix([0, 0, 0, 0, 10, -14], word, 4, 1), /Posisi/);
});

test('rejects out-of-page OCR word positions and reports unavailable overlays', () => {
  const bbox = { x0: 10, y0: 10, x1: 35, y1: 25 };
  const output = (x1: number) => ({ blocks: [{ paragraphs: [{ lines: [{
    baseline: { x0: 10, x1: 35, y0: 24, y1: 25 },
    words: [{ text: 'kata', bbox: { ...bbox, x1 } }],
  }] }] }] });
  const words = positionedWords(output(35), 60, 40);
  assert.deepEqual(words, [{ text: 'kata', ...bbox, baseline: 24, slope: 0.04 }]);
  assert.equal(positionedWords(output(61), 60, 40), undefined);
  const page = { number: 1, text: 'kata', existingText: false, thumbnail: new Blob() };
  assert.equal(canExportSearchable([page]), false);
  assert.equal(pdfTextExport([page, { ...page, number: 2 }]), 'Halaman 1\nkata\n\nHalaman 2\nkata');
});
