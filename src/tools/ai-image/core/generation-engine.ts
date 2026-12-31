import { identity } from '../runtime/puter-auth.ts';
import type { PuterInput, PuterSdk } from '../runtime/puter-types.ts';
import { fallbackModels, generationOptions, validateRequest, type GenerationRequest } from './generation-options.ts';
import { checkReferenceBytes, inputForPuter, validateOutput, type PreparedImage } from './image-files.ts';
import { preferred, type Model } from './model-catalog.ts';
import { createOutput } from './output-cleanup.ts';
import { canRecover, ImageToolError } from './provider-errors.ts';
import { materialize, releaseProviderUrl } from './result-image.ts';

export type GenerationPhase = 'preparing' | 'generating' | 'recovering' | 'materializing';
export type GenerationResult = PreparedImage & { model: Model; requested: string; prompt: string; recovered: boolean };
type Context = {
  sdk: PuterSdk;
  accountId: string;
  catalog: readonly Model[];
  signal: AbortSignal;
  authorize: (signal: AbortSignal) => Promise<unknown>;
  phase: (phase: GenerationPhase) => void;
  warn: () => void;
};
type Transport = {
  input: typeof inputForPuter;
  output: typeof materialize;
  verify: typeof validateOutput;
  release: typeof releaseProviderUrl;
};

export function createGenerator(transport: Transport = {
  input: inputForPuter, output: materialize, verify: validateOutput, release: releaseProviderUrl,
}) {
  return async function generate(request: GenerationRequest, context: Context): Promise<GenerationResult> {
    const { sdk, accountId, signal, authorize, phase, warn } = context;
    signal.throwIfAborted();
    validateRequest(request);
    checkReferenceBytes(request.references);
    phase('preparing');
    const inputs: PuterInput[] = [];
    for (const file of request.references) {
      signal.throwIfAborted();
      inputs.push(await transport.input(file));
    }
    const fallback = preferred(fallbackModels(context.catalog, request));
    async function checkAccount() {
      if ((await identity(sdk))?.id !== accountId) throw new ImageToolError('Akun Puter berubah. Hubungkan kembali sebelum melanjutkan.');
    }
    function checkSignedIn() {
      signal.throwIfAborted();
      if (sdk.auth.isSignedIn() !== true) throw new ImageToolError('Hubungkan akun Puter untuk melanjutkan.');
    }
    async function attempt(model: Model, recover: boolean): Promise<PreparedImage | 'route-unavailable'> {
      checkSignedIn();
      await authorize(signal);
      checkSignedIn();
      // Validate the account again after Lunar's async access check, before any billable request.
      await checkAccount();
      checkSignedIn();
      const temporary = createOutput(sdk);
      let raw: unknown;
      try {
        try {
          raw = await sdk.ai.txt2img(request.prompt.trim(), generationOptions(model, request.ratio, request.quality, inputs, temporary?.path));
        } catch (error) {
          if (!signal.aborted && recover && canRecover(error)) return 'route-unavailable';
          throw error;
        }
        signal.throwIfAborted();
        phase('materializing');
        await checkAccount();
        const blob = await transport.output(sdk, raw, temporary?.path, signal);
        signal.throwIfAborted();
        const image = await transport.verify(blob);
        await checkAccount();
        signal.throwIfAborted();
        return image;
      } finally {
        if (raw !== undefined) transport.release(raw);
        if (temporary) {
          // Keep cleanup alive on unmount. A path relative to a different account must not be touched.
          const sameAccount = await identity(sdk).then(account => account?.id === accountId, () => false);
          if (!sameAccount || !(await temporary.remove())) warn();
        }
      }
    }

    phase('generating');
    const initial = await attempt(request.model, !!fallback);
    if (initial !== 'route-unavailable') return {
      ...initial, model: request.model, requested: request.model.id, prompt: request.prompt.trim(), recovered: false,
    };
    if (!fallback) throw new ImageToolError('Rute model ini tidak tersedia di Puter.');
    signal.throwIfAborted();
    phase('recovering');
    const image = await attempt(fallback, false);
    if (image === 'route-unavailable') throw new ImageToolError('Rute pengganti tidak tersedia di Puter.');
    return { ...image, model: fallback, requested: request.model.id, prompt: request.prompt.trim(), recovered: true };
  };
}

export const generateImage = createGenerator();
