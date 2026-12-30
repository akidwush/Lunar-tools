function basis(n: number) {
  const result = new Float64Array(n * n);
  for (let k = 0; k < n; k++) {
    const normalization = Math.sqrt((k === 0 ? 1 : 2) / n);
    for (let x = 0; x < n; x++) result[k * n + x] = normalization * Math.cos(Math.PI * (x + 0.5) * k / n);
  }
  return result;
}

function checkedSize(n: number) {
  if (!Number.isInteger(n) || n < 1 || n > 256) throw new RangeError('DCT axis outside 1–256.');
}

export function dct1d(values: Float64Array, inverse = false) {
  const n = values.length;
  checkedSize(n);
  const coefficients = basis(n);
  const output = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) output[k] += values[i] * coefficients[inverse ? i * n + k : k * n + i];
  }
  return output;
}

function separable(values: Float64Array, out: Float64Array, scratch: Float64Array,
  width: number, height: number, bx: Float64Array, by: Float64Array, inverse: boolean) {
  for (let y = 0; y < height; y++) for (let k = 0; k < width; k++) {
    let sum = 0;
    for (let x = 0; x < width; x++) sum += values[y * width + x] * bx[inverse ? x * width + k : k * width + x];
    scratch[y * width + k] = sum;
  }
  for (let x = 0; x < width; x++) for (let k = 0; k < height; k++) {
    let sum = 0;
    for (let y = 0; y < height; y++) sum += scratch[y * width + x] * by[inverse ? y * height + k : k * height + y];
    out[k * width + x] = sum;
  }
}

export function dct2d(values: Float64Array, width: number, height: number, inverse = false) {
  checkedSize(width);
  checkedSize(height);
  if (values.length !== width * height) throw new RangeError('Invalid 2D DCT dimensions.');
  const out = new Float64Array(values.length);
  separable(values, out, new Float64Array(values.length), width, height, basis(width), basis(height), inverse);
  return out;
}

const BASIS_8 = basis(8);

export function dct8(values: Float64Array, out: Float64Array, scratch: Float64Array) {
  separable(values, out, scratch, 8, 8, BASIS_8, BASIS_8, false);
}
