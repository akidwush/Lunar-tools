import { EVIDENCE_GROUPS, EVIDENCE_SCHEMA, type OriginEvidence, type QualityReason } from './evidence.ts';

export const ORIGINS = ['photography', 'human-illustration', 'ai-generated', 'ai-edited'] as const;
export type Origin = typeof ORIGINS[number];
export const ALPHA = 0.05;
export const MIN_CALIBRATION_SOURCES = Math.ceil(1 / ALPHA) - 1;
export const EVIDENCE_SIZE = EVIDENCE_GROUPS.length * 2;

interface Prototype {
  readonly label: Origin;
  readonly center: readonly number[];
  readonly calibratedDistances: readonly number[];
}

/** Experimental fitted state. Compatibility ranks are not class probabilities. */
export interface OriginModel {
  readonly schema: typeof EVIDENCE_SCHEMA;
  readonly scale: readonly number[];
  readonly classes: readonly Prototype[];
}

type UncertainReason = QualityReason | 'calibration-not-validated' | 'outside-calibration' |
  'multiple-compatible-origins' | 'conflicting-evidence';

export type OriginDecision =
  | { readonly status: 'uncertain'; readonly reasons: readonly UncertainReason[]; readonly compatible?: readonly Origin[] }
  | { readonly status: 'classified'; readonly label: Origin; readonly compatible: readonly Origin[] };

export function usableVector(vector: readonly number[] | null): vector is readonly number[] {
  return vector !== null && vector.length === EVIDENCE_SIZE && vector.every(x => Number.isFinite(x) && Math.abs(x) <= 1);
}

export function groupDistances(vector: readonly number[], center: readonly number[], scale: readonly number[]) {
  return EVIDENCE_GROUPS.map(({ first }) =>
    (((vector[first] - center[first]) / scale[first]) ** 2 +
      ((vector[first + 1] - center[first + 1]) / scale[first + 1]) ** 2) / 2);
}

export function meanDistance(groups: readonly number[]) {
  return groups.reduce((sum, x) => sum + x, 0) / groups.length;
}

export function decideOrigin(evidence: OriginEvidence, model?: OriginModel): OriginDecision {
  if (evidence.quality.length > 0) return {
    status: 'uncertain', reasons: model ? evidence.quality : [...evidence.quality, 'calibration-not-validated'],
  };
  if (!usableVector(evidence.vector)) return { status: 'uncertain', reasons: ['missing-features'] };
  if (!model || evidence.schema !== model.schema || model.scale.length !== EVIDENCE_SIZE ||
      model.scale.some(x => !Number.isFinite(x) || x <= 1e-12) ||
      model.classes.length !== ORIGINS.length ||
      new Set(model.classes.map(c => c.label)).size !== ORIGINS.length ||
      model.classes.some(c => !ORIGINS.includes(c.label) || !usableVector(c.center) ||
        c.calibratedDistances.length < MIN_CALIBRATION_SOURCES ||
        c.calibratedDistances.some(x => !Number.isFinite(x) || x < 0))) {
    return { status: 'uncertain', reasons: ['calibration-not-validated'] };
  }
  const vector = evidence.vector;
  const scored = model.classes.map(item => {
    const groups = groupDistances(vector, item.center, model.scale);
    const distance = meanDistance(groups);
    const tail = item.calibratedDistances.filter(value => value >= distance).length;
    return { label: item.label, groups, compatible: (tail + 1) / (item.calibratedDistances.length + 1) > ALPHA };
  });
  const compatible = ORIGINS.filter(label => scored.some(s => s.label === label && s.compatible));
  if (compatible.length === 0) return { status: 'uncertain', reasons: ['outside-calibration'], compatible };
  if (compatible.length !== 1) return { status: 'uncertain', reasons: ['multiple-compatible-origins'], compatible };
  const [label] = compatible;
  const selected = scored.find(s => s.label === label);
  if (!selected || EVIDENCE_GROUPS.some((_, g) =>
    scored.some(other => other.label !== label && other.groups[g] <= selected.groups[g]))) {
    return { status: 'uncertain', reasons: ['conflicting-evidence'], compatible };
  }
  return { status: 'classified', label, compatible };
}
