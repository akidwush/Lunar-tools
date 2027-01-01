import { chooseLunarOption, lunarOptionLabels } from './lunar-picker';
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { expectToolSurface } from './tool-ui-assertions';

const origin = 'http://127.0.0.1:5173';
const sdkUrl = 'https://js.puter.com/v2/';
const clip = await readFile(new URL('./fixtures/ai-video-portrait.mp4', import.meta.url));
const tool = { id: 'ai-video', name: 'Lunar AI Video', category_id: 'tools', access_policy: 'member', maintenance: false };
type Call = { prompt: string; model: string; seconds: number; size?: string; path: string; reference?: { size: number; type: string } };
type State = {
  calls: Call[];
  operations: { kind: string; path: string; options: object }[];
  release: () => void;
};

function browserFixture(config: { video: string; held: boolean; fail: boolean }) {
  let signedIn = false;
  const bytes = Uint8Array.from(atob(config.video), value => value.charCodeAt(0));
  const state: State = { calls: [], operations: [], release: () => {} };
  Object.defineProperty(window, '__videoFixture', { value: state });
  Object.defineProperty(window, 'puter', { value: {
    auth: {
      isSignedIn: () => signedIn,
      signIn: async () => { signedIn = true; },
      getUser: async () => ({ uuid: 'video-member', username: 'fixture-video' }),
      getMonthlyUsage: async () => ({ allowanceInfo: { monthUsageAllowance: 100, remaining: 52 } }),
    },
    ai: {
      txt2img: async () => { throw Error('Image integration must not be called'); },
      txt2vid: async (prompt: string, options: {
        model: string; seconds: number; size?: string; puter_output_path: string; input_reference?: Blob;
      }) => {
        state.calls.push({ prompt, model: options.model, seconds: options.seconds, size: options.size,
          path: options.puter_output_path, reference: options.input_reference && {
            size: options.input_reference.size, type: options.input_reference.type,
          },
        });
        if (config.fail) throw { code: 'insufficient_funds' };
        if (config.held && state.calls.length === 1) await new Promise<void>(resolve => { state.release = resolve; });
        const video = document.createElement('video');
        video.preload = 'none';
        video.src = 'https://unused-signed-video.example.com/result.mp4';
        return video;
      },
    },
    fs: {
      stat: async (path: string, options: object) => {
        state.operations.push({ kind: 'stat', path, options });
        return { size: bytes.byteLength };
      },
      read: async (path: string, options: object) => {
        state.operations.push({ kind: 'read', path, options });
        return new Blob([bytes], { type: 'application/octet-stream' });
      },
      delete: async (path: string, options: object) => {
        state.operations.push({ kind: 'delete', path, options });
      },
    },
  } });
}

async function setup(page: Page, options: { held?: boolean; fail?: boolean; allowed?: () => boolean } = {}) {
  let sdkLoads = 0;
  let checks = 0;
  const external: string[] = [];
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && !request.url().startsWith(origin + '/') && request.url() !== sdkUrl) external.push(request.url());
  });
  await page.route('**/api/**', route => {
    switch (new URL(route.request().url()).pathname) {
      case '/api/catalog':
        return route.fulfill({ json: { categories: [{ id: 'tools', name: 'Tools' }], role: 'member',
          tools: [{ ...tool, allowed: options.allowed?.() ?? true }] } });
      case '/api/tools/ai-video':
        checks += 1;
        return route.fulfill((options.allowed?.() ?? true)
          ? { json: { allowed: true, tool } } : { status: 403, json: { error: 'TOOL_ACCESS_DENIED' } });
      default:
        return route.fulfill({ json: { settings: {}, announcements: [] } });
    }
  });
  await page.route(sdkUrl, route => {
    sdkLoads += 1;
    return route.fulfill({ contentType: 'application/javascript',
      body: `(${browserFixture.toString()})(${JSON.stringify({ video: clip.toString('base64'), held: !!options.held, fail: !!options.fail })})` });
  });
  return { sdkLoads: () => sdkLoads, checks: () => checks, external };
}

