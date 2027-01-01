import { chooseLunarOption, openLunarPicker } from './lunar-picker';
import { chromium, test, expect, type FileChooser, type Locator, type Page } from '@playwright/test';
import { psdFixture, psd16Fixture } from '../src/tools/anime-layer-splitter/fixture';
import { PDFDocument, rgb } from 'pdf-lib';
import sharp from 'sharp';
import { expectToolSurface } from './tool-ui-assertions';
import { implementedTools } from '../server/tools/manifest';
test.use({ reducedMotion: 'reduce' });
async function open(page: Page, id: string) {
  await page.goto('http://127.0.0.1:5173/#/tools/' + id, {waitUntil:'domcontentloaded'});
  const selector = id === 'auto-trace' ? '.lt-trace' : id === 'image-upscale' ? '.upscale-page' : id === 'motion-2d' ? '.motion-studio' : '.local-tool';
  const section = page.locator(selector);
  await expect(section).toBeVisible();
  return section;
}
async function openImageToolFromCatalog(page:Page,id:'image-upscale'|'remove-bg'){
  const name=id==='image-upscale'?'Perbesar Gambar 4x':'Remove BG';
  await page.goto('http://127.0.0.1:5173/');
  await page.getByRole('searchbox',{name:'Cari tools'}).fill(name);
  await page.getByRole('button',{name,exact:true}).click();
  await expect(page).toHaveURL(new RegExp('#/tools/'+id+'$'));
  const workspace=page.locator('.image-workspace');
  await expect(workspace).toBeVisible();
  return workspace;
}
async function attachImageUsingPicker(page: Page, workspace: Locator, file: Parameters<FileChooser['setFiles']>[0]) {
  await expect(workspace.locator('input[type=file]')).toBeHidden();
  const upload = workspace.getByRole('button', { name: 'Pilih gambar' });
  await expect(upload).toHaveCSS('appearance', 'none');
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), upload.click()]);
  await picker.setFiles(file);
}
async function chooseMotionLayer(page:Page,name:string){
  await page.getByRole('button',{name:/^Layer aktif/}).click();
  await page.getByRole('region',{name:'Pilih layer'}).getByRole('button',{name:new RegExp('^'+name+' ')}).click();
}
function catalog(role: string) {
  return {
    role,
    categories: [
      { id: 'tools', name: 'Tools' },
      { id: 'converter', name: 'Converter' },
      { id: 'eksternal', name: 'Eksternal' },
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
  await page.route('**/api/tools/image-upscale/config',route=>route.fulfill({json:{available:false,mode:'legacy'}}));
  await page.route('**/api/tools/remove-bg/config',route=>route.fulfill({json:{vectorAiAvailable:false}}));
  await page.route('https://js.puter.com/v2/', route=>route.abort());
  await page.route('https://api.waifu.im/**', route=>route.abort());
  await page.route('https://nekos.best/**', route=>route.abort());
});
test('Motion Control filters the local directory and opens only the selected external site',async({page,context})=>{
  await page.setViewportSize({width:390,height:844});
  let opened=0;
  const target='https://huggingface.co/spaces/neksjgg/wan22-animate-character-replace';
  await context.route(target,route=>{
    opened++;
    return route.fulfill({contentType:'text/html',body:'<title>External fixture</title>'});
  });
  await page.goto('http://127.0.0.1:5173/');
  await page.getByPlaceholder('Cari tools').fill('Motion Control');
  await page.getByRole('button',{name:/Motion Control/}).click();
  await expect(page.locator('.local-tool')).toBeVisible();
  const list=page.getByRole('list',{name:'Layanan Motion Control'});
  await expect(list.getByRole('listitem')).toHaveCount(6);
  await page.getByRole('button',{name:'Transfer gerakan'}).click();
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await page.getByRole('button',{name:'Animasi karakter'}).click();
  await expect(list.getByRole('listitem')).toHaveCount(2);
  const replace=page.getByRole('button',{name:'Ganti karakter'});
  await replace.click();
  await expect(replace).toHaveAttribute('aria-pressed','true');
  await expect(list.getByRole('listitem')).toHaveCount(1);
  expect(opened).toBe(0);
  const link=list.getByRole('link',{name:'Buka Wan Character Replace di tab baru'});
  await expect(link).toHaveAttribute('href',target);
  await expect(link).toHaveAttribute('rel','noopener noreferrer');
  await page.screenshot({path:'artifacts/local/motion-control-filter-mobile.png'});
  const popup=page.waitForEvent('popup');
  await link.click();
  const external=await popup;
  await expect(external).toHaveTitle('External fixture');
  expect(opened).toBe(1);
});

test('Web Enkripsi exports and reopens HTML locally as source text', async ({ page, context }) => {
  const {readFile}=await import('node:fs/promises');
  const outgoing:string[]=[];
  context.on('request',request=>{
    if (/^https?:/.test(request.url()) && (!request.url().startsWith('http://127.0.0.1:5173/') || request.method()==='POST'))
      outgoing.push(request.url());
  });
  await page.setViewportSize({width:390,height:844});
  await open(page,'web-encryption');
  const source='<h1>Lunar 🌙</h1><script>document.body.innerHTML="Fixture script"</script>';
  const passphrase='fixture passphrase 1234';
  await page.getByRole('textbox',{name:'Source HTML'}).fill(source);
  await page.getByLabel('Passphrase').fill(passphrase);
  await page.getByRole('button',{name:'Enkripsi',exact:true}).click();
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('link',{name:'Unduh HTML'}).click()]);
  const buffer=await readFile(await download.path());
  expect(buffer.toString()).toContain('nexora-encrypted-payload');
  expect(buffer.toString()).not.toContain('Fixture script');
  await chooseLunarOption(page.getByRole('combobox',{name:'Operasi'}), 'decrypt');
  await page.locator('input[type=file]').setInputFiles({name:'archive.html',mimeType:'text/html',buffer});
  await page.getByLabel('Passphrase').fill('incorrect passphrase');
  await page.getByRole('button',{name:'Dekripsi',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('autentikasi arsip gagal');
  await page.getByLabel('Passphrase').fill(passphrase);
  await page.getByRole('button',{name:'Dekripsi',exact:true}).click();
  await expect(page.getByRole('textbox',{name:'Source HTML terdekripsi'})).toHaveValue(source);
  await expect(page.getByText('Fixture script',{exact:true})).toHaveCount(0);
  expect(outgoing).toEqual([]);
  await page.screenshot({path:'artifacts/local/web-encryption-390.png',fullPage:true});
  await page.setViewportSize({width:1440,height:900});
  await page.screenshot({path:'artifacts/local/web-encryption-1440.png',fullPage:true});
});
for (const [width,height] of [[320,640],[360,800],[390,844],[412,915],[430,932],[768,1024],[844,390],[1440,900]]) {
  const capture = width === 360 || width === 1440;
  const half = Math.ceil(implementedTools.length / 2);
  const groups = capture ? [implementedTools.slice(0, half), implementedTools.slice(half)] : [implementedTools];
  for (const [index, group] of groups.entries()) {
    const label = capture ? ` (part ${index + 1})` : '';
    test('all implemented tool routes fit ' + width + label, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.setViewportSize({ width, height });
      for (const t of group) {
        const section = await open(page, t.id);
        await page.keyboard.press('Tab');
        if (t.id === 'auto-trace') await expect(section.getByRole('button', { name: t.name })).toBeVisible();
        else if (t.id === 'image-upscale') await expect(section.getByRole('button', { name: 'Perbesar gambar 4×' })).toBeVisible();
        else if (t.id === 'motion-2d') await expect(section.getByRole('heading', { name: 'Impor karakter' })).toBeVisible();
        else await expect(section.locator('h2')).toHaveText(t.name);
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
        await expectToolSurface(page.locator('.route-workspace'), t.id);
        if (capture)
          await page.screenshot({ path: 'artifacts/local/' + t.id + '-' + width + '.png', fullPage: true });
      }
      expect(errors).toEqual([]);
    });
  }
}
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
  const color = page.getByRole('button', { name: 'Warna QR', exact: true });
  await color.click();
  const palette = page.getByRole('dialog', { name: 'Pilih warna', exact: true });
  await palette.getByRole('textbox', { name: 'Kode HEX' }).fill('#123456');
  await palette.getByRole('button', { name: 'Tutup pilihan warna' }).click();
  await expect(color).toBeFocused();
  await expect(page.getByRole('img', { name: 'Kode QR' })).toBeVisible();
  await color.click();
  await palette.getByRole('textbox', { name: 'Kode HEX' }).fill('#123456');
  await palette.getByRole('button', { name: 'Pilih warna', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Kode QR' })).toHaveCount(0);
  await chooseLunarOption(page.getByRole('combobox', { name: 'Koreksi kesalahan' }), 'Q');
  await page.getByText('Buat QR').click();
  await expect(page.getByText(/· Q$/)).toBeVisible();
  const [coloredSvg] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Unduh SVG' }).click(),
  ]);
  expect(await coloredSvg.failure()).toBeNull();
  const { readFile } = await import('node:fs/promises');
  expect(await readFile(await coloredSvg.path(), 'utf8')).toContain('#123456');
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
  const workspace = await open(page, 'remove-bg-editor');
  await attachImageUsingPicker(page, workspace, {
    name: 'solid.png',
    mimeType: 'image/png',
    buffer: await sharp({ create: { width: 50, height: 50, channels: 4, background: '#fdfdfd' } })
      .png()
      .toBuffer(),
  });
  await expect(workspace.getByRole('combobox')).toHaveCount(0);
  await expect(workspace.getByRole('slider')).toHaveCSS('appearance', 'none');
  const canvas = page.locator('canvas');
  const alpha = () =>
    canvas.evaluate((c) => (c as HTMLCanvasElement).getContext('2d')!.getImageData(25, 25, 1, 1).data[3]);
  await canvas.click();
  await expect.poll(alpha).toBe(0);
  const radius = workspace.getByRole('group', { name: 'Tepi' }).getByRole('button', { name: '2 px' });
  await radius.press('Enter');
  await expect(radius).toHaveAttribute('aria-pressed', 'true');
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
test('Auto PDF downloads the named document when inline PDF preview is unsupported', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'pdfViewerEnabled', { configurable: true, value: false });
  });
  await open(page, 'text-to-pdf');
  await page.locator('textarea').fill('Laporan bulanan Lunar');
  await page.getByLabel('Nama file').fill('laporan-bulanan');
  await page.getByRole('button', { name: 'Buat PDF' }).click();
  await expect(page.getByText('1 halaman')).toBeVisible();
  await expect(page.getByTitle('Pratinjau PDF')).toHaveCount(0);
  const [file] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'Unduh PDF' }).click(),
  ]);
  expect(file.suggestedFilename()).toBe('laporan-bulanan.pdf');
  const { readFile } = await import('node:fs/promises');
  expect((await PDFDocument.load(await readFile(await file.path()))).getPageCount()).toBe(1);
});

test('HTML to Video previews local Canvas and downloads an animated MP4', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'html-video');
  const source = `<!doctype html><html><body><canvas></canvas><script>
    const canvas = document.querySelector('canvas');
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    const ctx = canvas.getContext('2d');
    const epoch = Date.now();
    let color = '#ff0000', ticks = 0;
    const interval = setInterval(() => {
      if (++ticks === 2) clearInterval(interval);
      if (new Date().getTime() === Date.now() && performance.now() === 1000 && Date.now() - epoch === 1000) {
        color = '#0000ff';
      }
    }, 500);
    function draw() {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      requestAnimationFrame(draw);
    }
    requestAnimationFrame(draw);
  </script></body></html>`;
  await page.getByLabel('File HTML').setInputFiles({
    name: 'canvas-color.html', mimeType: 'text/html', buffer: Buffer.from(source),
  });
  await expect(page.getByLabel('Kode HTML')).toHaveValue(source);
  await chooseLunarOption(page.getByLabel('Ukuran'), 'portrait');
  await chooseLunarOption(page.getByRole('combobox', { name: 'FPS', exact: true }), '24');
  await page.getByRole('button', { name: 'Pratinjau', exact: true }).click();
  const frame = page.locator('iframe[sandbox]');
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
  await expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer');
  expect(await frame.evaluate((node: HTMLIFrameElement) => node.contentDocument)).toBeNull();
  const preview = page.getByLabel('Pratinjau animasi');
  await expect(preview).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Pratinjau selesai.', { timeout: 10000 });
  expect(await preview.evaluate((node: HTMLCanvasElement) =>
    Array.from(node.getContext('2d')!.getImageData(8, 8, 1, 1).data))).toEqual([0, 0, 255, 255]);
  await expect(frame).toHaveCount(0);

  await page.getByRole('button', { name: 'Ekspor MP4' }).click();
  await expect(page.getByRole('status')).toHaveText('MP4 siap diunduh.', { timeout: 20000 });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Unduh MP4' }).click(),
  ]);
  expect(await download.failure()).toBeNull();
  expect(download.suggestedFilename()).toBe('lunar-html.mp4');
  const path = info.outputPath('canvas-color.mp4');
  await download.saveAs(path);
  const { readFile } = await import('node:fs/promises');
  const mp4 = await readFile(path);
  expect(mp4.toString('ascii', 4, 8)).toBe('ftyp');
  expect(mp4.includes(Buffer.from('avc1'))).toBe(true);
  const video = page.getByLabel('Hasil MP4');
  await expect(video).toBeVisible();
  await expect(page.locator('video[controls]:visible')).toHaveCount(0);
  await page.getByRole('button', { name: 'Putar video' }).click();
  await expect(page.getByRole('button', { name: 'Jeda video' })).toBeVisible();
  await page.getByRole('button', { name: 'Jeda video' }).click();
  await page.getByRole('button', { name: 'Bisukan video' }).click();
  await expect(video).toHaveJSProperty('muted', true);
  await expect(page.getByRole('slider', { name: 'Posisi video' })).toBeEnabled();
  expect(await video.evaluate(async (el: HTMLVideoElement) => {
    if (!el.videoWidth) await new Promise<void>((resolve) => el.addEventListener('loadedmetadata', () => resolve(), { once: true }));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d')!;
    async function sample(time: number) {
      await new Promise<void>((resolve) => {
        el.addEventListener('seeked', () => resolve(), { once: true });
        el.currentTime = time;
      });
      context.drawImage(el, 0, 0, 1, 1);
      const [red, , blue] = context.getImageData(0, 0, 1, 1).data;
      return red > blue ? 'red' : 'blue';
    }
    return [el.videoWidth, el.videoHeight, el.duration, await sample(0.25), await sample(2.5)];
  })).toEqual([360, 640, 4, 'red', 'blue']);
  await page.screenshot({ path: 'artifacts/local/html-video-export-390.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'artifacts/local/html-video-export-1440.png', fullPage: true });
});

test('HTML to Video composites CSS motion, SVG and canvas pixels into the same MP4', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'html-video');
  const source = `<!doctype html><html class="composition"><head><style>
    html.composition, body.scene { margin:0; }
    canvas { display:block; width:100vw; height:100vh; }
    #box { position:absolute; left:16px; top:16px; width:20px; height:20px;
      background:#ff0000; animation:slide 600ms linear both; }
    #box::after { content:""; display:block; width:6px; height:6px; background:#ffffff; }
    @keyframes slide { to { transform:translateX(100px); } }
    svg { position:absolute; left:0; top:70px; }
  </style></head><body class="scene"><canvas></canvas><div id="box"></div>
  <svg width="160" height="50"><rect x="5" y="5" width="18" height="20" fill="#0000ff">
    <animate attributeName="x" from="5" to="60" dur="0.6s" fill="freeze"/>
  </rect></svg>
  <script>
    const canvas=document.querySelector('canvas');
    canvas.width=innerWidth; canvas.height=innerHeight;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#007733';
    ctx.fillRect(0,0,innerWidth,innerHeight);
  </script></body></html>`;
  await page.getByLabel('Kode HTML').fill(source);
  await chooseLunarOption(page.getByRole('combobox', { name: 'Komposisi' }), 'document');
  await chooseLunarOption(page.getByRole('combobox', { name: 'Ukuran' }), 'portraitFullHd');
  await chooseLunarOption(page.getByRole('combobox', { name: 'Durasi' }), '1');
  await chooseLunarOption(page.getByRole('combobox', { name: 'FPS', exact: true }), '12');
  await page.getByRole('button', { name: 'Pratinjau', exact: true }).click();
  await expect(page.getByText('Pratinjau selesai.', { exact: true })).toBeVisible({ timeout: 12_000 });
  const pixels = await page.getByLabel('Pratinjau animasi').evaluate((node: HTMLCanvasElement) => {
    const ctx = node.getContext('2d')!;
    return [[200, 100], [128, 26], [118, 18], [66, 86]].map(([x, y]) =>
      Array.from(ctx.getImageData(x, y, 1, 1).data));
  });
  expect(pixels).toEqual([[0, 119, 51, 255], [255, 0, 0, 255], [255, 255, 255, 255], [0, 0, 255, 255]]);
  await page.screenshot({ path: 'artifacts/local/html-video-document-390.png', fullPage: true });

  await page.getByRole('button', { name: 'Ekspor MP4' }).click();
  await expect(page.getByText('MP4 siap diunduh.', { exact: true })).toBeVisible({ timeout: 15_000 });
  const [file] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'Unduh MP4' }).click(),
  ]);
  expect(file.suggestedFilename()).toBe('lunar-html.mp4');
  await file.saveAs(info.outputPath('composited-scene.mp4'));
  const samples = await page.getByLabel('Hasil MP4').evaluate(async (video: HTMLVideoElement) => {
    if (!video.videoWidth) await new Promise<void>((resolve) => video.addEventListener('loadedmetadata', () => resolve(), { once: true }));
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d')!;
    const sample = async (time: number, x: number) => {
      await new Promise<void>((resolve) => {
        video.addEventListener('seeked', () => resolve(), { once: true });
        video.currentTime = time;
      });
      ctx.drawImage(video, 0, 0);
      const [r, g] = ctx.getImageData(x, 26, 1, 1).data;
      return r > g ? 'red' : 'green';
    };
    return [video.videoWidth, video.videoHeight, video.duration, await sample(0.1, 39), await sample(0.1, 128), await sample(0.85, 128)];
  });
  expect(samples).toEqual([1080, 1920, 1, 'red', 'green', 'red']);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'artifacts/local/html-video-document-1440.png', fullPage: true });
});

