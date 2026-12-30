import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMetadata } from '../core/metadata.ts';
import { jpegHeader, pngHeader, webpHeader } from './container-fixtures.ts';

test('JPEG parses APP, EXIF, 8/16-bit DQT zigzag and SOF sampling without decoding original coefficients', () => {
  const report = parseMetadata(jpegHeader());
  assert.equal(report.state, 'available');
  assert.deepEqual(report.dimensions, { width: 32, height: 24 });
  assert.deepEqual(report.exif, { state: 'available', orientation: 6 });
  assert.ok(report.jpeg);
  assert.deepEqual(report.jpeg.appMarkers, [1, 11]);
  assert.equal(report.jpeg.coefficientSource, 'not-decoded');
  assert.equal(report.jpeg.quantizationTables[0].zigzag[63], 64);
  assert.equal(report.jpeg.quantizationTables[1].precision, 16);
  assert.equal(report.jpeg.quantizationTables[1].zigzag[63], 320);
  assert.deepEqual(report.jpeg.sampling[0], { id: 1, horizontal: 2, vertical: 2, quantizationTable: 0 });
  assert.equal(report.xmp, 'unverified');
  assert.deepEqual(report.provenance, { state: 'unverified', carriers: ['jpeg-app11-jumbf'] });
  assert.ok(report.software.some(item => item.source === 'xmp' && item.value === 'Local XMP'));
});

test('PNG text and WebP chunks keep provenance unverified and mark compressed text separately', () => {
  const png = parseMetadata(pngHeader());
  const webp = parseMetadata(webpHeader());
  assert.equal(png.state, 'available');
  assert.equal(png.text.state, 'unverified');
  assert.deepEqual(png.text.keywords, ['Software', 'XML:com.adobe.xmp', 'Comment']);
  assert.deepEqual(png.provenance.carriers, ['png-caBX']);
  assert.deepEqual(webp.dimensions, { width: 32, height: 24 });
  assert.deepEqual(png.png, { bitDepth: 8, colorType: 6, interlaced: false });
  assert.deepEqual(webp.webp, { encoding: 'lossless', extended: true });
  assert.equal(webp.state, 'available');
  assert.equal(webp.exif.orientation, 6);
  assert.equal(webp.xmp, 'unverified');
  assert.deepEqual(webp.provenance, { state: 'unverified', carriers: ['webp-C2PA'] });
});

test('truncation, invalid length, CRC and unsupported metadata stay distinguishable', () => {
  const png = pngHeader();
  // Change IHDR's stored checksum and leave chunk framing intact.
  png[29] ^= 1;
  assert.equal(parseMetadata(png).state, 'malformed');
  assert.ok(parseMetadata(png).issues.includes('png-metadata-crc'));
  assert.equal(parseMetadata(jpegHeader().subarray(0, 22)).state, 'malformed');
  assert.equal(parseMetadata(webpHeader().subarray(0, 15)).state, 'malformed');
  assert.equal(parseMetadata(Uint8Array.of(0, 1, 2)).state, 'unverified');
  assert.equal(parseMetadata().state, 'absent');
  for (const example of [jpegHeader(), pngHeader(), webpHeader()]) {
    for (let cut = 1; cut < example.length; cut++) assert.doesNotThrow(() => parseMetadata(example.subarray(0, cut)));
  }
});

test('view offsets are honored and the EXIF parser ignores nested GPS pointers', () => {
  const original = pngHeader();
  const view = new Uint8Array(original.length + 16);
  view.set(original, 11);
  assert.deepEqual(parseMetadata(view.subarray(11, 11 + original.length)), parseMetadata(original));
  assert.equal(JSON.stringify(parseMetadata(jpegHeader())).includes('GPS'), false);
});
