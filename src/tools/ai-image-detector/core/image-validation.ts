import { LifeError, type AnalysisOptions, type ImageInput } from '../types.ts';
import { LIFE_LIMITS, checkAbort, estimatedResidentBytes } from './resource-budget.ts';

function ordinaryBuffer(view: Uint8Array | Uint8ClampedArray) {
  const buffer = view.buffer;
  return buffer instanceof ArrayBuffer && !('resizable' in buffer && buffer.resizable === true);
}

export function validateInput(input: ImageInput, options: AnalysisOptions) {
  checkAbort(options.signal);
  if (!input || !Number.isSafeInteger(input.width) || !Number.isSafeInteger(input.height) ||
      input.width <= 0 || input.height <= 0) {
    throw new LifeError('INVALID_DIMENSIONS', 'Width and height must be positive safe integers.');
  }
  const { width, height, rgba, originalBytes, file } = input;
  if (width > LIFE_LIMITS.maxSide || height > LIFE_LIMITS.maxSide || width > LIFE_LIMITS.maxPixels / height) {
    throw new LifeError('RESOURCE_LIMIT', 'Image exceeds the pixel or side limit.');
  }
  const count = width * height;
  if (!(rgba instanceof Uint8Array || rgba instanceof Uint8ClampedArray) ||
      !ordinaryBuffer(rgba) || rgba.byteLength !== count * 4) {
    throw new LifeError('INVALID_PIXELS', 'Expected an exact-length RGBA8 view on a fixed, non-shared buffer.');
  }
  if (originalBytes !== undefined && (!(originalBytes instanceof Uint8Array) ||
      !ordinaryBuffer(originalBytes) || originalBytes.length === 0)) {
    throw new LifeError('INVALID_FILE', 'Expected a nonempty, fixed byte view of the original file.');
  }
  if (file !== undefined && (!file || typeof file !== 'object' ||
      (file.byteLength !== undefined && (!Number.isSafeInteger(file.byteLength) || file.byteLength <= 0 ||
        (originalBytes !== undefined && file.byteLength !== originalBytes.length))) ||
      (file.mimeType !== undefined && (typeof file.mimeType !== 'string' || file.mimeType.length > 100 ||
        !/^[\w.+-]+\/[\w.+-]+$/.test(file.mimeType))))) {
    throw new LifeError('INVALID_FILE', 'Original file hints are invalid or inconsistent.');
  }
  if ((originalBytes?.byteLength ?? 0) > LIFE_LIMITS.maxFileBytes) {
    throw new LifeError('RESOURCE_LIMIT', 'Original file bytes exceed the parser limit.');
  }
  const resident = estimatedResidentBytes(rgba.buffer.byteLength,
    originalBytes && originalBytes.buffer !== rgba.buffer ? originalBytes.buffer.byteLength : 0, count);
  const requested = options.memoryLimitBytes ?? LIFE_LIMITS.maxResidentBytes;
  if (!Number.isSafeInteger(requested) || requested <= 0 ||
      resident > Math.min(requested, LIFE_LIMITS.maxResidentBytes)) {
    throw new LifeError('RESOURCE_LIMIT', 'Configured memory budget cannot hold this analysis.');
  }
  return resident;
}
