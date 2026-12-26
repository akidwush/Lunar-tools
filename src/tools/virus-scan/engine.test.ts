import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { inspectFile, inspectText } from './engine.ts';

test('URL and domain heuristics retain weights and redact URL path and credentials', () => {
  const report = inspectText('url', 'http://user:abc@192.0.2.10:8989/setup.exe?token=local');
  assert.equal(report.score, 9);
  assert.equal(report.risk, 'Tinggi');
  assert.equal(report.subject, 'http://192.0.2.10:8989');
  assert.doesNotMatch(JSON.stringify(report), /user:abc|setup\.exe|token=local/);
  assert.equal(inspectText('domain', 'contoh.id').risk, 'Rendah');
  assert.equal(inspectText('domain', 'éxample.test').score, 2);
  assert.throws(() => inspectText('url', 'file:///a'));
  assert.throws(() => inspectText('domain', '192.0.2.10'));
});

test('IP and hash classify valid input without declaring a reputation', () => {
  assert.equal(inspectText('ip', '0:0:0:0:0:0:0:1').facts.classification, 'Loopback');
  assert.equal(inspectText('ip', '::ffff:10.0.0.1').facts.classification, 'IPv4-mapped · Private network');
  assert.equal(inspectText('hash', 'a'.repeat(64)).risk, 'Tidak dinilai');
  assert.throws(() => inspectText('ip', '0127.0.0.1'));
  assert.throws(() => inspectText('hash', 'A'.repeat(63)));
});

test('file inspection detects incompatible signatures and computes the full file digest', async () => {
  const bytes = Uint8Array.of(0x4d, 0x5a, 0x00, 0x01);
  const fake = new File([bytes], 'cover.jpg.pdf', { type: 'application/pdf' });
  const report = await inspectFile(fake);
  assert.equal(report.facts.detectedType, 'MZ Executable');
  assert.equal(report.facts.sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.equal(report.score, 3);
  await assert.rejects(inspectFile(new File([bytes], 'invalid.unsupported')));
});
