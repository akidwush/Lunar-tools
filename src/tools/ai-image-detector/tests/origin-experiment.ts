import { decodeLocalImage } from '../browser-image.ts';
import { analyzeImage, type ImageInput } from '../index.ts';
import { collectEvidence } from '../origin/evidence.ts';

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

async function jpeg(input: ImageInput) {
  const { canvas } = canvasFor(input);
  const flattened = new OffscreenCanvas(input.width, input.height);
  try {
    const context = flattened.getContext('2d', { alpha: false, colorSpace: 'srgb' });
    if (!context) throw new Error('2D canvas unavailable.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, input.width, input.height);
    context.drawImage(canvas, 0, 0);
    return (await decodeLocalImage(await flattened.convertToBlob({ type: 'image/jpeg', quality: 0.55 }))).input;
  } finally {
    canvas.width = canvas.height = flattened.width = flattened.height = 0;
  }
}

export async function measurePilotFile(file: File, cropRightHalf: boolean) {
  const decoded = (await decodeLocalImage(file)).input;
  // The Commons inpainting example is a pair. Only the documented right
  // panel is an edit; do not score the composite as a single edited image.
  const baseline = cropRightHalf ? transform(decoded, true, 1) : decoded;
  const { originalBytes: _original, file: _file, ...withoutMetadata } = baseline;
  const variants = ['original', 'jpeg-recompressed', 'resized', 'metadata-stripped'] as const;
  const measurements = [];
  for (const variant of variants) {
    const image = variant === 'original' ? baseline : variant === 'jpeg-recompressed' ? await jpeg(baseline) :
      variant === 'resized' ? transform(baseline, false, 0.55) : withoutMetadata;
    const report = await analyzeImage(image);
    measurements.push({ variant, evidence: collectEvidence(report), image: report.image,
      engineMs: report.performance.totalMs, estimatedResidentBytes: report.performance.estimatedResidentBytes });
  }
  return measurements;
}
