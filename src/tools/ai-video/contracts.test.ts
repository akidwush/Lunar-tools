import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import type { PuterSdk } from '../ai-image/runtime/puter-types.ts';
import { generateVideo, videoBusy, videoFile } from './engine.ts';
import { buildOptions, MAX_VIDEO, type VideoRequest } from './options.ts';

const request: VideoRequest = { prompt: ' A paper lantern moves. ', mode: 'text', model: 'wan', seconds: 15, aspect: '9:16', resolution: '1080p' };
const bytes = await readFile(new URL('../../../tests/fixtures/ai-video-portrait.mp4', import.meta.url));
const clip = new Blob([new Uint8Array(bytes)], { type: 'application/octet-stream' });

test('video model options follow the documented Wan and Veo contracts', () => {
  const output = 'temp.mp4';
  const wan = buildOptions(request, output);
  assert.deepEqual(wan, { prompt: 'A paper lantern moves.', options: {
    model: 'togetherai:wan-ai/wan2.7-t2v', seconds: 15, puter_output_path: output, size: '1080x1920',
  } });
  const reference = new File([], 'first.png');
  const image = buildOptions({ ...request, mode: 'image', reference, seconds: 2, aspect: '16:9' }, output);
  assert.equal(image.options.model, 'togetherai:wan-ai/wan2.7-i2v');
  assert.equal(image.options.size, '1920x1080');
  assert.equal(image.options.input_reference, reference);
  for (const model of ['veo', 'veo-lite'] as const) {
    const veo = buildOptions({ ...request, model, seconds: 6, mode: 'image', reference }, output);
    assert.equal(veo.options.model, 'togetherai:google/veo-3.1' + (model === 'veo-lite' ? '-lite' : ''));
    assert.equal('size' in veo.options, false);
    assert.equal(veo.options.input_reference, reference);
  }
  assert.throws(() => buildOptions({ ...request, mode: 'image' }, output), /frame pertama/);
  assert.throws(() => buildOptions({ ...request, model: 'veo' }, output), /Durasi/);
});

test('video MIME is determined from bytes and rejects incomplete or nonvideo content', async () => {
  const value = await videoFile(clip, clip.size);
  assert.equal(value.extension, 'mp4');
  assert.equal(value.blob.type, 'video/mp4');
  assert.deepEqual(new Uint8Array(await value.blob.arrayBuffer()), new Uint8Array(bytes));
  await assert.rejects(videoFile(clip, clip.size + 1), /tidak lengkap/);
  await assert.rejects(videoFile(new Blob(['<html>']), 6), /MP4 atau WebM/);
});

function makeSdk({ held, size = clip.size }: { held?: Promise<unknown>; size?: number } = {}) {
  let called = () => {};
  const submitted = new Promise<void>(resolve => { called = resolve; });
  const accesses: { operation: string; path: string; options?: object }[] = [];
  let current = 'member';
  const sdk: PuterSdk = {
    auth: { isSignedIn: () => true, signIn: async () => {}, getUser: async () => ({ uuid: current }) },
    ai: {
      txt2img: async () => { throw Error('Unexpected generation'); },
      txt2vid: async (_prompt, options) => {
        accesses.push({ operation: 'gen', path: options.puter_output_path, options });
        called();
        return held ?? {};
      },
    },
    fs: {
      stat: async (path, options) => { accesses.push({ operation: 'stat', path, options }); return { size }; },
      read: async (path, options) => { accesses.push({ operation: 'read', path, options }); return clip; },
      delete: async (path, options) => { accesses.push({ operation: 'delete', path, options }); },
    },
  };
  return { sdk, submitted, accesses, changeAccount: () => { current = 'other'; } };
}

const attempt = (sdk: PuterSdk, overrides: Partial<Parameters<typeof generateVideo>[1]> = {}) =>
  generateVideo(request, { sdk, accountId: 'member', signal: new AbortController().signal,
    authorize: async () => ({ allowed: true }), phase: () => {}, warn: () => {}, ...overrides });

test('Lunar and account checks run before the billable call', async () => {
  const fake = makeSdk();
  await assert.rejects(attempt(fake.sdk, { authorize: async () => ({ allowed: false }) }), /Akses Lunar/);
  fake.changeAccount();
  await assert.rejects(attempt(fake.sdk), /Akun Puter berubah/);
  assert.deepEqual(fake.accesses, []);
});

test('generation reads exactly one owned file and refuses oversize before read', async () => {
  const fake = makeSdk();
  await attempt(fake.sdk);
  assert.deepEqual(fake.accesses.map(value => value.operation), ['gen', 'stat', 'read', 'delete']);
  assert.ok(fake.accesses.every(value => /^lunar-ai-video-temp-[a-f0-9-]+\.mp4$/.test(value.path) && value.path === fake.accesses[0].path));
  assert.deepEqual(fake.accesses[1].options, { returnSize: true });
  assert.deepEqual(fake.accesses[2].options, { offset: 0, byte_count: clip.size });
  assert.deepEqual(fake.accesses[3].options, { recursive: false });
  const oversized = makeSdk({ size: MAX_VIDEO + 1 });
  await assert.rejects(attempt(oversized.sdk), /64 MiB/);
  assert.deepEqual(oversized.accesses.map(value => value.operation), ['gen', 'stat', 'delete']);
});

test('unmount keeps the generation lock until provider settlement and then cleans only its own file', async () => {
  const controller = new AbortController();
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  const fake = makeSdk({ held });
  const running = attempt(fake.sdk, { signal: controller.signal });
  await fake.submitted;
  controller.abort();
  assert.equal(videoBusy(), true);
  await assert.rejects(attempt(fake.sdk), /masih berjalan/);
  assert.deepEqual(fake.accesses.map(value => value.operation), ['gen']);
  release();
  await assert.rejects(running, { name: 'AbortError' });
  assert.equal(videoBusy(), false);
  assert.deepEqual(fake.accesses.map(value => value.operation), ['gen', 'delete']);
});

test('cleanup never touches another Puter account after the job was sent', async () => {
  let release = () => {};
  const fake = makeSdk({ held: new Promise<void>(resolve => { release = resolve; }) });
  let warned = false;
  const running = attempt(fake.sdk, { warn: () => { warned = true; } });
  await fake.submitted;
  fake.changeAccount();
  release();
  await assert.rejects(running, /Akun Puter berubah/);
  assert.deepEqual(fake.accesses.map(value => value.operation), ['gen']);
  assert.equal(warned, true);
});
