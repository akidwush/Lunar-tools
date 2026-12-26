import { IMAGE_TYPES, rasterDimensions } from '../remove-bg/raster.ts';

export const IMAGE_LIMIT = 20 * 1024 ** 2;
export const MAX_PIXELS = 32_000_000;
export const MAX_SIDE = 8192;
export const IMAGE_ERROR = 'Pilih JPG, PNG, atau WebP hingga 20 MiB, 32 MP dan 8192 px per sisi.';

export function fitsImage(width: number, height: number) {
  return width > 0 && height > 0 && width * height <= MAX_PIXELS && Math.max(width, height) <= MAX_SIDE;
}

export async function checkImage(file: File) {
  if (!IMAGE_TYPES.includes(file.type) || !file.size || file.size > IMAGE_LIMIT) throw Error(IMAGE_ERROR);
  const header = await (file.type === 'image/jpeg' ? file : file.slice(0, 33)).arrayBuffer();
  const dimensions = rasterDimensions(new DataView(header), file.type);
  if (!dimensions || !fitsImage(...dimensions)) throw Error(IMAGE_ERROR);
}
