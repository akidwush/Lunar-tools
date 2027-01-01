import { chooseLunarOption, lunarOptionLabels, openLunarPicker } from './lunar-picker';
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { expectToolSurface } from './tool-ui-assertions';
import { fixtureDimensions, largeRasterCases, paddedRaster } from '../src/tools/ai-image/tests/large-raster-fixture';

const sdkUrl = 'https://js.puter.com/v2/';
const resultUrl = 'https://images.example.com/lunar-ai-fixture.png';
const tool = { id: 'ai-image', name: 'Lunar AI Image', category_id: 'tools', access_policy: 'member', maintenance: false };
const modelIds = ['gpt-image-2.5-flare', 'gpt-image-2', 'qwen-image', 'leonardo/lucid-origin'];
const catalog = { categories: [{ id: 'tools', name: 'Tools' }], tools: [tool] };
type Call = { model: string; prompt: string; count: number; quality?: string; path?: string; ratio: { w: number; h: number } };
type Fixture = { image: string; models: string[]; signInError?: string; failFirst?: string; unknownUsage?: boolean; failCleanup?: boolean; slow?: boolean; hold?: boolean; readFromRoute?: boolean };
type FixtureState = { calls: Call[]; deletes: string[]; login: number; discovery: number };

const fixtureImage = sharp(Buffer.from([
  '<svg width="400" height="520" xmlns="http://www.w3.org/2000/svg">',
  '<rect width="400" height="520" fill="#1b3341"/>',
  '<circle cx="261" cy="135" r="77" fill="#f0cca4"/>',
  '<path fill="#608991" d="M0 290L95 157l158 216 67-91 80 40v198H0z"/>',
  '<path fill="#bd926e" d="M0 422q144-165 223 30 77-64 177-72v140H0z"/>',
  '</svg>',
].join(''))).png().toBuffer();

function installFixture(config: Fixture) {
  let user = false;
  const state: FixtureState = { calls: [], deletes: [], login: 0, discovery: 0 };
  Object.defineProperty(window, '__lunarPuterFixture', { value: state });
  Object.defineProperty(window, 'puter', { value: {
    auth: {
      isSignedIn: () => user,
      signIn: async () => {
        state.login++;
        if (config.signInError) throw { error: config.signInError };
        user = true;
      },
      getUser: async () => ({ uuid: 'fixture-member', username: 'studio-fixture' }),
      getMonthlyUsage: async () => config.unknownUsage ? {} : { allowanceInfo: { monthUsageAllowance: 100, remaining: 73 } },
    },
    drivers: {
      call: async (driver: string, method: string) => {
        state.discovery++;
        if (driver !== 'puter-image-generation' || method !== 'models') throw new Error('Unexpected discovery contract');
        return { result: config.models.map(id => ({ id })) };
      },
    },
    ai: {
      txt2img: async (prompt: string, options: {
        model: string; ratio: Call['ratio']; input_images?: unknown[]; quality?: string; puter_output_path?: string;
      }) => {
        state.calls.push({ prompt, model: options.model, count: options.input_images?.length ?? 0,
          ratio: options.ratio, quality: options.quality, path: options.puter_output_path });
        if (config.failFirst && state.calls.length === 1) throw { code: config.failFirst };
        if (config.slow) await new Promise(resolve => setTimeout(resolve, 500));
        if (config.hold) await new Promise<void>(resolve => { Reflect.set(window, '__lunarReleaseImage', resolve); });
        return { src: 'https://images.example.com/lunar-ai-fixture.png' };
      },
    },
    fs: {
      read: async () => {
        if (config.readFromRoute) return (await fetch('https://images.example.com/lunar-ai-fixture.png')).blob();
        const bytes = Uint8Array.from(atob(config.image), char => char.charCodeAt(0));
        // Intentionally wrong Content-Type. Lunar must use PNG magic bytes.
        return new Blob([bytes], { type: 'application/octet-stream' });
      },
      delete: async (path: string) => {
        state.deletes.push(path);
        if (config.failCleanup) throw { status: 503 };
      },
    },
  } });
}

