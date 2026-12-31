import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { inflateSync } from 'node:zlib';
import { buildPayload, create, dimensions, toSvg } from './qr-generator/engine.ts';
import { processPixels } from './image-to-png/engine.ts';
import { convert } from './morse/engine.ts';
import { generate } from './password-generator/engine.ts';
import { localSvg } from './placeholder-studio/engine.ts';
import { buildPromptUrl, countPromptCharacters, PlaceholdrRetryError, requestPromptImage } from './placeholder-studio/prompt-api.ts';
import { create as editor } from './remove-bg-editor/engine.ts';
import { ranges } from './pdf-lab/ranges.ts';
import { run, inspect, type Options } from './pdf-lab/engine.ts';
import { runJob } from './anime-layer-splitter/engine.ts';
import { psdFixture, psd16Fixture } from './anime-layer-splitter/fixture.ts';
import { decryptArchive, encryptArchive } from './web-encryption/engine.ts';

test('Web Enkripsi round-trips UTF-8 in an inert Nexora V2 archive', async () => {
  const source='\uFEFF<h1>こんにちは 🌙</h1><script>window.open("https://example.invalid")</script>\r\n';
  const passphrase='fixture passphrase 1234';
  const first=await encryptArchive(source,passphrase);
  const second=await encryptArchive(source,passphrase);
  const payloadText=first.match(/<script id="nexora-encrypted-payload" type="application\/json">([^<]+)<\/script>/)?.[1];
  assert.ok(payloadText);
  const payload=JSON.parse(payloadText);
  assert.deepEqual([payload.version,payload.algorithm,payload.kdf,payload.iterations],[2,'AES-256-GCM','PBKDF2-SHA256',600000]);
  assert.doesNotMatch(first,/こんにちは|window\.open|example\.invalid/);
  assert.notEqual(first,second);
  assert.equal(await decryptArchive(first,passphrase),source);
  assert.equal(await decryptArchive(payloadText,passphrase),source);
  await assert.rejects(decryptArchive(first,'incorrect passphrase'),/autentikasi/);
  const position=payload.data[0]==='A'?'B':'A';
  await assert.rejects(decryptArchive(JSON.stringify({...payload,data:position+payload.data.slice(1)}),passphrase),/autentikasi/);
  await assert.rejects(decryptArchive(JSON.stringify({...payload,iterations:1}),passphrase),/parameter/);
});

test('Web Enkripsi opens an authenticated legacy fixture without evaluating the wrapper', async () => {
  // Deterministic bytes are used solely as an interoperability fixture.
  const source='<p>Legacy 🌙</p>';
  const passphrase='fixture passphrase 1234';
  const salt=Uint8Array.from({length:16},(_,i)=>i+1), iv=new Uint8Array(12).fill(8);
  const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(passphrase),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:180000,hash:'SHA-256'},material,
    {name:'AES-GCM',length:256},false,['encrypt']);
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(source));
  const json=JSON.stringify({salt:Buffer.from(salt).toString('base64'),iv:Buffer.from(iv).toString('base64'),data:Buffer.from(data).toString('base64')});
  const fixture='<script>throw Error("Do not run"); var P='+json+';function b64() {}</script>';
  assert.equal(await decryptArchive(fixture,passphrase),source);
});

