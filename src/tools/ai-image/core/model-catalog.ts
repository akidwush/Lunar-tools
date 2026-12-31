export const ratios = {
  '1:1': { w: 1, h: 1 },
  '3:4': { w: 3, h: 4 },
  '4:3': { w: 4, h: 3 },
  '9:16': { w: 9, h: 16 },
  '16:9': { w: 16, h: 9 },
};
export type Ratio = keyof typeof ratios;
export const modes = { generate: 'Buat', edit: 'Edit', reference: 'Referensi', multi: 'Multi-referensi' };
export type Mode = keyof typeof modes;
export const UI_MAX_REFERENCES = 4;

export interface Model {
  id: string;
  aliases: readonly string[];
  label: string;
  generate: boolean;
  imageEdit: boolean;
  reference: boolean;
  multiReference: boolean;
  maxReferences: number;
  ratios: readonly Ratio[];
  qualities: readonly string[];
  defaultQuality: string;
  editQuality?: string;
  qualityOption?: 'output_megapixels' | 'generation_mode' | 'providerOptions.imageSize';
  fallback?: false;
}

const common = { generate: true, imageEdit: true, reference: true, multiReference: true, maxReferences: 4, ratios: ['1:1', '3:4', '4:3', '9:16', '16:9'] } as const;
export const models: readonly Model[] = [
  { ...common, id: 'openai/gpt-image-2.5-flare', aliases: ['gpt-image-2.5-flare', 'openai:openai/gpt-image-2.5-flare'], label: 'GPT Image 2.5 Flare', qualities: ['low', 'medium', 'high', 'xhigh', 'max'], defaultQuality: 'low' },
  { ...common, id: 'dola-seedream-5-0-flash-260915', aliases: ['byteplus/dola-seedream-5-0-flash-260915', 'byteplus:byteplus/dola-seedream-5-0-flash-260915', 'seedream-5-0-flash-260915', 'seedream-5-0-flash'], label: 'Seedream 5 Flash', maxReferences: 10, qualities: ['1K', '1.5K', '2K'], defaultQuality: '1K', fallback: false },
  { ...common, id: 'black-forest-labs/flux-2-klein-4b', aliases: ['flux-2-klein-4b', 'replicate:black-forest-labs/flux-2-klein-4b'], label: 'FLUX.2 Klein 4B', maxReferences: 5, qualities: ['0.25', '0.5', '1', '2', '4'], qualityOption: 'output_megapixels', defaultQuality: '1' },
  { ...common, id: 'openai/gpt-image-2.5-sunburst', aliases: ['gpt-image-2.5-sunburst', 'openai:openai/gpt-image-2.5-sunburst'], label: 'GPT Image 2.5 Sunburst', qualities: ['low', 'medium', 'high', 'xhigh', 'max'], defaultQuality: 'medium' },
  { ...common, id: 'google/gemini-3.1-flash-image', aliases: ['gemini-3.1-flash-image', 'google:google/gemini-3.1-flash-image', 'google/gemini-3.1-flash-image-preview', 'gemini-3.1-flash-image-preview'], label: 'Gemini 3.1 Flash Image', qualities: ['512', '1K', '2K', '4K'], defaultQuality: '1K' },
  { ...common, id: 'openai/gpt-image-2', aliases: ['gpt-image-2', 'openai:openai/gpt-image-2'], label: 'GPT Image 2', qualities: ['low', 'medium', 'high', 'auto'], defaultQuality: 'low' },
  { ...common, id: 'x-ai/grok-imagine-image-2.0', aliases: ['grok-imagine-image-2.0', 'xai/grok-imagine-image-2.0', 'x-ai:x-ai/grok-imagine-image-2.0'], label: 'Grok Imagine 2.0', maxReferences: 5, qualities: ['low', 'medium', 'auto'], defaultQuality: 'low', editQuality: 'medium' },
  { ...common, id: 'dola-seedream-5-0-pro-260628', aliases: ['byteplus/dola-seedream-5-0-pro-260628', 'byteplus:byteplus/dola-seedream-5-0-pro-260628', 'seedream-5-0-pro-260628', 'seedream-5-0-pro'], label: 'Seedream 5 Pro', maxReferences: 10, qualities: ['1K', '1.5K', '2K'], defaultQuality: '1.5K' },
  { ...common, id: 'leonardoai/lucid-origin', aliases: ['workers-ai:leonardo/lucid-origin', 'replicate:leonardoai/lucid-origin', 'leonardo/lucid-origin', '@cf/leonardo/lucid-origin'], label: 'Leonardo Lucid Origin', imageEdit: false, reference: false, multiReference: false, maxReferences: 0, qualities: ['standard', 'ultra'], qualityOption: 'generation_mode', defaultQuality: 'standard' },
  { ...common, id: 'qwen/qwen-image', aliases: ['replicate:qwen/qwen-image', 'qwen-image'], label: 'Qwen Image', multiReference: false, maxReferences: 1, qualities: ['Speed', 'Quality'], qualityOption: 'providerOptions.imageSize', defaultQuality: 'Quality' },
];

const priority = ['openai/gpt-image-2.5-flare', 'black-forest-labs/flux-2-klein-4b', 'google/gemini-3.1-flash-image', 'openai/gpt-image-2', 'dola-seedream-5-0-flash-260915'];
export const curated = models.filter(model => model.fallback !== false);

export function compatibleModels(catalog: readonly Model[], mode: Mode) {
  const capability = { generate: 'generate', edit: 'imageEdit', reference: 'reference', multi: 'multiReference' } as const;
  return catalog.filter(model => model[capability[mode]]);
}

export function preferred(catalog: readonly Model[]) {
  return priority.map(id => catalog.find(model => model.id === id)).find(model => model !== undefined) ?? catalog[0];
}

export function referenceRange(mode: Mode, model?: Model) {
  if (mode === 'generate') return { min: 0, max: 0 };
  return mode === 'multi' ? { min: 2, max: Math.min(UI_MAX_REFERENCES, model?.maxReferences ?? UI_MAX_REFERENCES) } : { min: 1, max: 1 };
}

export function defaultQuality(model: Model, mode: Mode) {
  return (mode === 'generate' ? undefined : model.editQuality) ?? model.defaultQuality;
}
