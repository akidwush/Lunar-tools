import { chooseLunarOption } from './lunar-picker';
import { test, expect, type Page } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { degrees, PDFDocument, StandardFonts } from 'pdf-lib';
import sharp from 'sharp';
import { expectToolSurface } from './tool-ui-assertions';

const origin = 'http://127.0.0.1:5173';
const tool = { id: 'ocr-intel', name: 'OCR Intel', category_id: 'tools', access_policy: 'member', maintenance: false };

async function openOcr(page: Page, allowed = true) {
  const outbound: string[] = [];
  const assets: string[] = [];
  page.context().on('request', request => {
    if (!/^https?:/.test(request.url())) return;
    if (new URL(request.url()).origin !== origin || request.method() === 'POST') outbound.push(request.url());
    if (/pdf\.worker|tesseract-core|\.traineddata/.test(request.url())) assets.push(request.url());
  });
  await page.route('**/api/**', route => {
    switch (new URL(route.request().url()).pathname) {
      case '/api/catalog':
        return route.fulfill({ json: { categories: [{ id: 'tools', name: 'Tools' }], role: allowed ? 'member' : 'guest', tools: [{ ...tool, allowed }] } });
      case '/api/tools/ocr-intel':
        return route.fulfill(allowed ? { json: { allowed: true, tool } } : { status: 403, json: { error: 'TOOL_ACCESS_DENIED' } });
      default:
        return route.fulfill({ json: { settings: {}, announcements: [] } });
    }
  });
  if (allowed) {
    await page.goto(origin);
    await page.getByRole('searchbox', { name: 'Cari tools' }).fill('OCR Intel');
    await page.getByRole('button', { name: 'OCR Intel', exact: true }).click();
  } else {
    await page.goto(origin + '/#/tools/ocr-intel');
  }
  return { outbound, assets };
}

async function scanImage(line1: string, line2: string) {
  return sharp(Buffer.from(`<svg width="1080" height="340" xmlns="http://www.w3.org/2000/svg">
    <rect width="1080" height="340" fill="white"/>
    <text x="64" y="135" font-family="DejaVu Sans, sans-serif" font-size="62" font-weight="700">${line1}</text>
    <text x="64" y="243" font-family="DejaVu Sans, sans-serif" font-size="55">${line2}</text>
  </svg>`)).png().toBuffer();
}

async function fixture() {
  const pdf = await PDFDocument.create();
  const scan = pdf.addPage([576, 216]);
  scan.drawImage(await pdf.embedPng(await scanImage('LUNAR ARCHIVE', 'SCANNED DOCUMENT')), { x: 18, y: 22, width: 540, height: 170 });
  const rotated = pdf.addPage([260, 640]);
  rotated.setCropBox(17, 23, 216, 585);
  rotated.setRotation(degrees(90));
  rotated.drawImage(await pdf.embedPng(await scanImage('RINGKASAN HALAMAN', 'ROTATED SOURCE')), {
    x: 233 - 23, y: 23 + 22, width: 540, height: 170, rotate: degrees(90),
  });
  const native = pdf.addPage([576, 216]);
  native.drawText('Original searchable text', { x: 42, y: 130, size: 24, font: await pdf.embedFont(StandardFonts.Helvetica) });
  return Buffer.from(await pdf.save());
}

