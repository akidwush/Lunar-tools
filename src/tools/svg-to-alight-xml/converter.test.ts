import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import { convert, defaultOptions } from './converter.ts';
import { parseArtwork } from './source.ts';
import type { Options } from './options.ts';

const svg = (children: string, attributes = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" ${attributes}>${children}</svg>`;
const red = '<rect id="red" width="30" height="30" fill="#f00"/>';
const blue = '<circle id="blue" cx="80" cy="80" r="10" fill="blue"/>';
const rect = (id: string, x: number, color: string) =>
  `<rect id="${id}" x="${x}" width="20" height="20" fill="${color}"/>`;
function exportSvg(source: string, patch: Partial<Options> = {}) {
  const art = parseArtwork(source);
  return convert(art, { ...defaultOptions(art, 'Fixture'), ...patch });
}
const xmlDoc = (xml: string) => new DOMParser({
  onError: () => assert.fail('Malformed emitted XML'),
}).parseFromString(xml, 'application/xml');

test('exports Android scene metadata, selected layers, affine coordinates and requested timeline', () => {
  const art = parseArtwork(svg(`<g transform="translate(10 5)" opacity=".5">${red}${blue}</g>`));
  const options = defaultOptions(art, 'Name & "shape"');
  const result = convert(art, {
    ...options, width: 200, height: 100, fps: 60, duration: 1350,
    layers: [{ key: 0, enabled: true, label: '<&>' }],
  });
  const doc = xmlDoc(result.xml);
  const root = doc.documentElement;
  assert.equal(root?.getAttribute('title'), 'Name & "shape"');
  assert.equal(root?.getAttribute('amver'), '1028425');
  assert.equal(root?.getAttribute('width'), '200');
  assert.equal(root?.getAttribute('height'), '100');
  assert.equal(root?.getAttribute('fps'), '60');
  assert.equal(root?.getAttribute('totalTime'), '1350');
  assert.equal(doc.getElementsByTagName('shape').length, 1);
  assert.equal(doc.getElementsByTagName('shape')[0].getAttribute('label'), '<&>');
  assert.equal(doc.getElementsByTagName('shape')[0].getAttribute('endTime'), '1350');
  assert.equal(doc.getElementsByTagName('opacity')[0].getAttribute('value'), '0.5');
  assert.match(result.xml, /<path d="M-40 -45 H-10 V-15 H-40 Z"/);
});

test('maintains transform order, use resolution, basic CSS cascade and solid SVG paint', () => {
  const result = exportSvg(svg(`<style>rect { fill: red } .two {fill: #1234} #original {fill: rgb(30, 40, 50)}</style>
    <defs><rect id="original" class="two" transform="scale(2)" width="5" height="6"/></defs>
    <use href="#original" x="10" y="12" transform="translate(3 2)"/>
    <circle class="two" cx="51" cy="52" r="8"/>`));
  assert.equal(result.shapes, 2);
  assert.match(result.xml, /M-37 -36 H-27 V-24/);
  assert.match(result.xml, /#ff1e2832/);
  assert.match(result.xml, /#44112233/);
});

test('exports native contour holes with both winding rules', () => {
  const outer = 'M0 0H80V80H0Z';
  for (const [fillRule, inner] of [
    ['evenodd', 'M20 20H60V60H20Z'], ['nonzero', 'M20 20V60H60V20Z'],
  ]) {
    const result = exportSvg(svg(`<path fill-rule="${fillRule}" d="${outer} ${inner}"/>`));
    const doc = xmlDoc(result.xml);
    assert.equal(doc.getElementsByTagName('shape').length, 1);
    const contours = doc.getElementsByTagName('contour');
    assert.equal(contours.length, 2);
    assert.equal(contours[1].getAttribute('exclude'), 'true');
  }
});

test('rejects intersecting compound contours instead of writing incorrect exclusions', () => {
  assert.throws(() => exportSvg(svg('<path fill-rule="evenodd" d="M0 0H45V45H0Z M30 30H70V70H30Z"/>')),
    /berpotongan/);
});

test('maintains editable two-stop gradients, clip masks and uniform stroke widths', () => {
  const source = svg(`<defs>
    <linearGradient id="paint"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient>
    <clipPath id="clip"><rect width="60" height="60"/></clipPath>
  </defs>
  <g clip-path="url(#clip)" transform="translate(5 5) scale(2)">
    <rect width="30" height="30" fill="url(#paint)" stroke="#112233" stroke-width="2" stroke-linejoin="round"/>
  </g>`);
  const result = exportSvg(source);
  const doc = xmlDoc(result.xml);
  assert.equal(doc.getElementsByTagName('gradient')[0].getAttribute('end'), '1,0');
  assert.equal(doc.getElementsByTagName('path-stroke')[0].getAttribute('join'), 'round');
  assert.equal(doc.getElementsByTagName('size')[0].getAttribute('value'), '4');
  assert.equal(doc.getElementsByTagName('shape')[1].getAttribute('blending'), 'mask');
  assert.match(result.svg, /<clipPath id="c\d+">/);
});

test('groups colors across safely disjoint intervening layers', () => {
  const result = exportSvg(svg(rect('first', 0, 'red') + rect('barrier', 35, 'blue') + rect('last', 70, 'red')),
    { mode: 'color-groups' });
  const groups = xmlDoc(result.xml).getElementsByTagName('embedScene');
  assert.equal(result.colorLayers, 2);
  assert.equal(groups[0].getElementsByTagName('shape').length, 2);
});

test('keeps distinct color groups when regrouping could change overlap order', () => {
  const result = exportSvg(svg(rect('first', 0, 'red') + rect('barrier', 35, 'blue') + rect('last', 40, 'red')),
    { mode: 'color-groups' });
  const groups = xmlDoc(result.xml).getElementsByTagName('embedScene');
  assert.equal(result.colorLayers, 3);
  assert.equal(groups[2].getElementsByTagName('shape')[0].getAttribute('label'), 'last');
});

test('cleans only isolated small fill patches and keeps tiny holes', () => {
  const source = svg('<path d="M0 0H40V40H0Z M20 20V21H21V20Z M60 60H61V61H60Z"/>');
  const unchanged = exportSvg(source);
  assert.equal(unchanged.removed, 0);
  assert.equal(xmlDoc(unchanged.xml).getElementsByTagName('contour').length, 3);
  const cleaned = exportSvg(source, { mode: 'small-patch-cleanup', patchPercent: 0.05 });
  assert.equal(cleaned.removed, 1);
  assert.equal(xmlDoc(cleaned.xml).getElementsByTagName('contour').length, 2);
  assert.match(cleaned.xml, /exclude="true"/);
});

test('blocks external content, malformed XML, unsupported effects and invalid settings', () => {
  assert.throws(() => parseArtwork('<!DOCTYPE svg [<!ENTITY remote "data">]><svg/>'), /entitas/);
  assert.throws(() => parseArtwork(svg('<use href="https://example.org/x.svg#red"/>')), /eksternal/);
  assert.throws(() => parseArtwork(svg('<rect onload="abc()" width="5" height="5"/>')), /skrip/);
  assert.throws(() => parseArtwork(svg('<g>')), /XML/);
  assert.throws(() => parseArtwork(svg('<rect width="8" height="8" filter="url(#blur)"/>')), /filter/);
  assert.throws(() => exportSvg(svg(red), { fps: 241 }), /FPS/);
  assert.throws(() => exportSvg(svg(red), { layers: [] }), /Tidak ada layer/);
});
