import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { expectToolSurface } from './tool-ui-assertions';

const origin = 'http://127.0.0.1:5173';
const sdkUrl = 'https://js.puter.com/v2/';
const tool = { id: 'prompt-studio', name: 'Prompt Studio', category_id: 'tools', access_policy: 'member', maintenance: false };
type ChatCall = { prompt: string; media: string | null; options: { model: string; max_tokens: number; normalize: boolean; stream: boolean; refusalFallback: boolean } };
type Fixture = { calls: ChatCall[]; login: number; finish?: (content: string) => void };

function installSdk() {
  const state: Fixture = { calls: [], login: 0 };
  Object.defineProperty(window, '__promptFixture', { value: state });
  let signed = false;
  Object.defineProperty(window, 'puter', { value: {
    auth: {
      isSignedIn: () => signed,
      signIn: async () => { signed = true; state.login++; },
      getUser: async () => ({ uuid: 'puter-prompt-fixture', username: 'studio-fixture' }),
    },
    ai: {
      txt2img: async () => { throw new Error('Image generation was not requested'); },
      chat: (prompt: string, mediaOrOptions: string | ChatCall['options'], options: ChatCall['options']) => {
        if (!signed) throw new Error('Fixture requires login');
        state.calls.push(typeof mediaOrOptions === 'string'
          ? { prompt, media: mediaOrOptions, options } : { prompt, media: null, options: mediaOrOptions });
        return new Promise(resolve => {
          state.finish = content => { state.finish = undefined; resolve({ message: { content }, finish_reason: 'stop' }); };
        });
      },
    },
  } });
}

async function openTool(page: Page, allowed = true) {
  const external: string[] = [];
  page.context().on('request', request => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== origin) external.push(request.url());
  });
  await page.route(sdkUrl, route => route.fulfill({ contentType: 'application/javascript', body: `(${installSdk.toString()})();` }));
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/catalog') return route.fulfill({ json: {
      role: allowed ? 'member' : 'guest', categories: [{ id: 'tools', name: 'Tools' }], tools: [{ ...tool, allowed }],
    } });
    if (path === '/api/tools/prompt-studio') return route.fulfill(allowed
      ? { json: { allowed: true, tool } } : { status: 403, json: { error: 'TOOL_ACCESS_DENIED' } });
    return route.fulfill({ json: { settings: {}, announcements: [] } });
  });
  await page.goto(origin);
  await page.getByRole('searchbox', { name: 'Cari tools' }).fill('Prompt Studio');
  if (allowed) await page.getByRole('button', { name: 'Prompt Studio', exact: true }).click();
  else await expect(page.getByRole('button', { name: /Prompt Studio/ })).toBeVisible();
  return external;
}

async function calls(page: Page): Promise<ChatCall[]> {
  return page.evaluate(() => (window as Window & { __promptFixture?: Fixture }).__promptFixture?.calls ?? []);
}
async function finish(page: Page, data: unknown) {
  await page.evaluate(content => {
    const complete = (window as Window & { __promptFixture?: Fixture }).__promptFixture?.finish;
    if (!complete) throw Error('No waiting fixture');
    complete(content);
  }, typeof data === 'string' ? data : JSON.stringify(data));
}
async function setupAssist(page: Page) {
  await page.getByRole('button', { name: 'Bantuan AI', exact: true }).click();
  await page.getByRole('button', { name: 'Hubungkan akun Puter' }).click();
  await expect(page.getByText('Akun Puter · studio-fixture')).toBeVisible();
}

test('guest can find Prompt Studio but never loads Puter through a denied route', async ({ page }) => {
  const external = await openTool(page, false);
  await page.goto(origin + '/#/tools/prompt-studio');
  await expect(page.getByText('Akses tidak diizinkan untuk akun ini.')).toBeVisible();
  expect(external).toEqual([]);
});

