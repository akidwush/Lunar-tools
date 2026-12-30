import type { AnalysisScale, ImageInput } from '../types.ts';
import { ColorAccumulator, encodedLuma } from './color-space.ts';
import { LIFE_LIMITS, checkpoint } from './resource-budget.ts';

type SourceRect = AnalysisScale['source'];
export interface Plane {
  readonly width: number;
  readonly height: number;
  readonly rgb: readonly [Float64Array, Float64Array, Float64Array];
  readonly y: Float64Array;
  readonly mask: Uint8Array;
  readonly scale: AnalysisScale;
}

function rgbPlanes(n: number): [Float64Array, Float64Array, Float64Array] {
  return [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
}

function plane(id: string, method: AnalysisScale['method'], source: SourceRect,
  width: number, height: number, rgb: Plane['rgb'], mask: Uint8Array): Plane {
  const y = new Float64Array(width * height);
  let fullyOpaqueSamples = 0;
  for (let i = 0; i < y.length; i++) {
    if (mask[i] === 0) continue;
    y[i] = encodedLuma(rgb[0][i], rgb[1][i], rgb[2][i]);
    fullyOpaqueSamples++;
  }
  return { width, height, rgb, y, mask, scale: {
    id, method, source, width, height, fullyOpaqueSamples, scaleX: source.width / width, scaleY: source.height / height,
  } };
}

export async function scanImage(input: ImageInput, signal?: AbortSignal, progress?: (rows: number) => void) {
  const { width, height, rgba } = input;
  const factor = Math.min(1, LIFE_LIMITS.overviewSide / Math.max(width, height));
  const w = Math.max(1, Math.floor(width * factor));
  const h = Math.max(1, Math.floor(height * factor));
  const columns = Uint32Array.from({ length: width }, (_, x) => Math.floor(x * w / width));
  const size = w * h;
  const rgb = rgbPlanes(size), mask = new Uint8Array(size).fill(1), count = new Uint32Array(size);
  const colors = new ColorAccumulator();
  let opaque = 0, transparent = 0, partial = 0;
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y * h / height) * w;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = rgba[i + 3];
      const bin = row + columns[x];
      if (a !== 255) mask[bin] = 0;
      if (a === 0) { transparent++; continue; }
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
      colors.add(r, g, b, a);
      if (a === 255) {
        opaque++;
        rgb[0][bin] += r; rgb[1][bin] += g; rgb[2][bin] += b;
        count[bin]++;
      } else partial++;
    }
    if ((y + 1) % 64 === 0 && y + 1 < height) {
      progress?.(y + 1);
      await checkpoint(signal);
    }
  }
  for (let i = 0; i < size; i++) {
    if (mask[i] === 0) continue;
    const divisor = count[i] * 255;
    rgb[0][i] /= divisor; rgb[1][i] /= divisor; rgb[2][i] /= divisor;
  }
  return { colors, opaque, transparent, partial, overview: plane('overview', factor < 1 ? 'box-average' : 'full-resolution',
    { x: 0, y: 0, width, height }, w, h, rgb, mask) };
}

export function samplePatches(width: number, height: number) {
  if (Math.max(width, height) <= LIFE_LIMITS.overviewSide) return [];
  const patches: SourceRect[] = [];
  const columns = width > LIFE_LIMITS.patchSide ? 2 : 1;
  const rows = height > LIFE_LIMITS.patchSide ? 2 : 1;
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
    const left = Math.floor(x * width / columns), top = Math.floor(y * height / rows);
    const cellWidth = Math.floor((x + 1) * width / columns) - left;
    const cellHeight = Math.floor((y + 1) * height / rows) - top;
    const w = Math.min(cellWidth, LIFE_LIMITS.patchSide), h = Math.min(cellHeight, LIFE_LIMITS.patchSide);
    patches.push({ x: left + Math.floor((cellWidth - w) / 2), y: top + Math.floor((cellHeight - h) / 2), width: w, height: h });
  }
  return patches;
}

export function readPatch(input: ImageInput, rect: SourceRect, index: number) {
  const { x, y, width, height } = rect;
  const rgb = rgbPlanes(width * height), mask = new Uint8Array(width * height);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const at = 4 * ((y + j) * input.width + x + i), target = j * width + i;
    if (input.rgba[at + 3] !== 255) continue;
    mask[target] = 1;
    for (let c = 0; c < 3; c++) rgb[c][target] = input.rgba[at + c] / 255;
  }
  return plane('patch-' + (index + 1), 'native-patch', rect, width, height, rgb, mask);
}
