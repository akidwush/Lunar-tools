import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allowancePercent, identity } from '../runtime/puter-auth.ts';
import { createSdkLoader, PUTER_SDK_URL, validSdk } from '../runtime/puter-sdk.ts';
import type { PuterSdk } from '../runtime/puter-types.ts';
import { createGenerator } from '../core/generation-engine.ts';
import { generationOptions, validateRequest, fallbackModels, type GenerationRequest } from '../core/generation-options.ts';
import { detectImageMime, checkReferenceBytes, type PreparedImage } from '../core/image-files.ts';
import { compatibleModels, curated, defaultQuality, models, preferred, referenceRange } from '../core/model-catalog.ts';
import { createDiscovery, intersectCatalog } from '../core/model-discovery.ts';
import { errorMessage, canRecover } from '../core/provider-errors.ts';
import { fetchResultBlob, readBounded, resultSource } from '../core/result-image.ts';
import { styles, variationPrompt, withStyle } from '../core/prompt-presets.ts';

function sdk(): PuterSdk {
  return {
    ai: { async txt2img() { return { src: 'https://files.example.com/asset.png' }; } },
    auth: { isSignedIn: () => true, async signIn() {}, async getUser() { return { uuid: 'test-account', username: 'tester' }; } },
  };
}
function model(id: string) {
  const entry = models.find(item => item.id === id);
  assert.ok(entry);
  return entry;
}

test('canonical catalog, inferred aliases, eligibility, 1–4 limits, and curated priority', () => {
  assert.deepEqual(models.map(entry => entry.id), [
    'openai/gpt-image-2.5-flare', 'dola-seedream-5-0-flash-260915', 'black-forest-labs/flux-2-klein-4b',
    'openai/gpt-image-2.5-sunburst', 'google/gemini-3.1-flash-image', 'openai/gpt-image-2',
    'x-ai/grok-imagine-image-2.0', 'dola-seedream-5-0-pro-260628', 'leonardoai/lucid-origin', 'qwen/qwen-image',
  ]);
  assert.equal(preferred(curated).id, 'openai/gpt-image-2.5-flare');
  assert.equal(curated.some(entry => entry.id === 'dola-seedream-5-0-flash-260915'), false);
  assert.deepEqual(intersectCatalog({ result: ['gpt-image-2.5-flare', { id: 'replicate:qwen/qwen-image' }, 'unknown'] })?.map(entry => entry.id),
    ['openai/gpt-image-2.5-flare', 'qwen/qwen-image']);
  assert.equal(compatibleModels(models, 'edit').some(entry => entry.id.startsWith('leonardo')), false);
  assert.equal(compatibleModels(models, 'multi').some(entry => entry.id.startsWith('qwen')), false);
  assert.deepEqual(referenceRange('multi', model('dola-seedream-5-0-pro-260628')), { min: 2, max: 4 });
});

test('discovery deduplicates concurrent calls, expires after five minutes, and distinguishes empty live from error', async () => {
  let now = 0;
  let calls = 0;
  const provider = sdk();
  provider.drivers = { async call(iface, method, args) {
    assert.deepEqual([iface, method, args], ['puter-image-generation', 'models', {}]);
    calls++;
    if (calls === 2) return { result: [] };
    if (calls === 3) throw new Error('discovery offline');
    return { result: [{ name: 'QWEN-IMAGE' }] };
  } };
  const discover = createDiscovery(() => now);
  const first = discover(provider, 'account');
  assert.equal(first, discover(provider, 'account'));
  assert.equal((await first).models[0]?.id, 'qwen/qwen-image');
  now = 300_000;
  assert.deepEqual(await discover(provider, 'account'), { models: [], live: true });
  assert.deepEqual(await discover(provider, 'different account'), { models: curated, live: false });
  assert.equal(calls, 3);
});

test('generation options: ratios, exact input order, all quality encodings and model edit default', () => {
  const input = 'data:image/png;base64,AA==';
  const ordered = [input, new Blob(['image'], { type: 'image/webp' })];
  assert.deepEqual(generationOptions(model('openai/gpt-image-2'), '16:9', 'auto', ordered, 'owned.png'),
    { model: 'openai/gpt-image-2', ratio: { w: 16, h: 9 }, quality: 'auto', input_images: ordered, puter_output_path: 'owned.png' });
  assert.deepEqual(generationOptions(model('google/gemini-3.1-flash-image'), '3:4', '2K', [input]).input_images, [input]);
  assert.equal(generationOptions(model('black-forest-labs/flux-2-klein-4b'), '1:1', '0.25', []).output_megapixels, '0.25');
  assert.equal(generationOptions(model('leonardoai/lucid-origin'), '4:3', 'ultra', []).generation_mode, 'ultra');
  assert.deepEqual(generationOptions(model('qwen/qwen-image'), '9:16', 'Speed', [input]).providerOptions, { imageSize: 'optimize_for_speed' });
  assert.equal(defaultQuality(model('x-ai/grok-imagine-image-2.0'), 'edit'), 'medium');
});