test('member compiles offline, then explicitly applies a Puter draft without overwriting edits and exports through the old flow', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  const external = await openTool(page);
  const subject = page.getByRole('textbox', { name: 'Subjek', exact: true });
  const compile = page.getByRole('button', { name: 'Susun prompt' });
  await subject.fill('Pasar pagi');
  await page.getByRole('textbox', { name: 'Teks persis' }).fill('PAGI CERAH');
  await compile.click();
  await expect(page.getByRole('textbox', { name: 'Prompt', exact: true })).toHaveValue(/Pasar pagi/);
  expect(external).toEqual([]);

  await setupAssist(page);
  const request = page.getByRole('button', { name: 'Minta usulan blueprint' });
  const consent = page.getByRole('checkbox', { name: 'Saya setuju mengirim masukan ke Puter' });
  await expect(consent).toHaveAccessibleDescription(/kuota atau saldo/);
  await expect(request).toBeDisabled();
  expect(await calls(page)).toEqual([]);
  await consent.check();
  await request.click();
  await expect.poll(async () => (await calls(page)).length).toBe(1);
  const [first] = await calls(page);
  expect(first.media).toBeNull();
  expect(first.prompt).toContain('Pasar pagi');
  expect(first.prompt).not.toContain('PAGI CERAH');
  expect(first.options).toEqual({ model: 'gemini-3.5-flash-lite', max_tokens: 2400, normalize: true, stream: false, refusalFallback: false });

  const style = page.getByRole('textbox', { name: 'Gaya', exact: true });
  await style.fill('Cat air milik saya');
  await finish(page, { subject: 'Model subject', lighting: 'Cahaya lembut', style: 'Gaya model' });
  await expect(page.getByText('Cahaya lembut', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Pencahayaan' })).toHaveValue('');
  for (const width of [360, 390, 412, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expectToolSurface(page.locator('.route-workspace'), 'Prompt Studio AI');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width === 390 || width === 1440) await page.screenshot({ path: `artifacts/local/prompt-studio-ai-${width}.png`, fullPage: true });
  }
  await page.getByRole('button', { name: 'Isi kolom kosong' }).click();
  await expect(subject).toHaveValue('Pasar pagi');
  await expect(style).toHaveValue('Cat air milik saya');
  const lighting = page.getByRole('textbox', { name: 'Pencahayaan' });
  await expect(lighting).toHaveValue('Cahaya lembut');
  await lighting.fill('Cahaya pagi lembut');
  await compile.click();
  await page.getByRole('button', { name: 'Salin', exact: true }).click();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('Cahaya pagi lembut');
  expect(text).toContain('PAGI CERAH');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Unduh JSON' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('lunar-prompt.json');
  const result = JSON.parse(await readFile(await file.path(), 'utf8'));
  expect(result.prompt).toBe(text);
  expect(external).toEqual([sdkUrl]);
});

test('vision uploads no file, rejects invalid dimensions and ignores a cancelled response', async ({ page }) => {
  const external = await openTool(page);
  await setupAssist(page);
  const picker = page.locator('input[type=file]');
  const request = page.getByRole('button', { name: 'Minta usulan blueprint' });
  await picker.setInputFiles({ name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('<svg>Bukan PNG</svg>') });
  await expect(page.getByRole('alert')).toHaveText(/JPG, PNG, atau WebP/);
  const ultra = await sharp({ create: { width: 4100, height: 2, channels: 3, background: 'white' } }).png().toBuffer();
  await picker.setInputFiles({ name: 'long.png', mimeType: 'image/png', buffer: ultra });
  await expect(page.getByRole('alert')).toHaveText(/4096 piksel/);

  const jpeg = await sharp({ create: { width: 1600, height: 800, channels: 3, background: '#323232' } })
    .withExif({ IFD0: { Artist: 'PRIVATE-FIXTURE-TAG' } }).jpeg().toBuffer();
  expect(jpeg.includes('PRIVATE-FIXTURE-TAG')).toBe(true);
  await picker.setInputFiles({ name: 'reference.jpg', mimeType: 'image/jpeg', buffer: jpeg });
  await expect(page.getByAltText('Gambar referensi yang akan dikirim')).toBeVisible();
  expect(await calls(page)).toEqual([]);
  await page.getByRole('checkbox', { name: 'Saya setuju mengirim masukan ke Puter' }).check();
  await request.click();
  await expect.poll(async () => (await calls(page)).length).toBe(1);
  const [vision] = await calls(page);
  expect(vision.media).toMatch(/^data:image\/jpeg;base64,/);
  const sent = Buffer.from(vision.media!.split(',')[1], 'base64');
  expect((await sharp(sent).metadata())).toMatchObject({ width: 1024, height: 512, format: 'jpeg' });
  expect(sent.includes('PRIVATE-FIXTURE-TAG')).toBe(false);
  expect(vision.prompt).not.toContain('reference.jpg');

  await page.getByRole('button', { name: 'Batalkan hasil' }).click();
  await expect(request).toBeDisabled();
  await finish(page, { subject: 'Hasil kedaluwarsa' });
  await expect(request).toBeEnabled();
  await expect(page.getByText('Hasil kedaluwarsa', { exact: true })).toHaveCount(0);
  await request.click();
  await expect.poll(async () => (await calls(page)).length).toBe(2);
  await finish(page, { subject: 'Foto kotak', 'bad-key': '<script>alert(1)</script>' });
  await expect(page.getByRole('alert')).toHaveText(/blueprint yang valid/);
  await expect(page.getByRole('button', { name: 'Isi kolom kosong' })).toHaveCount(0);
  expect(await calls(page)).toHaveLength(2);
  expect(external).toEqual([sdkUrl]);
});

test('timed out provider work does not retry or apply results after timeout', async ({ page }) => {
  await openTool(page);
  await page.getByRole('textbox', { name: 'Subjek', exact: true }).fill('Rumah tepi danau');
  await setupAssist(page);
  await page.getByRole('checkbox', { name: 'Saya setuju mengirim masukan ke Puter' }).check();
  await page.clock.install();
  const request = page.getByRole('button', { name: 'Minta usulan blueprint' });
  await request.click();
  await expect.poll(async () => (await calls(page)).length).toBe(1);
  await page.clock.fastForward(45_001);
  await expect(page.getByRole('alert')).toHaveText(/melewati batas waktu/);
  await expect(request).toBeDisabled();
  await finish(page, { subject: 'Hasil terlambat' });
  await expect(request).toBeEnabled();
  await expect(page.getByText('Hasil terlambat', { exact: true })).toHaveCount(0);
  expect(await calls(page)).toHaveLength(1);
});
