import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { expectToolSurface } from './tool-ui-assertions';
import { implementedTools } from '../server/tools/manifest';
import { joinBytes, pngChunk } from '../src/tools/ai-image-detector/tests/container-fixtures';

const origin = process.env.LUNAR_BROWSER_ORIGIN || 'http://127.0.0.1:5173';
const path = '/#/tools/ai-image-detector';
const spec = implementedTools.find(tool => tool.id === 'ai-image-detector');
if (!spec) throw new Error('LIFE is missing from the tool manifest.');
const registration = spec.registration;

async function catalog(page: Page, role: 'member' | 'guest') {
  const allowed = role === 'member';
  const tool = { id: 'ai-image-detector', name: 'LIFE', category_id: registration.categoryId,
    access_policy: registration.defaultAccess, allowed, maintenance: false };
  await page.route('**/api/**', route => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith('/catalog')) return route.fulfill({ json: { role, categories: [{ id: registration.categoryId, name: 'Tools' }], tools: [tool] } });
    if (pathname.endsWith('/tools/ai-image-detector')) return allowed
      ? route.fulfill({ json: { allowed, tool } })
      : route.fulfill({ status: 403, json: { error: 'TOOL_ACCESS_DENIED' } });
    return route.fulfill({ json: {} });
  });
}

async function open(page: Page) {
  await catalog(page, 'member');
  await page.goto(origin);
  await page.getByRole('searchbox', { name: 'Cari tools' }).fill('LIFE');
  await page.getByRole('button', { name: 'LIFE', exact: true }).click();
  await expect(page).toHaveURL(origin + path);
  const workspace = page.locator('.life-workspace');
  await expect(workspace.getByRole('status')).toHaveText('Siap diproses secara lokal.');
  return workspace;
}

async function choose(page: Page, label: string, name: string, buffer: Buffer) {
  const button = page.locator('.life-workspace').getByRole('button', { name: label, exact: true });
  const [picker] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), button.click({ timeout: 8000 })]);
  await picker.setFiles({ name, mimeType: 'image/png', buffer });
}

function fixture(width: number, height: number) {
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      const stripe = (Math.floor(x / 16) + Math.floor(y / 16)) % 2;
      rgba[i] = stripe ? 52 : x % 256;
      rgba[i + 1] = (x + y) % 256;
      rgba[i + 2] = 180;
      rgba[i + 3] = 255;
    }
  }
  return sharp(rgba, { raw: { width, height, channels: 4 } });
}

