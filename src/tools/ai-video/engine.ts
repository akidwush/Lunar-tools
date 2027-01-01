import { createOutput } from '../ai-image/core/output-cleanup.ts';
import { providerError } from '../ai-image/core/provider-errors.ts';
import { identity } from '../ai-image/runtime/puter-auth.ts';
import { bounded, record, type PuterSdk } from '../ai-image/runtime/puter-types.ts';
import { buildOptions, MAX_VIDEO, validateReference, VideoError, type VideoRequest } from './options.ts';

export type VideoPhase = 'preparing' | 'generating' | 'reading';
export type VideoResult = { blob: Blob; extension: 'mp4' | 'webm' };
type Context = {
  sdk: PuterSdk;
  accountId: string;
  signal: AbortSignal;
  authorize: (signal: AbortSignal) => Promise<unknown>;
  phase: (phase: VideoPhase) => void;
  warn: () => void;
};

let reserved = false;
const listeners = new Set<() => void>();
export function videoBusy() { return reserved; }
export function subscribeVideo(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function supportsVideo(sdk: PuterSdk) {
  return typeof sdk.ai.txt2vid === 'function' && typeof sdk.fs?.stat === 'function'
    && typeof sdk.fs.read === 'function' && typeof sdk.fs.delete === 'function';
}

export async function videoFile(blob: unknown, expected: number): Promise<VideoResult> {
  if (!(blob instanceof Blob) || blob.size !== expected || !blob.size || blob.size > MAX_VIDEO) {
    throw new VideoError('Berkas hasil Puter tidak lengkap atau melebihi 64 MiB.');
  }
  const head = new Uint8Array(await blob.slice(0, 4096).arrayBuffer());
  const text = new TextDecoder().decode(head);
  // Reject audio-only and image containers with common ISO BMFF brands.
  const brand = String.fromCharCode(...head.subarray(8, 12));
  if (head.length >= 16 && String.fromCharCode(...head.subarray(4, 8)) === 'ftyp' &&
      /^(?:isom|iso[2-9]|mp4[12v]|avc1|dash|MSNV|M4V )$/.test(brand)) {
    return { blob: blob.slice(0, blob.size, 'video/mp4'), extension: 'mp4' };
  }
  if (head[0] === 26 && head[1] === 69 && head[2] === 223 && head[3] === 163 && text.includes('webm')) {
    return { blob: blob.slice(0, blob.size, 'video/webm'), extension: 'webm' };
  }
  throw new VideoError('Puter tidak mengembalikan video MP4 atau WebM yang didukung.');
}

function releaseVideo(result: unknown) {
  if (typeof HTMLVideoElement === 'undefined' || !(result instanceof HTMLVideoElement)) return;
  result.pause();
  const source = result.getAttribute('src');
  result.removeAttribute('src');
  result.load();
  if (source?.startsWith('blob:' + location.origin + '/')) URL.revokeObjectURL(source);
}

export async function generateVideo(request: VideoRequest, context: Context): Promise<VideoResult> {
  if (reserved) throw new VideoError('Permintaan video sebelumnya masih berjalan.');
  reserved = true;
  listeners.forEach(listener => listener());
  try {
    const { sdk, accountId, signal, authorize, phase, warn } = context;
    const fs = sdk.fs;
    const stat = fs?.stat;
    const generate = sdk.ai.txt2vid;
    if (!supportsVideo(sdk) || !fs || !stat || !generate) throw new VideoError('SDK Puter belum mendukung video di sesi ini.');
    const output = createOutput(sdk, 'video');
    if (!output) throw new VideoError('Penyimpanan hasil Puter tidak tersedia.');
    const { prompt, options } = buildOptions(request, output.path);

    async function checkAccount() {
      if ((await identity(sdk))?.id !== accountId) throw new VideoError('Akun Puter berubah. Hubungkan ulang.');
    }
    phase('preparing');
    signal.throwIfAborted();
    if (options.input_reference) await validateReference(options.input_reference);
    signal.throwIfAborted();
    const access = record(await authorize(signal));
    if (access?.allowed !== true) throw new VideoError('Akses Lunar AI Video belum tersedia.');
    await checkAccount();
    signal.throwIfAborted();
    phase('generating');
    let providerResult: unknown;
    try {
      // Never race or retry this promise. The provider job is not cancellable.
      providerResult = await generate.call(sdk.ai, prompt, options);
      signal.throwIfAborted();
      phase('reading');
      await checkAccount();
      signal.throwIfAborted();
      const metadata = record(await bounded(stat.call(fs, output.path, { returnSize: true }), 15_000, 'PUTER_STAT_TIMEOUT'));
      const size = metadata?.size;
      if (typeof size !== 'number' || !Number.isSafeInteger(size) || size <= 0 || size > MAX_VIDEO)
        throw new VideoError('Ukuran berkas hasil belum dapat dipastikan atau melebihi 64 MiB.');
      await checkAccount();
      signal.throwIfAborted();
      const file = await bounded(fs.read(output.path, { offset: 0, byte_count: size }), 45_000, 'PUTER_READ_TIMEOUT');
      signal.throwIfAborted();
      const result = await videoFile(file, size);
      await checkAccount();
      signal.throwIfAborted();
      return result;
    } finally {
      releaseVideo(providerResult);
      const sameAccount = await identity(sdk).then(account => account?.id === accountId, () => false);
      if (!sameAccount || !(await output.remove())) warn();
    }
  } finally {
    reserved = false;
    listeners.forEach(listener => listener());
  }
}

export function videoMessage(value: unknown) {
  if (value instanceof VideoError) return value.message;
  const { status, text } = providerError(value);
  if (status === 402 || /insufficient_funds|subscription_required/.test(text)) return 'Kredit atau allowance Puter tidak mencukupi.';
  if (status === 429 || /rate_limit|concurren/.test(text)) return 'Batas permintaan Puter tercapai. Coba kembali nanti.';
  if (/moderation_flagged|safety|content_policy/.test(text)) return 'Prompt atau gambar ditolak oleh filter keamanan Puter.';
  if (/model not found|model_not_found|unknown_model/.test(text)) return 'Model video ini sedang tidak tersedia di Puter.';
  if (/upstream_timeout/.test(text)) return 'Puter belum menyelesaikan video dalam batas waktu. Periksa penggunaan akun sebelum mencoba lagi.';
  if (/puter_(?:read|stat)_timeout/.test(text)) return 'Pengambilan video melewati batas waktu. Periksa penggunaan Puter sebelum mengirim ulang.';
  if (/access_denied|cannot_write_to_root/.test(text)) return 'Akses tool, sesi Puter, atau izin menyimpan hasil belum tersedia.';
  if (/upstream_bad_request|bad_request|prompt_required|input_too_large/.test(text))
    return 'Pengaturan ditolak oleh Puter. Periksa model, durasi, prompt, dan gambar.';
  return 'Puter belum mengembalikan video. Periksa penggunaan akun sebelum mengirim ulang.';
}
