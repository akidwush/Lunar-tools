import { extractPlane, STAGES_PER_PLANE } from './core/feature-extractor.ts';
import { validateInput } from './core/image-validation.ts';
import { parseMetadata } from './core/metadata.ts';
import { readPatch, samplePatches, scanImage } from './core/preprocessing.ts';
import { checkAbort, checkpoint } from './core/resource-budget.ts';
import { featureWriter } from './core/statistics.ts';
import type { AnalysisOptions, AnalysisScale, Feature, ImageInput, LifeReport } from './types.ts';

/** CPU-only numerical analysis, with cooperative task boundaries for Worker cancellation. */
export async function analyzeImage(input: ImageInput, options: AnalysisOptions = {}): Promise<LifeReport> {
  const start = performance.now();
  const { signal, onProgress } = options;
  const resident = validateInput(input, options);
  const originalWidth = input.width, originalHeight = input.height;
  const totalPixels = originalWidth * originalHeight;
  const timings: Record<string, number> = {};
  function recordTime(name: string, started: number) {
    timings[name] = (timings[name] ?? 0) + performance.now() - started;
  }
  function time<T>(name: string, task: () => T): T {
    const started = performance.now();
    const value = task();
    recordTime(name, started);
    return value;
  }

  onProgress?.({ stage: 'validate', completed: 1, total: 1 });
  await checkpoint(signal);
  const colorStarted = performance.now();
  const pixels = await scanImage(input, signal, rows => onProgress?.({ stage: 'color', completed: rows, total: originalHeight }));
  recordTime('color-and-overview', colorStarted);
  onProgress?.({ stage: 'color', completed: originalHeight, total: originalHeight });
  await checkpoint(signal);
  const metadata = time('metadata', () => parseMetadata(input.originalBytes));
  onProgress?.({ stage: 'metadata', completed: 1, total: 1 });
  checkAbort(signal);
  const warnings: string[] = [];
  if (pixels.partial || pixels.transparent) warnings.push('Non-opaque pixels are excluded from spatial neighborhoods.');
  if (metadata.state === 'malformed') warnings.push('Original-file metadata or container headers are malformed.');
  if (metadata.dimensions && (metadata.dimensions.width !== originalWidth || metadata.dimensions.height !== originalHeight)) {
    warnings.push('Decoded and container dimensions disagree. Orientation or editing can change block alignment.');
  }
  if (metadata.exif.orientation && metadata.exif.orientation !== 1) {
    warnings.push('EXIF orientation may change the relationship between decoded pixels and the original block grid.');
  }
  const mime = input.file?.mimeType?.toLowerCase();
  if (mime?.startsWith('image/') && metadata.format !== 'unknown' && mime !== 'image/' + metadata.format) {
    warnings.push('Declared MIME differs from the inspected file signature.');
  }

  const features: Feature[] = [];
  pixels.colors.report(featureWriter(features, 'source'));
  const patches = samplePatches(originalWidth, originalHeight);
  const scales: AnalysisScale[] = [{
    id: 'source', method: 'full-resolution', source: { x: 0, y: 0, width: originalWidth, height: originalHeight },
    width: originalWidth, height: originalHeight, fullyOpaqueSamples: pixels.opaque, scaleX: 1, scaleY: 1,
  }, pixels.overview.scale];
  let completed = 0;
  const total = STAGES_PER_PLANE * (1 + patches.length);
  const step = () => { completed++; onProgress?.({ stage: 'features', completed, total }); };

  await extractPlane(pixels.overview, featureWriter(features, pixels.overview.scale.id), time, step, signal);
  for (const [index, patch] of patches.entries()) {
    checkAbort(signal);
    const detail = time('patch-sampling', () => readPatch(input, patch, index));
    scales.push(detail.scale);
    await extractPlane(detail, featureWriter(features, detail.scale.id), time, step, signal);
  }
  onProgress?.({ stage: 'complete', completed: 1, total: 1 });
  checkAbort(signal);
  return {
    engine: 'LIFE', engineVersion: '0.1.0', phase: 1, classification: 'not_evaluated',
    image: { width: originalWidth, height: originalHeight, format: metadata.format },
    features, metadata, warnings,
    analysisCoverage: { totalPixels, opaquePixels: pixels.opaque, partiallyTransparentPixels: pixels.partial,
      transparentPixels: pixels.transparent, alphaWeightedPixels: pixels.colors.weight, scales },
    performance: { moduleMs: timings, totalMs: performance.now() - start, estimatedResidentBytes: resident },
  };
}
