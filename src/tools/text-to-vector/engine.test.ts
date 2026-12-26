import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { convert, defaultOptions } from '../svg-to-alight-xml/converter.ts';
import { parseArtwork } from '../svg-to-alight-xml/source.ts';
import { readFont, textSvg } from './engine.ts';
import { DEFAULTS } from './options.ts';

function font() {
  const source = readFileSync(new URL('./NotoSans-Regular.ttf', import.meta.url));
  return readFont(new Uint8Array(source).buffer);
}

test('converts glyph outlines into editable Alight contours rather than a text layer', () => {
  const svg = textSvg(font(), { ...DEFAULTS, text: 'BO' });
  assert.match(svg, /<path /);
  assert.doesNotMatch(svg, /<text/);
  const art = parseArtwork(svg);
  const options = defaultOptions(art, 'Glyph outlines');
  const { xml, shapes } = convert(art, { ...options, nested: false });
  assert.equal(shapes, 2);
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  assert.equal(Array.from(doc.getElementsByTagName('contour')).filter((el) =>
    el.getAttribute('exclude') === 'true').length, 3);
});

test('word mode exports multiline text and native strokes', () => {
  const svg = textSvg(font(), { ...DEFAULTS, text: 'LUNAR\nTOOLS', mode: 'word', paint: 'both', stroke: '#ffffff' });
  const art = parseArtwork(svg);
  const { xml, shapes } = convert(art, { ...defaultOptions(art, 'Words'), nested: false });
  assert.equal(shapes, 2);
  assert.match(xml, /label="LUNAR"/);
  assert.match(xml, /label="TOOLS"/);
  assert.match(xml, /<path-stroke /);
});

test('rejects unsupported files, oversized text, and missing glyphs instead of exporting placeholders', () => {
  assert.throws(() => readFont(new Uint8Array(20).buffer), /TTF atau OTF/);
  const face = font();
  assert.throws(() => textSvg(face, { ...DEFAULTS, text: 'x'.repeat(401) }), /400 karakter/);
  assert.throws(() => textSvg(face, { ...DEFAULTS, text: '\u{1F6F8}' }), /tidak memuat/);
});