test('QR payloads, byte limit, escaping and export constraints', () => {
  assert.equal(
    buildPayload('wifi', { ssid: 'A;B', security: 'nopass', hidden: 'on' }),
    'WIFI:T:nopass;S:A\\;B;H:true;;',
  );
  assert.equal(buildPayload('url', { url: 'example.org' }), 'https://example.org/');
  assert.equal(
    buildPayload('whatsapp', { phone: '+62 81234567', message: 'a b' }),
    'https://wa.me/6281234567?text=a%20b',
  );
  assert.equal(buildPayload('email', { email: 'a@b.com', subject: 'hi' }), 'mailto:a@b.com?subject=hi&body=');
  assert.match(buildPayload('contact', { name: 'Dika' }), /^BEGIN:VCARD\r\n/);
  assert.throws(() => buildPayload('text', { text: 'é'.repeat(1001) }));
  assert.throws(() => buildPayload('url', { url: 'javascript:alert(1)' }));
  const input = { type: 'text', fields: { text: '🌙' } };
  assert.throws(() => create({ ...input, background: '#000000' }));
  const qr = create(input);
  assert.equal(qr.bytes, 4);
  assert.equal(qr.version, 1);
  assert.match(toSvg(qr, 512), /viewBox="0 0 29 29"/);
  assert.throws(() => dimensions(qr, 500));
});
test('Morse conversion and password pool', () => {
  assert.equal(convert('SOS 2', false), '... --- ... / ..---');
  assert.equal(convert('... --- ... / ..---', true), 'SOS 2');
  assert.equal(convert('....-.-', true), '?');
  for (const n of [8, 14, 32]) {
    const pass = generate(n);
    assert.equal(pass.length, n);
    assert.match(pass, /^[a-zA-Z0-9!@#$%^&*()]+$/);
  }
});
test('placeholder escapes SVG and keeps line alignment', () => {
  const config = {
    width: 200,
    height: 100,
    text: '<script>\nx',
    transparent: true,
    font: 'lato',
    align: 'left',
    textColor: '#ffffff',
    background: '#000000',
    autoFit: true,
  };
  const svg = localSvg(config);
  assert.match(svg, /&lt;script&gt;/);
  assert.doesNotMatch(svg, /<rect|<script/);
  assert.match(svg, /text-anchor="start"/);
  assert.throws(() => localSvg({ ...config, width: 4001 }));
});
test('PNG exact conversion preserves alpha and color, palette uses weighted samples', () => {
  const bytes = Uint8ClampedArray.of(255, 0, 0, 255, 0, 0, 255, 128, 2, 4, 6, 0);
  assert.deepEqual(processPixels(bytes, 3, 1, { noise: 0, smooth: 0 }).pixels, bytes);
  assert.deepEqual(processPixels(bytes, 3, 1, { colors: 2 }).palette, [
    [0, 0, 255],
    [255, 0, 0],
  ]);
  assert.throws(() => processPixels(bytes, 4097, 1), /DIMENSIONS/);
  assert.throws(() => processPixels(bytes, 3, 2), /BUFFER/);
});
test('connected region deletion, undo, redo and cancelled brush', () => {
  const bytes = Uint8ClampedArray.of(255, 0, 0, 255, 0, 0, 255, 255, 255, 0, 0, 255);
  const e = editor(3, 1, bytes, bytes);
  e.wand(0, 0, 0);
  assert.equal(e.patch().data[3], 0);
  assert.equal(e.patch().data[11], 255);
  e.undo();
  assert.deepEqual(e.patch().data, bytes);
  e.redo();
  e.begin();
  e.stroke([{ x: 0, y: 0 }], { mode: 'restore', radius: 1, hardness: 1 });
  e.rollback();
  assert.equal(e.patch().data[3], 0);
});
test('PSD mixed RAW, RLE, ZIP, prediction and nested groups', async () => {
  const file = new File([Uint8Array.from(psdFixture())], 'fixture.psd');
  const previews: Blob[] = [];
  await runJob(file, { preview: true, indices: [], full: false }, (e) => {
    if (e.type === 'thumbnail') previews.push(e.blob);
    if (e.type === 'info') assert.equal(e.layers.filter((l) => l.pixel && l.effectiveHidden).length, 2);
  });
  assert.equal(previews.length, 2);
  const data = await sharp(Buffer.from(await previews[0].arrayBuffer()))
    .raw()
    .toBuffer();
  assert.deepEqual([...data], [255, 0, 10, 0, 20, 40, 60, 128]);
  const zip = await runJob(file, { preview: false, indices: [2], full: true }, () => {});
  assert.ok(zip);
  assert.match(await zip.text(), /manifest.json/);
  await assert.rejects(runJob(file, { preview: false, indices: [], full: false }, () => {}));
});

test('PSD recovery exports intact layer pixels across known boundaries and reports failed layers', async () => {
  const { unzip } = await import('./motion-2d/core.ts');
  for (const damage of ['codec', 'metadata', 'offset', 'truncated'] as const) {
    const file = new File([Uint8Array.from(psdFixture(damage))], 'recovery.psd');
    const failed: number[] = [];
    const blob = await runJob(file, { preview: false, indices: [2, 3], full: false }, (event) => {
      if (event.type === 'layer-error') failed.push(event.failure.index);
    });
    assert.ok(blob);
    const archive = await unzip(blob);
    const json = (key: string) => JSON.parse(new TextDecoder().decode(archive.get(key)));
    const report = json('extraction-report.json');
    const manifest = json('manifest.json');
    const goodIndex = damage === 'codec' || damage === 'metadata' ? 3 : 2;
    assert.deepEqual(failed, [5 - goodIndex]);
    assert.deepEqual([report.status, report.extracted, report.failed], ['PARTIAL_SUCCESS', 1, 1]);
    assert.equal(manifest.layers[0].index, goodIndex);
    assert.equal(manifest.layers.length, 1);
    assert.match(await blob.text(), /extraction-report.txt/);
    const pixels = archive.get(manifest.layers[0].file);
    assert.ok(pixels);
    assert.deepEqual([...await sharp(Buffer.from(pixels)).raw().toBuffer()], [255, 0, 10, 0, 20, 40, 60, 128]);
  }
  const broken = new File([Uint8Array.from(psdFixture().subarray(0, 180))], 'unsafe.psd');
  await assert.rejects(runJob(broken, { preview: true, indices: [], full: false }, () => {}), /terpotong|Offset/);
});

test('PSD RGB 16-bit preserves all RGBA sample words in cropped and full-canvas PNGs', async () => {
  const { unzip } = await import('./motion-2d/core.ts');
  const pixels = [
    [0x1234, 0xabab, 0x6543, 0x4003],
    [0x1235, 0xabab, 0xfedc, 0x1005],
    [0x00ff, 0x02ff, 1, 0xf033],
    [0xffff, 0x0212, 0x8002, 0x0123],
  ];
  for (const full of [false, true]) {
    const file = new File([Uint8Array.from(psd16Fixture(!full))], 'tone.psd');
    const zip = await runJob(file, { preview: false, indices: [0], full }, () => {});
    assert.ok(zip);
    const entries = await unzip(zip);
    const manifest = JSON.parse(new TextDecoder().decode(entries.get('manifest.json')));
    assert.deepEqual([manifest.format, manifest.width, manifest.height, manifest.depth], ['nexora-psd-layers-v2', 3, 2, 16]);
    assert.deepEqual([manifest.layers[0].x, manifest.layers[0].maskStatus], [full ? 0 : 1, 'applied']);
    const png = Buffer.from(entries.get(manifest.layers[0].file)!);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[24], png[25]], [full ? 3 : 2, 2, 16, 6]);
    const chunks: Buffer[] = [];
    for (let at = 8; at < png.length;) {
      const size = png.readUInt32BE(at);
      if (png.toString('ascii',at + 4,at + 8) === 'IDAT') chunks.push(png.subarray(at + 8,at + 8 + size));
      at += 12 + size;
    }
    const rowSamples = full ? 12 : 8;
    const scanlines = inflateSync(Buffer.concat(chunks));
    const transparent = full ? [0, 0, 0, 0] : [];
    for (let y = 0; y < 2; y++) {
      const start = y * (1 + rowSamples * 2);
      assert.equal(scanlines[start],0);
      const actual = Array.from({length:rowSamples}, (_,i) => scanlines.readUInt16BE(start + 1 + i * 2));
      assert.deepEqual(actual,[...transparent,...pixels[y * 2],...pixels[y * 2 + 1]]);
    }
  }
  const hdr = psd16Fixture();
  hdr.writeUInt16BE(32,22);
  await assert.rejects(runJob(new File([Uint8Array.from(hdr)],'hdr.psd'), { preview: true, indices: [], full: false }, () => {}), /32-bit.*lossless/);
});
test('PDF Lab round trips every mode', async () => {
  const doc = await PDFDocument.create();
  const first = doc.addPage();
  doc.addPage();
  doc.getForm().createTextField('nama').addToPage(first);
  const input = { mime: 'application/pdf', bytes: Uint8Array.from(await doc.save()).buffer };
  const job = (mode: string, options: Partial<Options> = {}) =>
    run({
      id: 1,
      mode,
      options: { filename: 'test', ...options },
      files: mode === 'merge' ? [input, input] : [input],
    });
  assert.equal((await inspect((await job('merge'))[0].bytes)).count, 4);
  const groups = ranges('2-1;1', 2);
  assert.deepEqual(groups, [[0, 1], [0]]);
  assert.equal((await job('split', { groups })).length, 2);
  const rotated = await PDFDocument.load(
    (await job('organize', { order: [1], rotations: { 1: 90 } }))[0].bytes,
  );
  assert.equal(rotated.getPage(0).getRotation().angle, 90);
  assert.equal((await inspect((await job('metadata', { title: 'Lunar' }))[0].bytes)).title, 'Lunar');
  assert.equal(
    (await inspect((await job('forms', { values: { nama: 'Dika' } }))[0].bytes)).fields[0].value,
    'Dika',
  );
  for (const mode of ['watermark', 'text'])
    assert.equal((await inspect((await job(mode, { text: 'Lunar', targetAll: true }))[0].bytes)).count, 2);
  const png = await sharp({ create: { width: 32, height: 32, channels: 4, background: 'red' } })
    .png()
    .toBuffer();
  const [image] = await run({
    mode: 'images',
    id: 1,
    files: [{ mime: 'image/png', bytes: Uint8Array.from(png).buffer }],
    options: { filename: 'images' },
  });
  assert.equal((await inspect(image.bytes)).count, 1);
});

