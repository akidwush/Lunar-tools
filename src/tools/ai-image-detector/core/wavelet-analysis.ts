import type { Plane } from './preprocessing.ts';
import { normalized, type FeatureWriter } from './statistics.ts';
import { haar2d, waveletLevels } from './wavelet.ts';

const CUTS = [0.002, 0.01, 0.05, 0.1, 0.25, 0.5, 1];
const NAMES = ['ll', 'hl', 'lh', 'hh'] as const;

export function waveletAnalysis(plane: Plane, write: FeatureWriter) {
  const { width, height, y, scale } = plane;
  const dense = scale.fullyOpaqueSamples === y.length;
  const levels = dense ? waveletLevels(width, height, 3) : [];
  const values = levels.length ? haar2d(y, width, height, levels.length) : null;
  let previous = 0;
  for (let number = 0; number < 3; number++) {
    const level = levels[number];
    const prefix = 'haar.level-' + (number + 1) + '-';
    const limits = ['Orthonormal Haar on wholly opaque planes. Odd samples pass unchanged into the low band.'];
    const reason = dense ? 'insufficient-size' : 'masked-region';
    let detail = 0, detailCount = 0;
    for (const [index, band] of NAMES.entries()) {
      let energy = 0, absolute = 0, count = 0;
      const histogram = new Uint32Array(CUTS.length + 1);
      if (level && values) {
        const highX = index % 2 !== 0, highY = index >= 2;
        const left = highX ? level.lowWidth : 0, top = highY ? level.lowHeight : 0;
        const endX = highX ? level.width : level.lowWidth, endY = highY ? level.height : level.lowHeight;
        for (let row = top; row < endY; row++) for (let x = left; x < endX; x++) {
          const magnitude = Math.abs(values[row * width + x]);
          energy += magnitude * magnitude; absolute += magnitude; count++;
          let bin = 0;
          while (bin < CUTS.length && magnitude >= CUTS[bin]) bin++;
          histogram[bin]++;
        }
      }
      if (index > 0) { detail += energy; detailCount += count; }
      write(prefix + band + '-energy', count ? energy : null, 'sum of squared coefficients', count, reason, limits);
      write(prefix + band + '-mean-absolute', count ? absolute / count : null, 'mean absolute coefficient', count, reason, limits);
      if (index > 0) write(prefix + band + '-magnitude-histogram', count ? normalized(histogram, count) : null,
        'mass, magnitude cutoffs 0.002,0.01,0.05,0.1,0.25,0.5,1', count, reason, limits);
    }
    if (number > 0) write(prefix + 'detail-ratio', detailCount && previous > 1e-24 ? detail / previous : null,
      'total detail energy vs preceding level', detailCount, detailCount ? 'zero-variance' : reason, limits);
    previous = detail;
  }
}
