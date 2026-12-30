import { LifeError, type ImageInput } from './types.ts';
import { parseMetadata } from './core/metadata.ts';
import { checkAbort, LIFE_LIMITS, estimatedResidentBytes } from './core/resource-budget.ts';

export type ImportFailure = 'unsupported-format' | 'invalid-file' | 'animated-image' | 'resource-limit' | 'decoder-unavailable';
const BROWSER_DECODE_LIMIT = 128 * 1024 * 1024;
const PREVIEW_SIDE = 640;

export class ImportError extends Error {
  readonly code: ImportFailure;
  constructor(code: ImportFailure) {
    super(code);
    this.code = code;
  }
}

function pngHasAnimation(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const size = view.getUint32(offset);
    if (size > bytes.length - offset - 12) break;
    if (view.getUint32(offset + 4) === 0x6163544c) return true; // acTL
    offset += size + 12;
  }
  return false;
}

function checkDimensions(width: number, height: number, bytes: number) {
  const pixels = width * height;
  // Decoder bitmap, color-managed canvas and RGBA readback can overlap.
  // Allow for two encoded views and temporary preview surfaces.
  const decodeEstimate = pixels * 12 + 2 * bytes + PREVIEW_SIDE ** 2 * 8;
  if (width < 1 || height < 1 || width > LIFE_LIMITS.maxSide || height > LIFE_LIMITS.maxSide ||
      pixels > LIFE_LIMITS.maxPixels || decodeEstimate > BROWSER_DECODE_LIMIT ||
      estimatedResidentBytes(pixels * 4, bytes, pixels) > LIFE_LIMITS.maxResidentBytes) {
    throw new ImportError('resource-limit');
  }
}

export function inspectImageBytes(bytes: Uint8Array) {
  if (bytes.byteLength === 0) throw new ImportError('invalid-file');
  if (bytes.byteLength > LIFE_LIMITS.maxFileBytes) throw new ImportError('resource-limit');
  const metadata = parseMetadata(bytes);
  if (metadata.format === 'unknown') throw new ImportError('unsupported-format');
  if (metadata.state === 'malformed' || !metadata.dimensions ||
      metadata.issues.some(issue => ['png-chunk-budget', 'jpeg-marker-budget', 'webp-chunk-budget'].includes(issue))) {
    throw new ImportError('invalid-file');
  }
  const { width, height } = metadata.dimensions;
  checkDimensions(width, height, bytes.byteLength);
  if (metadata.webp?.encoding === 'animated' || (metadata.format === 'png' && pngHasAnimation(bytes))) {
    throw new ImportError('animated-image');
  }
  return { width, height, mimeType: 'image/' + metadata.format, orientation: metadata.exif.orientation };
}

function draw(bitmap: ImageBitmap, width: number, height: number, readback: boolean) {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: readback, colorSpace: 'srgb' });
  if (!context) throw new ImportError('decoder-unavailable');
  context.drawImage(bitmap, 0, 0, width, height);
  return { canvas, context };
}

export async function decodeLocalImage(file: Blob, signal?: AbortSignal, withPreview = false):
Promise<{ input: ImageInput; preview?: Blob }> {
  if (file.size === 0) throw new ImportError('invalid-file');
  if (file.size > LIFE_LIMITS.maxFileBytes) throw new ImportError('resource-limit');
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') {
    throw new ImportError('decoder-unavailable');
  }
  checkAbort(signal);
  const bytes = new Uint8Array(await file.arrayBuffer());
  checkAbort(signal);
  const header = inspectImageBytes(bytes);
  let bitmap: ImageBitmap;
  try {
    const image = file.type === header.mimeType ? file : file.slice(0, file.size, header.mimeType);
    bitmap = await createImageBitmap(image, { imageOrientation: 'from-image' });
  } catch {
    checkAbort(signal);
    throw new ImportError('invalid-file');
  }
  try {
    checkAbort(signal);
    const { width, height } = bitmap;
    checkDimensions(width, height, file.size);
    const transpose = (header.orientation ?? 1) >= 5 && (header.orientation ?? 1) <= 8;
    if (!(width === header.width && height === header.height) &&
        !(transpose && width === header.height && height === header.width)) throw new ImportError('invalid-file');
    let preview: Blob | undefined;
    if (withPreview) {
      const scale = Math.min(1, PREVIEW_SIDE / Math.max(width, height));
      const { canvas } = draw(bitmap, Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)), false);
      try { preview = await canvas.convertToBlob({ type: 'image/png' }); }
      finally { canvas.width = canvas.height = 0; }
    }
    checkAbort(signal);
    const { canvas, context } = draw(bitmap, width, height, true);
    try {
      const rgba = context.getImageData(0, 0, width, height, { colorSpace: 'srgb' }).data;
      return { input: { width, height, rgba, originalBytes: bytes, file: { mimeType: header.mimeType, byteLength: file.size } }, preview };
    } finally {
      canvas.width = canvas.height = 0;
    }
  } finally {
    bitmap.close();
  }
}

export function importFailure(error: unknown): ImportFailure | 'cancelled' | 'failed' {
  if (error instanceof ImportError) return error.code;
  if (error instanceof LifeError) {
    if (error.code === 'ABORTED') return 'cancelled';
    if (error.code === 'RESOURCE_LIMIT') return 'resource-limit';
  }
  return 'failed';
}
