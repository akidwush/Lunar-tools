import assert from 'node:assert/strict';
import test from 'node:test';
import { lookupInput } from './input.ts';
import { runIpAsn } from './route.ts';

const signal = new AbortController().signal;
const validPrefix = { type: 'prefix', resource: '140.78.0.0/16', announced: true, asns: [{ asn: 1205, holder: 'JKU-LINZ-AS' }] };
const reply = (data: unknown) => Response.json({ status: 'ok', data });

test('public input is normalized without permitting internal or non-Internet ranges', () => {
  assert.deepEqual(lookupInput(' aS1205 '), { kind: 'asn', asn: 1205, resource: 'AS1205' });
  assert.equal(lookupInput('2001:4860:0:0:0:0:0:8888')?.resource, '2001:4860::8888');
  assert.equal(lookupInput('140.78.90.50')?.resource, '140.78.90.50');
  for (const candidate of [
    'http://8.8.8.8', '@8.8.8.8', '8.8.8.8/32', 'as1e4', 'AS0', 'AS23456', '64512', 'AS65551',
    '4200000000', '4294967295', '100.64.0.1', '169.254.169.254', '127.1', '127.0.0.1',
    '10.0.0.1', '0.1.1.1', '192.168.1.1', '203.0.113.1', '198.19.0.1', '224.0.0.1',
    '0xfe000001', '008.8.8.8', '192.0.0.170', '172.16.1.1', '8.8.8.8:80', '8.8.8.8#',
    '::', '::1', '::ffff:169.254.169.254', '64:ff9b::a9fe:a9fe', 'fe80::1%eth0', 'fc00::1',
    '2002:7f00:1::1', '2001:db8::1', '3fff::1', '2001:4860::8888%test', 'https://example.com',
    {}, null, 1205, ' '.repeat(80),
  ]) assert.equal(lookupInput(candidate), undefined, String(candidate));
});

test('sends only a fixed RIPEstat URL and the typed resource, then returns routing fields', async () => {
  const result = await runIpAsn({ query: '140.78.90.50' }, { signal }, async (address, init) => {
    const url = new URL(String(address));
    assert.equal(url.origin, 'https://stat.ripe.net');
    assert.equal(url.pathname, '/data/prefix-overview/data.json');
    assert.deepEqual(Object.fromEntries(url.searchParams), { resource: '140.78.90.50', sourceapp: 'lunar-tools', max_related: '0' });
    assert.equal(init?.redirect, 'error');
    assert.deepEqual(init?.headers, { Accept: 'application/json' });
    return reply({ ...validPrefix, contact: 'not a public routing field', location: 'do not return' });
  });
  assert.deepEqual(result, { status: 200, body: {
    kind: 'ip', resource: '140.78.90.50', announced: true, provider: 'RIPEstat', prefix: '140.78.0.0/16',
    origins: [{ asn: 1205, operator: 'JKU-LINZ-AS' }], originsTruncated: false,
  } });
});

test('IPv6 uses prefix containment and ASN lookups reflect a nonannounced snapshot', async () => {
  const ip = await runIpAsn({ query: '2001:4860:4860::8888' }, { signal }, async () =>
    reply({ type: 'prefix', resource: '2001:4860::/32', announced: true, asns: [{ asn: 15169 }] }));
  assert.equal(ip.status, 200);
  const asn = await runIpAsn({ query: 'AS1205' }, { signal }, async url => {
    assert.equal(new URL(String(url)).pathname, '/data/as-overview/data.json');
    assert.equal(new URL(String(url)).searchParams.get('resource'), 'AS1205');
    return reply({ type: 'as', resource: '1205', announced: false, holder: null });
  });
  assert.deepEqual(asn, { status: 200, body: {
    kind: 'asn', resource: 'AS1205', asn: 1205, announced: false, operator: null, provider: 'RIPEstat',
  } });
});

test('rejects unknown body fields, private resources and already aborted jobs before upstream', async () => {
  const noFetch: typeof fetch = async () => { assert.fail('unexpected provider request'); };
  for (const body of [{ query: '8.8.8.8', url: 'https://untrusted.example' }, { query: '10.0.0.1' }, { query: 'localhost' }]) {
    assert.equal((await runIpAsn(body, { signal }, noFetch)).status, 400);
  }
  assert.equal((await runIpAsn({ query: 'AS1205' }, { signal: AbortSignal.abort() }, noFetch)).status, 499);
});

test('rejects malformed or mismatched responses and enforces the stream byte limit', async () => {
  for (const response of [
    reply({ ...validPrefix, resource: '8.0.0.0/8' }),
    reply({ ...validPrefix, announced: 'yes' }),
    reply({ ...validPrefix, asns: [{ asn: 'invalid' }] }),
    new Response('not JSON'),
    new Response(new ReadableStream({ start(stream) {
      stream.enqueue(new Uint8Array(60_000));
      stream.enqueue(new Uint8Array(10_000));
      stream.close();
    } })),
  ]) assert.equal((await runIpAsn({ query: '140.78.90.50' }, { signal }, async () => response)).status, 502);
});

test('surfaces upstream 429 with Retry-After and makes no extra calls', async () => {
  let calls = 0;
  const result = await runIpAsn({ query: 'AS1205' }, { signal }, async () => {
    calls++;
    return new Response('limit', { status: 429, headers: { 'retry-after': '120' } });
  });
  assert.equal(calls, 1);
  assert.deepEqual(result, { status: 429, body: { error: 'RIPESTAT_RATE_LIMITED', retryAfterSeconds: 120 } });
});

test('enforces the deadline, parent cancellation and releases the upstream concurrency slot', async () => {
  const wait: typeof fetch = async (_, init) => {
    const caller = init?.signal;
    if (!caller) throw Error('Test signal missing');
    return new Promise((_, reject) => caller.addEventListener('abort', () => reject(caller.reason), { once: true }));
  };
  const controller = new AbortController();
  const requests = Array.from({ length: 4 }, () => runIpAsn({ query: 'AS1205' }, { signal: controller.signal }, wait));
  assert.equal((await runIpAsn({ query: 'AS1205' }, { signal }, wait)).status, 503);
  controller.abort();
  assert.deepEqual((await Promise.all(requests)).map(result => result.status), [499, 499, 499, 499]);
  // AbortSignal.timeout is unref'ed. Keep the test alive until the deadline fires.
  const tick = setTimeout(() => {}, 200);
  try { assert.equal((await runIpAsn({ query: 'AS1205' }, { signal }, wait, 5)).status, 504); }
  finally { clearTimeout(tick); }
  assert.equal((await runIpAsn({ query: 'AS1205' }, { signal }, async () =>
    reply({ type: 'as', resource: '1205', announced: true, holder: 'JKU-LINZ-AS' }))).status, 200);
});