async function openFromCatalog(page: Page) {
  await page.getByRole('searchbox', { name: 'Cari tools' }).fill('Lunar AI Video');
  await page.getByRole('button', { name: 'Lunar AI Video', exact: true }).click();
}
function state(page: Page): Promise<Omit<State, 'release'>> {
  return page.evaluate(() => {
    const fixture: State = Reflect.get(window, '__videoFixture');
    return { calls: fixture.calls, operations: fixture.operations };
  });
}
const consent = (page: Page) => page.getByRole('checkbox', { name: /Setuju menggunakan allowance/ });
const submit = (page: Page) => page.getByRole('button', { name: 'Buat video', exact: true });

test('catalog can show the card but denied access never loads the SDK', async ({ page }) => {
  const tracker = await setup(page, { allowed: () => false });
  await page.goto(origin);
  await page.getByRole('searchbox', { name: 'Cari tools' }).fill('Lunar AI Video');
  await expect(page.getByRole('button', { name: /^Lunar AI Video/ })).toBeVisible();
  await page.goto(origin + '/#/tools/ai-video');
  await expect(page.getByText('Akses tidak diizinkan untuk akun ini.')).toBeVisible();
  expect(tracker.sdkLoads()).toBe(0);
  expect(tracker.external).toEqual([]);
});

