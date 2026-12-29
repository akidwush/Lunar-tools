export interface ComplexPlane { readonly real: Float64Array; readonly imaginary: Float64Array }

export function floorPowerOfTwo(n: number) {
  return 2 ** Math.floor(Math.log2(n));
}

function isPowerOfTwo(n: number) {
  return Number.isInteger(n) && n > 0 && n <= 2 ** 30 && (n & (n - 1)) === 0;
}

function overlap(a: Float64Array, b: Float64Array) {
  return a.buffer === b.buffer &&
    a.byteOffset < b.byteOffset + b.byteLength && b.byteOffset < a.byteOffset + a.byteLength;
}

/** In-place radix-2 DIT, forward unscaled and inverse divided by N. */
export function fft1d(real: Float64Array, imaginary: Float64Array, inverse = false) {
  const n = real.length;
  if (!isPowerOfTwo(n) || imaginary.length !== n || overlap(real, imaginary)) throw new RangeError('Invalid FFT buffers.');
  for (let i = 1, reverse = 0; i < n; i++) {
    let bit = n >> 1;
    while (reverse & bit) { reverse ^= bit; bit >>= 1; }
    reverse ^= bit;
    if (i < reverse) {
      const r = real[i], im = imaginary[i];
      real[i] = real[reverse]; imaginary[i] = imaginary[reverse];
      real[reverse] = r; imaginary[reverse] = im;
    }
  }
  for (let block = 2; block <= n; block *= 2) {
    const half = block / 2;
    const angle = (inverse ? 2 : -2) * Math.PI / block;
    for (let k = 0; k < half; k++) {
      const c = Math.cos(angle * k), s = Math.sin(angle * k);
      for (let start = 0; start < n; start += block) {
        const a = start + k, b = a + half;
        const r = c * real[b] - s * imaginary[b], im = s * real[b] + c * imaginary[b];
        real[b] = real[a] - r; imaginary[b] = imaginary[a] - im;
        real[a] += r; imaginary[a] += im;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) { real[i] /= n; imaginary[i] /= n; }
  }
}

/** Separable row and column FFT. Input and output use row-major (y,x) indexing. */
export function fft2d(data: ComplexPlane, width: number, height: number, inverse = false) {
  const { real, imaginary } = data;
  if (!isPowerOfTwo(width) || !isPowerOfTwo(height) || real.length !== width * height || imaginary.length !== real.length ||
      overlap(real, imaginary)) throw new RangeError('Invalid 2D FFT dimensions.');
  for (let y = 0; y < height; y++) {
    const start = y * width;
    fft1d(real.subarray(start, start + width), imaginary.subarray(start, start + width), inverse);
  }
  const a = new Float64Array(height), b = new Float64Array(height);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) { a[y] = real[y * width + x]; b[y] = imaginary[y * width + x]; }
    fft1d(a, b, inverse);
    for (let y = 0; y < height; y++) { real[y * width + x] = a[y]; imaginary[y * width + x] = b[y]; }
  }
}

export function fftShift(data: Float64Array, width: number, height: number) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
      data.length !== width * height) throw new RangeError('Invalid spectrum dimensions.');
  const output = new Float64Array(data.length);
  const dx = Math.floor(width / 2), dy = Math.floor(height / 2);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    output[((y + dy) % height) * width + (x + dx) % width] = data[y * width + x];
  }
  return output;
}

/** Sum is the mean square of the preprocessed spatial plane, by Parseval. */
export function powerSpectrum({ real, imaginary }: ComplexPlane) {
  if (!real.length || real.length !== imaginary.length) throw new RangeError('Invalid spectrum buffers.');
  const n2 = real.length ** 2;
  return Float64Array.from(real, (r, i) => (r * r + imaginary[i] * imaginary[i]) / n2);
}
