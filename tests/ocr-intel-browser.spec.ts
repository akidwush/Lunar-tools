import { chooseLunarOption } from './lunar-picker';
import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { expectToolSurface } from './tool-ui-assertions';

const origin = 'http://127.0.0.1:5173';
const tool = { id: 'ocr-intel', name: 'OCR Intel', category_id: 'tools', access_policy: 'member', maintenance: false };
const runtimeAsset = /worker\.min[^/]*\.js|tesseract-core-lstm|\.traineddata/;

async function fixture(page: Page, allowed = true) {
  const external: string[] = [];
  const assets: string[] = [];
  page.context().on('request', request => {
    if (!/^https?:/.test(request.url())) return;
    if (new URL(request.url()).origin !== origin || request.method() === 'POST') external.push(request.url());
    if (runtimeAsset.test(request.url()) && !new URL(request.url()).searchParams.has('url')) assets.push(request.url());
  });
  await page.route('**/api/**', (route) => {
    switch (new URL(route.request().url()).pathname) {
      case '/api/catalog':
        return route.fulfill({ json: { categories: [{ id: 'tools', name: 'Tools' }], role: allowed ? 'member' : 'guest', tools: [{ ...tool, allowed }] } });
      case '/api/tools/ocr-intel':
        return route.fulfill(allowed ? { json: { allowed: true, tool } } : { status: 403, json: { error: 'TOOL_ACCESS_DENIED' } });
      default:
        return route.fulfill({ json: { settings: {}, announcements: [] } });
    }
  });
  await page.goto(origin);
  await page.getByRole('searchbox', { name: 'Cari tools' }).fill('OCR Intel');
  await expect(page.getByRole('button', { name: /^OCR Intel(?:, Perlu masuk)?$/ })).toBeVisible();
  return { external, assets };
}

function documentImage(first: string, second: string) {
  const svg = Buffer.from(`<svg width="1080" height="340" xmlns="http://www.w3.org/2000/svg">
    <rect width="1080" height="340" fill="white"/>
    <text x="64" y="135" font-family="DejaVu Sans, sans-serif" font-size="62" font-weight="700">${first}</text>
    <text x="64" y="243" font-family="DejaVu Sans, sans-serif" font-size="55">${second}</text>
  </svg>`);
  return sharp(svg);
}

test('OCR remains visible publicly and a denied route does not start or load the engine', async ({ page }) => {
  const { assets, external } = await fixture(page, false);
  await page.goto(origin + '/#/tools/ocr-intel');
  await expect(page.getByText('Akses tidak diizinkan untuk akun ini.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kenali teks' })).toHaveCount(0);
  expect(assets).toEqual([]);
  expect(external).toEqual([]);
});

