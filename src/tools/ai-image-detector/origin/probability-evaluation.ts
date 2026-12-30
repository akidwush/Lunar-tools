import { ORIGINS, type Origin } from './classifier.ts';
import { validateSplits, type Split } from './evaluation.ts';
import {
  DIMENSIONS, PROBABILITY_SCHEMA, estimateProbability, logit, sigmoid, standardized,
  type CalibratedLogit, type ProbabilityModel, type RasterSignals,
} from './probability.ts';

export interface ProbabilityObservation {
  readonly id: string;
  readonly sourceId: string;
  readonly split: Split;
  readonly label: Origin;
  readonly generatorFamily?: string;
  readonly domain?: string;
  readonly signals: RasterSignals | null;
}

export function isAi(label: Origin) {
  return label === 'ai-generated' || label === 'ai-edited';
}

type Example = { input: readonly number[]; target: number; weight: number };
type Measurement = { truth: boolean; probability: number | null };

function examples(rows: readonly ProbabilityObservation[],
  inputs: (row: ProbabilityObservation) => readonly number[], label: (label: Origin) => boolean): Example[] {
  const clusters = new Map<string, number>();
  for (const row of rows) clusters.set(row.sourceId, (clusters.get(row.sourceId) ?? 0) + 1);
  return rows.map(row => ({
    input: inputs(row), target: Number(label(row.label)), weight: 1 / (clusters.get(row.sourceId) ?? 1),
  }));
}

/** Full-batch penalized binary log-likelihood. The first coordinate can be constrained positive. */
function regress(rows: readonly Example[], initial: readonly number[], penalty: readonly number[], positive = false) {
  const weights = [...initial];
  const totalWeight = rows.reduce((sum, row) => sum + row.weight, 0);
  const norm = rows.reduce((sum, row) =>
    sum + row.weight * row.input.reduce((n, x) => n + x * x, 0), 0) / totalWeight;
  const rate = 1 / (norm / 4 + Math.max(...penalty));
  for (let step = 0; step < 1200; step++) {
    const gradient = weights.map((value, j) => (value - initial[j]) * penalty[j]);
    for (const row of rows) {
      const linear = row.input.reduce((sum, x, j) => sum + x * weights[j], 0);
      const residual = (sigmoid(linear) - row.target) * row.weight / totalWeight;
      for (let j = 0; j < gradient.length; j++) gradient[j] += residual * row.input[j];
    }
    for (let j = 0; j < weights.length; j++) weights[j] -= rate * gradient[j];
    if (positive) weights[0] = Math.max(0, weights[0]);
  }
  return weights;
}

function trainAndCalibrate(train: readonly ProbabilityObservation[], calibration: readonly ProbabilityObservation[],
  standard: (row: ProbabilityObservation) => readonly number[], label: (origin: Origin) => boolean): CalibratedLogit {
  const predictor = (row: ProbabilityObservation) => [...standard(row), 1];
  const weights = regress(examples(train, predictor, label), Array<number>(DIMENSIONS + 1).fill(0),
    [...Array<number>(DIMENSIONS).fill(0.18), 0]);
  const calInput = (row: ProbabilityObservation) => [logit(weights, standard(row)), 1];
  const [slope, intercept] = regress(examples(calibration, calInput, label), [1, 0], [0.06, 0.02], true);
  return { weights, slope, intercept };
}

const ratio = (sum: number, count: number) => count ? sum / count : null;

export function summarizeProbabilities(rows: readonly Measurement[], prior: number) {
  const bins = Array.from({ length: 5 }, () => ({ n: 0, observed: 0, expected: 0 }));
  let tp = 0, tn = 0, fp = 0, fn = 0, brier = 0, baseline = 0, measured = 0;
  for (const {truth, probability} of rows) {
    if (probability === null) continue;
    const truthValue = Number(truth);
    measured++;
    brier += (probability - truthValue) ** 2;
    baseline += (prior - truthValue) ** 2;
    const bin = bins[Math.min(4, Math.floor(probability * 5))];
    bin.n++; bin.observed += truthValue; bin.expected += probability;
    if (probability >= 0.5) {
      if (truth) tp++; else fp++;
    } else if (truth) fn++; else tn++;
  }
  const recall = ratio(tp, tp + fn);
  const specificity = ratio(tn, tn + fp);
  return {
    samples: rows.length, measured, abstained: rows.length - measured, coverage: ratio(measured, rows.length),
    tp, tn, falsePositive: fp, falseNegative: fn,
    falsePositiveRate: ratio(fp, fp + tn), falseNegativeRate: ratio(fn, fn + tp),
    precision: ratio(tp, tp + fp), recall,
    recallIncludingAbstention: ratio(tp, rows.filter(row => row.truth).length),
    balancedAccuracy: recall !== null && specificity !== null ? (recall + specificity) / 2 : null,
    brier: ratio(brier, measured), baselineBrier: ratio(baseline, measured),
    calibrationError: ratio(bins.reduce((sum, bin) => sum + Math.abs(bin.observed - bin.expected), 0), measured),
    bins: bins.map(bin => ({ count: bin.n, observed: ratio(bin.observed, bin.n), predicted: ratio(bin.expected, bin.n) })),
  };
}