async function verifyPdf(page: Page, original: Buffer, exported: Buffer) {
  const prefix = '/__ocr-verification/';
  await page.route(`**${prefix}pdf.mjs`, route => route.fulfill({
    path: 'node_modules/pdfjs-dist/build/pdf.mjs', contentType: 'text/javascript',
  }));
  await page.route(`**${prefix}pdf.worker.mjs`, route => route.fulfill({
    path: 'node_modules/pdfjs-dist/build/pdf.worker.mjs', contentType: 'text/javascript',
  }));
  return page.evaluate(async ({ prefix, source, output }) => {
    const moduleUrl = prefix + 'pdf.mjs';
    const parser: typeof import('pdfjs-dist') = await import(moduleUrl);
    parser.GlobalWorkerOptions.workerSrc = prefix + 'pdf.worker.mjs';
    const open = (b64: string) => parser.getDocument({
      data: Uint8Array.from(atob(b64), ch => ch.charCodeAt(0)),
      useWasm: false, stopAtErrors: true, useSystemFonts: true,
    });
    const before = open(source);
    const after = open(output);
    try {
      const [a, b] = await Promise.all([before.promise, after.promise]);
      const results = [];
      for (let n = 1; n <= a.numPages; n++) {
        const [original, generated] = await Promise.all([a.getPage(n), b.getPage(n)]);
        const viewport = original.getViewport({ scale: 1.25 });
        async function raster(page: typeof original) {
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const context = canvas.getContext('2d');
          if (!context) throw Error('No verification canvas');
          try {
            await page.render({ canvas, viewport: page.getViewport({ scale: 1.25 }) }).promise;
            return context.getImageData(0, 0, canvas.width, canvas.height).data;
          } finally {
            canvas.width = canvas.height = 0;
          }
        }
        const [pixels, updated] = await Promise.all([raster(original), raster(generated)]);
        const words = (await generated.getTextContent()).items.flatMap(item => {
          if (!('str' in item) || !item.str.trim()) return [];
          const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
          return [{ text: item.str, x: x / viewport.scale, y: y / viewport.scale }];
        });
        results.push({
          words, rotation: generated.rotate, originalRotation: original.rotate,
          view: generated.view, originalView: original.view,
          rasterEqual: pixels.length === updated.length && pixels.every((value, index) => value === updated[index]),
        });
      }
      return { count: b.numPages, results };
    } finally {
      await Promise.all([before.destroy(), after.destroy()]);
    }
  }, { prefix, source: original.toString('base64'), output: exported.toString('base64') });
}

test('member scans ordinary and rotated PDF pages, previews results, and downloads TXT and a visually identical searchable PDF', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { outbound, assets } = await openOcr(page);
  const pdf = await fixture();
  await page.locator('input[type=file]').setInputFiles({ name: 'arsip.pdf', mimeType: 'application/pdf', buffer: pdf });
  await chooseLunarOption(page.getByLabel('Bahasa teks'), 'ind+eng');
  expect(assets).toEqual([]);
  const start = performance.now();
  await page.getByRole('button', { name: 'Kenali teks' }).click();
  const result = page.getByRole('textbox', { name: 'Hasil teks' });
  await expect(result).toHaveValue('LUNAR ARCHIVE\nSCANNED DOCUMENT', { timeout: 25_000 });
  console.log('OCR three-page PDF elapsed ms', Math.round(performance.now() - start));
  await expect(page.getByAltText('Pratinjau halaman 1')).toBeVisible();

  await chooseLunarOption(page.getByLabel('Halaman hasil'), '1');
  await expect(result).toHaveValue('RINGKASAN HALAMAN\nROTATED SOURCE');
  await expect(page.getByAltText('Pratinjau halaman 2')).toBeVisible();
  await chooseLunarOption(page.getByLabel('Halaman hasil'), '2');
  await expect(page.getByText('Teks asli PDF digunakan pada halaman ini.')).toBeVisible();
  await expect(result).toHaveValue('Original searchable text');

  const txt = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Unduh semua TXT' }).click();
  const downloadedTxt = await txt;
  expect(downloadedTxt.suggestedFilename()).toBe('arsip.txt');
  expect(await readFile(await downloadedTxt.path(), 'utf8')).toBe(
    'Halaman 1\nLUNAR ARCHIVE\nSCANNED DOCUMENT\n\nHalaman 2\nRINGKASAN HALAMAN\nROTATED SOURCE\n\nHalaman 3\nOriginal searchable text',
  );
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Unduh PDF yang bisa dicari' }).click();
  const downloadedPdf = await file;
  expect(downloadedPdf.suggestedFilename()).toBe('arsip-searchable.pdf');
  const output = await readFile(await downloadedPdf.path());
  await mkdir('artifacts/local', { recursive: true });
  await Promise.all([
    writeFile('artifacts/local/ocr-original-synthetic.pdf', pdf),
    writeFile('artifacts/local/ocr-searchable-synthetic.pdf', output),
  ]);
  await info.attach('original-synthetic.pdf', { body: pdf, contentType: 'application/pdf' });
  await info.attach('searchable-synthetic.pdf', { body: output, contentType: 'application/pdf' });
  const verified = await verifyPdf(page, pdf, output);
  expect(verified.count).toBe(3);
  expect(verified.results.map(result => result.words.map(word => word.text).join(' '))).toEqual([
    'LUNAR ARCHIVE SCANNED DOCUMENT', 'RINGKASAN HALAMAN ROTATED SOURCE', 'Original searchable text',
  ]);
  expect(verified.results.map(result => result.rotation)).toEqual([0, 90, 0]);
  for (const result of verified.results) {
    expect(result.view).toEqual(result.originalView);
    expect(result.rotation).toBe(result.originalRotation);
    expect(result.rasterEqual).toBe(true);
  }
  for (const result of verified.results.slice(0, 2)) {
    const [first] = result.words;
    expect(first.x).toBeGreaterThan(48);
    expect(first.x).toBeLessThan(58);
    expect(first.y).toBeGreaterThan(85);
    expect(first.y).toBeLessThan(100);
  }

  await chooseLunarOption(page.getByLabel('Halaman hasil'), '1');
  for (const width of [360, 390, 412, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expectToolSurface(page.locator('.route-workspace'), 'OCR Intel PDF');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width === 390 || width === 1440) await page.screenshot({ path: `artifacts/local/ocr-intel-pdf-${width}.png`, fullPage: true });
  }
  expect(outbound).toEqual([]);
});

