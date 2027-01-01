import { lookupInput, matchingPrefix, publicAsn, type Lookup } from './input.ts';

const UPSTREAM = 'https://stat.ripe.net';
const MAX_BYTES = 64 * 1024;
const MAX_ORIGINS = 16;
let active = 0;

function record(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {};
}

async function readData(response: Response) {
  if (!response.body) throw Error('RIPESTAT_EMPTY');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let json = '';
  try {
    if (Number(response.headers.get('content-length')) > MAX_BYTES) throw Error('RIPESTAT_TOO_LARGE');
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) throw Error('RIPESTAT_TOO_LARGE');
      json += decoder.decode(value, { stream: true });
    }
    const envelope = record(JSON.parse(json + decoder.decode()));
    if (envelope.status !== 'ok') throw Error('RIPESTAT_INVALID');
    return record(envelope.data);
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function holder(value: unknown) {
  return typeof value === 'string' ? value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, 180) || null : null;
}

function normalize(data: Record<string, unknown>, input: Lookup) {
  if (typeof data.announced !== 'boolean') throw Error('RIPESTAT_INVALID');
  const base = { resource: input.resource, announced: data.announced, provider: 'RIPEstat' };
  if (input.kind === 'asn') {
    if (data.type !== 'as' || publicAsn(data.resource) !== input.asn) throw Error('RIPESTAT_INVALID');
    return { ...base, kind: input.kind, asn: input.asn, operator: holder(data.holder) };
  }
  if (data.type !== 'prefix' || !Array.isArray(data.asns) || !matchingPrefix(data.resource, input)) {
    throw Error('RIPESTAT_INVALID');
  }
  const origins = new Map<number, string | null>();
  for (const value of data.asns) {
    const entry = record(value);
    const asn = publicAsn(entry.asn);
    if (asn !== undefined && !origins.has(asn)) origins.set(asn, holder(entry.holder));
  }
  if (data.announced && origins.size === 0) throw Error('RIPESTAT_INVALID');
  return { ...base, kind: input.kind, prefix: data.resource, originsTruncated: origins.size > MAX_ORIGINS,
    origins: [...origins].slice(0, MAX_ORIGINS).map(([asn, operator]) => ({ asn, operator })) };
}

function error(status: number, code: string) {
  return { status, body: { error: code } };
}

export async function runIpAsn(body: Record<string, unknown>, { signal }: { signal: AbortSignal },
  fetcher: typeof fetch = fetch, timeoutMs = 8000) {
  const input = Object.keys(body).length === 1 ? lookupInput(body.query) : undefined;
  if (!input) return error(400, 'INVALID_PUBLIC_NETWORK_RESOURCE');
  if (signal.aborted) return error(499, 'CANCELLED');
  if (active >= 4) return error(503, 'RIPESTAT_BUSY');

  const deadline = AbortSignal.timeout(timeoutMs);
  const url = new URL(input.kind === 'ip' ? '/data/prefix-overview/data.json' : '/data/as-overview/data.json', UPSTREAM);
  url.searchParams.set('resource', input.resource);
  url.searchParams.set('sourceapp', 'lunar-tools');
  if (input.kind === 'ip') url.searchParams.set('max_related', '0');

  active++;
  try {
    const response = await fetcher(url, {
      redirect: 'error', headers: { Accept: 'application/json' }, signal: AbortSignal.any([signal, deadline]),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      if (response.status === 429) {
        const retry = response.headers.get('retry-after');
        const retryAfterSeconds = retry === null ? 0 : /^\d+$/.test(retry)
          ? Number(retry) : Math.ceil((Date.parse(retry) - Date.now()) / 1000);
        return { status: 429, body: { error: 'RIPESTAT_RATE_LIMITED',
          retryAfterSeconds: Number.isSafeInteger(retryAfterSeconds) && retryAfterSeconds > 0 ? retryAfterSeconds : null } };
      }
      return error(502, 'RIPESTAT_UNAVAILABLE');
    }
    return { status: 200, body: normalize(await readData(response), input) };
  } catch {
    if (signal.aborted) return error(499, 'CANCELLED');
    return deadline.aborted ? error(504, 'RIPESTAT_TIMEOUT') : error(502, 'RIPESTAT_UNAVAILABLE');
  } finally {
    active--;
  }
}
