import { parseMetadata } from '../ai-image-detector/core/metadata.ts';
import { detectImageMime, inputForPuter } from '../ai-image/core/image-files.ts';
import { MAX_PROVIDER_IMAGE_BYTES } from './blueprint-assist.ts';

export const MAX_REFERENCE_BYTES = 8 * 1024 * 1024;
const MAX_SIDE = 4096;
const MAX_PIXELS = 8_000_000;
const SEND_SIDE = 1024;

function checkDimensions(width: number, height: number) {
  if (width < 1 || height < 1 || Math.max(width, height) > MAX_SIDE || width * height > MAX_PIXELS) {
    throw Error('Gambar referensi maksimal 8 MP dan 4096 piksel per sisi.');
  }
}

export async function prepareAssistReference(file: Blob) {
  if (!file.size || file.size > MAX_REFERENCE_BYTES) throw Error('Gambar referensi maksimal 8 MiB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = detectImageMime(bytes);
  if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') {
    throw Error('Gunakan gambar JPG, PNG, atau WebP yang valid.');
  }
  const header = parseMetadata(bytes);
  if (header.state === 'malformed' || !header.dimensions) throw Error('Gambar referensi tidak dapat dibaca.');
  checkDimensions(header.dimensions.width, header.dimensions.height);
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file.slice(0, file.size, mime)); }
  catch { throw Error('Gambar referensi tidak dapat ditampilkan.'); }

  const canvas = document.createElement('canvas');
  try {
    checkDimensions(bitmap.width, bitmap.height);
    const scale = Math.min(1, SEND_SIDE / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw Error('Browser tidak dapat menyiapkan gambar referensi.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob?.type === 'image/jpeg' && blob.size <= MAX_PROVIDER_IMAGE_BYTES) resolve(blob);
        else reject(Error('Gambar referensi tidak dapat disiapkan dalam batas ukuran Puter.'));
      }, 'image/jpeg', 0.85);
    });
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}

export async function inlineAssistReference(blob: Blob) {
  const data = await inputForPuter(blob);
  if (typeof data !== 'string') throw Error('BLUEPRINT_IMAGE');
  return data;
}