test('prompt styles change the actual request once; variation and invalid requests respect bounds', () => {
  assert.equal(styles.length, 11);
  const styled = withStyle('  Kota, ', styles[0][1]);
  assert.match(styled, /^Kota, photorealistic/);
  assert.equal(withStyle(styled, styles[0][1]), styled);
  assert.equal(variationPrompt('0'.repeat(2500)).length, 2000);
  const request: GenerationRequest = { prompt: 'x', mode: 'generate', model: models[0], ratio: '1:1', quality: 'low', references: [] };
  assert.throws(() => validateRequest(request), /3–2.000/);
  assert.throws(() => validateRequest({ ...request, prompt: 'x'.repeat(2001) }), /3–2.000/);
  assert.throws(() => validateRequest({ ...request, prompt: 'Valid', mode: 'multi' }), /2–4/);
  assert.throws(() => validateRequest({ ...request, prompt: 'Valid', quality: '4K' }), /kompatibel/);
});

test('identity and allowance are account-scoped and missing fields never become a zero', async () => {
  const provider = sdk();
  assert.deepEqual(await identity(provider), { id: 'test-account', name: 'tester' });
  provider.auth.isSignedIn = () => false;
  assert.equal(await identity(provider), null);
  assert.equal(allowancePercent({ allowanceInfo: { monthUsageAllowance: 10, remaining: 4 } }), 40);
  assert.equal(allowancePercent({ allowanceInfo: { monthUsageAllowance: 10, remaining: -5 } }), 0);
  assert.equal(allowancePercent({ allowanceInfo: { monthUsageAllowance: 10, remaining: null } }), null);
  assert.equal(allowancePercent({ allowanceInfo: { monthUsageAllowance: 0, remaining: 0 } }), null);
});

test('provider recovery is fail-closed for ambiguous and billed outcomes', () => {
  assert.equal(canRecover({ code: 'model_not_found' }), true);
  assert.equal(canRecover({ error: { status: 400, message: 'Unsupported provider route' } }), true);
  for (const value of [
    { status: 401, code: 'model_not_found' }, { status: 403 }, { status: 402 }, { status: 429 },
    { status: 503, code: 'model_not_found' }, { status: 502, code: 'internal_error' },
    { code: 'unknown_error' }, { code: 'upstream_failed' }, { code: 'moderation_flagged', message: 'Excluded route' },
    { code: 'invalid_image' }, new DOMException('canceled'), new TypeError('Failed to fetch'),
  ]) assert.equal(canRecover(value), false);
  assert.match(errorMessage({ error: 'popup_blocked' }), /diblokir/);
  assert.match(errorMessage({ error: 'auth_window_closed' }), /dibatalkan/);
  assert.match(errorMessage({ code: 'email_must_be_confirmed' }), /Konfirmasi email/);
});

const sample: PreparedImage = {
  blob: new Blob(['fake test bytes'], { type: 'image/png' }), mime: 'image/png', width: 32, height: 32,
};
const request: GenerationRequest = { prompt: 'Contoh port Puter', mode: 'generate', model: models[0], ratio: '1:1', quality: 'low', references: [] };
const generate = createGenerator({
  async input(blob) { return blob; },
  async output() { return sample.blob; },
  async verify() { return sample; },
  release() {},
});

test('engine rechecks access for one compatible recovery and deletes only its own unique outputs', async () => {
  const puter = sdk();
  const modelIds: string[] = [];
  const output: string[] = [];
  const deleted: string[] = [];
  const phases: string[] = [];
  let checks = 0;
  puter.fs = { async read() { return sample.blob; }, async delete(path) { deleted.push(path); } };
  puter.ai.txt2img = async (_prompt, options) => {
    assert.notEqual(options, true);
    if (options === true) throw Error('Unexpected test flag');
    const { model: id, puter_output_path } = options;
    assert.ok(puter_output_path);
    output.push(puter_output_path);
    modelIds.push(id);
    if (modelIds.length === 1) throw { code: 'model_not_found' };
    return {};
  };
  const result = await generate(request, { sdk: puter, accountId: 'test-account', catalog: models,
    signal: new AbortController().signal, async authorize() { checks++; }, phase: state => phases.push(state), warn: assert.fail });
  assert.deepEqual(modelIds, ['openai/gpt-image-2.5-flare', 'openai/gpt-image-2']);
  assert.equal(result.recovered, true);
  assert.equal(result.model.id, modelIds[1]);
  assert.deepEqual(deleted, output);
  assert.equal(new Set(output).size, 2);
  assert.ok(output.every(path => /^lunar-ai-temp-[\da-f-]+\.png$/.test(path)));
  assert.deepEqual(phases, ['preparing', 'generating', 'recovering', 'materializing']);
  assert.equal(checks, 2);
  assert.equal(fallbackModels(curated, { ...request, quality: 'max' }).length, 1);
});

