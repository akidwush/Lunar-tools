import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avatar, DEFAULT, parseConfig, STYLE_NAMES } from './engine.ts';

test('renders every selected DiceBear definition and round-trips a reproducible seed', () => {
  for (const style of Object.keys(STYLE_NAMES)) {
    const config = parseConfig({ ...DEFAULT, style, seed: 'Lunar Studio', size: 256, transparent: true });
    const markup = avatar(config);
    assert.match(markup, /<svg\b/);
    assert.match(markup, /width="256"/);
    assert.equal(markup, avatar(parseConfig(JSON.parse(JSON.stringify(config)))));
    assert.notEqual(markup, avatar({ ...config, seed: 'Variation' }));
  }
});

test('accepts only trusted bundled styles and strips all unknown imported properties', () => {
  assert.throws(() => parseConfig({ ...DEFAULT, style: 'other' }));
  assert.throws(() => parseConfig({ ...DEFAULT, size: 4096 }));
  assert.throws(() => parseConfig({ ...DEFAULT, background: 'url(https://example.test)' }));
  assert.deepEqual(parseConfig({ ...DEFAULT, definition: { malicious: 'ignored' } }), DEFAULT);
});
