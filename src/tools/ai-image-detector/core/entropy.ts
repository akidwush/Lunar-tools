import { shannon } from './color-space.ts';
import type { Plane } from './preprocessing.ts';
import { normalized, quantize, type FeatureWriter } from './statistics.ts';

export function luminanceEntropy(plane: Plane, write: FeatureWriter) {
  const { width, height, y, mask } = plane;
  const global = new Uint32Array(256), local = new Uint32Array(32), block = new Uint32Array(32);
  let count = 0, blockCount = 0, sum = 0, squares = 0;
  for (let top = 0; top < height; top += 16) for (let left = 0; left < width; left += 16) {
    block.fill(0);
    let n = 0;
    for (let row = top; row < Math.min(top + 16, height); row++) {
      for (let x = left; x < Math.min(left + 16, width); x++) {
        const at = row * width + x;
        if (mask[at] === 0) continue;
        global[quantize(y[at], 256)]++;
        block[quantize(y[at], 32)]++;
        n++;
      }
    }
    count += n;
    if (n < 16) continue;
    const entropy = shannon(block, n);
    if (entropy === null) continue;
    sum += entropy;
    squares += entropy * entropy;
    local[quantize(entropy / 5, local.length)]++;
    blockCount++;
  }
  write('entropy.luminance', shannon(global, count), 'bits, 256 encoded luminance bins', count);
  const limits = ['16×16 non-overlapping blocks with ≥16 opaque pixels. 32 intensity bins per block.'];
  const mean = blockCount ? sum / blockCount : null;
  write('entropy.local-mean', mean, 'bits', blockCount, 'no-samples', limits);
  write('entropy.local-variance', mean === null ? null : Math.max(0, squares / blockCount - mean ** 2),
    'bits²', blockCount, 'no-samples', limits);
  write('entropy.local-histogram', blockCount ? normalized(local, blockCount) : null,
    'block probability, 32 equal bins in [0,5] bits', blockCount, 'no-samples', limits);
}