test('HTML to Video previews pure HTML with WAAPI and rejects remote images in document mode', async ({ page, context }) => {
  await open(page, 'html-video');
  const source = page.getByLabel('Kode HTML');
  await chooseLunarOption(page.getByRole('combobox', { name: 'Komposisi' }), 'document');
  await chooseLunarOption(page.getByRole('combobox', { name: 'Durasi' }), '1');
  await chooseLunarOption(page.getByRole('combobox', { name: 'FPS', exact: true }), '12');
  const preview = page.getByRole('button', { name: 'Pratinjau', exact: true });
  await source.fill(`<html><body style="margin:0;background:#442266"><div id="tile"
    style="width:24px;height:24px;background:#ffff00"></div><script>
    document.getElementById('tile').animate([{transform:'translateX(0px)'},{transform:'translateX(80px)'}],
      {duration:400,fill:'both'});
  </script></body></html>`);
  await preview.click();
  await expect(page.getByText('Pratinjau selesai.', { exact: true })).toBeVisible();
  expect(await page.getByLabel('Pratinjau animasi').evaluate((node: HTMLCanvasElement) => {
    const ctx = node.getContext('2d')!;
    return [10, 90].map((x) => Array.from(ctx.getImageData(x, 10, 1, 1).data));
  })).toEqual([[68, 34, 102, 255], [255, 255, 0, 255]]);

  await source.fill(`<html><body style="margin:0;background:#442266">
    <canvas width="20" height="20" style="position:absolute;top:32px;left:50px"></canvas><script>
    const ctx=document.querySelector('canvas').getContext('2d');
    ctx.fillStyle='#00ff99'; ctx.fillRect(0,0,20,20);
  </script></body></html>`);
  await preview.click();
  await expect(page.getByText('Pratinjau selesai.', { exact: true })).toBeVisible();
  expect(await page.getByLabel('Pratinjau animasi').evaluate((node: HTMLCanvasElement) =>
    Array.from(node.getContext('2d')!.getImageData(55, 37, 1, 1).data))).toEqual([0, 255, 153, 255]);

  const remote = 'https://example.invalid/sample.png';
  let attempts = 0;
  await context.route(remote, (route) => { attempts++; return route.abort(); });
  await source.fill(`<html><body><img src="${remote}"></body></html>`);
  await preview.click();
  await expect(page.getByRole('alert')).toContainText('gambar data:');
  expect(attempts).toBe(0);
  await expect(page.locator('iframe[sandbox]')).toHaveCount(0);
});

test('HTML to Video previews native WebGL, stops and rejects external scripts', async ({ page }) => {
  await open(page, 'html-video');
  const source = page.getByLabel('Kode HTML');
  await source.fill('<!doctype html><html><script src="https://example.org/example.js"></script><canvas></canvas></html>');
  await page.getByRole('button', { name: 'Pratinjau', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Gunakan HTML mandiri');
  await expect(page.locator('iframe[sandbox]')).toHaveCount(0);
  await source.fill(`<!doctype html><html><canvas></canvas><script>
    const canvas = document.querySelector('canvas');
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    const gl = canvas.getContext('webgl');
    function draw() {
      gl.clearColor(0, 1, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      requestAnimationFrame(draw);
    }
    requestAnimationFrame(draw);
  </script></html>`);
  await page.getByRole('button', { name: 'Pratinjau', exact: true }).click();
  const preview = page.getByLabel('Pratinjau animasi');
  await expect(preview).toBeVisible();
  expect(await preview.evaluate((node: HTMLCanvasElement) =>
    Array.from(node.getContext('2d')!.getImageData(8, 8, 1, 1).data))).toEqual([0, 255, 0, 255]);
  await page.getByRole('button', { name: 'Hentikan' }).click();
  await expect(page.getByRole('status')).toHaveText('Proses dihentikan.');
  await expect(page.locator('iframe[sandbox]')).toHaveCount(0);
});

test('HD4 variant keeps native upload, actual dimensions, zoomed comparison and download',async({page})=>{
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
 const source=await sharp({create:{width:8,height:6,channels:4,background:'#663399'}}).png().toBuffer();
 const result=await sharp({create:{width:20,height:15,channels:4,background:'#663399'}}).webp().toBuffer();
 let executions=0;
 await page.setViewportSize({width:390,height:844});
 await page.route('**/api/tools/image-upscale/config',route=>route.fulfill({json:{available:true,mode:'hd4'}}));
 await page.route('**/api/tools/image-upscale/execute',route=>{
  executions++;
  expect(route.request().postDataJSON()).toEqual({action:'enhance-v4',imageData:'data:image/png;base64,'+source.toString('base64')});
  expect(route.request().headers().accept).toContain('image/*');
  return route.fulfill({contentType:'image/webp',headers:{'X-Lunar-Image-Width':'20','X-Lunar-Image-Height':'15'},body:result});
 });
 const section=await openImageToolFromCatalog(page,'image-upscale');
 await expect(section.getByText('Image HD Enhancer V4 · Skala otomatis')).toBeVisible();
 await expect(section.getByLabel('Skala',{exact:true})).toHaveCount(0);
 await attachImageUsingPicker(page,section,{name:'source.png',mimeType:'image/png',buffer:source});
 await section.getByRole('button',{name:'Tingkatkan gambar'}).click();
 await expect(section.getByText('8 × 6 → 20 × 15 (2.5×)')).toBeVisible();
 await expect(section.getByLabel('Perbandingan gambar')).toHaveCSS('appearance','none');
 const [download]=await Promise.all([page.waitForEvent('download'),section.getByRole('link',{name:'Unduh'}).click()]);
 expect(download.suggestedFilename()).toBe('upscale.webp');
 expect(await (await import('node:fs/promises')).readFile(await download.path())).toEqual(result);
 expect(executions).toBe(1);
 const comparison=section.getByLabel('Perbandingan gambar');
 await comparison.press('End');
 await expect(comparison).toHaveValue('100');
 await comparison.press('ArrowLeft');
 await expect(comparison).toHaveValue('99');
 await comparison.press('Home');
 await comparison.press('PageUp');
 await expect(comparison).toHaveValue('10');
 const split=section.locator('.upscale-split-line');
 const clip=section.locator('.upscale-result-window');
 await expect(clip).toHaveCSS('clip-path','inset(0px 90% 0px 0px)');
 const initialSplit=(await split.boundingBox())?.x;
 const initialClip=await clip.evaluate(el=>getComputedStyle(el).clipPath);
 await section.getByRole('button',{name:'Perbesar zoom'}).click();
 await expect(section.getByLabel('Tingkat zoom')).toHaveText('125%');
 const canvasBounds=await section.locator('.upscale-preview').boundingBox();
 if(!canvasBounds)throw Error('Missing HD4 stage bounds');
 const center={x:canvasBounds.x+canvasBounds.width/2,y:canvasBounds.y+canvasBounds.height/2};
 await page.mouse.move(center.x,center.y);
 await page.mouse.down();
 await page.mouse.move(center.x+18,center.y+12,{steps:3});
 await page.mouse.up();
 const originalLayer=section.getByAltText('Gambar asli').locator('..');
 const resultLayer=section.getByAltText('Hasil perbesar').locator('..');
 const matrix='matrix(1.25, 0, 0, 1.25, 18, 12)';
 await expect(originalLayer).toHaveCSS('transform',matrix);
 await expect(resultLayer).toHaveCSS('transform',matrix);
 expect((await split.boundingBox())?.x).toBe(initialSplit);
 await expect(clip).toHaveCSS('clip-path',initialClip);
 await comparison.press('ArrowRight');
 await expect(comparison).toHaveValue('11');
 await expect(clip).toHaveCSS('clip-path','inset(0px 89% 0px 0px)');
 await section.getByRole('button',{name:'Sesuaikan canvas'}).click();
 await expect(section.getByLabel('Tingkat zoom')).toHaveText('100%');
 for(const width of [360,390,412,1440]){
   await page.setViewportSize({width,height:844});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
   await page.screenshot({path:'artifacts/local/hd4-result-'+width+'.png',fullPage:true});
 }
 await page.emulateMedia({reducedMotion:'no-preference'});
 const zoom=section.getByRole('button',{name:'Perbesar zoom'});
 await zoom.scrollIntoViewIfNeeded();
 const key=await zoom.boundingBox();
 if(!key)throw Error('Missing zoom button bounds');
 await page.mouse.move(key.x+key.width/2,key.y+key.height/2);
 await page.mouse.down();
 await expect(zoom).toHaveAttribute('data-lunar-pressed','');
 await expect(zoom).toHaveCSS('scale','0.965');
 await page.mouse.up();
 await expect(section.getByLabel('Tingkat zoom')).toHaveText('125%');
 expect(errors).toEqual([]);
});

test('image workspaces report unconfigured Vector Ink and recover configuration in-place',async({page})=>{
 let hd4Available=false;
 await page.route('**/api/tools/image-upscale/config',route=>route.fulfill({json:{available:hd4Available,mode:'hd4'}}));
 await page.setViewportSize({width:360,height:800});
 const hd4=await openImageToolFromCatalog(page,'image-upscale');
 await expect(hd4.getByRole('status')).toHaveText('Vector Ink HD4 belum aktif di server ini.');
 await expect(hd4.getByRole('button',{name:'Tingkatkan gambar'})).toBeDisabled();
 await expect(hd4.getByLabel('Skala',{exact:true})).toHaveCount(0);
 const input=await sharp({create:{width:14,height:10,channels:4,background:'#705991'}}).png().toBuffer();
 await hd4.locator('input[type=file]').setInputFiles({name:'source.png',mimeType:'image/png',buffer:input});
 hd4Available=true;
 await hd4.getByRole('button',{name:'Cek lagi'}).click();
 await expect(hd4.getByRole('button',{name:'Tingkatkan gambar'})).toBeEnabled();
 await expect(hd4.getByText('14 × 10')).toBeVisible();

 let vectorAvailable=false;
 await page.route('**/api/tools/remove-bg/config',route=>route.fulfill({json:vectorAvailable?{vectorAiAvailable:true}:{vectorAiAvailable:false,reason:'uid'}}));
 const bg=await openImageToolFromCatalog(page,'remove-bg');
 await expect(bg.getByRole('status')).toHaveText('Server belum membaca UID Vector Ink (REMOVE_BG_PROVIDER_UID).');
 await expect(bg.getByRole('button',{name:'Vector AI · Online'})).toBeDisabled();
 await expect(bg.getByRole('button',{name:'AI lokal'})).toHaveAttribute('aria-pressed','true');
 vectorAvailable=true;
 await bg.getByRole('button',{name:'Cek lagi'}).click();
 await expect(bg.getByRole('button',{name:'Vector AI · Online'})).toHaveAttribute('aria-pressed','true');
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
  await chooseLunarOption(page.getByRole('combobox'), 'weather');
  await page.locator('input').fill('31.71.03.1001');
  await page.getByText('Lihat data').click();
  await expect(page.getByText('28 °C · Cerah')).toBeVisible();
});
test('catalog shows the same IDs before and after login', async ({ page }) => {
  for (const role of ['guest', 'member', 'vvip']) {
    await page.route('**/api/catalog', (route) => route.fulfill({ json: catalog(role) }));
    await page.goto('http://127.0.0.1:5173/');
    await page.getByRole('button', { name: 'Tools', exact:true }).click();
    const icons = page.locator('[data-tool-icon]');
    await expect(icons).toHaveCount(implementedTools.length);
    expect((await icons.evaluateAll((items) => items.map((i) => i.getAttribute('data-tool-icon')))).sort()).toEqual(
      implementedTools.map((t) => t.id).sort(),
    );
    await page.unroute('**/api/catalog');
  }
});

const REMOVE_BG_FLOWER = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="192">
  <rect width="256" height="192" fill="#80c4e6"/>
  <path d="M130 183Q112 129 132 82" stroke="#146d3c" stroke-width="9" fill="none"/>
  <path d="M127 148Q85 147 73 115Q118 109 127 148M126 165Q160 129 183 133Q176 167 126 165" fill="#1a934e"/>
  <g fill="#d02147"><circle cx="109" cy="63" r="26"/><circle cx="155" cy="63" r="26"/>
  <circle cx="132" cy="41" r="26"/><circle cx="131" cy="84" r="26"/></g>
  <circle cx="132" cy="62" r="17" fill="#ffc629"/></svg>`;

test('Remove BG uses real local inference and hands the original and matte to the editor', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const externalAssetRequests: string[] = [];
  const uploads: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') uploads.push(request.url());
    if (/\.(onnx|wasm|mjs)(?:\?|$)/.test(request.url()) && !request.url().startsWith('http://127.0.0.1:5173/')) {
      externalAssetRequests.push(request.url());
    }
  });
  await open(page, 'remove-bg');
  const input = page.locator('input[type=file]');
  await input.setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('bad') });
  await expect(page.getByRole('alert')).toContainText('Pilih JPG');
  const photo = await sharp(Buffer.from(REMOVE_BG_FLOWER)).png().toBuffer();
  await input.setInputFiles({ name: 'flower.png', mimeType: 'image/png', buffer: photo });
  await page.getByRole('button', { name: 'Hapus latar' }).click();
  await expect(page.getByRole('button', { name: 'Unduh PNG' })).toBeVisible({ timeout: 70_000 });
  await expect(page.getByAltText('Hasil tanpa latar')).toBeVisible();
  await page.getByRole('button', { name: 'Lihat asli' }).click();
  await expect(page.getByAltText('Gambar asli')).toBeVisible();
  await page.getByRole('button', { name: 'Lihat hasil' }).click();

  // With the active worker and weights loaded, a second inference runs offline.
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Hapus latar' }).click();
  await expect(page.getByRole('button', { name: 'Unduh PNG' })).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Unduh PNG' }).click(),
  ]);
  const downloaded = await download.path();
  const { data, info } = await sharp(downloaded).raw().toBuffer({ resolveWithObject: true });
  expect(download.suggestedFilename()).toBe('flower-tanpa-latar.png');
  expect([info.width, info.height, info.channels]).toEqual([256, 192, 4]);
  const alpha = (x: number, y: number) => data[(y * 256 + x) * 4 + 3];
  expect(alpha(10, 10)).toBeLessThan(40);
  expect(alpha(132, 62)).toBeGreaterThan(180);
  expect(externalAssetRequests).toEqual([]);
  expect(uploads).toEqual([]);
  await page.screenshot({ path: 'artifacts/local/remove-bg-result-390.png', fullPage: true });

  await context.setOffline(false);
  await page.getByRole('button', { name: 'Buka editor latar' }).click();
  await expect(page).toHaveURL(/#\/tools\/remove-bg-editor$/);
  const canvas = page.getByLabel('Kanvas gambar');
  await expect(canvas).toBeVisible();
  const pixel = () => canvas.evaluate((element) => {
    if (!(element instanceof HTMLCanvasElement)) return [];
    return Array.from(element.getContext('2d')?.getImageData(10, 10, 1, 1).data ?? []);
  });
  await expect.poll(async () => (await pixel())[3]).toBeLessThan(40);
  const bounds = await canvas.boundingBox();
  if (!bounds) throw Error('Editor canvas has no bounds');
  await page.getByRole('group', { name: 'Alat' }).getByRole('button', { name: 'Kuas pulihkan' }).click();
  await canvas.click({ position: { x: 10 * bounds.width / 256, y: 10 * bounds.height / 192 } });
  await expect.poll(pixel).toEqual([128, 196, 230, 255]);
  await page.getByRole('button', { name: 'Urungkan' }).click();
  await expect.poll(async () => (await pixel())[3]).toBeLessThan(40);
  await page.screenshot({ path: 'artifacts/local/remove-bg-editor-result-390.png', fullPage: true });
});

test('Remove BG resizes a camera JPEG with EXIF orientation for download and editing', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 360, height: 800 });
  await open(page, 'remove-bg');
  const portrait = await sharp(Buffer.from(REMOVE_BG_FLOWER)).resize(3024, 4032, { fit: 'fill' }).png().toBuffer();
  const photo = await sharp(portrait).rotate(270).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const metadata = await sharp(photo).metadata();
  expect([metadata.width, metadata.height, metadata.orientation]).toEqual([4032, 3024, 6]);
  await page.locator('input[type=file]').setInputFiles({ name: 'kamera.jpg', mimeType: 'image/jpeg', buffer: photo });
  const action = page.getByRole('button', { name: 'Perkecil ke 3 MP dan hapus latar' });
  await expect(action).toBeEnabled();
  await action.press('Enter');

  const downloadButton = page.getByRole('button', { name: 'Unduh PNG' });
  await expect(downloadButton).toBeVisible({ timeout: 75_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()]);
  const { data, info } = await sharp(await download.path()).raw().toBuffer({ resolveWithObject: true });
  expect(download.suggestedFilename()).toBe('kamera-tanpa-latar.png');
  expect([info.width, info.height, info.channels]).toEqual([1500, 2000, 4]);
  expect(data[(10 * info.width + 10) * 4 + 3]).toBeLessThan(40);
  expect(data[(646 * info.width + 773) * 4 + 3]).toBeGreaterThan(180);

  await page.getByRole('button', { name: 'Lihat sumber' }).click();
  const original = page.getByAltText('Gambar yang diperkecil');
  await expect.poll(() => original.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])).toEqual([1500, 2000]);
  await page.getByRole('button', { name: 'Lihat hasil' }).click();
  for (const width of [360, 390, 412, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(downloadButton).toBeVisible();
    if (width === 360 || width === 1440) {
      await page.screenshot({ path: `artifacts/local/remove-bg-camera-${width}.png`, fullPage: true });
    }
  }

  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole('button', { name: 'Buka editor latar' }).click();
  const canvas = page.getByLabel('Kanvas gambar');
  await expect(canvas).toBeVisible();
  const pixel = () => canvas.evaluate((element: HTMLCanvasElement) =>
    element.getContext('2d')?.getImageData(100, 100, 1, 1).data[3]);
  await expect.poll(pixel).toBeLessThan(40);
  await page.getByRole('group', { name: 'Alat' }).getByRole('button', { name: 'Kuas pulihkan' }).click();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw Error('Editor canvas has no bounds');
  await canvas.click({ position: { x: 100 * bounds.width / info.width, y: 100 * bounds.height / info.height } });
  await expect.poll(pixel).toBe(255);
});

test('Remove BG still downloads a PNG when the background editor is unavailable', async ({ page }) => {
  test.setTimeout(90_000);
  await page.route('**/api/tools/remove-bg-editor', (route) => route.fulfill({
    status: 403,
    json: { error: 'TOOL_ACCESS_DENIED' },
  }));
  const blocked = page.waitForResponse((response) => response.url().endsWith('/api/tools/remove-bg-editor') && response.status() === 403);
  await open(page, 'remove-bg');
  await blocked;
  const photo = await sharp(Buffer.from(REMOVE_BG_FLOWER)).png().toBuffer();
  await page.locator('input[type=file]').setInputFiles({ name: 'flower.png', mimeType: 'image/png', buffer: photo });
  await page.getByRole('button', { name: 'Hapus latar' }).click();
  const downloadButton = page.getByRole('button', { name: 'Unduh PNG' });
  await expect(downloadButton).toBeVisible({ timeout: 75_000 });
  await expect(page.getByRole('button', { name: 'Buka editor latar' })).toHaveCount(0);
  const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()]);
  expect(await sharp(await download.path()).metadata()).toMatchObject({ width: 256, height: 192, hasAlpha: true });
});

test('Remove BG V4 uses configured Vector AI, respects quota and transfers transparent PNG to editor',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const width=32,height=24;
 const pixels=Buffer.alloc(width*height*4);
 const mask=Buffer.alloc(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=(y*width+x)*4,foreground=x>=8&&x<24&&y>=5&&y<19;
  pixels[i]=foreground?230:100;pixels[i+1]=foreground?80:140;pixels[i+2]=foreground?70:225;pixels[i+3]=255;
  pixels.copy(mask,i,i,i+4);mask[i+3]=foreground?255:0;
 }
 const source=await sharp(pixels,{raw:{width,height,channels:4}}).png().toBuffer();
 const output=await sharp(mask,{raw:{width,height,channels:4}}).png().toBuffer();
 let quota=true,calls=0;
 await page.route('**/api/tools/remove-bg/config',r=>r.fulfill({json:{vectorAiAvailable:true}}));
 await page.route('**/api/tools/remove-bg/execute',r=>{
  calls++;expect(r.request().postDataJSON()).toEqual({imageData:'data:image/png;base64,'+source.toString('base64')});
  expect(r.request().headers().accept).toContain('image/*');
  return quota?r.fulfill({status:429,json:{error:'REMOVE_BG_RATE_LIMITED'}}):r.fulfill({
   contentType:'image/png',headers:{'X-Lunar-Image-Width':String(width),'X-Lunar-Image-Height':String(height)},body:output
  });
 });
 const workspace=await openImageToolFromCatalog(page,'remove-bg');
 await expect(page.getByRole('button',{name:'Vector AI · Online'})).toHaveAttribute('aria-pressed','true');
 await attachImageUsingPicker(page,workspace,{name:'shape.png',mimeType:'image/png',buffer:source});
 await page.getByRole('button',{name:'Hapus latar'}).click();
 await expect(page.getByRole('alert')).toContainText('Batas Vector AI tercapai');
 expect(calls).toBe(1);
 await expect(page.getByRole('button',{name:'Unduh PNG'})).toHaveCount(0);
 quota=false;
 await page.getByRole('button',{name:'Hapus latar'}).click();
 await expect(page.getByRole('button',{name:'Unduh PNG'})).toBeVisible();
 await expect(page.getByText('32 × 24 px · Vector AI V4')).toBeVisible();
 expect(calls).toBe(2);
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Unduh PNG'}).click()]);
 const {data,info}=await sharp(await download.path()).raw().toBuffer({resolveWithObject:true});
 expect([info.width,info.height,info.channels]).toEqual([width,height,4]);
 expect(data[3]).toBe(0);expect(data[(12*width+15)*4+3]).toBe(255);
 await workspace.getByRole('button',{name:'Perbesar zoom'}).click();
 const imageLayer=workspace.locator('.image-workspace-image-layer');
 const resultTransform='matrix(1.25, 0, 0, 1.25, 0, 0)';
 await expect(imageLayer).toHaveCSS('transform',resultTransform);
 await workspace.getByRole('button',{name:/^Lihat (asli|sumber)$/}).click();
 await expect(workspace.getByRole('button',{name:'Lihat hasil'})).toHaveAttribute('aria-pressed','true');
 await expect(imageLayer).toHaveCSS('transform',resultTransform);
 await workspace.getByRole('button',{name:'Lihat hasil'}).click();
 await workspace.getByRole('button',{name:'Sesuaikan canvas'}).click();
 for(const w of [360,390,412,1440]){
  await page.setViewportSize({width:w,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
  await page.screenshot({path:'artifacts/local/remove-bg-v4-'+w+'.png',fullPage:true});
 }
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:'Buka editor latar'}).click();
 const canvas=page.getByLabel('Kanvas gambar');await expect(canvas).toBeVisible();
 const pixel=()=>canvas.evaluate((el:HTMLCanvasElement)=>Array.from(el.getContext('2d')?.getImageData(6,7,1,1).data??[]));
 await expect.poll(async()=>(await pixel())[3]).toBe(0);
 const moving=page.getByRole('button',{name:'Geser kanvas'});
 await moving.click();
 await expect(moving).toHaveAttribute('aria-pressed','true');
 const stage=page.locator('.editor-stage');
 await stage.scrollIntoViewIfNeeded();
 const stageBounds=await stage.boundingBox();
 if(!stageBounds)throw Error('Missing editor stage bounds');
 const touch=await page.context().newCDPSession(page);
 await touch.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 const middle={x:stageBounds.x+stageBounds.width/2,y:stageBounds.y+stageBounds.height/2};
 const fingers=(spread:number)=>[{id:1,x:middle.x-spread,y:middle.y},{id:2,x:middle.x+spread,y:middle.y}];
 await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:fingers(26)});
 await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:fingers(36)});
 await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await expect(page.getByLabel('Tingkat zoom')).not.toHaveText('100%');
 expect((await pixel())[3]).toBe(0);
 await expect(page.getByRole('button',{name:'Urungkan'})).toBeDisabled();
 await page.getByRole('button',{name:'Sesuaikan canvas'}).click();
 await page.getByRole('button',{name:'Kuas hapus'}).click();
 await stage.scrollIntoViewIfNeeded();
 const centerBounds=await canvas.boundingBox();
 if(!centerBounds)throw Error('Missing brush canvas bounds');
 const center={id:4,x:centerBounds.x+centerBounds.width/2,y:centerBounds.y+centerBounds.height/2};
 await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[center]});
 await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[center,{id:5,x:center.x+25,y:center.y}]});
 await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await expect(moving).toBeEnabled();
 const centerAlpha=await canvas.evaluate((el:HTMLCanvasElement)=>el.getContext('2d')?.getImageData(16,12,1,1).data[3]);
 expect(centerAlpha).toBe(255);
 await expect(page.getByRole('button',{name:'Urungkan'})).toBeDisabled();
 await touch.detach();
 await page.getByRole('button',{name:'Sesuaikan canvas'}).click();
 await page.getByRole('button',{name:'Perbesar zoom'}).click();
 await page.getByRole('group', { name: 'Alat' }).getByRole('button', { name: 'Kuas pulihkan' }).click();
 await expect(moving).toHaveAttribute('aria-pressed','false');
 await page.getByLabel('Diameter').focus();
 await page.keyboard.press('Home');
 const bounds=await canvas.boundingBox();if(!bounds)throw Error('Missing canvas bounds');
 await canvas.click({position:{x:6*bounds.width/width,y:7*bounds.height/height}});
 await expect.poll(pixel).toEqual([100,140,225,255]);
 await page.getByRole('button',{name:'Urungkan'}).click();
 await expect.poll(async()=>(await pixel())[3]).toBe(0);
 await page.getByRole('button',{name:'Ulangi'}).click();
 await expect.poll(pixel).toEqual([100,140,225,255]);
 const [edited]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Unduh PNG'}).click()]);
 const exported=await sharp(await edited.path()).raw().toBuffer({resolveWithObject:true});
 expect([exported.info.width,exported.info.height,exported.info.channels]).toEqual([width,height,4]);
 expect(exported.data[(7*width+6)*4+3]).toBe(255);
 await page.getByRole('button',{name:'Sesuaikan canvas'}).click();
 for(const w of [360,390,412,1440]){
  await page.setViewportSize({width:w,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
  await page.screenshot({path:'artifacts/local/remove-bg-editor-'+w+'.png',fullPage:true});
 }
});


test('SVG → Alight XML previews and exports the selected modes and settings', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await open(page, 'svg-to-alight-xml');
  const input = page.locator('input[type=file]');
  async function choose(svg: string) {
    await input.setInputFiles({ name: 'badge.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
  }
  await choose('<svg><script>throw Error(1)</script></svg>');
  await expect(page.getByRole('alert')).toContainText('konten aktif');
  await expect(page.getByAltText('Pratinjau SVG asli')).toHaveCount(0);
  await choose('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><rect width="17" height="17" filter="url(#f)"/></svg>');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByAltText('Pratinjau SVG asli')).toBeVisible();
  await expect(page.getByRole('button',{name:'Buat XML'})).toHaveCount(0);
  await choose(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100">
    <rect id="Left" x="15" y="15" width="42" height="70" rx="8" fill="#cc326f"/>
    <path id="Moon" d="M92 10 C31 13 31 87 92 90 C65 72 65 26 92 10 Z" fill="#6d52c4"/>
    <rect id="Right" x="116" y="17" width="30" height="66" rx="5" fill="#cc326f"/>
    <path id="Patch" d="M154 90h1v1h-1z" fill="#cc326f"/>
  </svg>`);
  await expect(page.getByAltText('Pratinjau SVG asli')).toBeVisible();
  await expect(page.getByRole('button',{name:'Unduh XML'})).toHaveCount(0);
  await expect(page.getByAltText('Pratinjau layer Alight XML')).toHaveCount(0);
  const mode = page.getByLabel('Mode konversi');
  await expect(mode).toHaveCSS('border-top-width', '0px');
  const preview = page.getByAltText('Pratinjau SVG asli');
  await expect(preview).toHaveCSS('object-fit', 'contain');
  await page.getByRole('button', { name: 'Perbesar zoom' }).click();
  await expect(page.getByLabel('Tingkat zoom')).toHaveText('125%');
  await page.getByRole('button', { name: 'Sesuaikan canvas' }).click();
  await expect(page.getByLabel('Tingkat zoom')).toHaveText('100%');
  const picker = await openLunarPicker(mode);
  await expect(page.locator('.lunar-picker[open]')).toHaveCSS('border-width', '0px');
  await picker.press('Escape');
  await expect(mode).toBeFocused();
  await page.getByRole('button',{name:'Buat XML'}).click();
  await expect(page.getByText('4 bentuk')).toBeVisible();
  await chooseLunarOption(mode, 'small-patch-cleanup');
  await page.getByRole('button', { name: 'Buat XML' }).click();
  await expect(page.getByText('1 patch dihapus')).toBeVisible();
  await expect(page.getByText('3 bentuk')).toBeVisible();
  await chooseLunarOption(mode, 'color-groups');
  await page.getByLabel('Lebar kanvas (px)').fill('320');
  await page.getByLabel('Tinggi kanvas (px)').fill('200');
  await page.getByLabel('FPS').fill('60');
  await page.getByLabel('Durasi (ms)').fill('3000');
  await page.locator('summary').click();
  await expectToolSurface(page.locator('.route-workspace'), 'SVG XML open layers');
  await page.getByLabel('Nama layer 2').fill('Bulan');
  await page.getByLabel('Sertakan layer 4').uncheck();
  await expect(page.getByRole('button', { name: 'Unduh XML' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Buat XML' }).click();
  await expect(page.getByAltText('Pratinjau layer Alight XML')).toBeVisible();
  await expect(page.getByText('2 grup warna')).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Unduh XML' }).click(),
  ]);
  const { readFile } = await import('node:fs/promises');
  const xml = await readFile(await download.path(), 'utf8');
  expect(download.suggestedFilename()).toBe('badge.xml');
  expect(xml).toContain('width="320" height="200"');
  expect(xml).toContain('totalTime="3000" fps="60"');
  expect(xml).toContain('embedScene');
  expect(xml).toContain('label="Bulan"');
  expect(xml).not.toContain('label="Patch"');
  await page.screenshot({ path: 'artifacts/local/svg-to-alight-xml-result-1440.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'artifacts/local/svg-to-alight-xml-result-390.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 460 });
  const fps = page.getByLabel('FPS');
  await fps.focus();
  await expect(fps).toBeInViewport();
  await expect(fps).toHaveCSS('outline-width', '2px');
  await expectToolSurface(page.locator('.route-workspace'), 'SVG XML short viewport');
});

