import { bounded, record, type PuterSdk } from '../runtime/puter-types.ts';
import { MAX_OUTPUT_BYTES } from './image-files.ts';
import { ImageToolError } from './provider-errors.ts';

export class ResultSourceError extends ImageToolError {}

export function resultSource(raw: unknown, origin: string) {
  const value = record(raw)?.src;
  if (typeof value !== 'string' || value.length > Math.ceil(MAX_OUTPUT_BYTES * 4 / 3) + 64) {
    throw new ResultSourceError('Sumber hasil Puter tidak valid atau terlalu besar.');
  }
  if (/^data:image\/(?:png|jpeg|webp|gif|avif|heic);base64,/i.test(value)) return value;
  if (value.length <= 8192) {
    try {
      const url = new URL(value);
      if (url.protocol === 'blob:' && url.origin === origin) return url.href;
      // Reject credentials, private host spellings and literal addresses before Puter CORS relay.
      if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
          /\.[a-z]{2,63}$/i.test(url.hostname) && !/\.(?:local|localhost|internal|test|onion)$/i.test(url.hostname)) return url.href;
    } catch {
      // Invalid URL is handled with a public error below.
    }
  }
  throw new ResultSourceError('URL hasil dari Puter tidak didukung.');
}

export async function readBounded(response: unknown, signal: AbortSignal, limit = MAX_OUTPUT_BYTES) {
  if (!(response instanceof Response) || !response.ok || !response.body) {
    throw new ResultSourceError('Gambar hasil tidak dapat diambil dari Puter.');
  }
  const length = response.headers.get('content-length');
  if (length && Number(length) > limit) {
    void response.body.cancel().catch(() => {});
    throw new ResultSourceError('Ukuran gambar hasil melebihi batas workspace.');
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const stop = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', stop, { once: true });
  let size = 0;
  try {
    for (;;) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        stop();
        throw new ResultSourceError('Ukuran gambar hasil melebihi batas workspace.');
      }
      chunks.push(new Uint8Array(value));
    }
    return new Blob(chunks, { type: response.headers.get('content-type') ?? '' });
  } finally {
    signal.removeEventListener('abort', stop);
    reader.releaseLock();
  }
}

export async function fetchResultBlob(url: string, sdk: PuterSdk, signal: AbortSignal, nativeFetch = fetch) {
  const timed = AbortSignal.any([signal, AbortSignal.timeout(25_000)]);
  let response: unknown;
  try {
    response = await nativeFetch(url, { credentials: 'omit', redirect: 'error', signal: timed, referrerPolicy: 'no-referrer' });
  } catch (error) {
    if (timed.aborted || !(error instanceof TypeError) || !url.startsWith('https://') || typeof sdk.net?.fetch !== 'function') throw error;
    response = await bounded(sdk.net.fetch(url, { signal: timed, redirect: 'error' }), 25_000, 'PUTER_DOWNLOAD_TIMEOUT');
  }
  return readBounded(response, timed);
}

export async function materialize(sdk: PuterSdk, generated: unknown, path: string | undefined, signal: AbortSignal) {
  if (path && typeof sdk.fs?.read === 'function') {
    try {
      const blob = await bounded(sdk.fs.read(path), 15_000, 'PUTER_READ_TIMEOUT');
      if (blob instanceof Blob && blob.size && blob.size <= MAX_OUTPUT_BYTES) return blob;
    } catch {
      signal.throwIfAborted();
    }
  }
  return fetchResultBlob(resultSource(generated, location.origin), sdk, signal);
}

export function releaseProviderUrl(generated: unknown) {
  const src = record(generated)?.src;
  if (typeof src === 'string' && src.startsWith('blob:' + location.origin + '/')) URL.revokeObjectURL(src);
  if (typeof Image !== 'undefined' && generated instanceof Image) generated.removeAttribute('src');
}
