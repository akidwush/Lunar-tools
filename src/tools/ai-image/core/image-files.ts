import { parseMetadata } from '../../ai-image-detector/core/metadata.ts';
import type { PuterInput } from '../runtime/puter-types.ts';
import { ImageToolError } from './provider-errors.ts';

const MiB = 1024 ** 2;
export const MAX_REFERENCE_BYTES = 15 * MiB;
export const MAX_TOTAL_BYTES = 32 * MiB;
export const MAX_OUTPUT_BYTES = 32 * MiB;
const MAX_SIDE = 8192;
const MAX_PIXELS = 16_777_216;
const MAX_LOCAL_BYTES = 192 * MiB;
const INVALID_IMAGE = 'Gambar tidak valid atau formatnya tidak didukung.';

export const extensions = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/heic': 'heic',
} as const;
type ImageMime = keyof typeof extensions;
export type PreparedImage = {
  blob: Blob;
  mime: ImageMime;
  width: number;
  height: number;
};

const ascii = (view: Uint8Array, offset: number, length: number) => String.fromCharCode(...view.subarray(offset, offset + length));

export function detectImageMime(bytes: Uint8Array): ImageMime | undefined {
  if (ascii(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (/^GIF8[79]a$/.test(ascii(bytes, 0, 6))) return 'image/gif';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'image/webp';
  if (ascii(bytes, 4, 4) !== 'ftyp' || bytes.length < 16) return undefined;
  const length = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
  const brands = [ascii(bytes, 8, 4)];
  for (let i = 16; i + 4 <= Math.min(length, bytes.length); i += 4) brands.push(ascii(bytes, i, 4));
  if (brands.some(brand => brand === 'avif' || brand === 'avis')) return 'image/avif';
  if (brands.some(brand => ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand))) return 'image/heic';
}

function checkDimensions(width: number, height: number, bytes: number) {
  if (!width || !height) throw new ImageToolError(INVALID_IMAGE);
  if (Math.max(width, height) > MAX_SIDE || width * height > MAX_PIXELS || width * height * 12 + 2 * bytes > MAX_LOCAL_BYTES) {
    throw new ImageToolError('Dimensi gambar melampaui batas memori perangkat.');
  }
}

async function inspect(blob: Blob, limit: number) {
  if (!blob.size || blob.size > limit) throw new ImageToolError('Ukuran file gambar melampaui batas.');
  const header = new Uint8Array(await blob.slice(0, 256 * 1024).arrayBuffer());
  const mime = detectImageMime(header);
  if (!mime) throw new ImageToolError(INVALID_IMAGE);
  if (mime === 'image/gif') {
    if (header.length < 10) throw new ImageToolError(INVALID_IMAGE);
    checkDimensions(header[6] + 256 * header[7], header[8] + 256 * header[9], blob.size);
  } else if (mime === 'image/avif' || mime === 'image/heic') {
    const view = new DataView(header.buffer);
    let found = false;
    // ispe is the ISO-BMFF image spatial extent property. Inspect the bounded header before decoding.
    for (let offset = 4; offset + 16 <= header.length; offset++) {
      if (header[offset] !== 105 || view.getUint32(offset) !== 0x69737065 ||
          view.getUint32(offset - 4) !== 20 || view.getUint32(offset + 4) !== 0) continue;
      checkDimensions(view.getUint32(offset + 8), view.getUint32(offset + 12), blob.size);
      found = true;
    }
    if (!found) throw new ImageToolError('Dimensi AVIF atau HEIC tidak dapat diperiksa dengan aman.');
  } else {
    // Use this caller's validated file cap and keep LIFE's default limit for its own analysis.
    const data = parseMetadata(new Uint8Array(await blob.arrayBuffer()), limit);
    if (!data.dimensions || data.state === 'malformed') throw new ImageToolError(INVALID_IMAGE);
    checkDimensions(data.dimensions.width, data.dimensions.height, blob.size);
  }
  return { blob: blob.type === mime ? blob : blob.slice(0, blob.size, mime), mime };
}

async function decode<T>(blob: Blob, use: (drawable: CanvasImageSource, width: number, height: number) => Promise<T>) {
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await createImageBitmap(blob);
    } catch {
      // HTMLImageElement can decode some formats unavailable through ImageBitmap.
    }
    if (bitmap) {
      try { return await use(bitmap, bitmap.width, bitmap.height); }
      finally { bitmap.close(); }
    }
  }
  const url = URL.createObjectURL(blob);
  const image = new Image();
  try {
    image.src = url;
    try { await image.decode(); }
    catch { throw new ImageToolError(INVALID_IMAGE); }
    return await use(image, image.naturalWidth, image.naturalHeight);
  } finally {
    image.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}

export async function prepareReference(file: Blob): Promise<PreparedImage> {
  const input = await inspect(file, MAX_REFERENCE_BYTES);
  return decode(input.blob, async (drawable, width, height) => {
    checkDimensions(width, height, input.blob.size);
    if (input.mime === 'image/png' || input.mime === 'image/webp') return { ...input, width, height };
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    try {
      const context = canvas.getContext('2d');
      if (!context) throw new ImageToolError('Browser tidak dapat menyiapkan gambar referensi.');
      context.drawImage(drawable, 0, 0);
      const output = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => blob?.type === 'image/webp' ? resolve(blob) :
          reject(new ImageToolError('Browser tidak dapat mengubah gambar ke WebP.')), 'image/webp', 0.95);
      });
      if (output.size > MAX_REFERENCE_BYTES) throw new ImageToolError('Hasil persiapan referensi melebihi 15 MiB.');
      return { blob: output, mime: 'image/webp', width, height };
    } finally {
      canvas.width = canvas.height = 0;
    }
  });
}

export async function validateOutput(blob: Blob): Promise<PreparedImage> {
  const input = await inspect(blob, MAX_OUTPUT_BYTES);
  return decode(input.blob, async (_drawable, width, height) => {
    checkDimensions(width, height, input.blob.size);
    return { ...input, width, height };
  });
}

export async function inputForPuter(blob: Blob): Promise<PuterInput> {
  // The current SDK stages Blob inputs itself. Keep small inputs inline like the source.
  if (blob.size > MiB) return blob;
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new ImageToolError(INVALID_IMAGE));
    reader.onerror = () => reject(new ImageToolError(INVALID_IMAGE));
    reader.readAsDataURL(blob);
  });
}

export function checkReferenceBytes(files: readonly Blob[]) {
  if (files.some(file => !file.size || file.size > MAX_REFERENCE_BYTES) ||
      files.reduce((total, file) => total + file.size, 0) > MAX_TOTAL_BYTES) {
    throw new ImageToolError('Batas referensi 15 MiB per gambar dan 32 MiB total.');
  }
}