test('Quote Generator highlights selected text and exports the visible quote as JPG', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'quote-generator');
  const field = page.getByRole('textbox', { name: 'Kutipan', exact: true });
  await field.fill('Setiap langkah kecil berarti.');
  await field.evaluate((element) => {
    if (element instanceof HTMLTextAreaElement) element.setSelectionRange(7, 20);
  });
  await page.getByRole('button', { name: 'Sorot pilihan' }).click();
  await expect(field).toHaveValue('Setiap [langkah kecil] berarti.');
  const author = page.getByLabel('Penulis atau sumber');
  await author.fill('Lunar');
  await page.getByRole('button', { name: 'Buat gambar' }).click();
  const preview = page.getByLabel('Pratinjau gambar kutipan');
  await expect(preview).toBeVisible();
  await page.screenshot({ path: 'artifacts/local/quote-generator-result-390.png', fullPage: true });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Unduh JPG' }).click(),
  ]);
  const info = await sharp(await download.path()).metadata();
  expect(download.suggestedFilename()).toBe('kutipan-lunar.jpg');
  expect([info.format, info.width, info.height]).toEqual(['jpeg', 1080, 1350]);
  await author.fill('Dika');
  await expect(page.getByRole('button', { name: 'Unduh JPG' })).toHaveCount(0);
});

test('Animasi Teks 2D exports native timed Alight layers with the bundled font', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'text-2d');
  await expect(page.getByRole('button', { name: 'Unduh XML' })).toBeDisabled();
  await page.getByRole('textbox', { name: 'Teks', exact: true }).fill('Lunar & Bulan\nOrbit');
  await chooseLunarOption(page.getByLabel('Unit animasi'), 'word');
  await chooseLunarOption(page.getByLabel('Preset'), 'blur');
  await page.getByLabel('Tahan layer sampai akhir').uncheck();
  const preview = page.getByRole('img', { name: 'Pratinjau tata letak teks' });
  await expect(preview.locator('text')).toHaveText(['Lunar', '&', 'Bulan', 'Orbit']);
  await expect(page.getByText('4 layer · 2,24 detik · 60 FPS')).toBeVisible();
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Unduh XML' }).click(),
  ]);
  expect(file.suggestedFilename()).toBe('lunar-teks-2d.xml');
  expect(await file.failure()).toBeNull();
  const { readFile } = await import('node:fs/promises');
  const xml = await readFile((await file.path())!, 'utf8');
  expect(xml).toContain('&amp;');
  expect(await page.evaluate((value) => {
    const doc = new DOMParser().parseFromString(value, 'application/xml');
    const scene = doc.documentElement;
    return {
      tag: scene.tagName,
      fps: scene.getAttribute('fps'),
      duration: scene.getAttribute('totalTime'),
      layers: Array.from(doc.querySelectorAll('text'), (layer) => [
        layer.querySelector('content')?.textContent, layer.getAttribute('startTime'),
        layer.getAttribute('endTime'), layer.getAttribute('font'), layer.getAttribute('parent'),
        layer.querySelector('location kf')?.getAttribute('v'),
        layer.querySelector('effect property kf')?.getAttribute('v'),
      ]),
    };
  }, xml)).toEqual({
    tag: 'scene', fps: '60', duration: '2240',
    layers: [
      ['Lunar', '0', '2000', 'imported?name=NotoSans-Regular.ttf', '8', '192.000000,-40.000000,0.000000', '0.150000'],
      ['&', '80', '2080', 'imported?name=NotoSans-Regular.ttf', '8', '396.000000,-40.000000,0.000000', '0.150000'],
      ['Bulan', '160', '2160', 'imported?name=NotoSans-Regular.ttf', '8', '600.000000,-40.000000,0.000000', '0.150000'],
      ['Orbit', '240', '2240', 'imported?name=NotoSans-Regular.ttf', '8', '396.000000,40.000000,0.000000', '0.150000'],
    ],
  });
  const [font] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Unduh font Noto Sans' }).click(),
  ]);
  expect(font.suggestedFilename()).toBe('NotoSans-Regular.ttf');
  expect((await readFile((await font.path())!)).readUInt32BE(0)).toBe(0x00010000);
  await page.getByText('Kurva waktu', { exact: true }).click();
  await chooseLunarOption(page.getByRole('combobox', { name: 'Pola waktu' }), 'smooth');
  const [timedFile] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'Unduh XML' }).click(),
  ]);
  const timedXml = await readFile(await timedFile.path(), 'utf8');
  expect([...timedXml.matchAll(/<text [^>]+startTime="(\d+)"/g)].map(([, value]) => Number(value)))
    .toEqual([0, 62, 178, 240]);
  await page.getByText('Warna layer', { exact: true }).click();
  await chooseLunarOption(page.getByRole('combobox', { name: 'Pola warna' }), 'mirror');
  expect(await preview.locator('text').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('fill'))))
    .toEqual(['#FFFFFF', '#FF8E00', '#FF8E00', '#FFFFFF']);
  const [paletteFile] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'Unduh XML' }).click(),
  ]);
  const paletteXml = await readFile(await paletteFile.path(), 'utf8');
  expect([...paletteXml.matchAll(/<fillColor value="([^"]+)"/g)].map(([, value]) => value))
    .toEqual(['#FFFFFFFF', '#FFFF8E00', '#FFFF8E00', '#FFFFFFFF']);
  await page.screenshot({ path: 'artifacts/local/text-2d-export-390.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'artifacts/local/text-2d-export-1440.png', fullPage: true });
});

test('Animasi Teks 2D previews a user font locally and exports its Alight font reference', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { readFile } = await import('node:fs/promises');
  const font = await readFile(new URL('../src/tools/text-to-vector/NotoSerif-Bold.ttf', import.meta.url));
  const uploads: string[] = [];
  context.on('request', (request) => { if (request.method() === 'POST') uploads.push(request.url()); });
  await open(page, 'text-2d');
  await page.getByRole('textbox', { name: 'Teks', exact: true }).fill('Lunar Serif');
  await page.getByText('Font', { exact: true }).click();
  const input = page.getByLabel('Font lokal (TTF atau OTF)');
  await input.setInputFiles({ name: 'rusak.ttf', mimeType: 'font/ttf', buffer: Buffer.alloc(24) });
  await expect(page.getByRole('alert')).toContainText('Font gagal dimuat');
  await input.setInputFiles({ name: 'Lunar Serif Bold.ttf', mimeType: 'font/ttf', buffer: font });
  const download = page.getByRole('button', { name: 'Unduh font LunarSerifBold.ttf' });
  await expect(download).toBeVisible();
  const preview = page.getByRole('img', { name: 'Pratinjau tata letak teks' });
  const loaded = await preview.evaluate((node) => {
    const family = getComputedStyle(node).fontFamily.split(',')[0].replaceAll('"', '');
    return Array.from(document.fonts).some((face) => face.family === family && face.status === 'loaded');
  });
  expect(loaded).toBe(true);
  const [fontFile] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(fontFile.suggestedFilename()).toBe('LunarSerifBold.ttf');
  expect(await readFile(await fontFile.path())).toEqual(font);
  const [xmlFile] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'Unduh XML' }).click(),
  ]);
  expect(await readFile(await xmlFile.path(), 'utf8')).toContain('font="imported?name=LunarSerifBold.ttf"');
  await page.screenshot({ path: 'artifacts/local/text-2d-user-font-390.png', fullPage: true });
  await page.getByRole('button', { name: 'Gunakan Noto Sans' }).click();
  await expect(page.getByRole('link', { name: 'Unduh font Noto Sans' })).toBeVisible();
  expect(await page.evaluate(() => Array.from(document.fonts).some((face) =>
    face.family.startsWith('LunarText2dLocal')))).toBe(false);
  expect(uploads).toEqual([]);
});

