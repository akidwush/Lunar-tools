import { bounded, type PuterSdk } from '../runtime/puter-types.ts';
import { providerError } from './provider-errors.ts';

export function createOutput(sdk: PuterSdk) {
  if (typeof sdk.fs?.read !== 'function' || typeof sdk.fs.delete !== 'function') return null;
  const fs = sdk.fs;
  // Private closure owns this single file name. Never accepts a provider or user path.
  const path = 'lunar-ai-temp-' + crypto.randomUUID() + '.png';
  return {
    path,
    async remove() {
      try {
        await bounded(fs.delete(path), 10_000, 'PUTER_DELETE_TIMEOUT');
        return true;
      } catch (error) {
        const { status, codes } = providerError(error);
        return status === 404 || codes.some(code => ['not_found', 'file_not_found', 'item_not_found'].includes(code));
      }
    },
  };
}