test('portrait video follows explicit account consent and downloads the original bytes', async ({ page }) => {
  const tracker = await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(origin);
  expect(tracker.sdkLoads()).toBe(0);
  await openFromCatalog(page);
  await page.getByLabel('Prompt', { exact: true }).fill('A geometric paper lantern moves gently.');
  await expect(submit(page)).toBeDisabled();
  await page.getByRole('button', { name: 'Hubungkan Puter' }).click();
  await expect(page.getByText('Allowance bulanan tersisa 52%')).toBeVisible();
  await expect(submit(page)).toBeDisabled();
  expect((await state(page)).calls).toEqual([]);
  const checksBefore = tracker.checks();
  await consent(page).check();
  await submit(page).click();
  await expect(page.getByText('180 × 320 · 1,5 dtk · Wan 2.7')).toBeVisible();
  await expect(page.getByText('Durasi hasil lebih pendek dari permintaan 5 dtk.')).toBeVisible();
  const value = await state(page);
  expect(value.calls).toHaveLength(1);
  expect(value.calls[0]).toMatchObject({ model: 'togetherai:wan-ai/wan2.7-t2v', seconds: 5, size: '720x1280' });
  expect(value.calls[0].reference).toBeUndefined();
  expect(value.operations.map(entry => entry.kind)).toEqual(['stat', 'read', 'delete']);
  expect(value.operations.every(entry => entry.path === value.calls[0].path)).toBe(true);
  expect(tracker.checks()).toBeGreaterThan(checksBefore);
  const player = page.locator('video');
  await expect(player).toHaveJSProperty('controls', false);
  await page.getByRole('button', { name: 'Putar video' }).click();
  await expect(page.getByRole('button', { name: 'Jeda video' })).toBeVisible();
  await page.getByRole('button', { name: 'Jeda video' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('link', { name: 'Unduh video asli' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('lunar-ai-video.mp4');
  expect(await readFile(await download.path())).toEqual(clip);
  for (const width of [360, 390, 412, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expectToolSurface(page.locator('.route-workspace'), 'Lunar AI Video');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width === 390 || width === 1440) {
      await page.screenshot({ path: `artifacts/local/ai-video-${width}.png`, fullPage: true });
    }
  }
  expect(tracker.external).toEqual([]);
});

test('image-to-video passes a real first-frame File and only exposes valid Veo options', async ({ page }) => {
  await setup(page);
  await page.goto(origin);
  await openFromCatalog(page);
  await page.getByRole('button', { name: 'Hubungkan Puter' }).click();
  await page.getByRole('button', { name: 'Gambar ke video' }).click();
  await page.getByLabel('Prompt', { exact: true }).fill('Make the panel tilt forward.');
  await consent(page).check();
  await expect(submit(page)).toBeDisabled();
  const png = await sharp({ create: { width: 120, height: 200, channels: 3, background: '#b8d5c7' } }).png().toBuffer();
  await page.locator('input[type=file]').setInputFiles({ name: 'first.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByAltText('Frame pertama')).toBeVisible();
  await chooseLunarOption(page.getByLabel('Resolusi'), '1080p');
  await consent(page).check();
  await submit(page).click();
  await expect(page.getByRole('link', { name: 'Unduh video asli' })).toBeVisible();
  expect((await state(page)).calls[0]).toMatchObject({
    model: 'togetherai:wan-ai/wan2.7-i2v', size: '1080x1920', reference: { size: png.length, type: 'image/png' },
  });

  await chooseLunarOption(page.getByRole('combobox', { name: 'Model', exact: true }), 'veo-lite');
  await expect(page.getByRole('combobox', { name: 'Rasio', exact: true })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Resolusi', exact: true })).toHaveCount(0);
  expect(await lunarOptionLabels(page.getByRole('combobox', { name: 'Durasi', exact: true }))).toEqual(['4 detik', '6 detik', '8 detik']);
  await expect(consent(page)).not.toBeChecked();
  await consent(page).check();
  await submit(page).click();
  await expect(page.getByText('180 × 320 · 1,5 dtk · Veo 3.1 Lite')).toBeVisible();
  const veo = (await state(page)).calls[1];
  expect(veo.model).toBe('togetherai:google/veo-3.1-lite');
  expect(veo.seconds).toBe(4);
  expect(veo.size).toBeUndefined();
});

test('slow requests stay locked across route navigation until Puter settles', async ({ page }) => {
  await setup(page, { held: true });
  await page.goto(origin);
  await openFromCatalog(page);
  await page.getByRole('button', { name: 'Hubungkan Puter' }).click();
  await page.clock.install();
  await page.getByLabel('Prompt', { exact: true }).fill('A silent green paper plane.');
  await consent(page).check();
  await submit(page).click();
  await expect.poll(async () => (await state(page)).calls.length).toBe(1);
  await page.clock.fastForward(120_001);
  await expect(page.getByText('Puter belum mengirim hasil. Permintaan tetap berjalan.')).toBeVisible();
  await expect(submit(page)).toBeDisabled();
  await page.getByRole('button', { name: 'Kembali ke dashboard' }).click();
  await openFromCatalog(page);
  await expect(page.getByText('Menunggu permintaan sebelumnya selesai.')).toBeVisible();
  await expect(submit(page)).toBeDisabled();
  expect((await state(page)).calls).toHaveLength(1);
  await page.evaluate(() => (Reflect.get(window, '__videoFixture') as State).release());
  await expect(page.getByText('Menunggu permintaan sebelumnya selesai.')).toHaveCount(0);
  expect((await state(page)).operations.map(entry => entry.kind)).toEqual(['delete']);
  await expect(page.getByRole('link', { name: 'Unduh video asli' })).toHaveCount(0);
});

test('Puter balance errors require a new explicit request and are never retried', async ({ page }) => {
  await setup(page, { fail: true });
  await page.goto(origin);
  await openFromCatalog(page);
  await page.getByRole('button', { name: 'Hubungkan Puter' }).click();
  await page.getByLabel('Prompt', { exact: true }).fill('An orange paper kite moves.');
  await consent(page).check();
  await submit(page).click();
  await expect(page.getByRole('alert')).toHaveText('Kredit atau allowance Puter tidak mencukupi.');
  await expect(submit(page)).toBeDisabled();
  expect((await state(page)).calls).toHaveLength(1);
});