test('Text to Vector loads a real font and exports editable SVG and Alight XML paths', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await open(page, 'text-to-vector');
  const text = page.getByRole('textbox', { name: 'Teks', exact: true });
  await text.fill('B');
  await page.locator('input[type=file]').setInputFiles({
    name: 'bad.ttf', mimeType: 'font/ttf', buffer: Buffer.alloc(24),
  });
  await page.getByRole('button', { name: 'Buat vektor' }).click();
  await expect(page.getByRole('alert')).toContainText('TTF atau OTF');
  await chooseLunarOption(page.getByLabel('Font lokal'), 'serif');
  await text.fill('BULAN TOOLS');
  await chooseLunarOption(page.getByRole('combobox', { name: 'Layer', exact: true }), 'word');
  await chooseLunarOption(page.getByLabel('Gaya vektor'), 'both');
  await page.getByLabel('FPS').fill('60');
  await page.getByRole('button', { name: 'Buat vektor' }).click();
  await expect(page.getByAltText('Pratinjau teks vektor')).toBeVisible();
  await expect(page.getByText('2 layer')).toBeVisible();
  const { readFile } = await import('node:fs/promises');
  for (const format of ['SVG', 'XML']) {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Unduh ' + format }).click(),
    ]);
    const contents = await readFile(await file.path(), 'utf8');
    expect(contents).toContain('<path');
    expect(contents).not.toContain('<text');
    if (format === 'XML') {
      expect(contents).toContain('fps="60"');
      expect(contents).toContain('<path-stroke');
      expect(contents).toContain('exclude="true"');
    }
  }
  await page.screenshot({ path: 'artifacts/local/text-to-vector-result-1440.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'artifacts/local/text-to-vector-result-390.png', fullPage: true });
});

test('Kalkulator Win Rate handles the FF and ML input variants offline', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'winrate-calculator');
  await page.getByRole('textbox', { name: 'Jumlah pertandingan' }).fill('100');
  await page.getByRole('textbox', { name: 'Jumlah kemenangan' }).fill('50');
  const target = page.getByRole('spinbutton', { name: 'Target win rate (%)' });
  await target.fill('60');
  const calculate = page.getByRole('button', { name: 'Hitung kemenangan' });
  await calculate.click();
  await expect(page.getByRole('status')).toContainText('25 kemenangan beruntun');
  await page.screenshot({ path: 'artifacts/local/winrate-calculator-result-390.png', fullPage: true });
  await chooseLunarOption(page.getByRole('combobox', { name: 'Data awal' }), 'rate');
  await page.getByRole('spinbutton', { name: 'Win rate saat ini (%)' }).fill('54.5');
  await target.fill('60');
  await calculate.click();
  await expect(page.getByRole('status')).toContainText('14 kemenangan beruntun');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'artifacts/local/winrate-calculator-result-1440.png', fullPage: true });
  await target.fill('100');
  await calculate.click();
  await expect(page.getByRole('status')).toContainText('Target 100% tidak dapat dicapai');
});