async function setup(page: Page, { output, ...config }: Partial<Fixture> & { output?: Buffer } = {}, access?: () => boolean) {
  let sdkRequests = 0;
  let accessChecks = 0;
  const png = await fixtureImage;
  await page.route('**/api/**', route => {
    const endpoint = new URL(route.request().url()).pathname;
    if (endpoint === '/api/catalog') return route.fulfill({ json: { ...catalog, role: 'guest', tools: [{ ...tool, allowed: false }] } });
    if (endpoint === '/api/tools/ai-image') {
      accessChecks++;
      if (access && !access()) return route.fulfill({ status: 403, json: { error: 'TOOL_ACCESS_DENIED' } });
      return route.fulfill({ json: { allowed: true, tool } });
    }
    return route.fulfill({ json: { settings: {}, announcements: [] } });
  });
  await page.route(sdkUrl, route => {
    sdkRequests++;
    const args: Fixture = { image: output ? '' : png.toString('base64'), models: modelIds, readFromRoute: !!output, ...config };
    return route.fulfill({ contentType: 'application/javascript', body: `(${installFixture.toString()})(${JSON.stringify(args)})` });
  });
  await page.route(resultUrl, route => route.fulfill({
    contentType: output ? 'application/octet-stream' : 'image/png',
    headers: { 'Access-Control-Allow-Origin': '*' },
    body: output ?? png,
  }));
  return { sdkRequests: () => sdkRequests, accessChecks: () => accessChecks };
}

async function showResultActions(page: Page) {
  await expect(page.getByRole('link', { name: 'Unduh' })).toBeVisible();
  const details = page.locator('.lai-reuse');
  if (await details.getAttribute('open') === null) await details.locator('summary').click();
}

function state(page: Page): Promise<FixtureState> {
  return page.evaluate(() => Reflect.get(window, '__lunarPuterFixture'));
}

test('catalog and denied Lunar route never load Puter', async ({ page }) => {
  const calls = await setup(page, {}, () => false);
  await page.goto('http://127.0.0.1:5173/');
  await expect(page.getByRole('button', { name: /Lunar AI Image/ })).toBeVisible();
  expect(calls.sdkRequests()).toBe(0);
  await page.goto('http://127.0.0.1:5173/#/tools/ai-image');
  await expect(page.getByText('Akses tidak diizinkan untuk akun ini.')).toBeVisible();
  expect(calls.accessChecks()).toBeGreaterThan(0);
  expect(calls.sdkRequests()).toBe(0);
});

