import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { runIpAsn } from '../server/tools/ip-asn-intelligence/route';
import { expectToolSurface } from './tool-ui-assertions';

const origin = 'http://127.0.0.1:5173';
const tool = { id: 'ip-asn-intelligence', name: 'IP & ASN Intelligence', category_id: 'tools', access_policy: 'member', maintenance: false };

async function installCatalog(page: Page, allowed: boolean) {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/catalog') return route.fulfill({ json: {
      role: allowed ? 'member' : 'guest', categories: [{ id: 'tools', name: 'Tools' }], tools: [{ ...tool, allowed }],
    } });
    if (path === '/api/tools/ip-asn-intelligence') return route.fulfill(allowed
      ? { json: { allowed, tool } } : { status: 403, json: { error: 'TOOL_ACCESS_DENIED' } });
    return route.fulfill({ json: { settings: {}, announcements: [] } });
  });
}

test('guest sees the network tool in the catalog and cannot open it', async ({ page }) => {
  await installCatalog(page, false);
  await page.goto(origin);
  await page.getByRole('searchbox', { name: 'Cari tools' }).fill('IP & ASN');
  await expect(page.getByRole('button', { name: /IP & ASN Intelligence/ })).toBeVisible();
  await page.goto(origin + '/#/tools/ip-asn-intelligence');
  await expect(page.getByText('Akses tidak diizinkan untuk akun ini.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cari di RIPEstat' })).toHaveCount(0);
});

test('member runs the real adapter with frozen RIPEstat data, copies and downloads the report', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await installCatalog(page, true);
  const browserRequests: string[] = [];
  context.on('request', request => {
    if (request.url().startsWith('http') && new URL(request.url()).origin !== origin) browserRequests.push(request.url());
  });
  const queries: string[] = [];
  let withheld = () => {};
  const waiting = new Promise<void>(resolve => { withheld = resolve; });
  await page.route('**/api/tools/ip-asn-intelligence/execute', async route => {
    const input: unknown = route.request().postDataJSON();
    if (!input || typeof input !== 'object' || !('query' in input) || typeof input.query !== 'string') throw Error('Invalid fixture request');
    const { query } = input;
    queries.push(query);
    const result = await runIpAsn({ query }, { signal: new AbortController().signal }, async url => {
      const resource = new URL(String(url)).searchParams.get('resource');
      if (resource === 'AS15169') return new Response(null, { status: 429, headers: { 'retry-after': '120' } });
      if (resource === 'AS1205') {
        await waiting;
        return Response.json({ status: 'ok', data: { type: 'as', resource: '1205', announced: true, holder: 'JKU-LINZ-AS' } });
      }
      return Response.json({ status: 'ok', data: {
        type: 'prefix', resource: '2001:4860::/32', announced: true, asns: [{ asn: 15169, holder: 'GOOGLE - Google LLC' }],
      } });
    });
    await route.fulfill({ status: result.status, json: result.body }).catch(() => {});
  });
  await page.goto(origin);
  await page.getByRole('searchbox', { name: 'Cari tools' }).fill('IP & ASN');
  await page.getByRole('button', { name: 'IP & ASN Intelligence', exact: true }).click();
  const field = page.getByRole('textbox', { name: 'IPv4, IPv6, atau ASN publik' });
  await expect(field).toHaveAccessibleDescription(/yang Anda masukkan ke RIPEstat/);
  await expect(field).toHaveValue('');
  expect(queries).toEqual([]);

  await field.fill('169.254.169.254');
  await field.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Masukkan IPv4, IPv6, atau ASN publik yang valid.');
  await field.fill('2001:4860:4860::8888');
  await field.press('Enter');
  await expect(page.getByText('GOOGLE - Google LLC')).toBeVisible();
  await expect(page.getByText('2001:4860::/32')).toBeVisible();
  await expect(page.getByText('Diumumkan di BGP')).toBeVisible();

  await page.getByRole('button', { name: 'Salin' }).click();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Unduh TXT' }).click();
  const report = await download;
  expect(report.suggestedFilename()).toBe('lunar-ip-asn.txt');
  expect(clipboard).toBe('2001:4860:4860::8888\nDiumumkan di BGP\nPrefix: 2001:4860::/32\nAS15169 · GOOGLE - Google LLC\nSumber: RIPEstat');
  expect(await readFile(await report.path(), 'utf8')).toBe(clipboard + '\n');

  for (const width of [360, 390, 412, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expectToolSurface(page.locator('.route-workspace'), 'IP & ASN Intelligence');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width === 390 || width === 1440) await page.screenshot({ path: `artifacts/local/ip-asn-${width}.png`, fullPage: true });
  }
  await field.fill('AS15169');
  await field.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Batas RIPEstat tercapai. Coba lagi setelah 2 menit.');
  expect(queries.filter(query => query === 'AS15169')).toHaveLength(1);

  await field.fill('AS1205');
  await field.press('Enter');
  await expect(page.getByRole('button', { name: 'Batalkan' })).toBeVisible();
  await expect.poll(() => queries.includes('AS1205')).toBe(true);
  await page.getByRole('button', { name: 'Batalkan' }).click();
  withheld();
  await expect(page.getByRole('button', { name: 'Cari di RIPEstat' })).toBeEnabled();
  await expect(page.getByText('JKU-LINZ-AS')).toHaveCount(0);
  expect(queries.filter(query => query === 'AS1205')).toHaveLength(1);
  await field.press('Enter');
  await expect(page.getByText('JKU-LINZ-AS')).toBeVisible();
  expect(browserRequests).toEqual([]);
});
