import { shannon } from './color-space.ts';
import type { Plane } from './preprocessing.ts';
import { normalized, quantize, type FeatureWriter } from './statistics.ts';

const NORMALIZATION = 4 * Math.SQRT2;
const EDGE_THRESHOLD = 0.1;

export function sobelAt(values: Float64Array, i: number, stride: number, step: number, out: Float64Array) {
  const a = values[i - stride - step], b = values[i - stride], c = values[i - stride + step];
  const d = values[i - step], e = values[i + step];
  const f = values[i + stride - step], g = values[i + stride], h = values[i + stride + step];
  out[0] = c + 2 * e + h - a - 2 * d - f;
  out[1] = f + 2 * g + h - a - 2 * b - c;
}

function opaque(mask: Uint8Array, i: number, v: number, h: number) {
  return mask[i] && mask[i - v - h] && mask[i - v] && mask[i - v + h] &&
    mask[i - h] && mask[i + h] && mask[i + v - h] && mask[i + v] && mask[i + v + h];
}

export function edgeAnalysis(plane: Plane, write: FeatureWriter) {
  const { width, height, y, mask } = plane;
  const direction = new Float64Array(y.length), edges = new Uint8Array(y.length);
  const deriv = new Float64Array(2);
  const orientation = new Float64Array(12), gradient = new Uint32Array(32);
  let n = 0, sharpness = 0, edgeCount = 0, curvature = 0, edgeMagnitude = 0;
  const limits = ['Sobel kernels divided by 4√2. Only opaque taps. Edge threshold 0.1.'];
  for (const step of [1, 2, 4]) {
    let count = 0, energy = 0;
    const stride = width * step;
    for (let row = step; row < height - step; row++) for (let x = step; x < width - step; x++) {
      const i = row * width + x;
      if (!opaque(mask, i, stride, step)) continue;
      sobelAt(y, i, stride, step, deriv);
      const dx = deriv[0], dy = deriv[1];
      const magnitude = Math.hypot(dx, dy) / NORMALIZATION;
      energy += magnitude * magnitude; count++;
      if (step !== 1) continue;
      const laplacian = Math.abs(y[i - width] + y[i + width] + y[i - 1] + y[i + 1] - 4 * y[i]);
      curvature += laplacian;
      gradient[quantize(magnitude, gradient.length)]++;
      if (magnitude < EDGE_THRESHOLD) continue;
      const angle = (Math.atan2(dy, dx) + Math.PI) % Math.PI;
      edges[i] = 1; direction[i] = angle;
      orientation[quantize(angle / Math.PI, orientation.length)] += magnitude;
      edgeCount++; sharpness += laplacian; edgeMagnitude += magnitude;
    }
    if (step === 1) n = count;
    write('edges.energy-step-' + step, count ? energy / count : null, 'mean squared normalized Sobel magnitude',
      count, 'no-samples', limits);
  }
  let connected = 0;
  for (let row = 1; row < height - 1; row++) for (let x = 1; x < width - 1; x++) {
    const i = row * width + x;
    if (edges[i] === 0) continue;
    let linked = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const j = i + dy * width + dx;
      if (j === i || !edges[j]) continue;
      const delta = Math.abs(direction[i] - direction[j]);
      if (Math.min(delta, Math.PI - delta) <= Math.PI / 8) linked = true;
    }
    if (linked) connected++;
  }
  write('edges.density', n ? edgeCount / n : null, 'fraction of valid Sobel samples', n, 'no-samples', limits);
  write('edges.orientation', edgeCount ? normalized(orientation, edgeMagnitude) : null,
    'magnitude-weighted mass, 12 bins over [0,π)', edgeCount, 'no-samples', limits);
  write('edges.continuity', edgeCount ? connected / edgeCount : null,
    'fraction with ≥1 edge neighbor within π/8 orientation', edgeCount, 'no-samples', limits);
  write('edges.sharpness', edgeCount ? sharpness / edgeCount : null, 'mean |4-neighbor Laplacian| on edges',
    edgeCount, 'no-samples', limits);
  write('edges.laplacian', n ? curvature / n : null, 'mean |4-neighbor Laplacian|', n, 'no-samples', limits);
  write('entropy.gradient', shannon(gradient, n), 'bits, 32 magnitude bins', n, 'no-samples', limits);
}
