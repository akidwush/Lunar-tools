import { autocorrelation } from './autocorrelation.ts';
import { blockBoundaries, blockDct } from './compression-analysis.ts';
import { edgeAnalysis } from './edge-analysis.ts';
import { luminanceEntropy } from './entropy.ts';
import { analyzeSpectrum } from './frequency-analysis.ts';
import { glcm } from './glcm.ts';
import { localBinaryPattern } from './lbp.ts';
import { noiseResidual } from './noise-residual.ts';
import type { Plane } from './preprocessing.ts';
import { checkAbort, checkpoint } from './resource-budget.ts';
import type { FeatureWriter } from './statistics.ts';
import { waveletAnalysis } from './wavelet-analysis.ts';

export type ModuleTimer = <T>(name: string, task: () => T) => T;
export const STAGES_PER_PLANE = 10;

export async function extractPlane(plane: Plane, write: FeatureWriter, time: ModuleTimer,
  advance: () => void, signal?: AbortSignal) {
  const { width, height, y, mask } = plane;
  async function run<T>(name: string, task: () => T) {
    await checkpoint(signal);
    const value = time(name, task);
    advance();
    checkAbort(signal);
    return value;
  }
  await run('entropy', () => luminanceEntropy(plane, write));
  await run('frequency', () => analyzeSpectrum(write, 'spectrum', y, mask, width, height));
  await run('dct', () => blockDct(plane, write));
  await run('compression', () => blockBoundaries(plane, write));
  await run('wavelet', () => waveletAnalysis(plane, write));
  await run('edges', () => edgeAnalysis(plane, write));
  await run('texture', () => {
    localBinaryPattern(plane, write);
    glcm(plane, write);
  });
  await run('autocorrelation', () => autocorrelation(y, mask, width, height, write, 'autocorrelation'));
  const residual = await run('residual', () => noiseResidual(plane, write));
  await run('residual-spatial', () => {
    autocorrelation(residual.values, residual.valid, width, height, write, 'residual-correlation');
    analyzeSpectrum(write, 'residual-spectrum', residual.values, residual.valid, width, height, 1);
  });
}
