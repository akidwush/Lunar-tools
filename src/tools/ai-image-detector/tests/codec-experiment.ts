import { analyzeImage, type ImageInput } from '../index.ts';
import { fixture } from './fixtures.ts';
import { robustnessInput, robustnessMetrics } from './robustness.ts';
import type { WorkerResult } from './life-core-fixture.worker.ts';

async function browserRoundTrip(input: ImageInput, format: 'image/png' | 'image/jpeg', quality?: number) {
  const canvas = document.createElement('canvas');
  canvas.width = input.width; canvas.height = input.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw Error('Browser 2D canvas is unavailable.');
  context.putImageData(new ImageData(new Uint8ClampedArray(input.rgba), input.width, input.height), 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(value => value ? resolve(value) : reject(Error('Browser image encoder failed.')), format, quality);
  });
  if (blob.type !== format) throw Error('Browser returned an unexpected image format.');
  const decoded = await createImageBitmap(blob);
  try {
    context.clearRect(0, 0, input.width, input.height);
    context.drawImage(decoded, 0, 0);
    return { width: decoded.width, height: decoded.height,
      rgba: context.getImageData(0, 0, decoded.width, decoded.height).data,
      originalBytes: new Uint8Array(await blob.arrayBuffer()), file: { mimeType: format, byteLength: blob.size } };
  } finally {
    decoded.close();
    canvas.width = canvas.height = 1;
  }
}

export async function runCodecExperiment() {
  const input = robustnessInput();
  const firstPng = await browserRoundTrip(input, 'image/png');
  const png = await browserRoundTrip(firstPng, 'image/png');
  const firstJpeg = await browserRoundTrip(input, 'image/jpeg', 0.94);
  const jpeg = await browserRoundTrip(firstJpeg, 'image/jpeg', 0.5);
  const reports = [];
  for (const [name, bytes] of [['pngReencoded', png], ['jpeg94', firstJpeg], ['jpeg94to50', jpeg]] as const) {
    const report = await analyzeImage(bytes);
    reports.push({ name, format: report.metadata.format, state: report.metadata.state, dimensions: report.metadata.dimensions,
      firstQuantization: report.metadata.jpeg?.quantizationTables[0]?.zigzag[0], bytes: bytes.originalBytes.length,
      metrics: robustnessMetrics(report) });
  }
  return { pngPixelExact: png.rgba.every((value, i) => value === input.rgba[i]), reports };
}

export async function runWorkerParity() {
  const input = fixture('diagonal', 65, 49);
  const local = await analyzeImage(input);
  const transferred = new Uint8ClampedArray(input.rgba);
  const worker = new Worker(new URL('./life-core-fixture.worker.ts', import.meta.url), { type: 'module' });
  try {
    const result = await new Promise<WorkerResult>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<WorkerResult>) => resolve(data);
      worker.onerror = () => reject(Error('LIFE fixture worker failed.'));
      worker.postMessage({ ...input, rgba: transferred }, [transferred.buffer]);
    });
    if (!result.ok) throw Error(result.error);
    const { performance: _local, ...stableLocal } = local;
    const { performance: _worker, ...stableWorker } = result.report;
    return { transferred: transferred.byteLength === 0, same: JSON.stringify(stableWorker) === JSON.stringify(stableLocal) };
  } finally {
    worker.terminate();
  }
}
