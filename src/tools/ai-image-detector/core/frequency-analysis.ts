import { fft2d, fftShift, floorPowerOfTwo, powerSpectrum } from './fft.ts';
import { normalized, quantize, type FeatureWriter } from './statistics.ts';
import type { UnavailableReason } from '../types.ts';

const RADIAL_BINS = 16;
const ANGULAR_BINS = 12;
const MIN_ENERGY = 1e-24;
const WINDOW_LIMITS = ['Centered power-of-two crop, mean removal and separable Hann window. Edges, textures and editing can dominate.'];

function hann(i: number, size: number) {
  return size <= 2 ? 1 : 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (size - 1));
}

function logSlope(radial: Float64Array, counts: Uint32Array) {
  let n = 0, x = 0, y = 0, xx = 0, xy = 0;
  for (let i = 0; i < radial.length; i++) {
    if (!counts[i] || radial[i] <= MIN_ENERGY) continue;
    const a = Math.log((i + 0.5) / radial.length);
    const b = Math.log(radial[i] / counts[i]);
    n++; x += a; y += b; xx += a * a; xy += a * b;
  }
  return n > 1 ? (n * xy - x * y) / (n * xx - x * x) : null;
}

export function centerCrop(width: number, height: number, inset = 0) {
  if (width - 2 * inset < 2 || height - 2 * inset < 2) return null;
  const w = floorPowerOfTwo(width - 2 * inset), h = floorPowerOfTwo(height - 2 * inset);
  return { x: Math.floor((width - w) / 2), y: Math.floor((height - h) / 2), width: w, height: h };
}

export function analyzeSpectrum(write: FeatureWriter, prefix: string,
  values: Float64Array, mask: Uint8Array, width: number, height: number, inset = 0) {
  const crop = centerCrop(width, height, inset);
  let covered = 0, sum = 0;
  if (crop) for (let y = 0; y < crop.height; y++) for (let x = 0; x < crop.width; x++) {
    const at = (crop.y + y) * width + crop.x + x;
    if (mask[at]) { covered++; sum += values[at]; }
  }
  const count = crop ? crop.width * crop.height : 0;
  const limits = crop
    ? [...WINDOW_LIMITS, 'Crop [x,y,w,h] in analysis pixels: ' + [crop.x, crop.y, crop.width, crop.height].join(',')]
    : WINDOW_LIMITS;
  const add = (name: string, value: number | number[] | null, unit: string,
    reason: UnavailableReason = 'zero-variance') => write(prefix + '.' + name, value, unit, covered, reason, limits);
  const reportDistributions = (radial: number[] | null, radialCounts: number[] | null,
    angular: number[] | null, angularCounts: number[] | null, bands: number[] | null,
    reason: UnavailableReason = 'zero-variance') => {
    add('radial-energy', radial, 'non-DC energy fraction, 16 radius bins', reason);
    add('radial-bin-count', radialCounts, 'non-DC coefficient count per radius bin', reason);
    add('angular-energy', angular, 'non-DC energy fraction, 12 bins over [0,π)', reason);
    add('angular-bin-count', angularCounts, 'non-DC coefficient count per angle bin', reason);
    add('band-energy', bands, 'non-DC energy fractions, radius <0.15 / <0.45 / remainder', reason);
  };
  if (!crop || covered !== count) {
    const r = crop ? 'masked-region' : 'insufficient-size';
    reportDistributions(null, null, null, null, null, r);
    add('dc-energy', null, 'squared intensity', r);
    add('ac-energy', null, 'squared intensity', r);
    add('log-slope', null, 'log mean radial power per log radius', r);
    add('flatness', null, 'geometric/arithmetic mean non-DC power', r);
    add('anisotropy', null, 'doubled-angle resultant magnitude', r);
    add('peak-fraction', null, 'maximum/non-DC power', r);
    add('peak-count', null, 'local maxima above 10× mean power', r);
    add('high-low-ratio', null, 'high/low band energy', r);
    add('mid-low-ratio', null, 'mid/low band energy', r);
    return;
  }
  const { width: w, height: h } = crop;
  const real = new Float64Array(count), imaginary = new Float64Array(count), mean = sum / count;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    real[y * w + x] = (values[(y + crop.y) * width + x + crop.x] - mean) * hann(x, w) * hann(y, h);
  }
  fft2d({ real, imaginary }, w, h);
  const data = fftShift(powerSpectrum({ real, imaginary }), w, h);
  const cx = w / 2, cy = h / 2, dc = cy * w + cx;
  const radial = new Float64Array(RADIAL_BINS), angular = new Float64Array(ANGULAR_BINS);
  const radialCounts = new Uint32Array(RADIAL_BINS), angularCounts = new Uint32Array(ANGULAR_BINS);
  const band = new Float64Array(3);
  let total = 0, highest = 0, logSum = 0, zero = false, ax = 0, ay = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (y * w + x === dc) continue;
    const dx = (x - cx) / w, dy = (y - cy) / h;
    const radius = Math.SQRT2 * Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const power = data[y * w + x];
    const r = quantize(radius, RADIAL_BINS), a = quantize(((angle + Math.PI) % Math.PI) / Math.PI, ANGULAR_BINS);
    radial[r] += power; radialCounts[r]++;
    angular[a] += power; angularCounts[a]++;
    band[radius < 0.15 ? 0 : radius < 0.45 ? 1 : 2] += power;
    total += power;
    highest = Math.max(highest, power);
    if (power === 0) zero = true;
    else logSum += Math.log(power);
    ax += power * Math.cos(2 * angle); ay += power * Math.sin(2 * angle);
  }
  const usable = total > MIN_ENERGY;
  const coefficientCount = count - 1;
  add('dc-energy', data[dc], 'squared intensity');
  add('ac-energy', total, 'squared intensity');
  reportDistributions(usable ? normalized(radial, total) : null, Array.from(radialCounts),
    usable ? normalized(angular, total) : null, Array.from(angularCounts), usable ? normalized(band, total) : null);
  add('log-slope', usable ? logSlope(radial, radialCounts) : null, 'log mean radial power per log radius',
    usable ? 'empty-band' : 'zero-variance');
  add('flatness', usable ? Math.min(1, zero ? 0 : Math.exp(logSum / coefficientCount) / (total / coefficientCount)) : null,
    'geometric/arithmetic mean non-DC power');
  add('anisotropy', usable ? Math.min(1, Math.hypot(ax, ay) / total) : null, 'doubled-angle resultant magnitude');
  add('peak-fraction', usable ? highest / total : null, 'maximum/non-DC power');
  let peaks = 0;
  if (usable) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (i === dc || data[i] <= 10 * total / coefficientCount) continue;
    let maximum = true;
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
      const j = ((y + v + h) % h) * w + (x + u + w) % w;
      if (j !== dc && j !== i && (data[j] > data[i] || (data[j] === data[i] && j < i))) maximum = false;
    }
    if (maximum) peaks++;
  }
  add('peak-count', usable ? peaks : null, 'local maxima above 10× mean power');
  add('high-low-ratio', usable && band[0] > MIN_ENERGY ? band[2] / band[0] : null, 'high/low band energy',
    usable ? 'empty-band' : 'zero-variance');
  add('mid-low-ratio', usable && band[0] > MIN_ENERGY ? band[1] / band[0] : null, 'mid/low band energy',
    usable ? 'empty-band' : 'zero-variance');
}
