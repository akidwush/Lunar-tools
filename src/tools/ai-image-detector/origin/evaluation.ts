import {
  decideOrigin, EVIDENCE_SIZE, groupDistances, meanDistance, MIN_CALIBRATION_SOURCES, ORIGINS,
  usableVector, type Origin, type OriginDecision, type OriginModel,
} from './classifier.ts';
import { EVIDENCE_SCHEMA, type OriginEvidence } from './evidence.ts';

export type Split = 'train' | 'calibration' | 'test';
export type Variant = 'original' | 'jpeg-recompressed' | 'resized' | 'metadata-stripped';
export interface LabeledObservation {
  readonly id: string;
  readonly sourceId: string;
  readonly split: Split;
  readonly label: Origin;
  readonly generatorFamily?: string;
  readonly variant: Variant;
  readonly evidence: OriginEvidence;
}

export function validateSplits(rows: readonly LabeledObservation[]) {
  const sources = new Map<string, Split>();
  const developmentFamilies = new Set<string>(), testFamilies = new Set<string>();
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row.id.trim() || ids.has(row.id) || !row.sourceId.trim()) throw new Error('Invalid or duplicate observation ID.');
    ids.add(row.id);
    const previous = sources.get(row.sourceId);
    if (previous && row.split !== previous) throw new Error('Source group leaks across splits: ' + row.sourceId);
    sources.set(row.sourceId, row.split);
    const synthetic = row.label === 'ai-generated' || row.label === 'ai-edited';
    if (synthetic && !row.generatorFamily?.trim()) throw new Error('AI observations need a documented generator family.');
    if (row.generatorFamily) {
      const family = row.generatorFamily.trim().toLowerCase();
      (row.split === 'test' ? testFamilies : developmentFamilies).add(family);
    }
  }
  for (const family of testFamilies) if (developmentFamilies.has(family)) {
    throw new Error('Generator family leaks into held-out test: ' + family);
  }
  return { developmentFamilies: [...developmentFamilies].sort(), testFamilies: [...testFamilies].sort() };
}

function independentVectors(rows: readonly LabeledObservation[], split: Split) {
  const seen = new Set<string>();
  const independent: { label: Origin; vector: readonly number[] }[] = [];
  for (const row of rows) {
    if (row.split !== split || row.variant !== 'original') continue;
    if (seen.has(row.sourceId)) throw new Error('Only one original per source can fit ' + split + '.');
    seen.add(row.sourceId);
    const { evidence } = row;
    if (evidence.schema === EVIDENCE_SCHEMA && evidence.quality.length === 0 && usableVector(evidence.vector)) {
      independent.push({ label: row.label, vector: evidence.vector });
    }
  }
  return independent;
}

type Fit = { readonly status: 'insufficient'; readonly reason: string } |
  { readonly status: 'experimental'; readonly model: OriginModel };

/** Equal weight per independent source, coordinate-wise pooled scaling, class centroid. */
export function fitOriginModel(rows: readonly LabeledObservation[]): Fit {
  validateSplits(rows);
  const train = independentVectors(rows, 'train');
  const calibration = independentVectors(rows, 'calibration');
  for (const label of ORIGINS) {
    if (train.filter(row => row.label === label).length < 2 ||
        calibration.filter(row => row.label === label).length < MIN_CALIBRATION_SOURCES) {
      return { status: 'insufficient', reason: 'Independent sources per class do not meet training/calibration minimums.' };
    }
  }
  const columns = Array.from({ length: EVIDENCE_SIZE }, (_, i) => train.map(row => row.vector[i]));
  const scale = columns.map(column => {
    const mean = column.reduce((sum, x) => sum + x, 0) / column.length;
    return Math.sqrt(column.reduce((sum, x) => sum + (x - mean) ** 2, 0) / column.length);
  });
  if (scale.some(value => value <= 1e-12)) return { status: 'insufficient', reason: 'Degenerate training feature.' };
  const classes = ORIGINS.map(label => {
    const examples = train.filter(row => row.label === label);
    const center = Array.from({ length: EVIDENCE_SIZE }, (_, i) =>
      examples.reduce((sum, row) => sum + row.vector[i], 0) / examples.length);
    const calibratedDistances = calibration.filter(row => row.label === label)
      .map(row => meanDistance(groupDistances(row.vector, center, scale)));
    return { label, center, calibratedDistances };
  });
  return { status: 'experimental', model: { schema: EVIDENCE_SCHEMA, scale, classes } };
}

interface ObservationResult {
  readonly row: LabeledObservation;
  readonly decision: OriginDecision;
}

const divide = (n: number, d: number) => d > 0 ? n / d : null;

function summarize(results: readonly ObservationResult[]) {
  const decided = results.filter(x => x.decision.status === 'classified');
  const ranked = results.filter(x => x.decision.compatible !== undefined);
  return {
    samples: results.length,
    sources: new Set(results.map(x => x.row.sourceId)).size,
    decided: decided.length,
    uncertain: results.length - decided.length,
    coverage: divide(decided.length, results.length),
    accuracyAmongDecided: divide(decided.filter(x => x.decision.status === 'classified' && x.decision.label === x.row.label).length, decided.length),
    calibration: {
      ranked: ranked.length,
      setInclusion: divide(ranked.filter(x => x.decision.compatible?.includes(x.row.label)).length, ranked.length),
      meanSetSize: divide(ranked.reduce((sum, x) => sum + (x.decision.compatible?.length ?? 0), 0), ranked.length),
    },
    classes: ORIGINS.map(label => {
      const support = results.filter(x => x.row.label === label).length;
      const uncertain = results.filter(x => x.row.label === label && x.decision.status === 'uncertain').length;
      const predicted = decided.filter(x => x.decision.status === 'classified' && x.decision.label === label);
      const truePositive = predicted.filter(x => x.row.label === label).length;
      const falsePositive = predicted.length - truePositive;
      const falseNegative = support - uncertain - truePositive;
      return {
        label, support, uncertain, truePositive, falsePositive, falseNegative,
        precision: divide(truePositive, predicted.length),
        recallAmongDecided: divide(truePositive, support - uncertain),
        recallIncludingAbstention: divide(truePositive, support),
        missedIncludingAbstention: support - truePositive,
      };
    }),
  };
}

export function evaluateOrigins(rows: readonly LabeledObservation[], model?: OriginModel) {
  const split = validateSplits(rows);
  const results = rows.filter(row => row.split === 'test').map(row => ({ row, decision: decideOrigin(row.evidence, model) }));
  const group = (key: (row: LabeledObservation) => string) =>
    [...new Set(results.map(x => key(x.row)))].sort().map(name => ({
      name, ...summarize(results.filter(x => key(x.row) === name)),
    }));
  return {
    split,
    model: model ? 'experimental' : 'not-validated',
    overall: summarize(results),
    byVariant: group(row => row.variant),
    byGeneratorFamily: group(row => row.generatorFamily ?? 'human-source'),
    observations: results.map(({ row, decision }) => ({
      id: row.id, sourceId: row.sourceId, label: row.label, variant: row.variant, decision,
    })),
  };
}
