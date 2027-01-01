import { checkRasterFile } from '../remove-bg/raster.ts';

export const MAX_PROMPT = 1800;
export const MAX_REFERENCE = 5 * 1024 ** 2;
export const MAX_VIDEO = 64 * 1024 ** 2;
export const SLOW_REQUEST_MS = 120_000;

export const models = {
  wan: { name: 'Wan 2.7', durations: Array.from({ length: 14 }, (_, index) => index + 2), defaultSeconds: 5 },
  'veo-lite': { name: 'Veo 3.1 Lite', durations: [4, 6, 8], defaultSeconds: 4 },
  veo: { name: 'Veo 3.1', durations: [4, 6, 8], defaultSeconds: 4 },
} as const;
export type VideoModel = keyof typeof models;
export type VideoMode = 'text' | 'image';
export type Resolution = '720p' | '1080p';
export type Aspect = '9:16' | '16:9';

const veoRoutes = {
  'veo-lite': 'togetherai:google/veo-3.1-lite',
  veo: 'togetherai:google/veo-3.1',
} as const;
const sizes = {
  '720p': { '9:16': '720x1280', '16:9': '1280x720' },
  '1080p': { '9:16': '1080x1920', '16:9': '1920x1080' },
} as const;

export type VideoRequest = {
  prompt: string;
  mode: VideoMode;
  model: VideoModel;
  seconds: number;
  resolution: Resolution;
  aspect: Aspect;
  reference?: File;
};

export class VideoError extends Error {}

export function buildOptions(request: VideoRequest, path: string) {
  const { model, mode, seconds, resolution, aspect, reference, prompt } = request;
  const text = prompt.trim();
  if (!text || text.length > MAX_PROMPT) throw new VideoError('Masukkan prompt hingga 1800 karakter.');
  const supported: readonly number[] = models[model].durations;
  if (!supported.includes(seconds)) throw new VideoError('Durasi ini tidak didukung oleh model.');
  if (mode === 'image' && !reference) throw new VideoError('Pilih gambar untuk frame pertama.');
  const route = model === 'wan' ? `togetherai:wan-ai/wan2.7-${mode === 'text' ? 't2v' : 'i2v'}` : veoRoutes[model];
  return {
    prompt: text,
    options: {
      model: route, seconds, puter_output_path: path,
      ...(model === 'wan' && { size: sizes[resolution][aspect] }),
      ...(mode === 'image' && { input_reference: reference }),
    },
  };
}

const validatedReference = new WeakSet<File>();

export async function validateReference(file: File) {
  if (validatedReference.has(file)) return;
  if (file.size > MAX_REFERENCE) throw new VideoError('Gambar referensi maksimal 5 MiB.');
  const [width, height] = await checkRasterFile(file).catch(() => {
    throw new VideoError('Gunakan gambar JPG, PNG, atau WebP yang valid.');
  });
  if (Math.max(width, height) > 4096 || width * height > 8_000_000)
    throw new VideoError('Gambar referensi maksimal 8 MP dan 4096 piksel per sisi.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new VideoError('Gambar referensi tidak dapat dibuka. Pilih file lain.');
  });
  try {
    if (Math.max(bitmap.width, bitmap.height) > 4096 || bitmap.width * bitmap.height > 8_000_000)
      throw new VideoError('Gambar referensi melampaui batas dimensi.');
    validatedReference.add(file);
  } finally {
    bitmap.close();
  }
}
