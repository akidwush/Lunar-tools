export const PLACEHOLDR_ORIGIN = 'https://placeholdr.dev';
export const PROMPT_CHARACTER_LIMIT = 120;
export const MIN_PROMPT_SIDE = 64;
export const MAX_PROMPT_SIDE = 2048;
export const PROMPT_STYLES = {
  photographic: 'Fotografi',
  'digital-art': 'Ilustrasi digital',
  anime: 'Anime',
} as const;
export const PROMPT_SEEDS = [1, 2, 3] as const;

const MAX_IMAGE_BYTES = 16 * 1024 * 1024;
const JOB_TIMEOUT = 60_000;
const MIN_RETRY_DELAY = 5000;
const RASTER_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export type PromptOptions = {
  prompt: string;
  width: number;
  height: number;
  style: string;
  seed: number;
};

function normalizePrompt(text: string) {
  return text.normalize('NFC').toLowerCase().trim().replace(/\s+/gu, ' ');
}

export function countPromptCharacters(text: string) {
  return [...normalizePrompt(text)].length;
}

export function buildPromptUrl({ prompt, width, height, style, seed }: PromptOptions): string {
  const text = normalizePrompt(prompt);
  if (!/[\p{L}\p{N}]/u.test(text)) throw new Error('Masukkan prompt yang berisi huruf atau angka.');
  if ([width, height].some(side => !Number.isInteger(side) || side < MIN_PROMPT_SIDE || side > MAX_PROMPT_SIDE)) {
    throw new Error('Lebar dan tinggi harus 64–2048 px.');
  }
  if (countPromptCharacters(text) > PROMPT_CHARACTER_LIMIT) throw new Error('Prompt maksimal 120 karakter.');
  if (!Object.hasOwn(PROMPT_STYLES, style)) throw new Error('Pilih gaya yang tersedia.');
  if (!Number.isInteger(seed) || seed < 1 || seed > 3) throw new Error('Seed harus 1, 2, atau 3.');
  let encoded: string;
  try {
    encoded = encodeURIComponent(text);
  } catch {
    throw new Error('Prompt berisi karakter yang tidak valid.');
  }
  const query = new URLSearchParams({ style, seed: String(seed) });
  return PLACEHOLDR_ORIGIN + '/' + width + 'x' + height + '/' + encoded + '?' + query.toString();
}

export class PlaceholdrRetryError extends Error {
  readonly retryAt: number;

  constructor(message: string, retryAt: number) {
    super(message);
    this.retryAt = retryAt;
  }
}

function nextMidnightUtc(now: number) {
  const day = new Date(now);
  day.setUTCHours(24, 0, 0, 0);
  return day.getTime();
}

function retryDelay(response: Response, now: number) {
  const value = response.headers.get('retry-after')?.trim() ?? '';
  const delay = /^\d+$/.test(value) ? 1000 * Number(value) : Date.parse(value) - now;
  return Number.isSafeInteger(delay) && now + delay <= 8.64e15 ? Math.max(MIN_RETRY_DELAY, delay) : MIN_RETRY_DELAY;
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
  onPending: (retryAt: number) => void;
  request?: typeof fetch;
  pause?: typeof wait;
  now?: () => number;
};

export async function requestPromptImage(input: PromptOptions, options: RequestOptions) {
  const url = buildPromptUrl(input);
  const { signal, onPending, request = fetch, pause = wait, now = Date.now } = options;
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(JOB_TIMEOUT)]);
  const until = now() + JOB_TIMEOUT;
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
          referrerPolicy: 'origin',
          redirect: 'error',
          signal: attempt,
        });
      } catch {
        attempt.throwIfAborted();
        throw new Error('Placeholdr tidak dapat dijangkau. Coba lagi nanti.');
      }
      const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
      if (response.status === 200 && RASTER_TYPES.has(type)) {
        const blob = await readBlob(response, type, MAX_IMAGE_BYTES, attempt);
        return { blob, url };
      }

      // A 202 may carry a temporary SVG. Only 200 raster bytes are eligible for preview or download.
      void response.body?.cancel().catch(() => {});
      if (response.status === 202) {
        const currentTime = now();
        const delay = retryDelay(response, currentTime);
        if (currentTime + delay >= until) {
          throw new PlaceholdrRetryError('Placeholdr masih memproses gambar.', currentTime + delay);
        }
        onPending(currentTime + delay);
        await pause(delay, deadline);
        continue;
      }
      if (response.status === 429 || response.status === 503) {
        const currentTime = now();
        const daily = response.status === 429 && response.headers.get('x-placeholder-limit')?.trim().toLowerCase() === 'day';
        const retryAt = Math.max(currentTime + retryDelay(response, currentTime), daily ? nextMidnightUtc(currentTime) : 0);
        const message = daily ? 'Kuota harian Placeholdr tercapai.' :
          response.status === 429 ? 'Batas permintaan Placeholdr tercapai.' : 'Placeholdr sedang tidak tersedia.';
        throw new PlaceholdrRetryError(message, retryAt);
      }
      if (response.status === 400) throw new Error('Placeholdr menolak input. Periksa prompt dan ukuran.');
      if (response.status === 401 || response.status === 403) throw new Error('Placeholdr menolak akses.');
      if (response.status !== 200) throw new Error('Placeholdr sedang tidak tersedia.');
      throw new Error('Format gambar dari Placeholdr tidak didukung.');
    }
  } catch (error) {
    if (signal.aborted) signal.throwIfAborted();
    if (deadline.aborted || (error instanceof DOMException && error.name === 'TimeoutError')) {
      throw new Error('Waktu tunggu Placeholdr habis. Coba lagi.');
    }
    throw error;
  }
}
