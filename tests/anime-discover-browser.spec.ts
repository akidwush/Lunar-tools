import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { expectToolSurface } from './tool-ui-assertions';

const app = 'http://127.0.0.1:5173/';
const tools = [
  { id: 'anime-discover', name: 'Anime Discover' },
  { id: 'placeholder-studio', name: 'Placeholder Studio' },
  { id: 'anime-layer-splitter', name: 'Anime Layer Splitter' },
  { id: 'svg-to-alight-xml', name: 'SVG → Alight XML' },
  { id: 'ip-asn-intelligence', name: 'IP & ASN Intelligence' },
  { id: 'text-to-vector', name: 'Teks ke Vektor' },
];
const anime = tools[0];

async function lunar(page: Page, allowed = true, promptAvailable = true) {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/catalog') return route.fulfill({
      json: { role: allowed ? 'member' : 'guest', categories: [{ id: 'tools', name: 'Tools' }],
        tools: tools.map(tool => ({ ...tool, category_id: 'tools', access_policy: 'member', active: true, maintenance: false, allowed })) },
    });
    if (path.startsWith('/api/tools/')) return allowed
      ? route.fulfill({ json: { allowed: true, promptAvailable } })
      : route.fulfill({ status: 403, json: { error: 'TOOL_ACCESS_DENIED' } });
    return route.fulfill({ json: { settings: {}, announcements: [] } });
  });
}

async function mockProviders(page: Page) {
  const calls: URL[] = [];
  const publicJson = { 'access-control-allow-origin': '*' };
  const image = await sharp({ create: { width: 96, height: 128, channels: 3, background: '#7fa08e' } }).png().toBuffer();
  const gif = await sharp({ create: { width: 96, height: 128, channels: 3, background: '#836b54' } }).gif().toBuffer();
  await page.route('https://api.waifu.im/**', route => {
    const url = new URL(route.request().url());
    calls.push(url);
    if (url.pathname === '/tags') return route.fulfill({ json: { items: [{ slug: 'uniform' }, { slug: 'ecchi' }] }, headers: publicJson });
    return route.fulfill({ headers: publicJson, json: { hasNextPage: false, items: [
      { url: 'https://cdn.waifu.im/first.png', isNsfw: false, artists: [{ name: 'Ilustrator' }] },
      { url: 'https://cdn.waifu.im/rejected.png', isNsfw: true },
      { url: 'https://cdn.waifu.im/third.png', isNsfw: false },
    ] } });
  });
  await page.route('https://cdn.waifu.im/**', route => route.fulfill({ contentType: 'image/png', body: image }));
  await page.route('https://nekos.best/api/v2/**', route => {
    const url = new URL(route.request().url());
    calls.push(url);
    if (url.pathname.endsWith('.gif')) return route.fulfill({ contentType: 'image/gif', body: gif });
    if (url.pathname.endsWith('.png')) return route.fulfill({ contentType: 'image/png', body: image });
    if (url.pathname.endsWith('/endpoints')) return route.fulfill({ headers: publicJson, json: { neko: { format: 'png' }, hug: { format: 'gif' } } });
    if (url.pathname.endsWith('/hug')) return route.fulfill({ headers: publicJson, json: { results: [{ url: 'https://nekos.best/api/v2/hug/reaction.gif', anime_name: 'Reaksi uji' }] } });
    return route.fulfill({ headers: publicJson, json: { results: [
      { url: 'https://nekos.best/api/v2/neko/second.png', artist_name: 'Kreator', source_url: 'https://example.com/source' },
    ] } });
  });
  return calls;
}