test('LIFE catalog to worker result stays offline through cancel, replacement and analysis', async ({ page, context }, testInfo) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const workspace = await open(page);
  const analyse = workspace.getByRole('button', { name: 'Periksa gambar' });
  await expect(analyse).toBeDisabled();
  await expect(workspace.getByTestId('life-file')).toBeHidden();
  const requests: string[] = [];
  const errors: string[] = [];
  context.on('request', request => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
  page.on('pageerror', error => errors.push(error.message));
  await context.setOffline(true);
  await choose(page, 'Pilih gambar', 'cancel.png', await fixture(2048, 2048).png().toBuffer());
  await expect(analyse).toHaveCSS('appearance', 'none');
  await analyse.focus();
  await expect(analyse).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(workspace.getByRole('progressbar')).toBeVisible();
  await workspace.getByRole('button', { name: 'Batalkan', exact: true }).click();
  await expect(workspace.getByRole('status')).toHaveText('Pemeriksaan dibatalkan.');
  await expect(workspace.getByRole('heading', { name: 'Hasil pemeriksaan' })).toHaveCount(0);

  await choose(page, 'Ganti gambar', 'mosaic.png', await fixture(320, 240).png().toBuffer());
  await analyse.click();
  await expect(workspace.getByRole('status')).toHaveText('Pemeriksaan selesai.');
  await expect(workspace.getByRole('heading', { name: 'Hasil pemeriksaan' })).toBeVisible();
  await expect(workspace.getByText('Keandalan hasil', { exact: false })).toBeVisible();
  await expect(workspace.getByRole('img', { name: 'Gambar yang diperiksa' })).toBeVisible();
  await expect(workspace.getByText('320 × 240 · PNG')).toBeVisible();
  const technical = workspace.getByText('Detail analisis teknis', { exact: true });
  await expect(workspace.getByText('Waktu proses lokal')).toBeHidden();
  await technical.click();
  const latency = await workspace.getByText('Waktu proses lokal').locator('..').innerText();
  await technical.click();
  await testInfo.attach('worker timing', { body: latency, contentType: 'text/plain' });
  console.log('LIFE UI ' + latency.replace(/\s+/g, ' '));
  for (const width of [360, 390, 412, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // Chromium can update window and document viewport dimensions on different frames.
    await expect.poll(() => workspace.evaluate(element => ({
      viewport: innerWidth,
      pageOverflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      toolOverflow: Math.max(0, element.scrollWidth - element.clientWidth - 1),
    })), { message: `LIFE fits the settled ${width}px viewport` }).toEqual({
      viewport: width, pageOverflow: 0, toolOverflow: 0,
    });
    for (const control of await workspace.getByRole('button').all()) {
      await expect(control).toHaveCSS('appearance', 'none');
      expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: 'artifacts/local/life-result-' + width + '.png', fullPage: true });
  }
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test('LIFE refuses corrupt, oversized, spoofed and animated images and recovers to JPG and WebP', async ({ page }) => {
  const workspace = await open(page);
  const analyse = workspace.getByRole('button', { name: 'Periksa gambar' });
  const png = await fixture(96, 96).png().toBuffer();
  const acTL = Uint8Array.of(0, 0, 0, 2, 0, 0, 0, 0);
  const animated = Buffer.from(joinBytes(png.subarray(0, 33), pngChunk('acTL', acTL), png.subarray(33)));
  const header = Buffer.from(png.subarray(16, 29));
  header.writeUInt32BE(4096, 0);
  header.writeUInt32BE(4096, 4);
  const decodeBomb = Buffer.from(joinBytes(png.subarray(0, 8), pngChunk('IHDR', header), png.subarray(33)));
  const files = [
    { name: 'spoofed.png', bytes: Buffer.from('<svg><image href="https://example.invalid/image.png"/><script>alert(1)</script></svg>'), error: 'Pilih gambar JPG, PNG, atau WebP.' },
    { name: 'corrupt.png', bytes: png.subarray(0, 37), error: 'Gambar rusak atau tidak dapat dibaca.' },
    { name: 'wide.png', bytes: await fixture(4097, 1).png().toBuffer(), error: 'Gambar melebihi' },
    { name: 'memory.png', bytes: decodeBomb, error: 'Gambar melebihi' },
    { name: 'animated.png', bytes: animated, error: 'Pilih gambar statis.' },
  ];
  for (const [i, file] of files.entries()) {
    await choose(page, i === 0 ? 'Pilih gambar' : 'Ganti gambar', file.name, file.bytes);
    await analyse.click();
    await expect(workspace.getByRole('alert')).toContainText(file.error);
    await expect(workspace.getByRole('img')).toHaveCount(0);
  }
  for (const [name, bytes, label] of [
    ['still.jpg', await fixture(96, 96).jpeg().toBuffer(), 'JPG'],
    ['still.webp', await fixture(96, 96).webp().toBuffer(), 'WebP'],
  ] as const) {
    await choose(page, 'Ganti gambar', name, bytes);
    await analyse.click();
    await expect(workspace.getByText('96 × 96 · ' + label)).toBeVisible();
    await expect(workspace.getByRole('heading', { name: 'Hasil pemeriksaan' })).toBeVisible();
  }
});

test('LIFE URL follows the existing Member access gate before creating a worker', async ({ page }) => {
  await catalog(page, 'guest');
  const workers: string[] = [];
  page.on('worker', worker => workers.push(worker.url()));
  await page.goto(origin + path);
  await expect(page.getByText('Akses tidak diizinkan untuk akun ini.')).toBeVisible();
  await expect(page.locator('.life-workspace')).toHaveCount(0);
  expect(workers).toEqual([]);
  expect(registration.defaultAccess).toBe('member');
  expect(registration.defaultActive).toBe(false);
});

test('LIFE reports complementary fitted probabilities and withholds unreliable results', async ({ page, context }) => {
  const workspace = await open(page);
  const analyse = workspace.getByRole('button', { name: 'Periksa gambar' });
  await expect(analyse).toBeVisible();
  const {readFile} = await import('node:fs/promises');
  // Openclipart 132883 by 10binary, CC0-1.0, from the independent test partition.
  const raster = await readFile(new URL('./fixtures/life-human-clipart.png', import.meta.url));
  await choose(page, 'Pilih gambar', 'clipart.png', raster);
  await expect(analyse).toBeEnabled();
  await context.setOffline(true);
  await analyse.click();
  const ai = workspace.getByText('Probabilitas keterlibatan AI', { exact: true }).locator('..').locator('dd');
  const nonAi = workspace.getByText('Probabilitas non-AI', { exact: true }).locator('..').locator('dd');
  await expect(ai).toHaveText(/^\d+%$/, { timeout: 20000 });
  const p = Number.parseInt(await ai.innerText(), 10);
  const q = Number.parseInt(await nonAi.innerText(), 10);
  expect(p).toBeLessThan(30);
  expect(p + q).toBe(100);
  await expect(workspace.getByText('Keandalan hasil Rendah')).toBeVisible();
  await expect(workspace.getByText('Dihasilkan AI', { exact: true })).toBeHidden();
  await expectToolSurface(page.locator('.route-workspace'), 'LIFE probability result');
  const viewport = page.viewportSize();
  for (const width of [390, 1440]) {
    await page.setViewportSize({width,height:900});
    await page.screenshot({path:'artifacts/local/life-probability-'+width+'.png',fullPage:true});
  }
  if (viewport) await page.setViewportSize(viewport);
  await workspace.getByText('Detail analisis teknis', { exact: true }).click();
  await expect(workspace.getByText('Dihasilkan AI', { exact: true })).toBeVisible();
  await expect(workspace.getByText('Disunting AI', { exact: true })).toBeVisible();
  await expectToolSurface(page.locator('.route-workspace'), 'LIFE expanded evidence');
  await choose(page, 'Ganti gambar', 'too-small.png', await fixture(18,18).png().toBuffer());
  await analyse.click();
  await expect(workspace.getByText('Estimasi tidak tersedia', { exact: true })).toBeVisible();
  await expect(workspace.getByText('Ukuran gambar terlalu kecil', { exact: false })).toBeVisible();
  await expect(ai).toHaveCount(0);
});