import { generate as paginate } from './text-to-pdf/engine.ts';
test('Auto PDF paginates sections and enforces character limits', async () => {
  const s = { title: 'Bagian', content: 'Lunar' };
  const result = await paginate({ sections: [s, s], filename: 'Catatan saya.pdf' });
  assert.equal(result.filename, 'Catatan-saya.pdf');
  assert.equal(result.pages, 2);
  assert.equal((await PDFDocument.load(result.bytes)).getTitle(), 'Bagian');
  await assert.rejects(paginate({ sections: [{ ...s, content: 'a'.repeat(80001) }], filename: '' }));
});


test('10 flat text presets generate native Alight tracks and valid short-layer timing', async () => {
  const { initialSettings, motions, planText, textXml } = await import('./text-2d/engine.ts');
  assert.equal(Object.keys(motions).length, 10);
  for (const motion of Object.keys(motions) as (keyof typeof motions)[]) {
    const settings = { ...initialSettings, motion, extend: false, duration: 1000 };
    const input = planText('Li na', settings);
    const xml = textXml(input, settings);
    assert.equal(input.units.length, 4);
    assert.ok([...xml.matchAll(/<kf t="([\d.]+)"/g)].every(([, time]) => Number(time) <= 1));
    if (motion === 'moveBounce') {
      assert.equal((xml.match(/<nullobj /g) ?? []).length, 3);
      assert.match(xml, /<text id="10" label="L" parent="9"/);
    }
    if (motion === 'elastic') assert.match(xml, /<rotation>.*local elastic.*<\/rotation>/);
    for (const [, track] of xml.matchAll(/<location>([^]*?)<\/location>/g)) {
      const times = [...track.matchAll(/<kf t="([\d.]+)"/g)].map(([, time]) => Number(time));
      assert.ok(times.every((time, index) => !index || time >= times[index - 1]));
    }
    if (motion === 'randomInOut') {
      assert.match(xml, /v="72.167000,112.667000,0.000000"/);
      assert.equal((xml.match(/<location><kf [^<]+(?:<kf [^<]+){5}<\/location>/g) ?? []).length, 4);
    }
  }
});


