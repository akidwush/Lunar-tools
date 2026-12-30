import { decodeLocalImage } from '../browser-image.ts';
import { analyzeImage, type ImageInput } from '../index.ts';
import { collectEvidence } from '../origin/evidence.ts';
import type { Variant } from '../origin/evaluation.ts';

function canvasFor(input: ImageInput) {
  const canvas = new OffscreenCanvas(input.width, input.height);
  const context = canvas.getContext('2d', { colorSpace: 'srgb', willReadFrequently: true });
  if (!context) throw new Error('2D canvas unavailable.');
  context.putImageData(new ImageData(new Uint8ClampedArray(input.rgba), input.width, input.height), 0, 0);
  return { canvas, context };
}

function transform(input: ImageInput, right: boolean, scale: number): ImageInput {
  const { canvas } = canvasFor(input);
  const offset = right ? Math.floor(input.width / 2) : 0;
  const width = Math.max(1, Math.round((input.width - offset) * scale));
  const height = Math.max(1, Math.round(input.height * scale));
  const output = new OffscreenCanvas(width, height);
  try {
    const context = output.getContext('2d', { colorSpace: 'srgb', willReadFrequently: true });
    if (!context) throw new Error('2D canvas unavailable.');
    context.imageSmoothingQuality = 'high';
    context.drawImage(canvas, offset, 0, input.width - offset, input.height, 0, 0, width, height);
    return { width, height, rgba: context.getImageData(0, 0, width, height).data };
  } finally {
    canvas.width = canvas.height = output.width = output.height = 0;
  }
}

async function jpeg(input: ImageInput, quality: number) {
  const { canvas } = canvasFor(input);
  const flattened = new OffscreenCanvas(input.width, input.height);
  try {
    const context = flattened.getContext('2d', { alpha: false, colorSpace: 'srgb' });
    if (!context) throw new Error('2D canvas unavailable.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, input.width, input.height);
    context.drawImage(canvas, 0, 0);
    return (await decodeLocalImage(await flattened.convertToBlob({ type: 'image/jpeg', quality }))).input;
  } finally {
    canvas.width = canvas.height = flattened.width = flattened.height = 0;
  }
}

export async function measurePilotFile(file: File, cropRightHalf: boolean) {
  const decoded = (await decodeLocalImage(file)).input;
  // The Commons inpainting example is a pair. Only the documented right
  // panel is an edit; do not score the composite as a single edited image.
  const baseline = cropRightHalf ? transform(decoded, true, 1) : decoded;
  return measureVariants(baseline);
}

export async function measureCorpusFile(file: File, stress: boolean, cropRightHalf = false) {
  const decoded = (await decodeLocalImage(file)).input;
  const native = cropRightHalf ? transform(decoded, true, 1) : decoded;
  const factor = 512 / Math.max(native.width, native.height);
  const canonical = await jpeg(transform(native, false, factor), 0.86);
  if (!stress) return [await measure('original', canonical)];
  return [...await measureVariants(canonical), await measure('native', native)];
}

async function measure(variant: Variant, image: ImageInput) {
  const report = await analyzeImage(image);
  return { variant, evidence: collectEvidence(report), image: report.image,
    engineMs: report.performance.totalMs, estimatedResidentBytes: report.performance.estimatedResidentBytes };
}

async function measureVariants(baseline: ImageInput) {
  const { originalBytes: _original, file: _file, ...withoutMetadata } = baseline;
  return [await measure('original', baseline), await measure('jpeg-recompressed', await jpeg(baseline, 0.55)),
    await measure('resized', transform(baseline, false, 0.55)), await measure('metadata-stripped', withoutMetadata)];
}

/** Corpus measurement follows the product's image normalization before probabilistic scoring. */
export async function measureProbabilityFile(file: File, cropRightHalf = false) {
  const { normalizeProbabilityInput } = await import('../origin/normalization.ts');
  const { rasterSignals } = await import('../origin/probability.ts');
  const decoded = (await decodeLocalImage(file)).input;
  const native = cropRightHalf ? transform(decoded, true, 1) : decoded;
  if (Math.min(native.width, native.height) < 32) return null;
  return rasterSignals(await analyzeImage(await normalizeProbabilityInput(native)));
}
