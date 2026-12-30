import type { LifeReport } from '../types.ts';
import { collectEvidence } from './evidence.ts';

export const PROBABILITY_SCHEMA = 'life-probability-v1';
export const PROBABILITY_CODEC = 'srgb-white-512-jpeg-086';
const FEATURES = [
  ['overview','spectrum.flatness'], ['overview','spectrum.peak-fraction'],
  ['overview','dct.ac-near-zero-fraction'], ['overview','haar.level-2-detail-ratio'],
  ['overview','entropy.luminance'], ['overview','entropy.local-variance'], ['overview','entropy.residual'],
  ['overview','residual.stddev'], ['overview','autocorrelation.horizontal-1'],
  ['overview','residual-correlation.horizontal-1'], ['overview','lbp.uniform-fraction'],
  ['overview','edges.density'], ['overview','edges.continuity'], ['overview','edges.sharpness'],
  ['native','compression.x-block-ratio'], ['native','compression.y-block-ratio'],
  ['source','color.channel-correlation-rg'], ['source','entropy.red'], ['source','entropy.blue'],
] as const;
export const DIMENSIONS = FEATURES.length;
export type RasterSignals = readonly (number | null)[];
export interface CalibratedLogit {
  readonly weights: readonly number[];
  readonly slope: number;
  readonly intercept: number;
}

export interface ProbabilityModel {
  readonly schema: typeof PROBABILITY_SCHEMA;
  readonly mean: readonly number[];
  readonly scale: readonly number[];
  readonly ai: CalibratedLogit;
  readonly editedGivenAi?: CalibratedLogit;
  readonly support: number;
}

export function rasterSignals(report: LifeReport, evidence = collectEvidence(report)): RasterSignals | null {
  if (evidence.quality.length) return null;
  const features = new Map(report.features.map(f => [f.scale + '/' + f.id, f]));
  return FEATURES.map(([scale, id]) => {
    const locations = scale === 'native'
      ? report.analysisCoverage.scales.filter(item => item.id !== 'source' && item.method !== 'box-average').map(item => item.id)
      : [scale];
    const values = locations.flatMap(location => {
      const feature = features.get(location + '/' + id);
      return feature?.status === 'valid' && feature.algorithmVersion === '1' &&
        typeof feature.value === 'number' && Number.isFinite(feature.value) ? [feature.value] : [];
    });
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  });
}

export function standardized(signals: RasterSignals, mean: readonly number[], scale: readonly number[]) {
  return signals.map((value, index) => value === null ? 0 : (value - mean[index]) / scale[index]);
}

export function sigmoid(value: number) {
  const magnitude = Math.exp(-Math.abs(value));
  return value < 0 ? magnitude / (1 + magnitude) : 1 / (1 + magnitude);
}

export function logit(weights: readonly number[], features: readonly number[]) {
  return features.reduce((sum, value, i) => sum + value * weights[i], weights[DIMENSIONS]);
}

function predict(fit: CalibratedLogit, features: readonly number[]) {
  return sigmoid(fit.intercept + fit.slope * logit(fit.weights, features));
}

export function estimateProbability(signals: RasterSignals | null, model?: ProbabilityModel) {
  if (!signals || !model || model.schema !== PROBABILITY_SCHEMA || signals.length !== DIMENSIONS) return null;
  const features = standardized(signals, model.mean, model.scale);
  const outlier = Math.max(...features.map(Math.abs));
  if (!Number.isFinite(outlier) || outlier > model.support) return null;
  const ai = predict(model.ai, features);
  const edited = model.editedGivenAi ? predict(model.editedGivenAi, features) : null;
  if (!Number.isFinite(ai) || (edited !== null && !Number.isFinite(edited))) return null;
  return {
    ai, nonAi: 1 - ai,
    aiGenerated: edited === null ? null : ai * (1 - edited),
    aiEdited: edited === null ? null : ai * edited,
  };
}
