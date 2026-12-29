import test from 'node:test';
import assert from 'node:assert/strict';
import { fft1d, fft2d, fftShift, powerSpectrum } from '../core/fft.ts';
import { analyzeSpectrum } from '../core/frequency-analysis.ts';
import { scanImage } from '../core/preprocessing.ts';
import { featureWriter } from '../core/statistics.ts';
import type { Feature } from '../types.ts';
import { fixture } from './fixtures.ts';

const TOLERANCE = 1e-10;
function close(value: number, expected: number) {
  assert.ok(Math.abs(value - expected) <= TOLERANCE, value + ' vs ' + expected);
}

test('radix-2 FFT agrees with the definition of complex DFT and inverts', () => {
  const inputs = [
    Float64Array.of(1, 0, 0, 0, 0, 0, 0, 0),
    new Float64Array(8).fill(4),
    Float64Array.from({ length: 8 }, (_, n) => Math.sin(n * Math.PI / 4)),
    Float64Array.of(2, 4, -1, 0, 9, -3, 5, 0.5),
    Float64Array.of(4),
  ];
  for (const values of inputs) {
    const real = values.slice(), imaginary = Float64Array.from(values, x => 0.2 * x);
    fft1d(real, imaginary);
    for (let k = 0; k < values.length; k++) {
      let r = 0, im = 0;
      for (let n = 0; n < values.length; n++) {
        const a = -2 * Math.PI * n * k / values.length;
        r += values[n] * (Math.cos(a) - 0.2 * Math.sin(a));
        im += values[n] * (Math.sin(a) + 0.2 * Math.cos(a));
      }
      close(real[k], r); close(imaginary[k], im);
    }
    fft1d(real, imaginary, true);
    real.forEach((r, i) => { close(r, values[i]); close(imaginary[i], 0.2 * values[i]); });
  }
  assert.throws(() => fft1d(new Float64Array(3), new Float64Array(3)), RangeError);
  const overlap = new Float64Array(6);
  assert.throws(() => fft1d(overlap.subarray(0, 4), overlap.subarray(2)), RangeError);
});

test('rectangular 2D FFT matches direct DFT and obeys Parseval', () => {
  const width = 8, height = 4, n = width * height;
  const values = Float64Array.from(fixture('noise', width, height).rgba.filter((_, i) => i % 4 === 0), x => x / 255);
  const data = { real: values.slice(), imaginary: new Float64Array(n) };
  fft2d(data, width, height);
  for (let ky = 0; ky < height; ky++) for (let kx = 0; kx < width; kx++) {
    let r = 0, im = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const v = values[y * width + x], angle = -2 * Math.PI * (y * ky / height + x * kx / width);
      r += v * Math.cos(angle); im += v * Math.sin(angle);
    }
    close(data.real[ky * width + kx], r); close(data.imaginary[ky * width + kx], im);
  }
  close(powerSpectrum(data).reduce((a, b) => a + b, 0), values.reduce((a, b) => a + b * b, 0) / n);
  fft2d(data, width, height, true);
  values.forEach((value, i) => { close(value, data.real[i]); close(data.imaginary[i], 0); });
  assert.deepEqual(Array.from(fftShift(Float64Array.of(0, 1, 2, 3, 4, 5), 2, 3)), [5, 4, 1, 0, 3, 2]);
});

test('stripes emphasize the expected angles, checkerboard and seeded noise normalize', async () => {
  for (const [kind, angles] of [
    ['vertical', [0, 11]], ['horizontal', [5, 6]], ['diagonal', [2, 3]],
    ['checker', []], ['noise', []], ['impulse', []], ['constant', []],
  ] as const) {
    const { overview } = await scanImage(fixture(kind, 64, 64));
    const features: Feature[] = [];
    analyzeSpectrum(featureWriter(features, 's'), 'fft', overview.y, overview.mask, 64, 64);
    const profile = features.find(x => x.id === 'fft.angular-energy');
    assert.ok(profile);
    if (kind === 'constant') {
      assert.equal(profile.status, 'unavailable');
      continue;
    }
    assert.ok(profile.status === 'valid' && Array.isArray(profile.value));
    close(profile.value.reduce((a, b) => a + b, 0), 1);
    if (angles.length) {
      const dominant = profile.value.indexOf(Math.max(...profile.value));
      assert.ok(Array.from<number>(angles).includes(dominant), kind + ' angle index ' + dominant);
    }
  }
});
