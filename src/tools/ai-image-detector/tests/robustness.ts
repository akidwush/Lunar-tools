import { analyzeImage, type ImageInput, type LifeReport } from '../index.ts';
import { fixture, featureValue } from './fixtures.ts';

export function robustnessInput() {
  const artwork = fixture('art', 192, 128);
  // Introduce synthetic texture on one side so blur and recompression have
  // controlled variation as well as flat regions and clear contours.
  for (let y = 0; y < artwork.height; y++) for (let x = 0; x < artwork.width / 3; x++) {
    const at = (y * artwork.width + x) * 4;
    const variation = ((x * 19 + y * 37 + (x ^ y) * 11) % 35) - 17;
    for (let c = 0; c < 3; c++) artwork.rgba[at + c] += variation;
  }
  return artwork;
}

function remap(source: ImageInput, width: number, height: number, from: (x: number, y: number) => number) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const target = 4 * (y * width + x), original = from(x, y) * 4;
    for (let c = 0; c < 4; c++) rgba[target + c] = source.rgba[original + c];
  }
  return { width, height, rgba };
}

function resize(source: ImageInput, width: number, height: number) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = Math.min(source.width - 1, Math.max(0, (x + 0.5) * source.width / width - 0.5));
    const v = Math.min(source.height - 1, Math.max(0, (y + 0.5) * source.height / height - 0.5));
    const left = Math.floor(u), top = Math.floor(v), right = Math.min(left + 1, source.width - 1);
    const bottom = Math.min(top + 1, source.height - 1), fx = u - left, fy = v - top;
    for (let c = 0; c < 4; c++) {
      const a = source.rgba[4 * (top * source.width + left) + c], b = source.rgba[4 * (top * source.width + right) + c];
      const d = source.rgba[4 * (bottom * source.width + left) + c], e = source.rgba[4 * (bottom * source.width + right) + c];
      rgba[4 * (y * width + x) + c] = (1 - fy) * ((1 - fx) * a + fx * b) + fy * ((1 - fx) * d + fx * e);
    }
  }
  return { width, height, rgba };
}

function rgbMap(input: ImageInput, mapper: (v: number, index: number) => number) {
  const rgba = new Uint8ClampedArray(input.rgba.length);
  for (let i = 0; i < input.rgba.length; i++) rgba[i] = i % 4 === 3 ? input.rgba[i] : mapper(input.rgba[i], i);
  return { width: input.width, height: input.height, rgba };
}

function blur(input: ImageInput) {
  const { width, height, rgba } = input;
  return rgbMap(input, (_value, i) => {
    const channel = i % 4, x = Math.floor(i / 4) % width, y = Math.floor(i / (4 * width));
    let total = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const row = Math.max(0, Math.min(height - 1, y + dy)), column = Math.max(0, Math.min(width - 1, x + dx));
      total += rgba[(row * width + column) * 4 + channel] * (dy === 0 ? 2 : 1) * (dx === 0 ? 2 : 1);
    }
    return total / 16;
  });
}

export function robustnessVariants(input: ImageInput): Record<string, ImageInput> {
  const { width, height } = input;
  const blurred = blur(input);
  const alpha = new Uint8ClampedArray(input.rgba);
  for (let y = 0; y < height; y++) for (let x = 0; x < width / 2; x++) {
    alpha[(y * width + x) * 4 + 3] = x < width / 4 ? 0 : 128;
  }
  return {
    original: input,
    resizeBilinear75: resize(input, Math.round(width * 0.75), Math.round(height * 0.75)),
    cropOffset: remap(input, width - 33, height - 23, (x, y) => (y + 7) * width + x + 11),
    rotate90: remap(input, height, width, (x, y) => (height - 1 - x) * width + y),
    brightness19: rgbMap(input, v => v + 19),
    contrast1p2: rgbMap(input, v => (v - 127.5) * 1.2 + 127.5),
    gaussianBlur: blurred,
    unsharp0p65: rgbMap(input, (v, i) => v + 0.65 * (v - blurred.rgba[i])),
    alphaMask: { width, height, rgba: alpha },
    quantize64: rgbMap(input, v => Math.round(v / 64) * 64),
  };
}

export function robustnessMetrics(report: LifeReport) {
  function scalar(id: string, scale?: string) {
    const v = featureValue(report, id, scale);
    if (v !== null && typeof v !== 'number') throw Error('Expected scalar feature ' + id);
    return v;
  }
  const bands = featureValue(report, 'spectrum.band-energy');
  return {
    lumaEntropy: scalar('entropy.luminance'),
    edgeDensity: scalar('edges.density'),
    residualDeviation: scalar('residual.stddev'),
    lbpUniform: scalar('lbp.uniform-fraction'),
    fftHighFraction: bands !== null && typeof bands !== 'number' ? bands[2] : null,
    blockRatioX: scalar('compression.x-block-ratio'),
    spatialCoverage: report.analysisCoverage.opaquePixels / report.analysisCoverage.totalPixels,
    validCount: report.features.filter(f => f.status === 'valid').length,
    unavailableCount: report.features.filter(f => f.status === 'unavailable').length,
  };
}

export async function runRobustness() {
  const results: Record<string, ReturnType<typeof robustnessMetrics>> = {};
  for (const [variant, input] of Object.entries(robustnessVariants(robustnessInput()))) {
    results[variant] = robustnessMetrics(await analyzeImage(input));
  }
  return results;
}
