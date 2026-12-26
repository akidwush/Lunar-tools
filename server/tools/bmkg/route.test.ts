import test from 'node:test';
import assert from 'node:assert/strict';
import { runBmkg } from './route.ts';

test('BMKG validates requests, bounds response and accepts only the expected provider redirect', async (t) => {
  const call = (section: string, adm4?: string, signal = new AbortController().signal) =>
    runBmkg({ section, adm4 }, { signal });
  let count = 0;
  const mock = t.mock.method(globalThis, 'fetch', async () => {
    count++;
    return Response.redirect('https://other.invalid/');
  });
  assert.equal((await call('constructor')).status, 400);
  assert.equal((await call('weather', '../x')).status, 400);
  assert.equal(count, 0);
  assert.equal((await call('latest')).status, 502);
  assert.equal(count, 1);
  mock.mock.mockImplementation(async () => new Response('x'.repeat(2097153)));
  assert.deepEqual((await call('felt')).body, { error: 'BMKG_SIZE_LIMIT' });
  mock.mock.mockImplementation(async () => new Response('', { status: 429 }));
  assert.equal((await call('recent')).status, 429);
  mock.mock.mockImplementation(
    async () => new Response('<rss><channel><item><title>Hujan &amp; angin</title></item></channel></rss>'),
  );
  const alerts = await call('alerts');
  assert.equal(alerts.status, 200);
  assert.match(JSON.stringify(alerts.body), /Hujan & angin/);
  mock.mock.mockImplementation(async () =>
    Response.json({ data: [{ lokasi: { desa: 'Kemayoran' }, cuaca: [[{ t: 25, weather_desc: 'Cerah' }]] }] }),
  );
  const weather = await call('weather', '31.71.03.1001');
  assert.equal(weather.status, 200);
  assert.match(JSON.stringify(weather.body), /"temperatureC":25/);
  let requests = 0;
  mock.mock.mockImplementation(async (url: URL | RequestInfo, init?: RequestInit) => {
    requests++;
    if (requests === 1) return Response.redirect('https://www.bmkg.go.id/publik/gempa', 301);
    assert.equal(url, 'https://www.bmkg.go.id/publik/gempa');
    assert.equal(init?.redirect, 'manual');
    assert.equal(init?.signal?.aborted, false);
    return Response.json({ Infogempa: { gempa: { Magnitude: '4.8', Coordinates: '-1.2,130' } } });
  });
  const controller = new AbortController();
  const a = call('latest', undefined, controller.signal),
    b = call('latest');
  controller.abort();
  assert.equal((await a).status, 499);
  const result = await b;
  assert.equal(result.status, 200);
  assert.match(JSON.stringify(result.body), /"magnitude":4.8/);
  assert.match(JSON.stringify((await call('latest')).body), /"cached":true/);
  assert.equal(requests, 2);
});