test('denied reauthorization, generation error, account change, and unmount do not trigger duplicate inference', async () => {
  for (const scenario of ['denied', 'ambiguous', 'different-account', 'unmount', 'second-route-denied'] as const) {
    let calls = 0;
    let checks = 0;
    const puter = sdk();
    const controller = new AbortController();
    puter.ai.txt2img = async () => {
      calls++;
      if (scenario === 'unmount') { controller.abort(); return {}; }
      if (scenario === 'ambiguous') throw { status: 503 };
      throw { code: 'model_not_found' };
    };
    if (scenario === 'different-account') puter.auth.getUser = async () => ({ uuid: 'different' });
    await assert.rejects(generate(request, { sdk: puter, accountId: 'test-account', catalog: models, signal: controller.signal,
      async authorize() { if (++checks === 2 && scenario === 'denied') throw new Error('TOOL_ACCESS_DENIED'); }, phase() {}, warn() {} }));
    assert.equal(calls, scenario === 'different-account' ? 0 : scenario === 'second-route-denied' ? 2 : 1);
  }
});

test('stale output is released even if cleanup fails, and failure notifies the caller', async () => {
  const puter = sdk();
  const controller = new AbortController();
  let freed = 0;
  let warned = 0;
  puter.fs = { async read() { return sample.blob; }, async delete() { throw new Error('offline'); } };
  puter.ai.txt2img = async () => { controller.abort(); return {}; };
  const instance = createGenerator({
    async input(blob) { return blob; }, async output() { assert.fail(); }, async verify() { assert.fail(); },
    release() { freed++; },
  });
  await assert.rejects(instance(request, { sdk: puter, accountId: 'test-account', catalog: models,
    signal: controller.signal, async authorize() {}, phase() {}, warn() { warned++; } }));
  assert.equal(freed, 1);
  assert.equal(warned, 1);
});

test('output validates public URLs and byte caps, CORS relay happens only on transport failure', async () => {
  for (const src of ['javascript:alert(1)', 'https://user:pass@example.com', 'https://127.0.0.1/file', 'https://local.internal/file',
    'blob:https://other.example.com/path', 'data:image/svg+xml;base64,AA==']) {
    assert.throws(() => resultSource({ src }, 'https://lunar.example.com'));
  }
  assert.equal(resultSource({ src: 'blob:https://lunar.example.com/path' }, 'https://lunar.example.com'), 'blob:https://lunar.example.com/path');
  const controller = new AbortController();
  await assert.rejects(readBounded(new Response('oversize'), controller.signal, 4));
  const puter = sdk();
  let calls = 0;
  puter.net = { async fetch() { calls++; return new Response('ok'); } };
  const url = 'https://images.example.com/result';
  const blob = await fetchResultBlob(url, puter, controller.signal, async () => { throw new TypeError('CORS'); });
  assert.equal(await blob.text(), 'ok');
  await assert.rejects(fetchResultBlob(url, puter, controller.signal, async () => new Response('', { status: 403 })));
  assert.equal(calls, 1);
  assert.equal(detectImageMime(Uint8Array.from([0xff, 0xd8, 0xff])), 'image/jpeg');
  assert.equal(detectImageMime(new TextEncoder().encode('<svg>')), undefined);
  assert.throws(() => checkReferenceBytes([new Blob()]));
});

test('SDK loader singleton uses the fixed origin, detects missing capabilities, and retries after timeout', async () => {
  const scripts: TestScript[] = [];
  class TestScript extends EventTarget {
    src = '';
    async = false;
    dataset: Record<string, string> = {};
    removed = false;
    remove() { this.removed = true; }
  }
  const doc = { createElement: () => new TestScript(), head: { append: (script: TestScript) => { scripts.push(script); } } };
  // The injected host needs only the loader's DOM operations.
  let global: unknown;
  const load = createSdkLoader(doc, () => global, 15);
  const initial = load();
  assert.equal(initial, load());
  assert.equal(scripts[0].src, PUTER_SDK_URL);
  await assert.rejects(initial, /TIMEOUT/);
  assert.equal(scripts[0].removed, true);
  const incomplete = load();
  scripts[1].dispatchEvent(new Event('load'));
  await assert.rejects(incomplete, /INCOMPATIBLE/);
  assert.equal(scripts[1].removed, true);
  const provider = sdk();
  assert.equal(validSdk({ auth: {} }), false);
  global = provider;
  const success = load();
  scripts[2].dispatchEvent(new Event('load'));
  assert.equal(await success, provider);
  assert.equal(load(), success);
});
