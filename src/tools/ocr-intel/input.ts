import { IMAGE_TYPES, rasterDimensions } from '../remove-bg/raster.ts';

export const OCR_TIMEOUT_MS = 60_000;
export const MAX_OCR_BYTES = 10 * 1024 ** 2;
export const MAX_OCR_SIDE = 4096;
export const MAX_OCR_PIXELS = 6_000_000;

export const OCR_LANGUAGE_LABELS = {
  ind: 'Indonesia',
  eng: 'Inggris',
  'ind+eng': 'Indonesia dan Inggris',
} as const;
export type OcrLanguage = keyof typeof OCR_LANGUAGE_LABELS;

export function isOcrLanguage(value: string): value is OcrLanguage {
  return Object.hasOwn(OCR_LANGUAGE_LABELS, value);
}

export function fitsOcrImage(width: number, height: number) {
  return Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0
    && Math.max(width, height) <= MAX_OCR_SIDE && width * height <= MAX_OCR_PIXELS;
}

export async function readOcrImage(file: File) {
  if (!IMAGE_TYPES.includes(file.type) || file.size === 0) throw Error('Pilih gambar JPG, PNG, atau WebP yang valid.');
  if (file.size > MAX_OCR_BYTES) throw Error('Ukuran file maksimal 10 MiB.');
  const header = file.type === 'image/jpeg' ? file : file.slice(0, 33);
  const dimensions = rasterDimensions(new DataView(await header.arrayBuffer()), file.type);
  if (!dimensions || dimensions.some((side) => side <= 0)) throw Error('Gambar tidak dapat dibaca.');
  if (!fitsOcrImage(...dimensions)) throw Error('Gunakan gambar hingga 6 MP dan 4096 px per sisi.');
  return { file, width: dimensions[0], height: dimensions[1] };
}
