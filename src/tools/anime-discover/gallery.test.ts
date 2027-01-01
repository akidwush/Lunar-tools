import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { defaults, normalizeNekos, normalizeWaifu, readPage, restoreSaved, waifuUrl } from './gallery.ts';

const metadata = { tags: ['uniform'], categories: [{ name: 'hug', format: 'gif' as const }] };
const waifu = { url: 'https://cdn.waifu.im/test.png', width: 1200, height: 800, isNsfw: false };

test('Waifu assets require explicit SFW, official HTTPS media and image types', () => {
  assert.equal(normalizeWaifu(waifu)?.id, 'waifu-im:/test.png');
  assert.equal(normalizeWaifu({ ...waifu, isNsfw: true }), null);
  assert.equal(normalizeWaifu({ ...waifu, isNsfw: undefined }), null);
  assert.equal(normalizeWaifu({ ...waifu, tags: [{ slug: 'ecchi' }] }), null);
  assert.equal(normalizeWaifu({ ...waifu, url: 'https://cdn.waifu.im.evil.example/test.png' }), null);
  assert.equal(normalizeWaifu({ ...waifu, url: 'https://cdn.waifu.im/test.svg' }), null);
  assert.equal(normalizeWaifu({ ...waifu, source: 'javascript:alert(1)' })?.source, undefined);
});

test('Waifu filters and pagination keep NSFW and animation disabled', () => {
  const url = waifuUrl({ ...defaults, query: 'UNIFORM', tag: 'uniform', orientation: 'Portrait' }, 3, metadata);
  assert.equal(url.href.split('?')[0], 'https://api.waifu.im/images');
  assert.equal(url.searchParams.get('IsNsfw'), 'False');
  assert.equal(url.searchParams.get('IsAnimated'), 'False');
  assert.equal(url.searchParams.get('Page'), '3');
  assert.equal(url.searchParams.get('Orientation'), 'Portrait');
  assert.deepEqual(url.searchParams.getAll('IncludedTags'), ['uniform']);
});

test('NEKOSBEST media stays on its official API path and saved links are revalidated', () => {
  const reaction = { url: 'https://nekos.best/api/v2/hug/sample.gif', anime_name: 'Test' };
  assert.equal(normalizeNekos(reaction, true)?.title, 'Test');
  assert.equal(normalizeNekos(reaction, false), null);
  assert.equal(normalizeNekos({ ...reaction, url: 'https://nekos.best/other/sample.gif' }, true), null);
  assert.deepEqual(restoreSaved([
    { provider: 'waifu-im', image: 'https://example.com/a.png', title: 'Bad', animated: false },
    normalizeNekos(reaction, true),
  ]).map(item => item.title), ['Test']);
});

test('gallery uses both providers, rejects unsafe rows and preserves provider attribution', async t => {
  const calls: URL[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(url);
    assert.equal(init?.credentials, 'omit');
    if (url.origin === 'https://api.waifu.im') return Response.json({
      items: [waifu, { ...waifu, url: 'https://cdn.waifu.im/hidden.png', isNsfw: true }], hasNextPage: true,
    });
    return Response.json({ results: [{ url: 'https://nekos.best/api/v2/neko/sample.png', artist_name: 'Artist' }] });
  });
  const result = await readPage(defaults, 1, metadata, new AbortController().signal);
  assert.deepEqual(calls.map(call => call.origin), ['https://api.waifu.im', 'https://nekos.best']);
  assert.deepEqual(result.items.map(item => item.provider), ['waifu-im', 'nekosbest']);
  assert.equal(result.items[1].artist, 'Artist');
  assert.equal(result.hasMore, true);
  assert.deepEqual(result.issues, []);
});

test('a provider cooldown blocks repeated requests and keeps the other provider usable', async t => {
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = new URL(String(input));
    calls.push(url.origin);
    return url.origin === 'https://api.waifu.im'
      ? new Response(null, { status: 429, headers: { 'Retry-After': '120' } })
      : Response.json({ results: [{ url: 'https://nekos.best/api/v2/neko/sample.png' }] });
  });
  const signal = new AbortController().signal;
  const first = await readPage(defaults, 1, metadata, signal);
  const second = await readPage(defaults, 2, metadata, signal);
  assert.deepEqual(calls, ['https://api.waifu.im', 'https://nekos.best', 'https://nekos.best']);
  assert.deepEqual(second.issues, [{ provider: 'waifu-im', limited: true }]);
  assert.equal(first.items[0].provider, 'nekosbest');
});
