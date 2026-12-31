import type { PuterImageOptions, PuterInput } from '../runtime/puter-types.ts';
import { compatibleModels, ratios, referenceRange, type Mode, type Model, type Ratio } from './model-catalog.ts';
import { MAX_PROMPT } from './prompt-presets.ts';
import { ImageToolError } from './provider-errors.ts';

export interface GenerationRequest {
  prompt: string;
  mode: Mode;
  model: Model;
  ratio: Ratio;
  quality: string;
  references: readonly Blob[];
}

export function validateRequest(request: GenerationRequest) {
  const { prompt, model, mode, ratio, quality, references } = request;
  const length = prompt.trim().length;
  if (length < 3 || length > MAX_PROMPT) throw new ImageToolError('Prompt harus berisi 3–2.000 karakter, termasuk gaya.');
  if (!compatibleModels([model], mode).length || !model.ratios.includes(ratio) || !model.qualities.includes(quality)) {
    throw new ImageToolError('Model, mode, rasio, atau kualitas tidak kompatibel.');
  }
  const { min, max } = referenceRange(mode, model);
  if (references.length < min || references.length > max) {
    throw new ImageToolError(min === 1 ? 'Gunakan satu gambar referensi.' : `Gunakan ${min}–${max} gambar referensi.`);
  }
}

export function generationOptions(model: Model, ratio: Ratio, quality: string, inputs: readonly PuterInput[], outputPath?: string): PuterImageOptions {
  const options: PuterImageOptions = { model: model.id, ratio: ratios[ratio] };
  if (model.qualityOption === 'providerOptions.imageSize') {
    options.providerOptions = { imageSize: quality === 'Speed' ? 'optimize_for_speed' : 'optimize_for_quality' };
  } else options[model.qualityOption ?? 'quality'] = quality;
  // Canonical array handles a single image too. Duplicating it would stage large inputs twice.
  if (inputs.length) options.input_images = inputs;
  if (outputPath) options.puter_output_path = outputPath;
  return options;
}

export function fallbackModels(catalog: readonly Model[], request: GenerationRequest) {
  return compatibleModels(catalog, request.mode).filter(model => model.id !== request.model.id &&
    model.fallback !== false && model.ratios.includes(request.ratio) && model.qualities.includes(request.quality) &&
    // A string such as "1" has meaning only on the corresponding provider option.
    model.qualityOption === request.model.qualityOption &&
    request.references.length <= referenceRange(request.mode, model).max);
}