test('PDF access is gated and malformed, protected and oversized documents are rejected', async ({ page }) => {
  const denied = await openOcr(page, false);
  await expect(page.getByText('Akses tidak diizinkan untuk akun ini.')).toBeVisible();
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  expect(denied.assets).toEqual([]);

  await page.unroute('**/api/**');
  const { outbound, assets } = await openOcr(page);
  const input = page.locator('input[type=file]');
  const run = page.getByRole('button', { name: 'Kenali teks' });
  await input.setInputFiles({ name: 'bad.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not PDF') });
  await expect(page.getByRole('alert')).toHaveText('Header PDF tidak valid.');
  await expect(run).toBeDisabled();
  for (const [name, message] of [
    ['password.pdf', /kata sandi atau terenkripsi/],
    ['encrypted.pdf', /PDF terenkripsi/],
  ] as const) {
    await input.setInputFiles(`tests/fixtures/ocr-intel/${name}`);
    await run.click();
    await expect(page.getByRole('alert')).toHaveText(message);
  }
  const oversized = await PDFDocument.create();
  for (let i = 0; i < 13; ++i) oversized.addPage();
  await input.setInputFiles({ name: 'large.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await oversized.save()) });
  await run.click();
  await expect(page.getByRole('alert')).toHaveText(/maksimal 12 halaman/);
  expect(assets.filter(url => /traineddata|tesseract/.test(url))).toEqual([]);
  expect(outbound).toEqual([]);
});

test('cancelling PDF OCR closes both workers and a new scan succeeds', async ({ page }) => {
  const { outbound } = await openOcr(page);
  await page.locator('input[type=file]').setInputFiles({ name: 'arsip.pdf', mimeType: 'application/pdf', buffer: await fixture() });
  let release = () => {};
  const hold = new Promise<void>(resolve => { release = resolve; });
  const model = (url: URL) => /ind[^/]*\.traineddata/.test(url.pathname) && !url.searchParams.has('url');
  await page.context().route(model, async route => {
    await hold;
    await route.continue().catch(() => {});
  }, { times: 1 });
  const blocked = page.waitForRequest(request => model(new URL(request.url())));
  const run = page.getByRole('button', { name: 'Kenali teks' });
  try {
    await run.click();
    await blocked;
    expect(page.workers().length).toBeGreaterThanOrEqual(2);
    await page.getByRole('button', { name: 'Batalkan' }).click();
    await expect.poll(() => page.workers().length).toBe(0);
    await expect(page.getByRole('textbox', { name: 'Hasil teks' })).toHaveCount(0);
  } finally {
    release();
  }
  await run.click();
  await expect(page.getByRole('textbox', { name: 'Hasil teks' })).toHaveValue('LUNAR ARCHIVE\nSCANNED DOCUMENT', { timeout: 20_000 });
  expect(outbound).toEqual([]);
});