test('Anime Discover uses one vertical snap slide at a time and preserves an in-browser collection', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await lunar(page);
  const calls = await mockProviders(page);
  await page.goto(app);
  await page.getByRole('searchbox', { name: 'Cari tools' }).fill(anime.name);
  await page.getByRole('button', { name: anime.name, exact: true }).click();
  const feed = page.getByRole('region', { name: 'Feed Anime Discover' });
  const slides = feed.locator('article');
  await expect(slides).toHaveCount(3);
  await expect(feed).toHaveCSS('scroll-snap-type', 'y mandatory');
  await expect(feed.locator('img[src$="/rejected.png"]')).toHaveCount(0);
  await expect.poll(() => slides.first().locator('img').evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(96);
  const geometry = await feed.evaluate(element => {
    const slides = element.querySelectorAll('article');
    return [element.clientHeight, slides[1].getBoundingClientRect().top - slides[0].getBoundingClientRect().top];
  });
  expect(Math.abs(geometry[0] - geometry[1])).toBeLessThanOrEqual(1);
  await page.screenshot({ path: 'artifacts/anime-discover/feed-390.png' });
  await feed.evaluate(element => element.scrollBy(0, element.clientHeight));
  await expect.poll(() => feed.evaluate(element => element.scrollTop)).toBeGreaterThan(100);
  await slides.nth(1).getByRole('button', { name: 'Simpan gambar' }).click();
  await page.getByRole('button', { name: 'Tersimpan' }).click();
  await expect(page.getByRole('region', { name: 'Feed tersimpan' }).locator('article')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Buka sumber' })).toHaveAttribute('href', 'https://example.com/source');

  await page.reload();
  await page.getByRole('button', { name: 'Tersimpan' }).click();
  await expect(page.getByRole('region', { name: 'Feed tersimpan' }).locator('article')).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Reaksi GIF' }).click();
  await expect(feed.getByRole('img', { name: 'Reaksi uji' })).toHaveCount(0);
  await feed.getByRole('button', { name: 'Putar GIF' }).click();
  await expect(feed.getByRole('img', { name: 'Reaksi uji' })).toBeVisible();
  expect(calls.filter(url => url.pathname === '/images').every(url => url.searchParams.get('IsNsfw') === 'False')).toBe(true);

  await page.getByRole('button', { name: 'Ilustrasi' }).click();
  await expect(slides).toHaveCount(3);
  for (const width of [360, 412, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expectToolSurface(page.locator('.route-workspace'), anime.name + ' ' + width);
  }
  await page.screenshot({ path: 'artifacts/anime-discover/feed-1440.png' });
});

test('Anime Discover does not contact a provider when Lunar denies access', async ({ page }) => {
  await lunar(page, false);
  const calls = await mockProviders(page);
  await page.goto(app + '#/tools/anime-discover');
  await expect(page.getByText('Akses tidak diizinkan untuk akun ini.')).toBeVisible();
  expect(calls).toHaveLength(0);
});

test('Semua Tools aligns short and long labels in equal filled buttons without horizontal overflow', async ({ page }) => {
  await lunar(page);
  for (const width of [320, 360, 390, 412, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(app + '#/all-tools');
    const list = page.getByRole('list', { name: 'Kategori Tools' });
    await expect(list.getByRole('button')).toHaveCount(tools.length);
    const tiles = await list.getByRole('button').evaluateAll(items => items.map(item => {
      const box = item.getBoundingClientRect();
      return { height: Math.round(box.height), right: box.right, left: box.left, direction: getComputedStyle(item).flexDirection };
    }));
    expect(new Set(tiles.map(tile => tile.height)).size).toBe(1);
    expect(tiles.every(tile => tile.height >= 44 && tile.left >= 0 && tile.right <= width && tile.direction === 'row')).toBe(true);
    if (width === 390 || width === 1440) await page.screenshot({ path: `artifacts/anime-discover/all-tools-${width}.png` });
  }
});

test('Placeholder Prompt respects an explicit opt-out and Classic still works', async ({ page }) => {
  await lunar(page, true, false);
  let requests = 0;
  await page.route('https://placeholdr.dev/**', route => { requests++; return route.abort(); });
  await page.goto(app + '#/tools/placeholder-studio');
  await page.getByRole('button', { name: 'Prompt AI' }).click();
  await expect(page.getByText('Prompt AI dinonaktifkan untuk situs ini.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Buat gambar AI' })).toBeDisabled();
  await page.getByRole('button', { name: 'Classic' }).click();
  await expect(page.getByRole('img', { name: 'Pratinjau placeholder', exact: true })).toBeVisible();
  expect(requests).toBe(0);
});
