import { test, expect, type Page } from '@playwright/test';
import { psdFixture } from '../src/tools/anime-layer-splitter/fixture';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { implementedTools } from '../server/tools/manifest';
test.use({ reducedMotion: 'reduce' });
async function open(page: Page, id: string) {
  await page.goto('http://127.0.0.1:5173/#/tools/' + id);
  await expect(page.locator('.local-tool')).toBeVisible();
}
function catalog(role: string) {
  return {
    role,
    categories: [
      { id: 'tools', name: 'Tools' },
      { id: 'converter', name: 'Converter' },
    ],
    tools: implementedTools.map((t) => ({
      id: t.id,
      name: t.name,
      category_id: t.registration.categoryId,
      access_policy: 'member',
      allowed: role !== 'guest',
      maintenance: false,
    })),
  };
}
test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) =>
    route.fulfill({
      json: route.request().url().endsWith('/catalog') ? catalog('member') : { allowed: true },
    }),
  );
});
for (const width of [360, 390, 412, 768, 1024, 1440])
  test('local tools fit ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    for (const t of implementedTools.filter((t) => t.mode === 'offline' || t.id === 'bmkg')) {
      await open(page, t.id);
      await page.keyboard.press('Tab');
      const section = page.locator('.local-tool');
      await expect(section.locator('h2')).toHaveText(t.name);
      if (t.id === 'qr-generator') {
        await page.locator('input[name=url]').fill('lunar.tools');
        await page.getByText('Buat QR').click();
        await expect(section.locator('img')).toBeVisible();
      }
      expect(
        await section.evaluate(
          (el) => el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth,
        ),
        t.id,
      ).toBe(true);
      if (width === 360 || width === 1440)
        await page.screenshot({ path: 'artifacts/local/' + t.id + '-' + width + '.png', fullPage: true });
    }
  });
test('local export and text actions', async ({ page }) => {
  async function download(title: string) {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByText(title, { exact: true }).click(),
    ]);
    expect(await file.failure()).toBeNull();
    return file.suggestedFilename();
  }
  await open(page, 'password-generator');
  await page.getByText('Buat kata sandi').click();
  expect(await page.locator('output').innerText()).toHaveLength(14);
  await open(page, 'morse');
  await page.locator('textarea').fill('SOS');
  await expect(page.locator('output')).toHaveText('... --- ...');
  await page.getByText('Putar suara').click();
  await page.getByText('Hentikan').click();
  await open(page, 'qr-generator');
  await page.locator('input[name=url]').fill('example.org');
  await page.getByText('Buat QR').click();
  expect(await download('Unduh PNG')).toBe('qr.png');
  expect(await download('Unduh SVG')).toBe('qr.svg');
  await open(page, 'placeholder-studio');
  await page.locator('textarea').fill('Lunar');
  expect(await download('Unduh PNG')).toMatch(/png$/);
  await open(page, 'image-to-png');
  const input = page.locator('input[type=file]');
  await input.setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.alloc(20) });
  await expect(page.getByRole('alert')).toBeVisible();
  await input.setInputFiles({
    name: 'source.png',
    mimeType: 'image/png',
    buffer: await sharp({ create: { width: 32, height: 32, channels: 4, background: '#135790' } })
      .png()
      .toBuffer(),
  });
  await page.getByText('Proses PNG').click();
  expect(await download('Unduh PNG')).toBe('source.png');
  await open(page, 'anime-layer-splitter');
  await input.setInputFiles({
    name: 'layers.psd',
    mimeType: 'image/vnd.adobe.photoshop',
    buffer: psdFixture(),
  });
  await page.getByText('Ekspor layer').click();
  expect(await download('Unduh ZIP')).toBe('layers.zip');
  await open(page, 'pdf-lab');
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const file = { name: 'one.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) };
  await input.setInputFiles([file, file]);
  await page.getByText('Proses PDF').click();
  expect(await download('Unduh lunar-merge.pdf')).toBe('lunar-merge.pdf');
});

test('editor removes and restores the connected area', async ({ page }) => {
  await open(page, 'remove-bg-editor');
  await page.locator('input[type=file]').setInputFiles({
    name: 'solid.png',
    mimeType: 'image/png',
    buffer: await sharp({ create: { width: 50, height: 50, channels: 4, background: '#fdfdfd' } })
      .png()
      .toBuffer(),
  });
  const canvas = page.locator('canvas');
  const alpha = () =>
    canvas.evaluate((c) => (c as HTMLCanvasElement).getContext('2d')!.getImageData(25, 25, 1, 1).data[3]);
  await canvas.click();
  await expect.poll(alpha).toBe(0);
  await page.getByText('Urungkan').click();
  await expect.poll(alpha).toBe(255);
});
test('denied access keeps the local engine closed', async ({ page }) => {
  await page.route('**/api/tools/morse', (route) =>
    route.fulfill({ status: 403, json: { error: 'TOOL_ACCESS_DENIED' } }),
  );
  await page.goto('http://127.0.0.1:5173/#/tools/morse');
  await expect(page.getByText('Akses tidak diizinkan untuk akun ini.')).toBeVisible();
  await expect(page.locator('.local-tool')).toHaveCount(0);
});

test('Auto PDF generates a two-section preview and download', async ({ page }) => {
  await open(page, 'text-to-pdf');
  await page.locator('textarea').fill('Lunar');
  await page.getByText('Tambah bagian').click();
  await page.locator('textarea').last().fill('Kedua');
  await page.getByText('Buat PDF').click();
  await expect(page.getByText('2 halaman')).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByText('Unduh PDF').click()]);
  expect(file.suggestedFilename()).toBe('lunar-document.pdf');
});
test('BMKG uses same-origin execution and displays forecast', async ({ page }) => {
  await page.route('**/api/tools/bmkg/execute', (route) => {
    expect(route.request().postDataJSON()).toEqual({ section: 'weather', adm4: '31.71.03.1001' });
    return route.fulfill({
      json: {
        section: 'weather',
        location: { village: 'Kemayoran' },
        forecasts: [{ temperatureC: 28, weather: 'Cerah' }],
      },
    });
  });
  await open(page, 'bmkg');
  await page.locator('select').selectOption('weather');
  await page.locator('input').fill('31.71.03.1001');
  await page.getByText('Lihat data').click();
  await expect(page.getByText('28 °C · Cerah')).toBeVisible();
});
test('catalog shows the same IDs before and after login', async ({ page }) => {
  for (const role of ['guest', 'member', 'vvip']) {
    await page.route('**/api/catalog', (route) => route.fulfill({ json: catalog(role) }));
    await page.goto('http://127.0.0.1:5173/');
    await page.getByRole('button', { name: 'Lainnya' }).click();
    const icons = page.locator('[data-tool-icon]');
    await expect(icons).toHaveCount(implementedTools.length);
    expect(await icons.evaluateAll((items) => items.map((i) => i.getAttribute('data-tool-icon')))).toEqual(
      implementedTools.map((t) => t.id),
    );
    await page.unroute('**/api/catalog');
  }
});
