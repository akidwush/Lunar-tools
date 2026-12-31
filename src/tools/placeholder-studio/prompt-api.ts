export const PLACEHOLDR_ORIGIN = 'https://placeholdr.dev';
export const PROMPT_WORD_LIMIT = 1000;
export const PROMPT_STYLES = {
  photographic: 'Fotografi',
  artistic: 'Artistik',
  anime: 'Anime',
  'oil-painting': 'Lukisan minyak',
  '3d-render': 'Render 3D',
  cartoon: 'Kartun',
} as const;
export const PROMPT_SEEDS = [1, 2, 3] as const;

const MAX_PROMPT_URL = 8192;
const MAX_IMAGE_BYTES = 16 * 1024 * 1024;
const MAX_STATUS_BYTES = 64 * 1024;
const BACKOFF = [1500, 2000, 3000, 4000, 5000] as const;
const RASTER_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif']);

export type PromptOptions = {
  prompt: string;
  width: number;
  height: number;
  style: string;
  seed: number;
};

export function countPromptWords(text: string) {
  return text.trim().match(/\S+/gu)?.length ?? 0;
}

export function buildPromptUrl({ prompt, width, height, style, seed }: PromptOptions): string {
  const text = prompt.trim();
  if (!text) throw new Error('Masukkan prompt terlebih dahulu.');
  if ([width, height].some(side => !Number.isInteger(side) || side < 128 || side > 2048)) {
    throw new Error('Lebar dan tinggi harus 128–2048 px.');
  }
  if (countPromptWords(text) > PROMPT_WORD_LIMIT) throw new Error('Prompt maksimal 1.000 kata.');
  if (!Object.hasOwn(PROMPT_STYLES, style)) throw new Error('Pilih gaya yang tersedia.');
  if (!Number.isInteger(seed) || seed < 1 || seed > 3) throw new Error('Seed harus 1, 2, atau 3.');
  if (text === '.' || text === '..') throw new Error('Masukkan deskripsi gambar.');
  let encoded: string;
  try {
    encoded = encodeURIComponent(text);
  } catch {
    throw new Error('Prompt berisi karakter yang tidak valid.');
  }
  const query = new URLSearchParams({ style, seed: String(seed) });
  const url = PLACEHOLDR_ORIGIN + '/' + width + 'x' + height + '/' + encoded + '?' + query.toString();
  if (url.length > MAX_PROMPT_URL) throw new Error('URL prompt terlalu panjang. Persingkat deskripsi.');
  return url;
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', cancel, { once: true });
  });
}

async function readBlob(response: Response, type: string, limit: number, signal: AbortSignal) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Placeholdr tidak mengirim gambar.');
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    if (Number(response.headers.get('content-length')) > limit) {
      throw new Error('Respons Placeholdr melampaui batas ukuran.');
    }
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error('Respons Placeholdr melampaui batas ukuran.');
      chunks.push(new Uint8Array(value));
    }
    if (!size) throw new Error('Placeholdr tidak mengirim gambar.');
    return new Blob(chunks, { type });
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    reader.releaseLock();
  }
}

type RequestOptions = {
  signal: AbortSignal;
  onPending: () => void;
  request?: typeof fetch;
  pause?: typeof wait;
};

export async function requestPromptImage(input: PromptOptions, options: RequestOptions) {
  const url = buildPromptUrl(input);
  const { signal, onPending, request = fetch, pause = wait } = options;
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(60_000)]);
  let attempts = 0;
  try {
    for (;;) {
      deadline.throwIfAborted();
      const attempt = AbortSignal.any([deadline, AbortSignal.timeout(12_000)]);
      let response: Response;
      try {
        response = await request(url, {
          method: 'GET',
          mode: 'cors',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          cache: 'no-store',
          redirect: 'error',
          signal: attempt,
        });
      } catch {
        attempt.throwIfAborted();
        throw new Error('Placeholdr tidak dapat dijangkau. Coba lagi nanti.');
      }
      const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
      if (!response.ok || !RASTER_TYPES.has(type) && type !== 'image/svg+xml') {
        void response.body?.cancel().catch(() => {});
        if (response.status === 429) throw new Error('Batas permintaan Placeholdr tercapai. Coba lagi nanti.');
        if (response.status === 401 || response.status === 403) throw new Error('Placeholdr menolak akses.');
        if (!response.ok) throw new Error('Placeholdr sedang tidak tersedia.');
        throw new Error('Format gambar dari Placeholdr tidak didukung.');
      }
      if (RASTER_TYPES.has(type)) {
        const blob = await readBlob(response, type, MAX_IMAGE_BYTES, attempt);
        return { blob, url };
      }
      // The donor sends an SVG status card while a prompt is processing.
      // Never render or download untrusted SVG returned by this provider.
      const svg = await (await readBlob(response, type, MAX_STATUS_BYTES, attempt)).text();
      if (!/<svg[\s>]/i.test(svg) || !/\b(?:generating|processing|pending)\b/i.test(svg)) {
        throw new Error('Placeholdr belum mengirim hasil gambar raster.');
      }
      onPending();
      const step = BACKOFF[Math.min(attempts, BACKOFF.length - 1)];
      attempts += 1;
      await pause(step, deadline);
    }
  } catch (error) {
    if (signal.aborted) signal.throwIfAborted();
    if (deadline.aborted || (error instanceof DOMException && error.name === 'TimeoutError')) {
      throw new Error('Waktu tunggu Placeholdr habis. Coba lagi.');
    }
    throw error;
  }
}
