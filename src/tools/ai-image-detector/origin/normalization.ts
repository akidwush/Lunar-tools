import { decodeLocalImage } from '../browser-image.ts';
import { type ImageInput } from '../types.ts';

/** The same normalization is used for training and for an offline Worker prediction. */
export async function normalizeProbabilityInput(input: ImageInput, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const inputCanvas = new OffscreenCanvas(input.width, input.height);
  const scale = 512 / Math.max(input.width, input.height);
  const output = new OffscreenCanvas(
    Math.max(1, Math.round(input.width * scale)), Math.max(1, Math.round(input.height * scale)),
  );
  try {
    const source = inputCanvas.getContext('2d', { colorSpace: 'srgb' });
    const destination = output.getContext('2d', { alpha: false, colorSpace: 'srgb' });
    if (!source || !destination) throw Error('Color-managed canvas unavailable.');
    const original = input.rgba;
    const rgba = original instanceof Uint8ClampedArray && original.buffer instanceof ArrayBuffer
      ? new Uint8ClampedArray(original.buffer, original.byteOffset, original.length) : new Uint8ClampedArray(original);
    source.putImageData(new ImageData(rgba, input.width, input.height), 0, 0);
    destination.fillStyle = '#fff';
    destination.fillRect(0, 0, output.width, output.height);
    destination.imageSmoothingQuality = 'high';
    destination.drawImage(inputCanvas, 0, 0, output.width, output.height);
    inputCanvas.width = inputCanvas.height = 0;
    const image = await output.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
    return (await decodeLocalImage(image, signal)).input;
  } finally {
    inputCanvas.width = inputCanvas.height = output.width = output.height = 0;
  }
}
