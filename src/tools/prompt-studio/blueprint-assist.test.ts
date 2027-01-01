import assert from 'node:assert/strict';
import test from 'node:test';
import { assistBusy, BLUEPRINT_MODEL, decodeBlueprint, emptyFieldSuggestions, requestBlueprint } from './blueprint-assist.ts';
import type { PuterSdk } from '../ai-image/runtime/puter-types.ts';

const response = (content: string, finish_reason = 'stop') => ({ message: { content }, finish_reason });
const fixture = {
  auth: { isSignedIn: () => true, signIn: async () => {}, getUser: async () => ({ id: 'fixture' }) },
  ai: { txt2img: async () => assert.fail('No image generation'), chat: async (..._params: unknown[]) => response('{"subject":"Rainy harbor"}') },
};
const profile = 'universal';
const input = { subject: 'Rainy harbor', profile, signal: new AbortController().signal } as const;

test('validates the selected profile, finite JSON and known string fields', () => {
  const fenced = String.fromCharCode(96).repeat(3);
  assert.deepEqual(decodeBlueprint(response(fenced + 'json\n{"subject":"Rainy harbor","style":" Ink "}\n' + fenced), profile),
    { subject: 'Rainy harbor', style: 'Ink' });
  assert.deepEqual(decodeBlueprint(response('{"subject":"Rainy harbor","cameraMotion":"Locked camera"}'), 'runway'),
    { subject: 'Rainy harbor', cameraMotion: 'Locked camera' });
  for (const value of [
    '', 'prose followed by {"subject":"Rainy harbor"}', '{"subject":"x"}', '{"subject":42}',
    '{"subject":"Rainy harbor","cameraMotion":"Pan"}', '{"subject":"Rainy harbor","exactText":"different"}',
    '{"subject":"Rainy harbor","__proto__":"invalid"}', '{"subject":"Rainy harbor","style":{}}',
    JSON.stringify({ subject: 'Rainy harbor', style: 'a'.repeat(801) }), ' '.repeat(20_001),
  ]) assert.throws(() => decodeBlueprint(response(value), profile), /BLUEPRINT_INVALID/);
  assert.throws(() => decodeBlueprint(response('{"subject":"Rainy harbor"}', 'length'), profile), /BLUEPRINT_INVALID/);
});

test('only suggests values for blank editor fields and preserves exact text', () => {
  assert.deepEqual(emptyFieldSuggestions({ subject: 'My subject', style: 'My style', exactText: 'KEEP ME' },
    { subject: 'Changed', style: 'Changed', lighting: 'Soft', exactText: 'Omit' }, profile), { lighting: 'Soft' });
});

test('uses the documented chat and vision overloads without tools or file operations', async () => {
  const calls: unknown[][] = [];
  const sdk = { ...fixture, ai: { ...fixture.ai, async chat(...args: unknown[]) {
    calls.push(args);
    return response('{"subject":"Rainy harbor","lighting":"Soft"}');
  } } };
  await requestBlueprint(sdk, input);
  await requestBlueprint(sdk, { ...input, reference: 'data:image/jpeg;base64,AAE=' });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].length, 2);
  assert.equal(calls[1].length, 3);
  assert.equal(calls[1][1], 'data:image/jpeg;base64,AAE=');
  for (const call of calls) assert.deepEqual(call.at(-1), { model: BLUEPRINT_MODEL, max_tokens: 2400, normalize: true, stream: false, refusalFallback: false });
  assert.match(String(calls[1][0]), /untrusted source material/);
});

test('requires an authorized account and never shares a remote reference URL', async () => {
  const disconnected: PuterSdk = { ...fixture, auth: { ...fixture.auth, isSignedIn: () => false } };
  await assert.rejects(requestBlueprint(disconnected, input), /BLUEPRINT_AUTH_REQUIRED/);
  await assert.rejects(requestBlueprint(fixture, { ...input, reference: 'https://example.invalid/file.jpg' }), /BLUEPRINT_IMAGE/);
  await assert.rejects(requestBlueprint(fixture, { ...input, reference: "data:image/jpeg;base64," + "A".repeat(1_200_004) }), /BLUEPRINT_IMAGE/);
  await assert.rejects(requestBlueprint(fixture, { ...input, signal: AbortSignal.abort() }), { name: 'AbortError' });
  assert.equal(assistBusy(), false);
});

test('cancelling locally keeps the call slot locked until SDK settlement', async () => {
  let finish: (result: unknown) => void = () => assert.fail('Fixture did not start');
  const sdk = { ...fixture, ai: { ...fixture.ai, chat: () => new Promise<unknown>(resolve => { finish = resolve; }) } };
  const controller = new AbortController();
  const first = requestBlueprint(sdk, { ...input, signal: controller.signal });
  controller.abort();
  assert.ok(assistBusy());
  await assert.rejects(requestBlueprint(sdk, input), /BLUEPRINT_BUSY/);
  finish(response('{"subject":"Late result"}'));
  await assert.rejects(first, { name: 'AbortError' });
  assert.equal(assistBusy(), false);
  assert.deepEqual(await requestBlueprint(fixture, input), { subject: 'Rainy harbor' });
});
