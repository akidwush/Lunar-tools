const SQRT_HALF = Math.SQRT1_2;

function haarLine(data: Float64Array, start: number, stride: number, n: number, scratch: Float64Array, inverse: boolean) {
  const middle = Math.ceil(n / 2), pairs = Math.floor(n / 2);
  if (inverse) {
    for (let i = 0; i < pairs; i++) {
      const low = data[start + i * stride], high = data[start + (middle + i) * stride];
      scratch[2 * i] = (low + high) * SQRT_HALF;
      scratch[2 * i + 1] = (low - high) * SQRT_HALF;
    }
    if (n % 2) scratch[n - 1] = data[start + pairs * stride];
  } else {
    for (let i = 0; i < pairs; i++) {
      const first = data[start + 2 * i * stride], last = data[start + (2 * i + 1) * stride];
      scratch[i] = (first + last) * SQRT_HALF;
      scratch[middle + i] = (first - last) * SQRT_HALF;
    }
    if (n % 2) scratch[pairs] = data[start + (n - 1) * stride];
  }
  for (let i = 0; i < n; i++) data[start + i * stride] = scratch[i];
}

export function haar1d(values: Float64Array, inverse = false) {
  const output = values.slice();
  haarLine(output, 0, 1, values.length, new Float64Array(values.length), inverse);
  return output;
}

export interface WaveletLevel { width: number; height: number; lowWidth: number; lowHeight: number }

export function waveletLevels(width: number, height: number, levels: number) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || !Number.isInteger(levels) ||
      width < 1 || height < 1 || levels < 0) throw new RangeError('Invalid Haar dimensions.');
  const shapes: WaveletLevel[] = [];
  while (shapes.length < levels && (width > 1 || height > 1)) {
    const lowWidth = Math.ceil(width / 2), lowHeight = Math.ceil(height / 2);
    shapes.push({ width, height, lowWidth, lowHeight });
    width = lowWidth; height = lowHeight;
  }
  return shapes;
}

/** Packed LL top-left, HL top-right, LH bottom-left, HH bottom-right. */
export function haar2d(values: Float64Array, width: number, height: number, levels = 1, inverse = false) {
  const shapes = waveletLevels(width, height, levels);
  if (values.length !== width * height) throw new RangeError('Invalid Haar buffer.');
  const output = values.slice(), scratch = new Float64Array(Math.max(width, height));
  for (const shape of inverse ? shapes.slice().reverse() : shapes) {
    if (inverse) {
      for (let x = 0; x < shape.width; x++) haarLine(output, x, width, shape.height, scratch, true);
      for (let y = 0; y < shape.height; y++) haarLine(output, y * width, 1, shape.width, scratch, true);
    } else {
      for (let y = 0; y < shape.height; y++) haarLine(output, y * width, 1, shape.width, scratch, false);
      for (let x = 0; x < shape.width; x++) haarLine(output, x, width, shape.height, scratch, false);
    }
  }
  return output;
}