test('OCR extracts real Indonesian and English text locally and downloads a corrected result', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  const { assets, external } = await fixture(page);
  await page.getByRole('button', { name: 'OCR Intel', exact: true }).click();
  const run = page.getByRole('button', { name: 'Kenali teks' });
  await expect(run).toBeDisabled();
  expect(assets).toEqual([]);
  const result = page.getByRole('textbox', { name: 'Hasil teks' });
  const picker = page.locator('input[type=file]');

  const ind = await documentImage('SELAMAT PAGI', 'PERPUSTAKAAN KOTA').webp().toBuffer();
  await picker.setInputFiles({ name: 'papan.webp', mimeType: 'image/webp', buffer: ind });
  await expect(page.getByAltText('Gambar sumber')).toBeVisible();
  expect(assets).toEqual([]);
  const indStart = Date.now();
  await run.click();
  await expect(result).toHaveValue('SELAMAT PAGI\nPERPUSTAKAAN KOTA', { timeout: 20_000 });
  console.log('OCR Indonesian WebP elapsed ms', Date.now() - indStart);
  expect(assets.some(url => /ind[^/]*\.traineddata|ind\.traineddata/.test(url))).toBe(true);
  expect(assets.some(url => /eng[^/]*\.traineddata|eng\.traineddata/.test(url))).toBe(false);

  await chooseLunarOption(page.getByLabel('Bahasa teks'), 'eng');
  const eng = await documentImage('LUNAR ARCHIVE', 'SCANNED DOCUMENT').png().toBuffer();
  await picker.setInputFiles({ name: 'archive.png', mimeType: 'image/png', buffer: eng });
  const engStart = Date.now();
  await run.click();
  await expect(result).toHaveValue('LUNAR ARCHIVE\nSCANNED DOCUMENT', { timeout: 20_000 });
  console.log('OCR English PNG elapsed ms', Date.now() - engStart);
  await result.fill('LUNAR ARCHIVE\nScanned document.');
  await page.getByRole('button', { name: 'Salin' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('LUNAR ARCHIVE\nScanned document.');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Unduh TXT' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('archive.txt');
  expect(await readFile(await download.path(), 'utf8')).toBe('LUNAR ARCHIVE\nScanned document.');

  for (const width of [360, 390, 412, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expectToolSurface(page.locator('.route-workspace'), 'OCR Intel');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width === 390 || width === 1440) await page.screenshot({ path: 'artifacts/local/ocr-intel-' + width + '.png', fullPage: true });
  }
  expect(external).toEqual([]);
});

test('OCR cancels a pending asset, rejects invalid input, and can process a clean JPEG afterward', async ({ page }) => {
  const { external } = await fixture(page);
  await page.getByRole('button', { name: 'OCR Intel', exact: true }).click();
  const run = page.getByRole('button', { name: 'Kenali teks' });
  const picker = page.locator('input[type=file]');
  await picker.setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('invalid header') });
  await expect(page.getByRole('alert')).toHaveText('Gambar tidak dapat dibaca.');
  await expect(run).toBeDisabled();

  const jpeg = await documentImage('SELAMAT PAGI', 'LUNAR ARCHIVE').jpeg({ quality: 96 }).toBuffer();
  await picker.setInputFiles({ name: 'notes.jpg', mimeType: 'image/jpeg', buffer: jpeg });
  await chooseLunarOption(page.getByLabel('Bahasa teks'), 'ind+eng');
  const modelAsset = /ind[^/]*\.traineddata|ind\.traineddata/;
  let release = () => {};
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.context().route(url => modelAsset.test(url.pathname) && !url.searchParams.has('url'), async (route) => {
    await hold;
    await route.continue().catch(() => {});
  }, { times: 1 });
  const request = page.waitForRequest(request => modelAsset.test(request.url()) && !new URL(request.url()).searchParams.has('url'));
  const worker = page.waitForEvent('worker');
  await run.click();
  await request;
  const cancelledWorker = await worker;
  await page.getByRole('button', { name: 'Batalkan' }).click();
  await expect.poll(() => page.workers().includes(cancelledWorker)).toBe(false);
  release();
  await expect(run).toBeEnabled();
  await expect(page.getByRole('textbox', { name: 'Hasil teks' })).toHaveCount(0);
  await run.click();
  await expect(page.getByRole('textbox', { name: 'Hasil teks' })).toHaveValue('SELAMAT PAGI\nLUNAR ARCHIVE', { timeout: 20_000 });
  const blank = await sharp({ create: { width: 540, height: 360, channels: 3, background: 'white' } }).png().toBuffer();
  await picker.setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: blank });
  await run.click();
  await expect(page.getByRole('alert')).toHaveText('Tidak ditemukan teks. Coba gunakan gambar yang lebih jelas.', { timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Unduh TXT' })).toHaveCount(0);
  expect(external).toEqual([]);
});

test('OCR releases the worker after a stalled model reaches the processing deadline', async ({ page }) => {
  await fixture(page);
  await page.getByRole('button', { name: 'OCR Intel', exact: true }).click();
  const png = await documentImage('SELAMAT PAGI', 'PERPUSTAKAAN KOTA').png().toBuffer();
  await page.locator('input[type=file]').setInputFiles({ name: 'deadline.png', mimeType: 'image/png', buffer: png });
  const model = (url: URL) => url.pathname.includes('ind.traineddata') && !url.searchParams.has('url');
  let release = () => {};
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.context().route(model, async (route) => {
    await hold;
    await route.continue().catch(() => {});
  }, { times: 1 });
  await page.clock.install();
  const queued = page.waitForRequest(request => model(new URL(request.url())));
  const worker = page.waitForEvent('worker');
  const run = page.getByRole('button', { name: 'Kenali teks' });
  try {
    await run.click();
    await queued;
    const stalled = await worker;
    await page.clock.fastForward(60_001);
    await expect(page.getByRole('alert')).toHaveText('OCR melewati batas waktu. Coba gambar yang lebih kecil.');
    await expect.poll(() => page.workers().includes(stalled)).toBe(false);
    await expect(run).toBeEnabled();
  } finally {
    release();
  }
});