export function runProbabilityExperiment(rows: readonly ProbabilityObservation[]) {
  const families = validateSplits(rows);
  const keys = new Set<string>();
  for (const row of rows) {
    const key = JSON.stringify([row.sourceId, row.label]);
    if (keys.has(key)) throw Error('Use only one original per source and class.');
    keys.add(key);
    if (row.signals && (row.signals.length !== DIMENSIONS ||
      row.signals.some(x => x !== null && !Number.isFinite(x)))) throw Error('Invalid forensic feature row.');
  }
  const usable = (split: Split) => rows.filter(row => row.split === split && row.signals !== null);
  const train = usable('train'), cal = usable('calibration');
  const test = rows.filter(row => row.split === 'test');
  const counts = ORIGINS.map(label => ({
    label, train: train.filter(x => x.label === label).length, calibration: cal.filter(x => x.label === label).length,
    test: test.filter(x => x.label === label).length,
  }));
  // Minimums validate independent source support. Release still depends on held-out results.
  if (counts.some(c => c.train < 2 || c.calibration < 8 || c.test < 6)) return { status: 'insufficient' as const, counts, families };

  const columns = Array.from({length:DIMENSIONS}, (_, i) => train.flatMap(row => {
    const value = row.signals?.[i]; return value == null ? [] : [value];
  }));
  const mean = columns.map(values => values.reduce((sum, x) => sum + x, 0) / (values.length || 1));
  const scale = columns.map((values, i) => {
    const deviation = Math.sqrt(values.reduce((sum, value) => sum + (value - mean[i]) ** 2, 0) / (values.length || 1));
    return deviation > 1e-9 ? deviation : 1;
  });
  const standard = (row: ProbabilityObservation) => standardized(row.signals ?? [], mean, scale);
  const spread = cal.map(row => Math.max(...standard(row).map(Math.abs))).sort((a, b) => a - b);
  const support = spread[Math.ceil(0.98 * spread.length) - 1];
  const subtype = (label: Origin) => label === 'ai-edited';
  const calAi = cal.filter(row => isAi(row.label));
  const calPrior = calAi.length / cal.length;
  const subtypePrior = calAi.filter(row => subtype(row.label)).length / calAi.length;
  const model: ProbabilityModel = {
    schema: PROBABILITY_SCHEMA, mean, scale, support,
    ai: trainAndCalibrate(train, cal, standard, isAi),
    editedGivenAi: trainAndCalibrate(train.filter(row => isAi(row.label)), calAi, standard, subtype),
  };
  const predictions = test.map(row => ({row, estimate: estimateProbability(row.signals, model)}));
  const binary = predictions.map(({row, estimate}) => ({truth:isAi(row.label), probability:estimate?.ai ?? null}));
  const aiDetails = predictions.filter(({row}) => isAi(row.label)).map(({row, estimate}) => ({
    truth: subtype(row.label),
    probability: estimate && estimate.aiEdited !== null && estimate.ai > 0 ? estimate.aiEdited / estimate.ai : null,
  }));
  const byDomain = [...new Set(test.map(row => row.domain ?? row.label))].sort().map(domain => ({
    domain,
    ...summarizeProbabilities(predictions.filter(({row}) => (row.domain ?? row.label) === domain)
      .map(({row, estimate}) => ({truth:isAi(row.label), probability:estimate?.ai ?? null})), calPrior),
  }));
  const overall = summarizeProbabilities(binary, calPrior);
  const details = summarizeProbabilities(aiDetails, subtypePrior);
  // Freeze gates before evaluating held-out labels. Metrics are compared to calibration-prior baselines.
  function passes(stats: ReturnType<typeof summarizeProbabilities>) {
    return stats.coverage !== null && stats.coverage >= 0.6 &&
      stats.brier !== null && stats.baselineBrier !== null && stats.brier < stats.baselineBrier &&
      stats.balancedAccuracy !== null && stats.balancedAccuracy > 0.5 &&
      stats.calibrationError !== null && stats.calibrationError <= 0.18;
  }
  const modelApproved = passes(overall);
  const subtypeApproved = modelApproved && passes(details);
  return {
    status:'evaluated' as const, families, counts, overall, details, byDomain,
    testSources:new Set(test.map(row=>row.sourceId)).size,
    trainFeatures:columns.map(values=>values.length),
    modelApproved, subtypeApproved,
    model: modelApproved ? {...model, editedGivenAi:subtypeApproved ? model.editedGivenAi : undefined} : null,
  };
}