test('mobile-to-desktop studio, valid download, inline editing, references and regeneration', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const calls = await setup(page, { slow: true });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:5173/#/tools/ai-image');
  const connect = page.getByRole('button', { name: 'Hubungkan Puter' });
  await expect(connect).toBeEnabled();
  expect(calls.sdkRequests()).toBe(1);
  expect((await state(page)).login).toBe(0);
  await connect.click();
  await expect(page.getByText('Allowance tersisa 73%')).toBeVisible();
  await expect(page.getByText('Model ditemukan di Puter')).toBeVisible();
  expect((await state(page)).discovery).toBe(1);
  await page.getByLabel('Prompt', { exact: true }).fill('Bentang senja');
  await page.locator('.lai-form summary').click();
  await chooseLunarOption(page.getByLabel('Gaya', { exact: true }), { label: 'Illustration' });
  await chooseLunarOption(page.getByLabel('Rasio', { exact: true }), '3:4');
  await chooseLunarOption(page.getByLabel('Kualitas', { exact: true }), 'medium');
  const generate = page.getByRole('button', { name: 'Buat gambar', exact: true });
  await generate.evaluate(element => { if (element instanceof HTMLButtonElement) { element.click(); element.click(); } });
  const download = page.getByRole('link', { name: 'Unduh' });
  await expect(download).toBeVisible();
  await expect(page.getByText('400 × 520 · PNG · GPT Image 2.5 Flare')).toBeVisible();
  let observed = await state(page);
  expect(observed.calls).toHaveLength(1);
  expect(observed.calls[0]).toMatchObject({ count: 0, quality: 'medium', ratio: { w: 3, h: 4 } });
  expect(observed.calls[0].prompt).toContain('editorial illustration');
  expect(observed.deletes).toEqual([observed.calls[0].path]);
  expect(calls.accessChecks()).toBeGreaterThan(1);
  await showResultActions(page);
  await page.getByRole('button', { name: 'Salin prompt' }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toEqual(observed.calls[0].prompt);
  await page.getByRole('button', { name: 'Buka pratinjau layar penuh' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Buka pratinjau layar penuh' })).toBeFocused();

  const [downloaded] = await Promise.all([page.waitForEvent('download'), download.click()]);
  const filename = await downloaded.path();
  expect((await sharp(filename).metadata()).format).toBe('png');
  expect(downloaded.suggestedFilename()).toBe('lunar-ai-image.png');

  const host = page.locator('.lunar-ai-image');
  for (const width of [360, 390, 412, 768, 1440]) {
    await page.setViewportSize({ width, height: width > 600 ? 960 : 844 });
    await expect(host).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const background = await host.evaluate(element => getComputedStyle(element).getPropertyValue('--launch-circle').trim());
    expect(background.length).toBeGreaterThan(0);
    await expect(page.getByLabel('Rasio', { exact: true })).toHaveCSS('border-width', '0px');
    await expect(download).toHaveCount(1);
    await expectToolSurface(page.locator('.route-workspace'), 'Lunar AI Image');
    if (width !== 768) await page.screenshot({ path: `artifacts/ai-image/result-${width}.png`, fullPage: true });
  }

  await page.getByRole('button', { name: 'Edit hasil', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Referensi 1', exact: true })).toBeVisible();
  await expect(page.getByLabel('Instruksi edit')).toBeFocused();
  expect(await lunarOptionLabels(page.getByLabel('Model', { exact: true }))).not.toContain('Leonardo Lucid Origin');
  await page.getByLabel('Instruksi edit').fill('Tambahkan seekor burung');
  await page.getByRole('button', { name: 'Edit gambar', exact: true }).click();
  await expect.poll(async () => (await state(page)).calls[1]?.count).toBe(1);
  await expect(page.getByText('Puter sedang memproses gambar…')).toBeHidden();
  await showResultActions(page);
  await expect(page.getByRole('button', { name: 'Buat lagi', exact: true })).toBeEnabled();

  await page.getByRole('button', { name: 'Gunakan sebagai referensi', exact: true }).click();
  await expect(page.getByLabel('Mode gambar', { exact: true })).toHaveAttribute('value', 'reference');
  await page.getByRole('button', { name: 'Siapkan variasi', exact: true }).click();
  await expect(page.getByLabel('Prompt', { exact: true })).toHaveValue(/Buat variasi kreatif/);

  await chooseLunarOption(page.getByLabel('Mode gambar', { exact: true }), 'multi');
  expect(await lunarOptionLabels(page.getByLabel('Model', { exact: true }))).not.toContain('Qwen Image');
  const jpeg = await sharp(await fixtureImage).jpeg().toBuffer();
  await host.locator('input[type=file]').setInputFiles({ name: 'second.jpg', mimeType: 'image/jpeg', buffer: jpeg });
  await expect(page.getByRole('img', { name: 'Referensi 2', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Buat gambar', exact: true }).click();
  await expect.poll(async () => (await state(page)).calls[2]?.count).toBe(2);
  await expect(page.getByText('Puter sedang memproses gambar…')).toBeHidden();
  await showResultActions(page);
  await expect(page.getByRole('button', { name: 'Buat lagi', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Buat lagi', exact: true }).click();
  await expect.poll(async () => (await state(page)).calls[3]?.count).toBe(2);
  await expect(page.getByRole('button', { name: 'Hapus referensi 2', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Hapus referensi 2', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Referensi 2', exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
  observed = await state(page);
  expect(observed.deletes).toHaveLength(4);
});

test('fallback rechecks Lunar access, reports the actual model, and warns on cleanup failure', async ({page}) => {
  const requests = await setup(page, { failFirst: 'model_not_found', unknownUsage: true, failCleanup: true });
  await page.goto('http://127.0.0.1:5173/#/tools/ai-image');
  await page.getByRole('button', { name: 'Hubungkan Puter' }).click();
  await expect(page.getByText('Allowance tidak tersedia')).toBeVisible();
  await page.getByLabel('Prompt', { exact: true }).fill('Tes fallback');
  await page.getByRole('button', { name: 'Buat gambar', exact: true }).click();
  await expect(page.getByText('Hasil memakai model pengganti GPT Image 2.')).toBeVisible();
  await expect(page.getByText('File sementara mungkin masih tersimpan di Puter.')).toBeVisible();
  expect((await state(page)).calls.map(call => call.model)).toEqual(['openai/gpt-image-2.5-flare', 'openai/gpt-image-2']);
  expect(requests.accessChecks()).toBeGreaterThanOrEqual(3);
});

test('explicit Puter popup errors are safe and do not trigger inference', async ({ page }) => {
  await setup(page, { signInError: 'popup_blocked' });
  await page.goto('http://127.0.0.1:5173/#/tools/ai-image');
  await page.getByRole('button', { name: 'Hubungkan Puter' }).click();
  await expect(page.getByRole('alert')).toHaveText(/Jendela Puter diblokir/);
  expect((await state(page)).calls).toHaveLength(0);
  for (const width of [360, 390, 412, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.screenshot({ path: `artifacts/ai-image/error-${width}.png`, fullPage: true });
  }
});

async function generateFromCatalog(page: Page, output: Buffer) {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page, { output });
  await page.goto('http://127.0.0.1:5173/');
  await page.getByRole('button', { name: /^Lunar AI Image/ }).click();
  await expect(page).toHaveURL(/#\/tools\/ai-image$/);
  await page.getByRole('button', { name: 'Hubungkan Puter' }).click();
  await page.getByLabel('Prompt', { exact: true }).fill('Lingkaran di atas kertas biru');
  await page.getByRole('button', { name: 'Buat gambar', exact: true }).click();
}

for (const { format, size } of largeRasterCases) {
  test('AI Image previews and downloads valid large ' + format + ' from Puter', async ({ page }) => {
    const bytes = await paddedRaster(format, size);
    await generateFromCatalog(page, bytes);

    const preview = page.getByRole('img', { name: 'Hasil Lunar AI Image', exact: true });
    await expect(preview).toHaveJSProperty('naturalWidth', fixtureDimensions.width);
    await expect(preview).toHaveJSProperty('naturalHeight', fixtureDimensions.height);
    const extension = format === 'jpeg' ? 'jpg' : format;
    const download = page.getByRole('link', { name: 'Unduh' });
    const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
    expect(await file.failure()).toBeNull();
    expect(file.suggestedFilename()).toBe('lunar-ai-image.' + extension);
    const path = await file.path();
    if (!path) throw new Error('File fixture tidak diunduh.');
    expect((await readFile(path)).equals(bytes)).toBe(true);
    const observed = await state(page);
    expect(observed.calls).toHaveLength(1);
    expect(observed.calls[0].path).toEqual(expect.any(String));
    expect(observed.deletes).toEqual([observed.calls[0].path]);
    for (const width of [360, 390, 412, 1440]) {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
      await page.screenshot({ path: `artifacts/ai-image/large-${extension}-${width}.png`, fullPage: true });
    }
  });
}

test('AI Image still cleans Puter output when dimensions exceed the image budget', async ({ page }) => {
  const wide = await sharp({ create: { width: 8193, height: 1, channels: 3, background: 'white' } })
    .png().toBuffer();
  await generateFromCatalog(page, wide);
  await expect(page.getByRole('alert')).toHaveText('Dimensi gambar melampaui batas memori perangkat.');
  await expect(page.getByRole('link', { name: 'Unduh' })).toHaveCount(0);
  const observed = await state(page);
  expect(observed.calls).toHaveLength(1);
  expect(observed.calls[0].path).toEqual(expect.any(String));
  expect(observed.deletes).toEqual([observed.calls[0].path]);
});

test('prompt-first workspace captures responsive states and cancellation waits for Puter cleanup', async ({ page }) => {
  await setup(page, { hold: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('http://127.0.0.1:5173/');
  await page.getByRole('button', { name: /^Lunar AI Image/ }).click();
  const prompt = page.getByLabel('Prompt', { exact: true });
  const result = page.getByRole('region', { name: 'Hasil gambar' });
  const settings = page.locator('.lai-form summary');
  const mode = page.getByLabel('Mode gambar', { exact: true });
  const host = page.locator('.route-workspace');

  async function capture(name: string) {
    for (const width of [360, 390, 412, 1440]) {
      await page.setViewportSize({ width, height: width === 1440 ? 960 : 844 });
      await expectToolSurface(host, 'Lunar AI Image ' + name);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({ path: `artifacts/ai-image/${name}-${width}.png`, fullPage: true });
    }
  }

  await expect(page.getByRole('button', { name: 'Hubungkan Puter' })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 844 });
  expect((await prompt.boundingBox())!.y).toBeLessThan((await result.boundingBox())!.y);
  await expect(page.getByLabel('Model', { exact: true })).toBeHidden();
  await capture('kosong');
  await page.getByRole('button', { name: 'Hubungkan Puter' }).click();

  await chooseLunarOption(mode, 'reference');
  await page.locator('input[type=file]').setInputFiles({ name: 'lanskap.jpg', mimeType: 'image/jpeg',
    buffer: await sharp(await fixtureImage).jpeg().toBuffer() });
  await expect(page.getByRole('button', { name: 'Hapus referensi 1' })).toBeVisible();
  await prompt.fill('Pertahankan garis bukit. Tambahkan cahaya pagi.');
  await settings.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Model', { exact: true })).toBeVisible();
  await chooseLunarOption(page.getByLabel('Model', { exact: true }), 'openai/gpt-image-2.5-flare');
  await capture('referensi-pengaturan');

  await page.setViewportSize({ width: 390, height: 400 });
  await prompt.focus();
  await page.keyboard.type(' Awan tipis.');
  await expect(prompt).toBeFocused();
  await expect(prompt).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.setViewportSize({ width: 390, height: 844 });

  const run = page.getByRole('button', { name: 'Buat gambar', exact: true });
  await run.click();
  await expect.poll(async () => (await state(page)).calls.length).toBe(1);
  await capture('memproses');
  await page.getByRole('button', { name: 'Batalkan hasil' }).click();
  await expect(run).toBeDisabled();
  await expect(page.getByText(/Puter mungkin masih memproses/)).toBeVisible();
  await capture('dibatalkan');
  await page.evaluate(() => {
    const release = Reflect.get(window, '__lunarReleaseImage');
    if (typeof release === 'function') release();
  });
  await expect(run).toBeEnabled();
  await expect(page.getByRole('link', { name: 'Unduh' })).toHaveCount(0);
  const observed = await state(page);
  expect(observed.calls).toHaveLength(1);
  expect(observed.deletes).toEqual([observed.calls[0].path]);
});

test.describe('mobile Lunar picker', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test('style opens a Lunar sheet with scroll, selection, typeahead and modal focus', async ({ page }) => {
    await setup(page);
    await page.goto('http://127.0.0.1:5173/');
    await page.getByRole('button', { name: /^Lunar AI Image/ }).tap();
    await page.locator('.lai-form summary').tap();
    const style = page.getByRole('combobox', { name: 'Gaya', exact: true });
    await expect(page.locator('select:visible')).toHaveCount(0);
    await style.tap();
    const sheet = page.getByRole('dialog', { name: 'Gaya', exact: true });
    const list = sheet.getByRole('listbox');
    await expect(list).toBeFocused();
    await expect(list.getByRole('option', { name: 'Tanpa gaya', exact: true })).toHaveAttribute('aria-selected', 'true');
    const choices = await list.getByRole('option').allTextContents();
    expect(choices).toEqual(['Tanpa gaya', 'Realistic', 'Anime', 'Illustration', '3D', 'Poster', 'Cinematic', 'Minimal', 'Pixel Art', 'Vector Art', 'Manga', 'Product Photo']);
    for (const width of [360, 390, 412, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(sheet).toBeVisible();
      const bounds = await sheet.boundingBox();
      if (!bounds) throw Error('Lunar sheet was not displayed');
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({ path: `artifacts/ai-image/pemilih-gaya-${width}.png` });
    }
    await page.setViewportSize({ width: 390, height: 500 });
    expect(await list.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
    await list.press('End');
    await expect.poll(() => list.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    await list.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(style).toBeFocused();
    await expect(style).toContainText('Tanpa gaya');
    await style.focus();
    await page.keyboard.press('a');
    await expect(sheet).toBeVisible();
    await list.press('Enter');
    await expect(style).toContainText('Anime');
    await expect(style).toBeFocused();
    await style.tap();
    await list.getByRole('option', { name: 'Product Photo' }).tap();
    await expect(style).toContainText('Product Photo');
    await expect(sheet).toBeHidden();
    expect((await state(page)).calls).toHaveLength(0);
  });
});

test('desktop style uses an anchored picker and closes on backdrop without committing', async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('http://127.0.0.1:5173/#/tools/ai-image');
  await page.locator('.lai-form summary').click();
  const style = page.getByRole('combobox', { name: 'Gaya', exact: true });
  const list = await openLunarPicker(style);
  const dialog = page.getByRole('dialog', { name: 'Gaya', exact: true });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box?.width).toBeLessThan(450);
  await page.screenshot({ path: 'artifacts/ai-image/pemilih-gaya-desktop.png' });
  await list.press('ArrowDown');
  await page.mouse.click(8, 8);
  await expect(dialog).toBeHidden();
  await expect(style).toContainText('Tanpa gaya');
  await expect(style).toBeFocused();
});