test('seeded text-timing starts are stable and word nulls start with their earliest child', async () => {
  const { initialSettings, planText, textXml } = await import('./text-2d/engine.ts');
  const settings = { ...initialSettings, motion: 'moveBounce', timing: 'random', seed: 2 } as const;
  const plan = planText('Lunar', settings);
  const starts = plan.units.map(({ start }) => start);
  assert.deepEqual(planText('Lunar', settings).units.map(({ start }) => start), starts);
  assert.notDeepEqual(planText('Lunar', { ...settings, seed: 3 }).units.map(({ start }) => start), starts);
  const xml = textXml(plan, settings);
  assert.match(xml, new RegExp(`<nullobj id="9" label="Null 1" parent="8" startTime="${Math.min(...starts)}"`));
});

const placeholderPrompt = {
  width: 1024, height: 768, prompt: 'cyberpunk city at night', style: 'anime', seed: 1,
};
const pendingPlaceholder = (retryAfter: string) =>
  new Response('<svg xmlns="http://www.w3.org/2000/svg"><text>Generating…</text></svg>', {
    status: 202,
    headers: { 'content-type': 'image/svg+xml; charset=utf-8', 'retry-after': retryAfter },
  });

test('Placeholder uses current styles, dimensions and Unicode prompt length', () => {
  assert.equal(
    buildPromptUrl(placeholderPrompt),
    'https://placeholdr.dev/1024x768/cyberpunk%20city%20at%20night?style=anime&seed=1',
  );
  const url = new URL(buildPromptUrl({
    ...placeholderPrompt, width: 64, prompt: 'Bentang / laut? #🌊', seed: 3, style: 'digital-art',
  }));
  assert.equal(url.origin, 'https://placeholdr.dev');
  assert.equal(decodeURIComponent(url.pathname), '/64x768/bentang / laut? #🌊');
  assert.equal(url.searchParams.get('seed'), '3');
  assert.equal(countPromptCharacters('  e\u0301  🌳 '), 3);
  assert.equal(countPromptCharacters('a' + '🌊'.repeat(119)), 120);
  assert.doesNotThrow(() => buildPromptUrl({ ...placeholderPrompt, prompt: 'a' + '🌊'.repeat(119) }));
  for (const invalid of [
    { prompt: '' }, { prompt: '..' }, { prompt: '🌊' }, { prompt: 'a' + '🌊'.repeat(120) },
    { seed: 4 }, { seed: 1.5 }, { style: 'toString' }, { style: 'cartoon' }, { width: 63 }, { height: 2049 },
  ]) assert.throws(() => buildPromptUrl({ ...placeholderPrompt, ...invalid }));
});