test.describe('Smart Cutout on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true });

  test('Smart Cutout uses MagicTouch WASM to select and export a transparent object', async ({ page, context }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const outgoing: string[] = [];
    context.on('request', (request) => {
      if (/^https?:/.test(request.url()) && (!request.url().startsWith('http://127.0.0.1:5173/') || request.method() === 'POST')) outgoing.push(request.url());
    });
    await open(page, 'smart-cutout');
    const image = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="288" height="216">
      <defs><radialGradient id="fruit" cx=".33" cy=".22"><stop stop-color="#ff8c58"/><stop offset="1" stop-color="#b92719"/></radialGradient></defs>
      <rect width="288" height="216" fill="#9bcce1"/>
      <ellipse cx="144" cy="181" rx="71" ry="12" fill="#75b7d4"/>
      <path d="M144 89 Q140 57 154 48" stroke="#5c3625" stroke-width="6" fill="none"/>
      <path d="M149 69 Q168 49 190 60 Q183 85 149 69" fill="#49884a"/>
      <path d="M144 94 C100 62 64 107 90 158 C104 194 128 188 144 178 C161 188 183 194 199 153 C222 104 181 67 144 94Z" fill="url(#fruit)"/>
    </svg>`)).png().toBuffer();
    const input = page.locator('input[type=file]');
    await input.setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('bad') });
    await expect(page.getByRole('alert')).toContainText('Pilih JPG');
    await input.setInputFiles({ name: 'apple.png', mimeType: 'image/png', buffer: image });
    const stage = page.getByRole('button', { name: 'Pilih objek pada gambar' });
    await expect(stage).toBeEnabled({ timeout: 55_000 });
    const zoom = page.getByRole('slider', { name: /^Zoom/ });
    const viewport = stage.locator('..');
    await stage.scrollIntoViewIfNeeded();
    const bounds = await stage.boundingBox();
    if (!bounds) throw Error('Kanvas Smart Cutout tidak tampil.');
    const cdp = await page.context().newCDPSession(page);
    const x = Math.round(bounds.x + bounds.width / 2);
    const y = Math.round(bounds.y + bounds.height / 2);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: x - 35, y }, { id: 2, x: x + 35, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: x - 85, y }, { id: 2, x: x + 85, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(async () => Number(await zoom.inputValue())).toBeCloseTo(170 / 70, 2);
    await expect.poll(() => viewport.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
    await expect(page.getByRole('button', { name: 'Urungkan titik' })).toBeDisabled();
    const scrollTop = () => viewport.evaluate((node) => node.scrollTop);
    const before = await scrollTop();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 45 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + 90 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(scrollTop).toBeLessThan(before);
    await expect(page.getByRole('button', { name: 'Urungkan titik' })).toBeDisabled();
    await page.screenshot({ path: 'artifacts/local/smart-cutout-gesture-390.png', fullPage: true });
    await zoom.press('Home');
    await expect(zoom).toHaveValue('1');
    const make = page.getByRole('button', { name: 'Buat PNG' });
    await stage.tap();
    await expect(make).toBeEnabled({ timeout: 25_000 });
    await page.getByRole('button', { name: 'Urungkan titik' }).tap();
    await expect(make).toBeDisabled();
    await expect(stage).toBeEnabled();
    await stage.press('Enter');
    await expect(make).toBeEnabled({ timeout: 25_000 });
    await make.click();
    await expect(page.getByAltText('Hasil potong objek')).toBeVisible({ timeout: 25_000 });
    const png = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'Unduh PNG' }).click(),
    ]).then(([file]) => file);
    const { data, info } = await sharp(await png.path()).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height, info.channels]).toEqual([288, 216, 4]);
    expect(data[3]).toBe(0);
    expect(data[(120 * info.width + 144) * 4 + 3]).toBeGreaterThan(200);
    const mask = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'Unduh mask' }).click(),
    ]).then(([file]) => file);
    expect(mask.suggestedFilename()).toBe('apple-mask.png');
    expect((await sharp(await mask.path()).metadata()).width).toBe(288);
    expect(outgoing).toEqual([]);
    for (const width of [360, 390, 412, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expectToolSurface(page.locator('.route-workspace'), 'Smart Cutout');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (width === 390 || width === 1440) {
        await page.screenshot({ path: 'artifacts/local/smart-cutout-result-' + width + '.png', fullPage: true });
      }
    }
    await page.getByRole('button', { name: 'Urungkan titik' }).click();
    await expect(make).toBeDisabled();
  });
});

test('Avatar Studio renders and downloads local avatars and round-trips settings', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const outsideRequests: string[] = [];
  context.on('request', (request) => {
    if (/^https?:/.test(request.url()) && !request.url().startsWith('http://127.0.0.1:5173/')) {
      outsideRequests.push(request.url());
    }
  });
  await open(page, 'avatar-studio');
  await context.setOffline(true);
  const seed = page.getByRole('textbox', { name: 'Seed', exact: true });
  const style = page.getByRole('combobox', { name: 'Gaya', exact: true });
  await seed.fill('Lunar Studio');
  await chooseLunarOption(style, 'initials');
  await chooseLunarOption(page.getByRole('combobox', { name: 'Ukuran', exact: true }), '256');
  await page.getByRole('checkbox', { name: 'Transparan' }).check();
  const preview = page.getByAltText('Pratinjau avatar');
  await expect.poll(() => preview.evaluate((node) => (node as HTMLImageElement).naturalWidth)).toBe(256);

  const { readFile } = await import('node:fs/promises');
  async function download(button: string) {
    const [file] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: button, exact: true }).click(),
    ]);
    return file;
  }
  const svg = await download('Unduh SVG');
  expect(svg.suggestedFilename()).toBe('avatar-lunar.svg');
  const markup = await readFile(await svg.path(), 'utf8');
  expect(markup).toMatch(/<svg\b[^>]*width="256"/);
  const png = await download('Unduh PNG');
  const pngImage = sharp(await png.path());
  const info = await pngImage.metadata();
  expect([info.format, info.width, info.height, info.hasAlpha]).toEqual(['png', 256, 256, true]);
  const alpha = (await pngImage.stats()).channels[3];
  expect([alpha.min, alpha.max]).toEqual([0, 255]);
  const config = await download('Unduh konfigurasi');
  expect(JSON.parse(await readFile(await config.path(), 'utf8'))).toMatchObject({
    version: 1, style: 'initials', seed: 'Lunar Studio', size: 256, transparent: true,
  });
  await seed.fill('Other seed');
  const input = page.getByLabel('Impor konfigurasi');
  await input.setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{"style":"remote"}') });
  await expect(page.getByRole('alert')).toContainText('JSON konfigurasi');
  await expect(seed).toHaveValue('Other seed');
  await input.setInputFiles(await config.path());
  await expect(seed).toHaveValue('Lunar Studio');
  await expect(page.getByRole('alert')).toHaveCount(0);
  const restored = await download('Unduh SVG');
  expect(await readFile(await restored.path(), 'utf8')).toEqual(markup);
  expect(outsideRequests).toEqual([]);
  await page.screenshot({ path: 'artifacts/local/avatar-studio-result-390.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'artifacts/local/avatar-studio-result-1440.png', fullPage: true });
});

test('Motion 2D keeps its Asu workspace docked on portrait, landscape and desktop', async ({ page }) => {
  const { motionFixture } = await import('./motion-2d-fixture');
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'motion-2d');
  const editor = page.getByRole('navigation', { name: 'Editor' });
  const work = page.locator('.motion-viewport');
  const drawer = page.getByRole('complementary', { name: 'Panel editor' });
  await editor.getByRole('button', { name: 'Rig', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Per bagian' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Otomatis' }).click();
  const fullBox = async (element: Locator) => {
    const box = await element.boundingBox();
    if (!box) throw new Error('Workspace tidak terlihat.');
    return box;
  };
  await expect(page.getByRole('button', { name: 'Buat ekspor' })).toBeDisabled();
  await expectToolSurface(page.locator('.route-workspace'), 'Motion 2D sebelum impor');
  await page.locator('input[name=assets]').setInputFiles({
    name: 'character.zip', mimeType: 'application/zip', buffer: await motionFixture(),
  });
  const canvas = page.getByLabel('Pratinjau Motion 2D');
  await expect(canvas).toBeVisible();
  const handle = page.getByRole('button', { name: 'Perbesar panel' });
  const before = await fullBox(drawer);
  const grip = await fullBox(handle);
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, grip.y - 210, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Ciutkan panel' })).toBeVisible();
  expect((await fullBox(drawer)).height).toBeGreaterThan(before.height);
  await page.getByRole('button', { name: 'Ciutkan panel' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Buka panel' })).toHaveAttribute('aria-expanded', 'false');
  await editor.getByRole('button', { name: 'Gerak' }).click();
  await page.getByRole('button', { name: 'Angin', exact: true }).click();
  await expect(page.getByRole('slider', { name: 'Intensitas angin', exact: true })).toHaveValue('1.7');
  await page.getByRole('button', { name: 'Per bagian' }).click();
  await page.getByRole('group', { name: 'Bagian karakter' }).getByRole('button', { name: 'Lengan' }).click();
  await page.getByRole('button', { name: 'Lentur' }).click();
  await expect(page.getByRole('button', { name: 'Lentur' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /Atur titik/ }).click();
  await page.getByRole('button', { name: 'Kunci bahu' }).click();
  await expect(page.getByRole('button', { name: 'Kunci bahu' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Latar', exact: true }).click();
  await page.getByRole('button', { name: 'Pratinjau transparan' }).click();
  await expect(work).toHaveAttribute('data-transparent', 'false');
  await page.getByRole('button', { name: 'Pratinjau transparan' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Tutup' }).click();
  await page.getByRole('button', { name: 'Per bagian' }).click();
  await page.getByRole('button', { name: 'Hapus gerak per bagian' }).click();
  await page.getByRole('button', { name: 'Otomatis' }).click();
  await page.getByRole('button', { name: 'Santai', exact: true }).click();
  for (const [width, height] of [[320, 640], [360, 800], [390, 844], [412, 915], [844, 390], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => {
      const [stageBox, artBox, navBox] = await Promise.all([fullBox(work), fullBox(canvas), fullBox(editor)]);
      const viewport = await page.evaluate(() => ({
        width: innerWidth, height: innerHeight, contentWidth: document.documentElement.scrollWidth,
      }));
      return {
        viewportReady: viewport.width === width && viewport.height === height,
        stageHasRoom: stageBox.height > height * 0.35,
        artworkFits: Math.abs(artBox.width / artBox.height - 160 / 180) < 0.015,
        navigationFits: navBox.y + navBox.height <= height + 1,
        navigationDocked: width < 580 ? navBox.y >= stageBox.y + stageBox.height : navBox.x >= stageBox.x + stageBox.width - 1,
        noHorizontalOverflow: viewport.contentWidth <= width,
      };
    }, { message: `Geometri workspace pada ${width} × ${height}` }).toEqual({
      viewportReady: true, stageHasRoom: true, artworkFits: true, navigationFits: true,
      navigationDocked: true, noHorizontalOverflow: true,
    });
    await expectToolSurface(page.locator('.route-workspace'), 'Motion 2D editor ' + width);
    if (width === 390 || width === 1440) await page.screenshot({
      path: 'artifacts/local/motion-2d-asu-workspace-' + width + '.png',
    });
  }
});

test('Motion 2D imports a sparse PNG ZIP, edits the rig and exports a transparent loop', async ({ page, context }) => {
  test.setTimeout(90_000);
  const { motionFixture } = await import('./motion-2d-fixture');
  const { unzip } = await import('../src/tools/motion-2d/core');
  const { readFile } = await import('node:fs/promises');
  const outgoing: string[] = [];
  context.on('request', (request) => {
    if (/^https?:/.test(request.url()) && (!request.url().startsWith('http://127.0.0.1:5173/') || request.method() === 'POST')) outgoing.push(request.url());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'motion-2d');
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    const wrapped = function (this: HTMLCanvasElement, type: string, attrs?: WebGLContextAttributes) {
      if (type === 'webgl') return original.call(this, type, { ...attrs, preserveDrawingBuffer: true });
      return original.call(this, type, attrs);
    };
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: wrapped });
  });
  const input = page.locator('input[type=file]');
  await input.setInputFiles({ name: 'bad.zip', mimeType: 'application/zip', buffer: Buffer.from('bad zip') });
  await expect(page.getByRole('alert')).toContainText('ZIP');
  await input.setInputFiles({ name: 'character.zip', mimeType: 'application/zip', buffer: await motionFixture() });
  await expect(page.getByText('160 × 180 px · 7 layer')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  const stage = page.getByLabel('Pratinjau Motion 2D');
  const snapshot = () => stage.evaluate((node: HTMLCanvasElement) => node.toDataURL());
  const initial = await snapshot();
  await page.getByRole('button', { name: 'Manual', exact: true }).click();
  await chooseMotionLayer(page,'arm');
  await chooseLunarOption(page.getByRole('combobox', { name: 'Titik rig' }), 'target');
  const x = page.getByRole('slider', { name: /^Posisi X/ });
  await expect(x).toBeVisible();
  await x.fill('96');
  await page.getByRole('slider', { name: /^Posisi Y/ }).fill('143');
  await page.getByRole('slider', { name: 'Posisi putar' }).fill('0.54');
  await expect.poll(snapshot).not.toBe(initial);
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await chooseLunarOption(page.getByRole('combobox', { name: 'Durasi' }), '4');
  await chooseLunarOption(page.getByRole('combobox', { name: 'Format' }), 'png');
  const make = page.getByRole('button', { name: 'Buat ekspor' });
  await make.click();
  const zipButton = page.getByRole('button', { name: 'Unduh motion-2d.zip' });
  await expect(zipButton).toBeVisible({ timeout: 45000 });
  const [zip] = await Promise.all([page.waitForEvent('download'), zipButton.click()]);
  const imageFiles = await unzip(new Blob([new Uint8Array(await readFile(await zip.path()))]));
  expect(imageFiles.size).toBe(120);
  const first = imageFiles.get('frame-0000.png');
  const middle = imageFiles.get('frame-0065.png');
  expect(first).toBeDefined();
  expect(middle).toBeDefined();
  expect(first).not.toEqual(middle);
  const decoded = sharp(first);
  expect(await decoded.metadata()).toMatchObject({ width: 160, height: 180, hasAlpha: true });
  const alpha = (await decoded.stats()).channels[3];
  expect([alpha.min, alpha.max]).toEqual([0, 255]);
  expect(outgoing).toEqual([]);
  await page.screenshot({ path: 'artifacts/local/motion-2d-result-390.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'artifacts/local/motion-2d-result-1440.png', fullPage: true });
  await page.route('**/api/tools/motion-2d', (route) => route.fulfill({ status: 403, json: { error: 'TOOL_ACCESS_DENIED' } }));
  await make.click();
  await expect(page.getByRole('alert')).toContainText('Akses Motion 2D tidak diizinkan');
  await expect(zipButton).toHaveCount(0);
});

test('Anime Layer Splitter recovers an intact PNG from a damaged PSD and Motion 2D opens the ZIP', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'anime-layer-splitter');
  await page.locator('input[type=file]').setInputFiles({
    name: 'damaged.psd', mimeType: 'image/vnd.adobe.photoshop', buffer: psdFixture('codec'),
  });
  await expect(page.getByText('1 / 1 layer')).toBeVisible();
  await page.getByText('Lihat laporan (1 layer gagal)').click();
  await expect(page.getByText(/Kompresi PSD tidak didukung: 9/)).toBeVisible();
  await page.getByRole('button', { name: 'Ekspor layer' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Unduh ZIP' }).click()]);
  const { readFile } = await import('node:fs/promises');
  const { unzip } = await import('../src/tools/motion-2d/core');
  const buffer = await readFile(await file.path());
  const entries = await unzip(new Blob([new Uint8Array(buffer)]));
  const report = JSON.parse(new TextDecoder().decode(entries.get('extraction-report.json')));
  expect(report).toMatchObject({ status: 'PARTIAL_SUCCESS', extracted: 1, failed: 1,
    errors: [{ index: 2, channel: 0, byteOffset: expect.any(Number) }] });
  const manifest = JSON.parse(new TextDecoder().decode(entries.get('manifest.json')));
  expect(manifest.records).toHaveLength(report.records);
  expect(manifest.records[2]).toMatchObject({ status: 'FAILED', file: null });
  expect(manifest.layers[0].file).toMatch(/^layers\//);
  expect(entries.has(manifest.layers[0].file)).toBe(true);
  await page.screenshot({ path: 'artifacts/local/psd-recovery-result-390.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'artifacts/local/psd-recovery-result-1440.png', fullPage: true });
  await open(page, 'motion-2d');
  await page.locator('input[type=file]').setInputFiles({ name: 'recovered.zip', mimeType: 'application/zip', buffer });
  await expect(page.getByText('4 × 4 px · 1 layer')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('Anime Layer Splitter falls back to the bounded Asu engine without a Worker', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(globalThis, 'Worker', { configurable: true, value: undefined });
    Object.defineProperty(globalThis, 'OffscreenCanvas', { configurable: true, value: undefined });
  });
  await open(page, 'anime-layer-splitter');
  const input = page.locator('input[type=file]');
  await input.setInputFiles({ name: 'oversize.psd', mimeType: 'image/vnd.adobe.photoshop',
    buffer: Buffer.alloc(8 * 1024 ** 2 + 1) });
  await expect(page.getByRole('alert')).toContainText('PSD hingga 8 MiB');
  await input.setInputFiles({ name: 'damaged.psd', mimeType: 'image/vnd.adobe.photoshop', buffer: psdFixture('codec') });
  await expect(page.getByText('1 / 1 layer')).toBeVisible();
  await expect(page.locator('.local-tool img')).toBeVisible();
  await page.getByRole('button', { name: 'Ekspor layer' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Unduh ZIP' }).click()]);
  const { readFile } = await import('node:fs/promises');
  const { unzip } = await import('../src/tools/motion-2d/core');
  const entries = await unzip(new Blob([new Uint8Array(await readFile(await file.path()))]));
  const manifest = JSON.parse(new TextDecoder().decode(entries.get('manifest.json')));
  expect(manifest).toMatchObject({ status: 'PARTIAL_SUCCESS', depth: 8 });
  expect(entries.has(manifest.layers[0].file)).toBe(true);
  await page.screenshot({ path: 'artifacts/local/psd-without-worker-390.png', fullPage: true });
});

test('Anime Layer Splitter exports 16-bit PNG and hands the ZIP to Motion 2D', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'anime-layer-splitter');
  const input = page.locator('input[type=file]');
  const hdr = psd16Fixture();
  hdr.writeUInt16BE(32,22);
  await input.setInputFiles({ name: 'hdr-marker.psd', mimeType: 'image/vnd.adobe.photoshop', buffer: hdr });
  await expect(page.getByRole('alert')).toContainText('PSD 32-bit memakai sampel float');
  await input.setInputFiles({ name: 'tone.psd', mimeType: 'image/vnd.adobe.photoshop', buffer: psd16Fixture() });
  await expect(page.getByText(/3 × 2 px · 16-bit · 1 \/ 1 layer/)).toBeVisible();
  await expect(page.locator('.local-tool img')).toBeVisible();
  await page.getByRole('button', { name: 'Ekspor layer' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Unduh ZIP' }).click()]);
  const { readFile } = await import('node:fs/promises');
  const { unzip } = await import('../src/tools/motion-2d/core');
  const buffer = await readFile(await file.path());
  const entries = await unzip(new Blob([new Uint8Array(buffer)]));
  const png = entries.get('layers/001_Tone.png');
  expect(png?.[24]).toBe(16);
  expect(await sharp(png).metadata()).toMatchObject({ width: 2, height: 2, hasAlpha: true, depth: 'ushort' });
  await page.screenshot({ path: 'artifacts/local/psd-16bit-390.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'artifacts/local/psd-16bit-1440.png', fullPage: true });
  await open(page, 'motion-2d');
  await page.locator('input[type=file]').setInputFiles({ name: 'tone.zip', mimeType: 'application/zip', buffer });
  await expect(page.getByText('3 × 2 px · 1 layer')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.screenshot({ path: 'artifacts/local/psd-16bit-motion-handoff.png', fullPage: true });
});

test.describe('Motion 2D on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('cancels a pending access check and can retry PSD ZIP import and export', async ({ page }) => {
    test.setTimeout(75_000);
    const { readFile } = await import('node:fs/promises');
    const { unzip } = await import('../src/tools/motion-2d/core');
    await open(page, 'anime-layer-splitter');
    await page.locator('input[type=file]').setInputFiles({
      name: 'layers.psd', mimeType: 'image/vnd.adobe.photoshop', buffer: psdFixture(),
    });
    await expect(page.getByText('2 / 2 layer')).toBeVisible();
    await page.getByRole('button', { name: 'Ekspor layer' }).tap();
    const [archive] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('link', { name: 'Unduh ZIP' }).tap(),
    ]);
    const file = {
      name: 'layers.zip', mimeType: 'application/zip', buffer: await readFile(await archive.path()),
    };

    await open(page, 'motion-2d');
    const picker = page.locator('input[name=assets]');
    const cancel = page.getByRole('button', { name: 'Batalkan', exact: true });
    const endpoint = '**/api/tools/motion-2d';

    async function holdNextCheck() {
      const started = Promise.withResolvers<void>();
      const respond = Promise.withResolvers<void>();
      await page.route(endpoint, async (route) => {
        started.resolve();
        await respond.promise;
        await route.fulfill({ status: 403, json: { error: 'TOOL_ACCESS_DENIED' } });
      }, { times: 1 });
      return { started: started.promise, respond: () => respond.resolve() };
    }

    const pendingImport = await holdNextCheck();
    try {
      await picker.setInputFiles(file);
      await pendingImport.started;
      await cancel.tap();
      await expect(picker).toBeEnabled({ timeout: 3000 });
      await expect(cancel).toHaveCount(0);
      await expect(page.getByLabel('Pratinjau Motion 2D')).toHaveCount(0);

      await picker.setInputFiles(file);
      await expect(page.getByText('4 × 4 px · 2 layer')).toBeVisible();
      const denied = page.waitForResponse((response) => response.url().endsWith('/api/tools/motion-2d') && response.status() === 403);
      pendingImport.respond();
      await denied;
      await expect(page.getByRole('alert')).toHaveCount(0);
    } finally {
      pendingImport.respond();
    }

    await page.getByRole('button', { name: 'Layer', exact: true }).tap();
    const layerToggles = page.getByRole('button', { name: /^Tampilkan layer/ });
    await expect(layerToggles).toHaveCount(2);
    for (const toggle of await layerToggles.all()) {
      if (await toggle.getAttribute('aria-pressed') === 'false') await toggle.tap();
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    }
    await page.getByRole('button', { name: 'Video', exact: true }).tap();
    await chooseLunarOption(page.getByRole('combobox', { name: 'Durasi' }), '4');
    await chooseLunarOption(page.getByRole('combobox', { name: 'Format' }), 'png');
    const make = page.getByRole('button', { name: 'Buat ekspor' });
    const pendingExport = await holdNextCheck();
    try {
      await make.tap();
      await pendingExport.started;
      await cancel.tap();
      await expect(make).toBeEnabled({ timeout: 3000 });
      await expect(cancel).toHaveCount(0);
      await expect(page.getByLabel('Pratinjau Motion 2D')).toBeVisible();

      await make.tap();
      const download = page.getByRole('button', { name: 'Unduh motion-2d.zip' });
      await expect(download).toBeVisible({ timeout: 45_000 });
      const denied = page.waitForResponse((response) => response.url().endsWith('/api/tools/motion-2d') && response.status() === 403);
      pendingExport.respond();
      await denied;
      await expect(page.getByRole('alert')).toHaveCount(0);
      const [frames] = await Promise.all([page.waitForEvent('download'), download.tap()]);
      const entries = await unzip(new Blob([new Uint8Array(await readFile(await frames.path()))]));
      expect(entries.size).toBe(120);
      const firstFrame = sharp(entries.get('frame-0000.png'));
      expect(await firstFrame.metadata()).toMatchObject({ width: 4, height: 4, hasAlpha: true });
      expect((await firstFrame.stats()).channels[3].max).toBeGreaterThan(0);
      await page.screenshot({ path: 'artifacts/local/motion-cancel-then-export-390.png', fullPage: true });
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(download).toBeVisible();
      await page.screenshot({ path: 'artifacts/local/motion-cancel-then-export-1440.png', fullPage: true });
    } finally {
      pendingExport.respond();
    }
  });
});


test('Virus Scan reports local file and URL findings without making remote requests', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const outgoing: string[] = [];
  context.on('request', (request) => {
    if (/^https?:/.test(request.url()) && (!request.url().startsWith('http://127.0.0.1:5173/') || request.method() === 'POST')) outgoing.push(request.url());
  });
  await open(page, 'virus-scan');
  const run = page.getByRole('button', { name: 'Periksa lokal' });
  const address = page.getByRole('textbox', { name: 'URL', exact: true });
  await address.fill('file:///private');
  await run.click();
  await expect(page.getByRole('alert')).toContainText('HTTP atau HTTPS');
  await address.fill('http://fixture-user@192.0.2.10:8989/setup.exe');
  await run.click();
  await expect(page.getByRole('status')).toContainText('Tinggi · Skor 9');
  await expect(page.getByText('http://192.0.2.10:8989')).toBeVisible();
  await chooseLunarOption(page.getByRole('combobox', { name: 'Jenis pemeriksaan' }), 'file');
  const bytes = Buffer.from([0x4d, 0x5a, 0, 1]);
  await page.locator('input[type=file]').setInputFiles({ name: 'cover.jpg.pdf', mimeType: 'application/pdf', buffer: bytes });
  await run.click();
  await expect(page.getByRole('status')).toContainText('Sedang · Skor 3');
  await expect(page.getByRole('definition').filter({ hasText: /^MZ Executable$/ })).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Unduh laporan' }).click()]);
  const { readFile } = await import('node:fs/promises');
  const { createHash } = await import('node:crypto');
  const report = JSON.parse(await readFile(await file.path(), 'utf8'));
  expect(report.facts).toMatchObject({ detectedType: 'MZ Executable', sha256: createHash('sha256').update(bytes).digest('hex') });
  expect(outgoing).toEqual([]);
  await page.getByText('Temuan', { exact: true }).click();
  await page.screenshot({ path: 'artifacts/local/virus-scan-result-390.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'artifacts/local/virus-scan-result-1440.png', fullPage: true });
});

test('Space Explorer browses Mars missions through the same-origin NASA archive adapter', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const requestBody: unknown[] = [];
  const testImage = await sharp({ create: { width: 24, height: 16, channels: 3, background: '#a05d4e' } }).jpeg().toBuffer();
  await page.route('https://images-assets.nasa.gov/**', (route) =>
    route.fulfill({ body: testImage, contentType: 'image/jpeg' }));
  await page.route('**/api/tools/space-explorer/execute', (route) => {
    const body = route.request().postDataJSON();
    requestBody.push(body);
    const key = 'Mars-' + String(body.page);
    return route.fulfill({ json: { section: 'mars', total: 30, stale: body.page === 2, items: [{
      nasaId: key, title: 'Dokumentasi misi ' + key, dateCreated: '2025-08-01',
      description: 'Dokumentasi dari arsip misi Mars.', center: 'JPL', photographer: 'NASA/JPL',
      image: 'https://images-assets.nasa.gov/image/' + key + '/thumbnail.jpg',
      detailsUrl: 'https://images.nasa.gov/details/' + key,
    }] } });
  });
  await open(page, 'space-explorer');
  await chooseLunarOption(page.getByRole('combobox', { name: 'Misi Mars' }), 'ingenuity');
  await page.getByRole('button', { name: 'Buka arsip NASA' }).click();
  await expect(page.getByRole('heading', { name: 'Dokumentasi misi Mars-1' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Lihat di NASA' })).toHaveAttribute('href', 'https://images.nasa.gov/details/Mars-1');
  await page.getByRole('button', { name: 'Halaman berikutnya' }).click();
  await expect(page.getByRole('status')).toContainText('Data tersimpan');
  await expect(page.getByRole('heading', { name: 'Dokumentasi misi Mars-2' })).toBeVisible();
  expect(requestBody).toEqual([{ section: 'mars', mission: 'ingenuity', page: 1 }, { section: 'mars', mission: 'ingenuity', page: 2 }]);
  await page.screenshot({ path: 'artifacts/local/space-explorer-result-390.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'artifacts/local/space-explorer-result-1440.png', fullPage: true });
});

test('Motion 2D edits, saves and restores rig history with pinch, pan and compatible recording', async ({ page, context }) => {
  test.setTimeout(100_000);
  const { motionFixture } = await import('./motion-2d-fixture');
  const { readFile } = await import('node:fs/promises');
  await page.setViewportSize({ width: 390, height: 844 });
  const session = await context.newCDPSession(page);
  await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number; id: number }[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await page.addInitScript(() => {
    const getter = HTMLCanvasElement.prototype.getContext;
    const getContext = function (this: HTMLCanvasElement, kind: string, attrs?: WebGLContextAttributes) {
      return getter.call(this, kind, kind === 'webgl' ? { ...attrs, preserveDrawingBuffer: true } : attrs);
    };
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: getContext });
    Object.defineProperty(globalThis, 'VideoEncoder', { value: undefined, configurable: true });
  });
  await open(page, 'motion-2d');
  const assets = page.getByLabel('ZIP layer atau PNG transparan');
  const fileControl = assets.locator('..');
  await expect(fileControl.getByText('Pilih file', { exact: true })).toBeVisible();
  await expect(assets).toHaveCSS('opacity', '0');
  await assets.focus();
  await expect(fileControl).toHaveCSS('outline-width', '2px');
  const uploadBox = await fileControl.boundingBox();
  if (!uploadBox) throw Error('Kontrol unggah tidak terlihat.');
  const choosing = page.waitForEvent('filechooser', { timeout: 10000 });
  await touch('touchStart', [{
    id: 10,
    x: Math.round(uploadBox.x + uploadBox.width / 2),
    y: Math.round(uploadBox.y + uploadBox.height / 2),
  }]);
  await touch('touchEnd', []);
  const picker = await choosing;
  await picker.setFiles({
    name: 'character.zip', mimeType: 'application/zip', buffer: await motionFixture(),
  });
  await expect(page.getByText('160 × 180 px · 7 layer')).toBeVisible();
  await page.getByRole('button', { name: 'Manual', exact: true }).click();
  await page.getByText('File rig', { exact: true }).click();
  const saveRig = async () => {
    await page.getByRole('button', { name: 'Rig', exact: true }).click();
    const details = page.locator('details').filter({ has: page.getByText('File rig', { exact: true }) });
    if (await details.getAttribute('open') === null) await details.locator('summary').click();
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Simpan rig' }).click()]);
    expect(file.suggestedFilename()).toBe('rig.json');
    return readFile(await file.path());
  };
  const loadRig = async (buffer: Buffer) => {
    await page.locator('input[name=rig]').setInputFiles({ name: 'rig.json', mimeType: 'application/json', buffer });
    await expect(page.getByRole('button', { name: 'Simpan rig' })).toBeEnabled();
  };
  const baseline = await saveRig();
  const undo = page.getByRole('button', { name: 'Urungkan', exact: true });
  const redo = page.getByRole('button', { name: 'Ulangi', exact: true });
  await expect(undo).toBeDisabled();
  await chooseMotionLayer(page,'arm');
  await page.getByRole('button', { name: 'Layer', exact: true }).click();
  await page.getByRole('button', { name: 'Ke depan arm' }).click();
  await page.getByRole('button', { name: 'Rig', exact: true }).click();
  const order = async () => {
    await page.getByRole('button',{name:/^Layer aktif/}).click();
    const names=await page.getByRole('list',{name:'Hasil layer'}).locator('strong').allTextContents();
    await page.getByRole('region',{name:'Pilih layer'}).getByRole('button',{name:'Tutup'}).click();
    return names;
  };
  expect((await order()).indexOf('arm')).toBeLessThan((await order()).indexOf('face'));
  await undo.click();
  expect((await order()).indexOf('arm')).toBeGreaterThan((await order()).indexOf('face'));
  await redo.click();
  expect((await order()).indexOf('arm')).toBeLessThan((await order()).indexOf('face'));

  await page.getByRole('button', { name: 'Manual', exact: true }).click();
  await page.getByText('Asisten rig', { exact: true }).click();
  await chooseLunarOption(page.getByRole('combobox', { name: 'Tipe layer' }), 'static');
  await page.getByRole('button', { name: 'Terapkan saran rig' }).click();
  await expect(page.getByRole('combobox', { name: 'Tipe layer' })).toHaveAttribute('value', 'arm');
  await chooseLunarOption(page.getByRole('combobox', { name: 'Titik rig' }), 'target');
  await page.getByRole('slider', { name: /^Posisi X/ }).fill('103');
  await page.getByRole('slider', { name: /^Posisi Y/ }).fill('144');
  await page.getByRole('slider', { name: 'Posisi putar' }).fill('0.35');

  const stage = page.locator('.motion-stage');
  const canvas = page.getByLabel('Pratinjau Motion 2D');
  const snapshot = () => canvas.evaluate((node: HTMLCanvasElement) => node.toDataURL());
  await stage.scrollIntoViewIfNeeded();
  const coords = await stage.boundingBox();
  if (!coords) throw Error('Pratinjau tidak terlihat.');
  const { x, y, width, height } = coords;
  const center = { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
  const pair = (radius: number) => [{ x: center.x - radius, y: center.y - 40, id: 1 },
    { x: center.x + radius, y: center.y - 40, id: 2 }];
  await touch('touchStart', pair(28));
  await touch('touchMove', pair(48));
  await touch('touchEnd', []);
  await expect(stage).toHaveAttribute('data-zoom', '171');
  const panOffset = () => canvas.evaluate((node) => new DOMMatrixReadOnly(getComputedStyle(node).transform).e);
  const beforePan = await panOffset();
  const pan = { x: Math.round(x + 35), y: Math.round(y + 35), id: 3 };
  await touch('touchStart', [pan]);
  await touch('touchMove', [{ ...pan, x: pan.x + 25 }]);
  await touch('touchMove', [{ ...pan, x: pan.x + 60 }]);
  await touch('touchEnd', []);
  await expect.poll(panOffset).toBeGreaterThan(beforePan + 10);
  await page.getByRole('button', { name: 'Paskan pratinjau' }).click();
  await expect(stage).toHaveAttribute('data-zoom', '100');
  await stage.scrollIntoViewIfNeeded();
  const start = await stage.locator('.motion-point').evaluate((marker) => {
    const bounds = marker.getBoundingClientRect();
    return { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height / 2), id: 4 };
  });
  const priorFrame = await snapshot();
  const priorHandle = await stage.locator('.motion-point').getAttribute('style');
  await touch('touchStart', [start]);
  await touch('touchMove', [{ ...start, x: start.x + 52, y: start.y - 90 }]);
  await expect.poll(() => stage.locator('.motion-point').getAttribute('style')).not.toBe(priorHandle);
  await expect.poll(async () => await snapshot() !== priorFrame).toBe(true);
  await touch('touchEnd', []);
  const edited = await saveRig();
  const editedX = page.getByRole('slider', { name: /^Posisi X/ });
  expect(Number(await editedX.inputValue())).toBeGreaterThan(110);
  await undo.click();
  await expect(editedX).toHaveValue('103');
  await redo.click();
  expect(Number(await editedX.inputValue())).toBeGreaterThan(110);

  await page.getByRole('button', { name: 'Pasang ulang lengan' }).click();
  await stage.scrollIntoViewIfNeeded();
  await expect(stage).toHaveAttribute('data-zoom', '100');
  const placementBox = await stage.locator('.motion-canvas-fit').boundingBox();
  if (!placementBox) throw Error('Area penempatan sendi tidak terlihat.');
  const projectedJoints = [];
  for (const [i, joint] of ['bahu', 'siku', 'pergelangan'].entries()) {
    await expect(page.getByRole('status')).toContainText('Ketuk ' + joint);
    const tap = {
      id: 5,
      x: Math.round(placementBox.x + placementBox.width * (0.55 + 0.12 * i)),
      y: Math.round(placementBox.y + placementBox.height * (0.61 + 0.02 * i)),
    };
    await touch('touchStart', [tap]);
    await touch('touchEnd', []);
    // The fixture is 160 × 180. Integer screen taps are projected onto that document.
    projectedJoints.push({
      x: (tap.x - placementBox.x) * 160 / placementBox.width,
      y: (tap.y - placementBox.y) * 180 / placementBox.height,
    });
  }
  await expect(page.getByRole('status')).toHaveCount(0);
  const configured = JSON.parse((await saveRig()).toString());
  const arm = configured.layers.find((item: { role: string }) => item.role === 'arm');
  expect(arm.chains[0]).toHaveLength(projectedJoints.length);
  for (const [index, joint] of projectedJoints.entries()) {
    expect(arm.chains[0][index].x).toBeCloseTo(joint.x, 2);
    expect(arm.chains[0][index].y).toBeCloseTo(joint.y, 2);
  }
  expect(arm.targets[0]).toBeNull();
  await undo.click();
  expect(JSON.parse((await saveRig()).toString())).toEqual(JSON.parse(edited.toString()));

  await loadRig(baseline);
  expect((await order()).indexOf('arm')).toBeGreaterThan((await order()).indexOf('face'));
  await loadRig(edited);
  expect((await order()).indexOf('arm')).toBeLessThan((await order()).indexOf('face'));
  const invalid = JSON.parse(edited.toString());
  invalid.bones[1].parent = 2;
  invalid.bones[2].parent = 1;
  await loadRig(Buffer.from(JSON.stringify(invalid)));
  await expect(page.getByRole('alert')).toContainText('Konfigurasi rig rusak');
  expect((await order()).indexOf('arm')).toBeLessThan((await order()).indexOf('face'));

  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await chooseLunarOption(page.getByRole('combobox', { name: 'Format' }), 'compatible');
  await chooseLunarOption(page.getByRole('combobox', { name: 'Durasi' }), '4');
  await page.getByRole('button', { name: 'Buat ekspor' }).click();
  const result = page.getByRole('button', { name: /Unduh motion-2d\.(?:webm|mp4)/ });
  await expect(result).toBeVisible({ timeout: 20000 });
  const [recording] = await Promise.all([page.waitForEvent('download'), result.click()]);
  const bytes = await readFile(await recording.path());
  expect(bytes.length).toBeGreaterThan(1024);
  expect(recording.suggestedFilename().endsWith('.mp4') ? bytes.toString('ascii', 4, 8) : bytes.readUInt32BE(0))
    .toEqual(recording.suggestedFilename().endsWith('.mp4') ? 'ftyp' : 0x1a45dfa3);
  await page.screenshot({ path: 'artifacts/local/motion-2d-editor-390.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'artifacts/local/motion-2d-editor-1440.png', fullPage: true });
});

test('Motion 2D measures actual preview frames and downloads the Asu benchmark', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { motionFixture } = await import('./motion-2d-fixture');
  await open(page, 'motion-2d');
  await page.locator('input[name=assets]').setInputFiles({
    name: 'character.zip', mimeType: 'application/zip', buffer: await motionFixture(),
  });
  await expect(page.getByText('160 × 180 px · 7 layer')).toBeVisible();
  await page.getByRole('button', { name: 'Video', exact: true }).click();
  await page.getByText('Kinerja pratinjau', { exact: true }).click();
  const start = page.getByRole('button', { name: 'Uji 10 detik' });
  await start.click();
  await expect(page.getByText('Mengukur pratinjau…')).toBeVisible();
  await page.getByRole('button', { name: 'Batalkan uji' }).click();
  await expect(page.getByText('Pengukuran dihentikan.')).toBeVisible();
  await start.click();
  const download = page.getByRole('button', { name: 'Unduh laporan pratinjau' });
  await expect(download).toBeEnabled({ timeout: 17_000 });
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(file.suggestedFilename()).toBe('motion-2d-benchmark.json');
  const { readFile } = await import('node:fs/promises');
  const result = JSON.parse(await readFile(await file.path(), 'utf8'));
  expect(result).toMatchObject({ source: [160, 180], viewport: [390, 844], layers: 7 });
  expect(result.elapsedMs).toBeGreaterThanOrEqual(10000);
  expect(result.fps).toBeGreaterThan(0);
  expect(result.interval.p95Ms).toBeGreaterThan(0);
  expect(result.estimatedTextureBytes).toBeGreaterThan(0);
  expect(result.sizes[0]).toMatchObject({ frame: 0, width: 160, height: 180 });
  await page.screenshot({ path: 'artifacts/local/motion-2d-benchmark-390.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'artifacts/local/motion-2d-benchmark-1440.png', fullPage: true });
});

test('Motion 2D searches imported layers by name and part and uses the selection in the saved rig', async ({ page }) => {
  const { motionFixture } = await import('./motion-2d-fixture');
  const { readFile } = await import('node:fs/promises');
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page,'motion-2d');
  await page.locator('input[name=assets]').setInputFiles({
    name:'character.zip', mimeType:'application/zip', buffer:await motionFixture(),
  });
  await expect(page.getByText('160 × 180 px · 7 layer')).toBeVisible();
  await page.getByRole('button', { name: 'Manual', exact: true }).click();
  const trigger=page.getByRole('button',{name:/^Layer aktif/});
  await trigger.focus();
  await page.keyboard.press('Enter');
  const search=page.getByRole('searchbox',{name:'Cari layer'});
  const list=page.getByRole('list',{name:'Hasil layer'});
  await expect(search).toBeFocused();
  await search.fill('tidak-ada');
  await expect(page.getByRole('region',{name:'Pilih layer'}).getByRole('status')).toContainText('Layer tidak ditemukan.');
  await search.fill(' LENGAN ');
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list.locator('canvas')).toBeVisible();
  await page.screenshot({path:'artifacts/local/motion-layer-picker-390.png',fullPage:true});
  await page.keyboard.press('Escape');
  await expect(search).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await search.fill('arm');
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await list.getByRole('button',{name:/^arm /}).click();
  await expect(trigger).toHaveText('Layer aktif · arm');
  await page.getByRole('button', { name: 'Layer', exact: true }).click();
  await page.getByRole('button', { name: 'Tampilkan layer arm', exact: true }).click();
  await page.getByRole('button', { name: 'Rig', exact: true }).click();
  await trigger.click();
  await expect(list.getByRole('button',{name:/^arm .*Tersembunyi/})).toHaveAttribute('aria-current','true');
  await page.setViewportSize({width:1440,height:900});
  await page.screenshot({path:'artifacts/local/motion-layer-picker-1440.png',fullPage:true});
  await page.getByRole('region',{name:'Pilih layer'}).getByRole('button',{name:'Tutup'}).click();
  await page.getByText('File rig',{exact:true}).click();
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Simpan rig'}).click()]);
  const output=JSON.parse(await readFile(await download.path(),'utf8'));
  expect(output.layers.find((layer:{role:string})=>layer.role==='arm')).toMatchObject({visible:false});
});

test('Crypto Market Scanner computes closed OHLCV and downloads the report locally', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:5173/');
  await page.getByPlaceholder('Cari tools').fill('Crypto Market Scanner');
  const card = page.getByRole('button', { name: /Crypto Market Scanner/ });
  const icon = card.locator('svg[data-tool-icon=crypto-market]');
  await expect(icon).toBeVisible();
  await expect(icon).toHaveClass(/\blucide-chart-candlestick\b/);
  await card.click();
  await expect(page).toHaveURL(/#\/tools\/crypto-market$/);
  const input = page.getByLabel('JSON OHLCV (m15, h1, d1)');
  await input.fill('{}');
  await page.getByRole('button', { name: 'Analisis candle' }).click();
  await expect(page.getByRole('alert')).toContainText('15 menit');
  const makeCandles = (interval: number) => {
    const start = Math.floor(Date.now() / interval) * interval - interval * 60;
    return Array.from({ length: 61 }, (_, index) => {
      const openTime = start + index * interval, close = 100 + index;
      return [openTime, close, close + 2, close - 2, close, 9, openTime + interval - 1];
    });
  };
  await page.getByLabel('File OHLCV').setInputFiles({
    name: 'candles.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ m15: makeCandles(900_000), h1: makeCandles(3_600_000), d1: makeCandles(86_400_000) })),
  });
  await expect(input).not.toHaveValue('');
  await page.getByRole('button', { name: 'Analisis candle' }).click();
  await expect(page.getByText('Konfluensi mikro')).toBeVisible();
  await expect(page.getByText('RSI overbought')).toBeVisible();
  const [file] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'Unduh hasil JSON' }).click(),
  ]);
  const { readFile } = await import('node:fs/promises');
  const result = JSON.parse(await readFile(await file.path(), 'utf8'));
  expect(result.reports).toHaveLength(3);
  expect(result.reports[0]).toMatchObject({
    candles: 60, close: 159, support: 110, resistance: 161, ema9: 155, ema21: 149, ema50: 134.5,
    rsi14: 100, atr: 4, volumeRatio: 1, macd: { line: 7, signal: 7, histogram: 0 },
  });
  await page.screenshot({ path: 'artifacts/local/crypto-market-result-390.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'artifacts/local/crypto-market-result-1440.png', fullPage: true });
});

test('Prompt Studio compiles native image and motion blueprints and downloads results', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await open(page, 'prompt-studio');
  await page.getByLabel('Subjek', { exact: true }).fill('Potret penjual bunga');
  await chooseLunarOption(page.getByLabel('Profil'), 'midjourney');
  await chooseLunarOption(page.getByLabel('Rasio aspek'), '4:5');
  await page.getByLabel('Teks persis').fill('PASAR  BUNGA');
  await page.getByRole('button', { name: 'Susun prompt' }).click();
  await expect(page.getByRole('textbox', { name: 'Prompt', exact: true })).toHaveValue(/the exact text "PASAR  BUNGA" verbatim/);
  await expect(page.getByText('--ar 4 5')).toBeVisible();

  await chooseLunarOption(page.getByLabel('Profil'), 'universal-video');
  await page.getByLabel('Gerak subjek').fill('arranges flowers');
  await page.getByLabel('Gerak kamera').fill('slow dolly in');
  await page.getByLabel('Timeline (maksimal empat baris)').fill('0–2s: Arrange flowers\n2–5s: Look up');
  await page.getByRole('button', { name: 'Susun prompt' }).click();
  await expect(page.getByRole('textbox', { name: 'Prompt', exact: true })).toHaveValue(/Camera motion: slow dolly in/);
  const [file] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'Unduh JSON' }).click(),
  ]);
  const { readFile } = await import('node:fs/promises');
  const result = JSON.parse(await readFile(await file.path(), 'utf8'));
  expect(result).toMatchObject({
    profile: 'universal-video', negativePrompt: '', parameters: { aspectRatio: '4:5', motionStrength: 45 },
    motionPlan: { subject: 'arranges flowers', camera: 'slow dolly in', timeline: ['0–2s: Arrange flowers', '2–5s: Look up'] },
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.screenshot({ path: 'artifacts/local/prompt-studio-result-360.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'artifacts/local/prompt-studio-result-1440.png', fullPage: true });
});

test('catalog filters survive opening a tool and controls stay usable on narrow screens', async ({ page }) => {
  await page.goto('http://127.0.0.1:5173/');
  const catalog = page.getByRole('list', { name: 'Grid tools' });
  const search = page.getByRole('searchbox', { name: 'Cari tools' });
  await expect(catalog.getByRole('button')).toHaveCount(11);
  await expect(catalog.getByRole('button',{name:/Semua Tools/})).toHaveCount(0);
  await expect(page.getByRole('navigation',{name:'Navigasi utama'})
    .getByRole('button',{name:'Tools',exact:true})).toHaveCount(1);

  for (const width of [360, 390, 412, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const controls = page.locator('.catalog-shell button, .catalog-search input');
    expect(await controls.evaluateAll((nodes) => nodes.every((node) => {
      const rect = node.getBoundingClientRect();
      return rect.width >= 44 && rect.height >= 44;
    }))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(catalog.locator('svg[data-tool-icon][aria-hidden=true][stroke-width="2"]')).toHaveCount(11);
    await page.screenshot({ path: 'artifacts/local/catalog-refinement-' + width + '.png', fullPage: true });
  }

  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole('button', { name: 'Tools', exact:true }).click();
  const category = page.getByRole('group', { name: 'Kategori' }).getByRole('button', { name: 'Tools', exact: true });
  await category.click();
  await search.fill('Motion 2D');
  const tool = page.getByRole('list', { name: 'Kategori Tools' }).getByRole('button', { name: 'Motion 2D', exact: true });
  await expect(tool).toBeVisible();
  await tool.press('Enter');
  await expect(page.getByRole('heading', { name: 'Motion 2D', level: 1 })).toBeFocused();
  await expect(page.getByRole('region', { name: 'Motion 2D', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Kembali ke dashboard' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(category).toHaveAttribute('aria-pressed', 'true');
  await expect(search).toHaveValue('Motion 2D');

  await search.fill('tidak ditemukan xqz');
  await expect(page.getByText('Tool tidak ditemukan.')).toBeVisible();
  const clear = page.getByRole('button', { name: 'Bersihkan pencarian' });
  const bounds = await clear.boundingBox();
  expect(bounds?.width).toBe(44);
  expect(bounds?.height).toBe(44);
  await clear.press('Enter');
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
});

test('public menu and account form keep the login flow on a mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let signedIn = false;
  const session = { email: 'fixture@example.invalid', password: 'fixture-password-2026' };
  await page.route('**/api/catalog', (route) => route.fulfill({ json: catalog(signedIn ? 'member' : 'guest') }));
  await page.route('**/api/auth/login', (route) => {
    expect(route.request().postDataJSON()).toEqual(session);
    signedIn = true;
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('http://127.0.0.1:5173/');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('navigation', { name: 'Menu utama' }).getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Email').fill(session.email);
  await page.getByLabel('Password').fill(session.password);
  await expect(page.locator('form').getByRole('button', { name: 'Masuk' })).toBeEnabled();
  await page.screenshot({ path: 'artifacts/local/account-login-390.png', fullPage: true });
  await page.locator('form').getByRole('button', { name: 'Masuk' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Grid tools' })).toBeVisible();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Profil', exact: true })).toBeVisible();
});

test('the configured catalog banner stays 16:9 on mobile and desktop', async ({ page }) => {
  const banner = 'https://example.invalid/catalog-banner.png';
  const source = await sharp({ create: { width: 160, height: 90, channels: 3, background: '#463357' } }).png().toBuffer();
  await page.route('**/api/website', (route) => route.fulfill({ json: { settings: { banner }, announcements: [] } }));
  await page.route(banner, (route) => route.fulfill({ contentType: 'image/png', body: source }));
  await page.goto('http://127.0.0.1:5173/');
  const region = page.getByRole('region', { name: 'Banner website' });
  await expect(region.locator('img')).toHaveJSProperty('naturalWidth', 160);
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const box = await region.boundingBox();
    if (!box) throw new Error('Catalog banner is missing');
    expect(box.width / box.height).toBeCloseTo(16 / 9, 2);
    expect(box.width).toBeLessThanOrEqual(width);
    const actions=await page.locator('.launcher-shortcuts').boundingBox();
    expect(actions?.y).toBeGreaterThan(box.y+box.height-1);
  }
});

test('launcher opens grouped tools, respects recent activity, and keeps profile navigation accessible', async ({page})=>{
  await page.route('**/api/session',route=>route.fulfill({json:{role:'member',user:{email:'member@example.invalid'},profile:{suspended:false,vvip_until:null}}}));
  await page.setViewportSize({width:390,height:844});
  await page.goto('http://127.0.0.1:5173/');
  const nav=page.getByRole('navigation',{name:'Navigasi utama'});
  await expect(nav.getByRole('button',{name:'Home'})).toHaveAttribute('aria-current','page');
  await expect(page.locator('.launcher-grid-three')).toHaveCSS('grid-template-columns',/^[0-9.]+px [0-9.]+px [0-9.]+px$/);
  await page.getByRole('button',{name:'Tools',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Semua Tools',exact:true})).toBeFocused();
  await expect(page.locator('.launcher-grid-four').first()).toHaveCSS('grid-template-columns',/^[0-9.]+px [0-9.]+px$/);
  await expect(nav).toHaveCount(0);
  await page.screenshot({path:'artifacts/local/launcher-all-390.png',fullPage:true});
  await page.getByRole('button',{name:'QR Generator',exact:true}).click();
  await expect(page.getByRole('button',{name:'Buat QR'})).toBeVisible();
  await page.getByRole('button',{name:'Kembali ke dashboard'}).click();
  await expect(page.getByRole('list',{name:'Terakhir digunakan'}).getByRole('button',{name:'QR Generator'})).toBeVisible();
  await expect(page.getByRole('button',{name:'QR Generator',exact:true})).toHaveCount(1);
  await expect(page.getByRole('button',{name:'Tutup semua tools'})).toBeVisible();
  await page.getByRole('button',{name:'Tutup semua tools'}).click();
  await expect(nav.getByRole('button',{name:'Home'})).toHaveAttribute('aria-current','page');
  await nav.getByRole('button',{name:'Menu'}).click();
  await expect(page.getByRole('heading',{name:'Saya'})).toBeVisible();
  await expect(nav.getByRole('button',{name:'Menu'})).toHaveAttribute('aria-current','page');
  await expect(page.getByRole('navigation',{name:'Menu utama'}).getByRole('button',{name:'Profil'})).toBeVisible();
  await expect(page.getByText('member@example.invalid',{exact:true})).toBeVisible();
  await page.screenshot({path:'artifacts/local/launcher-me-390.png'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('launcher interaction feedback responds to click, typing and reduced motion',async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.setViewportSize({width:390,height:844});
  await page.goto('http://127.0.0.1:5173/');
  const home=page.getByRole('navigation',{name:'Navigasi utama'}).getByRole('button',{name:'Home'});
  await expect(home).toBeVisible();
  const bounds=await home.boundingBox();
  if(!bounds)throw Error('Missing home control');
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
  await page.mouse.down();
  await expect(home).toHaveAttribute('data-lunar-pressed','');
  await page.mouse.up();
  await expect(home).not.toHaveAttribute('data-lunar-pressed','');
  await expect(home).toHaveAttribute('data-lunar-clicked','');
  const search=page.getByRole('searchbox',{name:'Cari tools'});
  await search.fill('Motion');
  await expect(search).toHaveAttribute('data-lunar-editing','');
  await expect(search).toHaveValue('Motion');
  await expect(search).not.toHaveAttribute('data-lunar-editing','',{timeout:1500});
  await page.emulateMedia({reducedMotion:'reduce'});
  await search.fill('QR');
  await expect(search).not.toHaveAttribute('data-lunar-editing','');
  await expect(search).toHaveValue('QR');
  await expect(page.locator('.launcher-shell')).toHaveCSS('animation-name','none');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('http://127.0.0.1:5173/login');
  const email=page.getByLabel('Email');
  await email.fill('motion@example.invalid');
  await expect(email).toHaveAttribute('data-lunar-editing','');
  await expect(email).toHaveValue('motion@example.invalid');
});

test('touch swipe follows the launcher without opening tiles or hijacking vertical gestures',async({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'no-preference',recordVideo:{dir:'artifacts/motion',size:{width:390,height:844}}});
  const page=await context.newPage();
  try{
    await page.addInitScript(()=>{
      const trace:unknown[]=[];
      Object.assign(window,{__lunarTouchTrace:trace});
      for(const type of ['touchstart','touchmove','touchend','touchcancel','pointerdown','pointermove','pointerup','pointercancel','gotpointercapture','lostpointercapture','mousedown','mouseup','click','hashchange']){
        document.addEventListener(type,event=>{
          const node=event.target instanceof Element?event.target:null;
          const button=node?.closest('button');
          const pointer=event instanceof MouseEvent?event:null;
          const touch=event instanceof TouchEvent?event.changedTouches[0]:null;
          const entry={type,t:Math.round(performance.now()),target:node?.tagName,button:button?.getAttribute('aria-label')??button?.textContent?.trim().slice(0,50),className:node?.getAttribute('class')?.slice(0,100),x:pointer?.clientX??touch?.clientX,y:pointer?.clientY??touch?.clientY,hash:location.hash,scrollY,pointerType:event instanceof PointerEvent?event.pointerType:undefined,defaultPrevented:event.defaultPrevented};
          queueMicrotask(()=>{entry.defaultPrevented=event.defaultPrevented;trace.push(entry);if(trace.length>150)trace.shift()});
        },{capture:true,passive:true});
      }
    });
    await page.route('**/api/**',route=>route.fulfill({json:route.request().url().endsWith('/catalog')?catalog('member'):{allowed:true}}));
    await page.goto('http://127.0.0.1:5173/');
    await expect(page.locator('.launcher-home')).toBeVisible();
    const cdp=await context.newCDPSession(page);
    const touch=async(type:'touchStart'|'touchMove'|'touchEnd',x:number,y:number)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1}]});
    // Cross the launcher horizontally, starting over a tool tile.
    await touch('touchStart',321,350);
    await touch('touchMove',294,350);
    await touch('touchMove',224,350);
    await expect(page.locator('.launcher-home')).toHaveAttribute('data-lunar-dragging','');
    await touch('touchMove',116,350);
    await touch('touchEnd',116,350);
    await expect(page).toHaveURL(/#\/all-tools$/);
    await expect(page.getByRole('heading',{name:'Semua Tools',exact:true})).toBeVisible();
    // A vertical drag in the grouped catalog must remain ordinary scrolling.
    await touch('touchStart',192,650);
    await touch('touchMove',194,570);
    await touch('touchMove',195,420);
    await touch('touchEnd',195,420);
    await expect(page).toHaveURL(/#\/all-tools$/);
    await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(0);
    // Real touchscreen scrolling can continue under momentum after touchEnd.
    // Wait for a stable scroll position before starting the next distinct gesture.
    await expect.poll(()=>page.evaluate(async()=>{
      const before=scrollY;
      await new Promise<void>(resolve=>setTimeout(resolve,100));
      return Math.abs(scrollY-before)<1;
    })).toBe(true);
    // Swipe right to Home, then use explicit navigation to the profile.
    await touch('touchStart',65,380);
    await touch('touchMove',100,380);
    await touch('touchMove',190,380);
    await touch('touchMove',290,380);
    await touch('touchEnd',290,380);
    await expect(page.locator('.launcher-home')).toBeVisible();
    await expect(page.locator('.local-tool')).toHaveCount(0);
    await page.locator('.launcher-home').evaluate(async node=>{await Promise.all(node.getAnimations().map(animation=>animation.finished.catch(()=>undefined)));});
    const menu=page.getByRole('button',{name:'Menu',exact:true});
    await expect(menu).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(0);
    // Use the same CDP touchscreen source for this separate tap; no mouse fallback.
    const box=await menu.boundingBox();
    if(!box)throw new Error('Missing mobile bottom navigation bounds');
    const x=box.x+box.width/2,y=box.y+box.height/2;
    await expect.poll(()=>page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('button')?.getAttribute('aria-label'),{x,y})).toBe('Menu');
    // A deliberate lateral drag across the nav must not activate it.
    await touch('touchStart',x,y);
    await touch('touchMove',x-45,y);
    await touch('touchEnd',x-45,y);
    await expect(page.locator('.launcher-home')).toBeVisible();
    await expect(page).toHaveURL(/#\/$/);
    // A separate single touch now activates the nav even if Chromium suppresses click.
    await touch('touchStart',x,y);
    await touch('touchEnd',x,y);
    await expect(page.getByRole('heading',{name:'Saya'})).toBeVisible();
    await page.getByRole('navigation',{name:'Navigasi utama'}).getByRole('button',{name:'Home'}).tap();
    const search=page.getByRole('searchbox',{name:'Cari tools'});
    await search.pressSequentially('Motion',{delay:80});
    await expect(search).toHaveValue('Motion');
    await expect(search).toHaveAttribute('data-lunar-editing','');
    await expect(search).not.toHaveAttribute('data-lunar-editing','',{timeout:1500});
  }catch(error){
    console.log('TOUCH TRACE',JSON.stringify(await page.evaluate(()=>({events:(window as unknown as {__lunarTouchTrace:unknown[]}).__lunarTouchTrace,viewport:{width:visualViewport?.width,height:visualViewport?.height,scale:visualViewport?.scale,offsetTop:visualViewport?.offsetTop},hash:location.hash,scrollY})),null,2));
    throw error;
  }finally{await context.close();}
});

test('banner plays a short video above the shortcuts and falls back after media failure', async ({page})=>{
  const url='https://example.invalid/lunar-banner.webm';
  const fixture=Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAICEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEjTbuMU6uEHFO7a1OsggHs7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjEuNy4xMDNXQYxMYXZmNjEuNy4xMDNEiYhAf0AAAAAAABZUrmvIrgEAAAAAAAA/14EBc8WIQm5Pj5j5uKKcgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPjg4QO5rKA4JCwgRC6gRCagQJVsIRVuYEBElTDZ/tzc59jwIBnyJlFo4dFTkNPREVSRIeMTGF2ZjYxLjcuMTAzc3PWY8CLY8WIQm5Pj5j5uKJnyKFFo4dFTkNPREVSRIeUTGF2YzYxLjE5LjEwMSBsaWJ2cHhnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAwLjUwMDAwMDAwMAAfQ7Z1xOeBAKOogQAAgBACAJ0BKhAAEAAARwiFhYiFhIgCAgAMDiEA/v78OB+rSaRIAKOVgQD6ALEBAAEQEAAYABhYL/QACAAAHFO7a5G7j7OBALeK94EB8YIBo/CBAw==','base64');
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'no-preference'});
  let unavailable=false;
  await page.route('**/api/website',route=>route.fulfill({json:{settings:{video:url},announcements:[]}}));
  await page.route(url,route=>unavailable?route.fulfill({status:404}):route.fulfill({contentType:'video/webm',body:fixture}));
  await page.goto('http://127.0.0.1:5173/');
  const hero=page.getByRole('region',{name:'Banner website'});
  const video=hero.locator('video');
  await expect(video).toHaveJSProperty('playsInline',true);
  await expect(video).toHaveJSProperty('loop',true);
  await expect(video).toHaveJSProperty('controls',false);
  await expect(video).toHaveAttribute('controlsList',/nodownload/);
  await expect(video).toHaveJSProperty('disablePictureInPicture',true);
  await expect(video).toHaveJSProperty('disableRemotePlayback',true);
  await expect(video).toHaveCSS('pointer-events','none');
  await expect.poll(()=>video.evaluate(el=>(el as HTMLVideoElement).videoWidth)).toBe(16);
  await expect.poll(()=>video.evaluate(el=>(el as HTMLVideoElement).currentTime)).toBeGreaterThan(0);
  const frame=await hero.boundingBox(), shortcuts=await page.locator('.launcher-shortcuts').boundingBox();
  expect(frame?.width).toBeGreaterThan(0);
  if(!frame||!shortcuts)throw new Error('Banner or shortcuts missing');
  expect(frame.width/frame.height).toBeCloseTo(16/9,2);
  expect(shortcuts.y).toBeGreaterThan(frame.y+frame.height-1);
  await page.screenshot({path:'artifacts/local/banner-video-390.png'});
  await page.setViewportSize({width:1440,height:900});
  await hero.evaluate(element=>{
    document.addEventListener('contextmenu',event=>{
      element.setAttribute('data-context-menu-cancelled',String(event.defaultPrevented));
    },{once:true});
  });
  await hero.click({button:'right'});
  await expect(hero).toHaveAttribute('data-context-menu-cancelled','true');
  await expect(video).toHaveJSProperty('paused',false);
  await page.screenshot({path:'artifacts/local/banner-video-1440.png'});
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(video).toHaveJSProperty('paused',true);
  await page.reload();
  await expect(video).toHaveJSProperty('paused',true);
  unavailable=true;
  await page.reload();
  await expect(hero.locator('img')).toHaveAttribute('src','/lunar-banner.svg');
  await expect(hero.locator('img')).toHaveJSProperty('naturalWidth',1280);
});

test('banner keeps blocked audio muted through search, scroll and tab restore', async () => {
  const browser=await chromium.launch({args:['--autoplay-policy=user-gesture-required']});
  try {
    const page=await browser.newPage({isMobile:true,hasTouch:true});
    await page.route('**/api/catalog', route => route.fulfill({json:catalog('member')}));
    await page.addInitScript(() => {
      const play=HTMLMediaElement.prototype.play;
      let blocked=false;
      HTMLMediaElement.prototype.play=function() {
        if (!this.muted && !blocked) {
          blocked=true;
          return Promise.reject(new DOMException('Audio requires user activation','NotAllowedError'));
        }
        if ('measureResume' in this.dataset) {
          this.dataset.resumeTime=String(this.currentTime);
          delete this.dataset.measureResume;
        }
        return play.call(this);
      };
    });
    await page.setViewportSize({ width:390, height:520 });
    await page.emulateMedia({ reducedMotion:'no-preference' });
    const errors:string[]=[];
    page.on('pageerror', error => errors.push(error.message));
    const url='https://example.invalid/banner-tone.mp4';
    await page.route('**/api/website', route => route.fulfill({json:{settings:{video:url},announcements:[]}}));
    await page.route(url, route => route.fulfill({path:'tests/fixtures/banner-tone.mp4',contentType:'video/mp4'}));
    await page.goto('http://127.0.0.1:5173/');
    const media=page.locator('.launcher-banner video');
    await expect(media).toHaveJSProperty('muted',true);
    await expect.poll(()=>media.evaluate((video:HTMLVideoElement)=>video.currentTime)).toBeGreaterThan(0.1);
    const hero=page.getByRole('region',{name:'Banner website'});
    await hero.tap();
    await expect(media).toHaveJSProperty('muted',true);
    await expect(media).toHaveJSProperty('paused',false);
    const frame=await hero.boundingBox();
    if(!frame)throw Error('Banner tidak tampil.');
    const cdp=await page.context().newCDPSession(page);
    const point={x:Math.round(frame.x+frame.width/2),y:Math.round(frame.y+frame.height/2)};
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
    await page.waitForTimeout(650);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await expect(media).toHaveJSProperty('muted',true);
    await expect(media).toHaveJSProperty('paused',false);
    const original=await media.elementHandle();
    const search=page.getByRole('searchbox',{name:'Cari tools'});
    await search.tap();
    await expect(media).toHaveJSProperty('muted',true);
    await search.press('Enter');
    await expect(media).toHaveJSProperty('muted',true);

    await media.evaluate((video:HTMLVideoElement)=>{
      video.addEventListener('pause',()=>{video.dataset.pausedDuringScroll='true';},{once:true});
    });
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:195,y:425}]});
    for(const y of [385,320,245,170,90,30]) {
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:195,y}]});
    }
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await expect.poll(()=>media.evaluate(video=>video.getBoundingClientRect().bottom)).toBeLessThanOrEqual(0);
    await expect(media).toHaveJSProperty('paused',false);
    const scrolledTime=await media.evaluate((video:HTMLVideoElement)=>video.currentTime);
    await expect.poll(()=>media.evaluate((video:HTMLVideoElement)=>video.currentTime)).not.toBe(scrolledTime);
    await page.evaluate(()=>window.scrollTo(0,0));
    await expect(media).toBeInViewport({ratio:.5});
    await expect(media).not.toHaveAttribute('data-paused-during-scroll');
    await expect(media).toHaveJSProperty('muted',true);

    const waitForPlaybackPosition = () => expect.poll(()=>media.evaluate((video:HTMLVideoElement)=>
      video.currentTime>0.25 && video.currentTime<video.duration-0.35),{intervals:[50,75,100]}).toBe(true);
    const measureResume = () => media.evaluate((video:HTMLVideoElement)=>{
      delete video.dataset.resumeTime;
      video.dataset.measureResume='true';
      return video.currentTime;
    });
    const expectResume = async (pausedTime:number) => {
      expect(pausedTime).toBeGreaterThan(0.2);
      await expect(media).toHaveJSProperty('paused',false);
      await expect(media).toHaveJSProperty('muted',true);
      await expect.poll(()=>media.evaluate(video=>Number(video.dataset.resumeTime))).toBeCloseTo(pausedTime,1);
    };
    await waitForPlaybackPosition();
    await search.pressSequentially('QR');
    await expect(media).toHaveJSProperty('paused',true);
    const beforeSearchClear=await measureResume();
    await page.getByRole('button',{name:'Bersihkan pencarian'}).click();
    await expectResume(beforeSearchClear);

    const changeTabVisibility = (hidden:boolean) => page.evaluate(value=>{
      Object.defineProperty(document,'hidden',{configurable:true,value});
      document.dispatchEvent(new Event('visibilitychange'));
    },hidden);
    await waitForPlaybackPosition();
    await changeTabVisibility(true);
    await expect(media).toHaveJSProperty('paused',true);
    const beforeTabRestore=await measureResume();
    await changeTabVisibility(false);
    await expectResume(beforeTabRestore);

    await media.evaluate((video:HTMLVideoElement)=>video.pause());
    await search.fill('QR');
    await page.getByRole('button',{name:'Bersihkan pencarian'}).click();
    await expect(media).toHaveJSProperty('paused',true);
    await page.getByRole('button',{name:'Menu',exact:true}).click();
    await expect(media).toHaveCount(0);
    expect(await original?.evaluate((video:HTMLVideoElement)=>video.paused)).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test('banner keeps permitted autoplay audio but does not borrow a search gesture', async ()=>{
  const browser=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});
  try {
    const page=await browser.newPage({reducedMotion:'no-preference'});
    const url='https://example.invalid/banner-tone.mp4';
    let ready=Promise.resolve();
    await page.route('**/api/website',async route=>{
      await ready;
      await route.fulfill({json:{settings:{video:url},announcements:[]}});
    });
    await page.route(url,route=>route.fulfill({path:'tests/fixtures/banner-tone.mp4',contentType:'video/mp4'}));
    const cdp=await page.context().newCDPSession(page);
    await page.goto('http://127.0.0.1:5173/');
    // Observe autoplay without issuing a synthetic user gesture from the test.
    await expect.poll(async()=>{
      const {result}=await cdp.send('Runtime.evaluate',{
        expression:'(() => { const video = document.querySelector(".launcher-banner video"); return !!video && !video.muted && video.currentTime > 0; })()',
        returnByValue:true,
      });
      return result.value === true;
    }).toBe(true);

    let release = () => {};
    ready=new Promise<void>(resolve=>{release=resolve;});
    await page.reload();
    const search=page.getByRole('searchbox',{name:'Cari tools'});
    await search.click();
    await search.pressSequentially('QR');
    release();
    const video=page.locator('.launcher-banner video');
    await expect(video).toHaveCount(1);
    await expect(video).toHaveJSProperty('paused',true);
    await page.getByRole('button',{name:'Bersihkan pencarian'}).click();
    await expect(video).toHaveJSProperty('paused',false);
    await expect(video).toHaveJSProperty('muted',true);
  } finally {
    await browser.close();
  }
});

test('access check exposes reduced motion, retry, and explicit denial', async ({ page }) => {
  let passes = false;
  let denied = false;
  let release = () => {};
  const barrier = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/tools/qr-generator', async route => {
    await barrier;
    return route.fulfill(passes && !denied ? {json:{allowed:true}}
      : {status:denied ? 403 : 503,json:{error:denied ? 'TOOL_ACCESS_DENIED' : 'UPSTREAM_UNAVAILABLE'}});
  });
  await page.goto('http://127.0.0.1:5173/#/tools/qr-generator');
  await expect(page.getByRole('status')).toHaveText('Memeriksa akses…');
  expect(await page.locator('.access-orbit').evaluate(el=>getComputedStyle(el,'::before').animationName)).toBe('none');
  await expect(page.getByRole('button',{name:'Buat QR'})).toHaveCount(0);
  release();
  await expect(page.getByRole('alert')).toHaveText('Tidak dapat memeriksa akses.');
  passes = true;
  await page.getByRole('button',{name:'Coba lagi'}).click();
  await expect(page.getByRole('button',{name:'Buat QR'})).toBeVisible();
  denied = true;
  await page.reload();
  await expect(page.getByText('Akses tidak diizinkan untuk akun ini.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Buat QR'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Coba lagi'})).toHaveCount(0);
});


for (const width of [360, 390, 412, 1440]) {
  test('Placeholder Prompt generates and downloads through catalog at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    if (width === 390) await page.clock.install();
    await page.route('**/api/tools/placeholder-studio', route =>
      route.fulfill({ json: { allowed: true, promptAvailable: true } }));
    const body = await sharp({ create: { width: 256, height: 128, channels: 3, background: '#507b64' } })
      .png().toBuffer();
    const requests: URL[] = [];
    await page.route('https://placeholdr.dev/**', async route => {
      requests.push(new URL(route.request().url()));
      expect(await route.request().headerValue('referer')).toBe('http://127.0.0.1:5173/');
      const headers = { 'access-control-allow-origin': '*' };
      if (width === 390 && requests.length === 1) {
        await route.fulfill({
          status: 202,
          contentType: 'image/svg+xml',
          body: '<svg><text>Generating…</text></svg>',
          headers: { ...headers, 'retry-after': '6', 'access-control-expose-headers': 'Retry-After' },
        });
        return;
      }
      await route.fulfill({ contentType: 'image/png', body, headers });
    });

    await page.goto('http://127.0.0.1:5173/');
    await page.getByRole('searchbox', { name: 'Cari tools' }).fill('Placeholder Studio');
    await page.getByRole('button', { name: 'Placeholder Studio', exact: true }).click();
    await expect(page).toHaveURL(/#\/tools\/placeholder-studio$/);
    const studio = page.locator('.local-tool');
    await studio.getByRole('textbox', { name: 'Teks', exact: true }).fill('Classic tetap lokal');
    await studio.getByRole('button', { name: 'Prompt AI', exact: true }).click();
    const prompt = studio.getByRole('textbox', { name: 'Prompt', exact: true });
    if (width === 360) {
      await prompt.fill('a' + '🌳'.repeat(120));
      await expect(prompt).toHaveAttribute('aria-invalid', 'true');
      await expect(studio.getByRole('button', { name: 'Buat gambar AI' })).toBeDisabled();
      await expect(studio.getByText('121 / 120 karakter')).toBeVisible();
    }
    await expect(studio.getByText(/Jangan masukkan data pribadi atau rahasia/)).toBeVisible();
    await prompt.fill('Hutan pinus / kabut');
    await studio.getByLabel('Lebar (px)').fill('256');
    await studio.getByLabel('Tinggi (px)').fill('128');
    await chooseLunarOption(studio.getByLabel('Gaya'), 'anime');
    await chooseLunarOption(studio.getByRole('combobox', { name: /^Seed/ }), '3');
    expect(requests).toHaveLength(0);

    await studio.getByRole('button', { name: 'Buat gambar AI' }).click();
    if (width === 390) {
      await expect(studio.getByRole('status')).toHaveText('Placeholdr sedang memproses gambar…');
      await expect(studio.getByRole('button', { name: 'Unduh hasil AI' })).toHaveCount(0);
      expect(requests).toHaveLength(1);
      await page.clock.fastForward(6500);
    }
    const preview = studio.getByRole('img', { name: 'Pratinjau placeholder AI' });
    await expect(preview).toHaveJSProperty('naturalWidth', 256);
    await expect(preview).toHaveJSProperty('naturalHeight', 128);
    expect(requests).toHaveLength(width === 390 ? 2 : 1);
    expect(requests.every(url => url.href === requests[0].href)).toBe(true);
    expect(decodeURIComponent(requests[0].pathname)).toBe('/256x128/hutan pinus / kabut');
    expect(requests[0].searchParams.get('style')).toBe('anime');
    expect(requests[0].searchParams.get('seed')).toBe('3');

    const [file] = await Promise.all([
      page.waitForEvent('download'),
      studio.getByRole('button', { name: 'Unduh hasil AI' }).click(),
    ]);
    expect(await file.failure()).toBeNull();
    expect(file.suggestedFilename()).toBe('placeholder-ai-256x128.png');
    const downloaded = await file.path();
    expect(downloaded).not.toBeNull();
    const raster = await sharp(downloaded ?? '').metadata();
    expect([raster.format, raster.width, raster.height]).toEqual(['png', 256, 128]);

    await studio.getByText('Bagikan hasil', { exact: true }).click();
    await expect(studio.getByRole('link', { name: 'Buka sumber' })).toHaveAttribute('href', requests[0].href);
    await expectToolSurface(page.locator('.route-workspace'), 'Placeholder Prompt ' + width);
    expect(await studio.evaluate(element => element.scrollWidth <= element.clientWidth + 1 &&
      document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: 'artifacts/local/placeholder-ai-' + width + '.png', fullPage: true });
    await studio.getByRole('button', { name: 'Classic' }).click();
    await expect(studio.getByRole('textbox', { name: 'Teks', exact: true })).toHaveValue('Classic tetap lokal');
    expect(requests).toHaveLength(width === 390 ? 2 : 1);
  });
}

test('Placeholder Prompt cancels pending polling and rechecks access before each submission', async ({ page }) => {
  await page.clock.install();
  let authorised = true;
  let requests = 0;
  await page.route('**/api/tools/placeholder-studio', route => authorised
    ? route.fulfill({ json: { allowed: true, promptAvailable: true } })
    : route.fulfill({ status: 403, json: { error: 'TOOL_ACCESS_DENIED' } }));
  await page.route('https://placeholdr.dev/**', route => {
    requests += 1;
    return route.fulfill({
      status: 202,
      contentType: 'image/svg+xml',
      headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Retry-After', 'retry-after': '5' },
      body: '<svg><text>Generating…</text></svg>',
    });
  });
  const studio = await open(page, 'placeholder-studio');
  await studio.getByRole('button', { name: 'Prompt AI' }).click();
  await studio.getByRole('textbox', { name: 'Prompt', exact: true }).fill('Bambu');
  const generate = studio.getByRole('button', { name: 'Buat gambar AI' });
  await generate.click();
  await expect(studio.getByRole('status')).toHaveText('Placeholdr sedang memproses gambar…');
  await studio.getByRole('button', { name: 'Batalkan' }).click();
  await expect(studio.getByText(/Penantian dihentikan/)).toBeVisible();
  await expect(generate).toBeDisabled();
  await page.clock.fastForward(5500);
  await expect(generate).toBeEnabled();
  await expect(page.waitForRequest('https://placeholdr.dev/**', { timeout: 950 })).rejects.toThrow();
  expect(requests).toBe(1);

  authorised = false;
  await generate.click();
  await expect(studio.getByRole('alert')).toContainText('Akses Prompt AI tidak tersedia.');
  await expect(studio.getByRole('button', { name: 'Unduh hasil AI' })).toHaveCount(0);
  expect(requests).toBe(1);
});

test('Placeholder Classic remains available when the Prompt provider is disabled', async ({ page }) => {
  await page.route('**/api/tools/placeholder-studio', route =>
    route.fulfill({ json: { allowed: true, promptAvailable: false } }));
  const studio = await open(page, 'placeholder-studio');
  await studio.getByRole('button', { name: 'Prompt AI' }).click();
  await expect(studio.getByRole('status')).toHaveText('Prompt AI dinonaktifkan untuk situs ini.');
  await expect(studio.getByRole('button', { name: 'Buat gambar AI' })).toBeDisabled();
  await studio.getByRole('button', { name: 'Classic' }).click();
  await expect(studio.getByRole('button', { name: 'Unduh PNG' })).toBeEnabled();
});


test('Placeholder respects provider cooldowns without automatic retry, including across mode changes', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-31T12:00:00Z') });
  await page.route('**/api/tools/placeholder-studio', route =>
    route.fulfill({ json: { allowed: true, promptAvailable: true } }));
  let requests = 0;
  await page.route('https://placeholdr.dev/**', route => {
    requests += 1;
    return route.fulfill({
      status: requests === 1 ? 503 : 429,
      contentType: 'image/svg+xml',
      headers: {
        'access-control-allow-origin': '*',
        'access-control-expose-headers': 'Retry-After, X-Placeholder-Limit',
        'retry-after': '12',
        ...(requests === 1 ? {} : { 'x-placeholder-limit': 'day' }),
      },
      body: '<svg><text>Unavailable</text></svg>',
    });
  });

  const studio = await open(page, 'placeholder-studio');
  const generate = studio.getByRole('button', { name: 'Buat gambar AI' });
  await studio.getByRole('button', { name: 'Prompt AI' }).click();
  await studio.getByRole('textbox', { name: 'Prompt', exact: true }).fill('Lingkaran kertas biru');
  await generate.click();
  await expect(studio.getByRole('alert')).toHaveText('Placeholdr sedang tidak tersedia.');
  await expect(generate).toBeDisabled();

  await studio.getByRole('button', { name: 'Classic', exact: true }).click();
  await studio.getByRole('button', { name: 'Prompt AI' }).click();
  await expect(generate).toBeDisabled();
  await page.clock.fastForward(13_000);
  await expect(generate).toBeEnabled();
  expect(requests).toBe(1);

  await generate.click();
  await expect(studio.getByRole('alert')).toHaveText('Kuota harian Placeholdr tercapai.');
  await page.clock.fastForward(13_000);
  await expect(generate).toBeDisabled();
  expect(requests).toBe(2);
});

test.describe('Anime layer source recovery on touch devices', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('exports full and trimmed layers after the picked file is removed and selection is restored', async ({ page }) => {
    const fs = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { unzip } = await import('../src/tools/motion-2d/core');
    const temp = await fs.mkdtemp(join(tmpdir(), 'lunar-psd-source-'));
    try {
      const path = join(temp, 'android-document-provider.psd');
      await fs.writeFile(path, psdFixture(undefined, 22));
      await page.goto('http://127.0.0.1:5173/');
      await page.getByRole('searchbox', { name: 'Cari tools' }).fill('Anime Layer Splitter');
      await page.getByRole('button', { name: 'Anime Layer Splitter', exact: true }).tap();
      await page.locator('input[type=file]').setInputFiles(path);
      await expect(page.getByRole('button', { name: 'Ekspor layer' })).toBeEnabled();
      await expect(page.getByText('22 / 22 layer')).toBeVisible();
      await fs.unlink(path);

      const composite = page.getByRole('img', { name: 'Komposit layer PSD' });
      const alpha = () => composite.evaluate((canvas: HTMLCanvasElement) =>
        canvas.getContext('2d')?.getImageData(1, 0, 1, 1).data[3]);
      await expect.poll(alpha).toBe(128);
      const visibility = page.getByRole('button', { name: /^Visibilitas layer 1 / });
      await visibility.tap();
      await expect.poll(alpha).toBe(0);
      await expect(page.getByText('22 / 22 layer')).toBeVisible();
      await visibility.tap();
      await expect.poll(alpha).toBe(128);
      await page.getByRole('button', { name: 'Perbesar zoom' }).tap();
      await expect(page.getByLabel('Tingkat zoom')).toHaveText('125%');
      const stage = composite.locator('..');
      await stage.scrollIntoViewIfNeeded();
      const bounds = await stage.boundingBox();
      if (!bounds) throw new Error('Kanvas PSD tidak tampil.');
      const cdp = await page.context().newCDPSession(page);
      const x = Math.round(bounds.x + bounds.width / 2);
      const y = Math.round(bounds.y + bounds.height / 2);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 30, y: y + 20 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(composite).toHaveCSS('transform', 'matrix(1.25, 0, 0, 1.25, 30, 20)');
      await page.getByRole('button', { name: 'Sesuaikan canvas' }).tap();
      await expect(page.getByLabel('Tingkat zoom')).toHaveText('100%');

      for (const [mode, exportMode, pngWidth] of [['1', 'original-canvas', 32], ['0', 'trimmed', 2]] as const) {
        await page.getByRole('button', { name: 'Hapus pilihan' }).tap();
        await expect(page.getByRole('link', { name: 'Unduh ZIP' })).toHaveCount(0);
        await expect(page.getByText('0 / 22 layer')).toBeVisible();
        await expect.poll(alpha).toBe(128);
        const restore = page.getByRole('button', { name: 'Pilih semua layer (22)', exact: true });
        await expect(restore).toHaveCount(1);
        await restore.tap();
        await expect(page.getByText('22 / 22 layer')).toBeVisible();
        await chooseLunarOption(page.getByLabel('Ukuran PNG'), mode);
        await page.getByRole('button', { name: 'Ekspor layer' }).tap();
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('link', { name: 'Unduh ZIP' }).tap(),
        ]);
        const bytes = await fs.readFile(await download.path());
        const entries = await unzip(new Blob([new Uint8Array(bytes)]));
        const manifest = JSON.parse(new TextDecoder().decode(entries.get('manifest.json')));
        expect(manifest.exportMode).toBe(exportMode);
        expect(manifest.layers).toHaveLength(22);
        const sample = entries.get(manifest.layers[21].file);
        expect(await sharp(sample).metadata()).toMatchObject({ width: pngWidth, hasAlpha: true });
      }
      for (const width of [360, 390, 412, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        await expectToolSurface(page.locator('.route-workspace'), 'Anime Layer Splitter');
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        if (width === 390 || width === 1440) {
          await page.screenshot({ path: 'artifacts/local/psd-snapshot-' + width + '.png', fullPage: true });
        }
      }
      await page.getByRole('button', { name: 'Hapus file', exact: true }).tap();
      await expect(page.getByRole('link', { name: 'Unduh ZIP' })).toHaveCount(0);
      await expect(page.getByText('22 / 22 layer')).toHaveCount(0);
    } finally {
      await fs.rm(temp, { force: true, recursive: true });
    }
  });
});

for (const width of [360, 390, 412, 1440]) {
  test('PDF Lab organizes, rotates, removes and restores pages from catalog at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    const pdf = await PDFDocument.create();
    pdf.addPage([120, 200]);
    pdf.addPage([160, 200]);
    pdf.addPage([200, 200]);
    await page.goto('http://127.0.0.1:5173/');
    await page.getByRole('searchbox', { name: 'Cari tools' }).fill('PDF Lab');
    await page.getByRole('button', { name: 'PDF Lab', exact: true }).click();
    await chooseLunarOption(page.getByLabel('Operasi'), 'organize');
    await page.locator('input[type=file]').setInputFiles({
      name: 'organize.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()),
    });
    const number = page.getByLabel('Nomor halaman');
    const order = page.getByLabel('Urutan halaman (3,1,2)', { exact: true });
    await number.fill('3');
    await page.getByRole('button', { name: 'Naik satu posisi' }).click();
    await page.getByRole('button', { name: 'Naik satu posisi' }).click();
    await page.getByRole('button', { name: 'Putar halaman 90°' }).click();
    await expect(order).toHaveValue('3,1-2');
    await number.fill('2');
    await page.getByRole('button', { name: 'Keluarkan halaman' }).click();
    await expect(order).toHaveValue('3,1');

    async function exportedPdf() {
      const { readFile } = await import('node:fs/promises');
      await page.getByRole('button', { name: 'Proses PDF' }).click();
      const [file] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Unduh lunar-organize.pdf' }).click(),
      ]);
      const document = await PDFDocument.load(await readFile(await file.path()));
      return document.getPages().map((item) => [item.getWidth(), item.getRotation().angle]);
    }
    expect(await exportedPdf()).toEqual([[200, 90], [120, 0]]);
    await page.getByRole('button', { name: 'Pulihkan halaman' }).click();
    await expect(page.getByRole('button', { name: 'Unduh lunar-organize.pdf' })).toHaveCount(0);
    await chooseLunarOption(page.getByLabel('Rotasi semua'), '90');
    expect(await exportedPdf()).toEqual([[200, 180], [120, 90], [160, 90]]);

    await expectToolSurface(page.locator('.route-workspace'), 'PDF Lab page organizer');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width === 390 || width === 1440) {
      await page.screenshot({ path: 'artifacts/local/pdf-organizer-' + width + '.png', fullPage: true });
    }
    await page.getByRole('button', { name: 'Reset susunan' }).click();
    await expect(order).toHaveValue('1-3');
    await expect(page.getByLabel('Rotasi semua')).toHaveAttribute('value', '0');
  });
}

for (const width of [360, 390, 412, 1440]) {
  test('PDF Lab draws and rotates the selected page locally at ' + width, async ({ page }) => {
    const origin = 'http://127.0.0.1:5173';
    const external: string[] = [];
    page.on('request', (request) => {
      if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== origin) external.push(request.url());
    });
    await page.setViewportSize({ width, height: 860 });
    const pdf = await PDFDocument.create();
    pdf.addPage([100, 200]).drawRectangle({ x: 0, y: 0, width: 100, height: 200, color: rgb(1, 0, 0) });
    pdf.addPage([160, 120]).drawRectangle({ x: 0, y: 0, width: 160, height: 120, color: rgb(0, 0, 1) });
    await page.goto(origin);
    await page.getByRole('searchbox', { name: 'Cari tools' }).fill('PDF Lab');
    await page.getByRole('button', { name: 'PDF Lab', exact: true }).click();
    await chooseLunarOption(page.getByLabel('Operasi'), 'organize');
    await page.locator('input[type=file]').setInputFiles({
      name: 'preview.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()),
    });
    await expect(page.getByRole('img', { name: /^Pratinjau halaman/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Lihat pratinjau' }).click();
    const first = page.getByRole('img', { name: 'Pratinjau halaman 1' });
    const pixel = (canvas: Locator) => canvas.evaluate((node: HTMLCanvasElement) =>
      Array.from(node.getContext('2d')!.getImageData(10, 10, 1, 1).data));
    await expect(first).toHaveJSProperty('width', 150);
    expect(await pixel(first)).toEqual([255, 0, 0, 255]);
    await page.getByLabel('Nomor halaman').fill('2');
    const second = page.getByRole('img', { name: 'Pratinjau halaman 2' });
    await expect(second).toHaveJSProperty('width', 240);
    expect(await pixel(second)).toEqual([0, 0, 255, 255]);
    await page.getByRole('button', { name: 'Putar halaman 90°' }).click();
    await expect(second).toHaveJSProperty('width', 180);
    await expect(second).toHaveJSProperty('height', 240);
    await expectToolSurface(page.locator('.route-workspace'), 'PDF Lab page preview');
    if (width === 390 || width === 1440) {
      await page.screenshot({ path: 'artifacts/local/pdf-page-preview-' + width + '.png', fullPage: true });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole('button', { name: 'Tutup pratinjau' }).click();
    await expect(second).toHaveCount(0);
    await page.getByRole('button', { name: 'Proses PDF' }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Unduh lunar-organize.pdf' }).click(),
    ]);
    const { readFile } = await import('node:fs/promises');
    const result = await PDFDocument.load(await readFile(await download.path()));
    expect(result.getPages().map((item) => item.getRotation().angle)).toEqual([0, 90]);
    expect(external).toEqual([]);
  });
}

test('PDF Lab still exports if the local preview renderer cannot load', async ({ page }) => {
  await page.route(/\/pdf\.worker\.min[^/?]*\.mjs(?:\?|$)/, (route) => route.abort());
  const pdf = await PDFDocument.create();
  pdf.addPage();
  await open(page, 'pdf-lab');
  await chooseLunarOption(page.getByLabel('Operasi'), 'organize');
  await page.locator('input[type=file]').setInputFiles({
    name: 'preview-unavailable.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()),
  });
  await page.getByRole('button', { name: 'Lihat pratinjau' }).click();
  await expect(page.getByText('Pratinjau PDF tidak dapat dibuka.')).toBeVisible();
  await page.getByRole('button', { name: 'Proses PDF' }).click();
  await expect(page.getByRole('button', { name: 'Unduh lunar-organize.pdf' })).toBeVisible();
});
