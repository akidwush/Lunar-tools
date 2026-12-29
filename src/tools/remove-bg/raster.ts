export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_BYTES = 15 * 1024 ** 2;
export const MAX_IMAGE_PIXELS = 3_000_000;
export const MAX_IMAGE_SIDE = 8192;
export const MAX_SOURCE_PIXELS = 16_000_000;
export const MODEL_SIDE = 320;

export const IMAGE_ERROR = 'Pilih JPG, PNG, atau WebP yang valid.';
const SIZE_ERROR = 'Gunakan gambar hingga 16 MP, 15 MiB, dan 8192 px per sisi.';

export function validSourceSize(width: number, height: number) {
  return width > 0 && height > 0 && Math.max(width, height) <= MAX_IMAGE_SIDE &&
    width * height <= MAX_SOURCE_PIXELS;
}

export function processingSize(width: number, height: number): [number, number] {
  if (width * height <= MAX_IMAGE_PIXELS) return [width, height];
  const scale = Math.sqrt(MAX_IMAGE_PIXELS / (width * height));
  return [Math.floor(width * scale), Math.floor(height * scale)];
}

export function modelInput(rgba: Uint8ClampedArray) {
  const pixels = MODEL_SIDE ** 2;
  const tensor = new Float32Array(3 * pixels);
  let maximum = 1;
  for (let i = 0; i < rgba.length; i += 4) maximum = Math.max(maximum, rgba[i], rgba[i + 1], rgba[i + 2]);

  const means = [0.485, 0.456, 0.406];
  const deviations = [0.229, 0.224, 0.225];
  for (let channel = 0; channel < 3; channel++) {
    for (let i = 0; i < pixels; i++) {
      tensor[channel * pixels + i] = (rgba[i * 4 + channel] / maximum - means[channel]) / deviations[channel];
    }
  }
  return tensor;
}

export function matte(values: Float32Array) {
  if (values.length !== MODEL_SIDE ** 2) throw new Error('Ukuran mask model tidak valid.');
  let low = Infinity;
  let high = -Infinity;
  for (const value of values) {
    if (!Number.isFinite(value)) throw new Error('Mask model tidak valid.');
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  if (high - low < 1e-6) throw new Error('Model tidak dapat memisahkan subjek pada gambar ini.');
  const rgba = new Uint8ClampedArray(values.length * 4);
  for (let i = 0; i < values.length; i++) rgba[i * 4 + 3] = (values[i] - low) / (high - low) * 255;
  return rgba;
}

export function rasterDimensions(data: DataView, type: string): [number, number] | undefined {
  if (type === 'image/png' && data.byteLength >= 33 &&
      data.getUint32(0) === 0x89504e47 && data.getUint32(4) === 0x0d0a1a0a &&
      data.getUint32(8) === 13 && data.getUint32(12) === 0x49484452) {
    return [data.getUint32(16), data.getUint32(20)];
  }
  if (type === 'image/webp' && data.byteLength >= 30 &&
      data.getUint32(0) === 0x52494646 && data.getUint32(8) === 0x57454250) {
    const chunk = data.getUint32(12);
    if (chunk === 0x56503858) {
      const u24 = (offset: number) => data.getUint16(offset, true) + data.getUint8(offset + 2) * 65_536;
      return [1 + u24(24), 1 + u24(27)];
    }
    if (chunk === 0x56503820 && data.getUint16(23) === 0x9d01 && data.getUint8(25) === 0x2a) {
      return [data.getUint16(26, true) & 0x3fff, data.getUint16(28, true) & 0x3fff];
    }
    if (chunk === 0x5650384c && data.getUint8(20) === 0x2f) {
      const dimensions = data.getUint32(21, true);
      return [1 + (dimensions & 0x3fff), 1 + ((dimensions >>> 14) & 0x3fff)];
    }
  }
  if (type === 'image/jpeg' && data.byteLength >= 4 && data.getUint16(0) === 0xffd8) {
    let offset = 2;
    while (offset + 4 <= data.byteLength && data.getUint8(offset++) === 0xff) {
      while (offset < data.byteLength && data.getUint8(offset) === 0xff) offset++;
      if (offset + 3 > data.byteLength) break;
      const marker = data.getUint8(offset++);
      if (marker === 0xd9 || marker === 0xda) break;
      const size = data.getUint16(offset);
      if (size < 2 || offset + size > data.byteLength) break;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && size >= 8) {
        return [data.getUint16(offset + 5), data.getUint16(offset + 3)];
      }
      offset += size;
    }
  }
}

export async function checkRasterFile(file: File) {
  if (!IMAGE_TYPES.includes(file.type) || !file.size) throw Error(IMAGE_ERROR);
  if (file.size > MAX_IMAGE_BYTES) throw Error(SIZE_ERROR);
  const header = await (file.type === 'image/jpeg' ? file : file.slice(0, 33)).arrayBuffer();
  const dimensions = rasterDimensions(new DataView(header), file.type);
  if (!dimensions || dimensions[0] < 1 || dimensions[1] < 1) throw Error(IMAGE_ERROR);
  if (!validSourceSize(...dimensions)) throw Error(SIZE_ERROR);
  return dimensions;
}