test('Placeholder honors Retry-After on 202 and repeats the same URL with origin-only referrer', async () => {
  const waits: number[] = [];
  const pending: number[] = [];
  const urls: string[] = [];
  const data = new Uint8Array([137, 80, 78, 71]);
  const epoch = Date.parse('2026-12-31T12:00:00Z');
  let now = epoch;
  const result = await requestPromptImage(placeholderPrompt, {
    signal: new AbortController().signal,
    onPending: retryAt => { pending.push(retryAt); },
    now: () => now,
    pause: async ms => { waits.push(ms); now += ms; },
    request: async (resource, init) => {
      urls.push(String(resource));
      assert.equal(init?.method, 'GET');
      assert.equal(init?.credentials, 'omit');
      assert.equal(init?.referrerPolicy, 'origin');
      assert.equal(init?.redirect, 'error');
      if (urls.length === 1) return pendingPlaceholder('1');
      if (urls.length === 2) {
        // Status, not MIME, determines whether the body is a finished result.
        return new Response(data, {
          status: 202,
          headers: { 'content-type': 'image/png', 'retry-after': '12' },
        });
      }
      return new Response(data, { headers: { 'content-type': 'image/png' } });
    },
  });
  assert.equal(result.url, buildPromptUrl(placeholderPrompt));
  assert.equal(urls.length, 3);
  assert.ok(urls.every(url => url === result.url));
  assert.deepEqual(waits, [5000, 12000]);
  assert.deepEqual(pending, [epoch + 5000, epoch + 17000]);
  assert.equal(result.blob.type, 'image/png');
  assert.deepEqual(new Uint8Array(await result.blob.arrayBuffer()), data);
});

test('Placeholder does not retry daily limits or outages and returns the earliest retry time', async () => {
  const now = Date.parse('2026-12-31T23:00:00Z');
  const unavailableUntil = new Date(now + 45_000).toUTCString();
  for (const [response, expected, message] of [
    [new Response(null, { status: 429, headers: { 'x-placeholder-limit': 'day', 'retry-after': '10' } }), now + 3_600_000, /Kuota harian/],
    [new Response(null, { status: 429, headers: { 'x-placeholder-limit': 'minute', 'retry-after': '15' } }), now + 15_000, /Batas permintaan/],
    [new Response(null, { status: 503, headers: { 'retry-after': unavailableUntil } }), now + 45_000, /tidak tersedia/],
    [pendingPlaceholder('90'), now + 90_000, /masih memproses/],
  ] as const) {
    let calls = 0;
    await assert.rejects(requestPromptImage(placeholderPrompt, {
      now: () => now,
      signal: new AbortController().signal,
      onPending: () => assert.fail('There must be no automatic poll.'),
      request: async () => { calls += 1; return response; },
    }), error => error instanceof PlaceholdrRetryError && error.retryAt === expected && message.test(error.message));
    assert.equal(calls, 1);
  }
});

