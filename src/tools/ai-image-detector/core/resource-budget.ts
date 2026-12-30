import { LifeError } from '../types.ts';

const MIB = 1024 * 1024;

export const LIFE_LIMITS = Object.freeze({
  maxSide: 4096,
  maxPixels: 4096 ** 2,
  maxFileBytes: 24 * MIB,
  maxResidentBytes: 96 * MIB,
  overviewSide: 256,
  patchSide: 128,
  maxPatches: 4,
  scratchBudgetBytes: 8 * MIB,
});

export function estimatedResidentBytes(pixelBytes: number, fileBytes: number, pixels: number) {
  // Four Float64 planes, masks, pooling counts, and one transform or residual
  // stage at a time. A generous fixed reserve covers JS result objects.
  const cells = Math.min(pixels, LIFE_LIMITS.overviewSide ** 2);
  const scratch = Math.min(LIFE_LIMITS.scratchBudgetBytes, 1024 * 1024 + 112 * cells);
  return pixelBytes + fileBytes + scratch;
}

export function checkAbort(signal?: AbortSignal) {
  if (signal?.aborted) throw new LifeError('ABORTED', 'Image analysis was cancelled.');
}

/** Task boundary, so a Worker can observe a queued cancellation message. */
export async function checkpoint(signal?: AbortSignal) {
  checkAbort(signal);
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  checkAbort(signal);
}