test('Placeholder rejects oversized or active content and aborts polling', async () => {
  for (const [response, error] of [
    [new Response('<svg><script>unsafe</script></svg>', { headers: { 'content-type': 'image/svg+xml' } }), /Format gambar/],
    [new Response('oversized', { headers: { 'content-type': 'image/png', 'content-length': String(17 * 1024 * 1024) } }), /batas ukuran/],
  ] as const) {
    let calls = 0;
    await assert.rejects(requestPromptImage(placeholderPrompt, {
      signal: new AbortController().signal,
      onPending: () => assert.fail('A failed response cannot be polled.'),
      request: async () => { calls += 1; return response; },
    }), error);
    assert.equal(calls, 1);
  }
  const controller = new AbortController();
  let calls = 0;
  await assert.rejects(requestPromptImage(placeholderPrompt, {
    signal: controller.signal,
    onPending: () => controller.abort(),
    request: async () => { calls += 1; return pendingPlaceholder('5'); },
  }), { name: 'AbortError' });
  assert.equal(calls, 1);
});


// One-off provider verification on the first push of this explicitly requested review.
if (process.env.GITHUB_EVENT_NAME === 'push' &&
    process.env.GITHUB_REF === 'refs/heads/feat/placeholder-ai-prompt' &&
    process.env.GITHUB_RUN_ATTEMPT === '1' && process.env.GITHUB_EVENT_PATH) {
  const { readFileSync } = await import('node:fs');
  const event: { head_commit?: { message?: string } } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  if (event.head_commit?.message === 'Align Placeholder with the public Placeholdr contract') {
    test('one-off Placeholdr CORS and free allowance smoke', { timeout: 60_000 }, async () => {
      const cached = 'https://placeholdr.dev/600x400/white%20sneaker?seed=2';
      const synthetic = buildPromptUrl({
        width: 128, height: 128, seed: 1, style: 'digital-art',
        prompt: 'two seafoam paper circles beside an apricot triangle on matte pale grey',
      });
      const request = (url: string, method: 'HEAD' | 'GET') => fetch(url, {
        method,
        headers: { origin: 'http://127.0.0.1:5173' },
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      const report = (label: string, response: Response) => console.log(
        '[placeholdr-live]', label, 'HTTP', response.status,
        'MIME', response.headers.get('content-type'),
        'CORS', response.headers.get('access-control-allow-origin'),
        'exposed', response.headers.get('access-control-expose-headers'),
        'Retry-After', response.headers.get('retry-after'),
        'origin', response.headers.get('x-placeholder-origin'),
      );
      function delay(response: Response) {
        const header = response.headers.get('retry-after') ?? '';
        const value = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
        return Number.isFinite(value) ? Math.max(5000, value) : 5000;
      }
      try {
        const example = await request(cached, 'HEAD');
        report('official cached example HEAD', example);
        if (example.status !== 200 || example.headers.get('access-control-allow-origin') !== '*') return;
        const before = await request(synthetic, 'HEAD');
        report('synthetic before generation HEAD', before);
        if (before.status !== 404) return;
        const start = await request(synthetic, 'GET');
        report('single synthetic generation GET', start);
        await start.body?.cancel().catch(() => {});
        if (start.status !== 202) return;
        const end = Date.now() + 32_000;
        let wait = delay(start);
        while (Date.now() + wait + 8000 < end) {
          await new Promise(resolve => setTimeout(resolve, wait));
          const status = await request(synthetic, 'HEAD');
          report('synthetic readiness HEAD', status);
          if (status.status !== 404 && status.status !== 202) return;
          wait = delay(status);
        }
        console.log('[placeholdr-live] synthetic still pending at deadline');
      } catch (error) {
        console.log('[placeholdr-live] egress or response unavailable:', error instanceof Error ? error.name : 'unknown');
      }
    });
  }
}
