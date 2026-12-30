import { readFile } from 'node:fs/promises';
import { ORIGINS } from '../src/tools/ai-image-detector/origin/classifier.ts';
import { runProbabilityExperiment, type ProbabilityObservation } from '../src/tools/ai-image-detector/origin/probability-evaluation.ts';
import { PROBABILITY_CODEC, PROBABILITY_SCHEMA } from '../src/tools/ai-image-detector/origin/probability.ts';

const [, , path, mode] = process.argv;
if (!path || (mode && mode !== '--model')) {
  throw Error('Usage: life-fit-probability.ts <observations.json> [--model]');
}
const corpus: unknown = JSON.parse(await readFile(path, 'utf8'));
if (typeof corpus !== 'object' || !corpus || !('schema' in corpus) || corpus.schema !== PROBABILITY_SCHEMA ||
  !('codec' in corpus) || corpus.codec !== PROBABILITY_CODEC || !('rows' in corpus) || !Array.isArray(corpus.rows)) {
  throw Error('Invalid corpus schema or normalization.');
}
const byteSplits = new Map<string, string>();
const rows: ProbabilityObservation[] = corpus.rows.map((item: unknown) => {
  if (typeof item !== 'object' || !item || !('id' in item) || typeof item.id !== 'string' ||
    !('sourceId' in item) || typeof item.sourceId !== 'string' || !('split' in item) ||
    (item.split !== 'train' && item.split !== 'calibration' && item.split !== 'test') || !('label' in item) ||
    !('signals' in item)) throw Error('Invalid labeled observation.');
  const label = ORIGINS.find(origin => origin === item.label);
  const signals = item.signals;
  if (!label || (signals !== null && !(Array.isArray(signals) && signals.every(x =>
    x === null || typeof x === 'number' && Number.isFinite(x))))) throw Error('Invalid label or signal.');
  if (signals) {
    if (!('sha256' in item) || typeof item.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.sha256)) {
      throw Error('Measured files require a SHA-256 receipt.');
    }
    const previous = byteSplits.get(item.sha256);
    if (previous && previous !== item.split) throw Error('Identical bytes cross partitions.');
    byteSplits.set(item.sha256, item.split);
  }
  return {
    id:item.id, sourceId:item.sourceId, split:item.split, label, signals,
    generatorFamily:'generatorFamily' in item && typeof item.generatorFamily === 'string' ? item.generatorFamily : undefined,
    domain:'domain' in item && typeof item.domain === 'string' ? item.domain : undefined,
  };
});
const result = runProbabilityExperiment(rows);
if (mode === '--model') {
  if (result.status !== 'evaluated' || !result.model) throw Error('Held-out release gates failed.');
  console.log(`import type { ProbabilityModel } from './probability.ts';\n\n// Fitted by scripts/life-fit-probability.ts from the reviewed LIFE observation receipt.\nexport const VALIDATED_MODEL: ProbabilityModel | undefined = ${JSON.stringify(result.model, null, 2)};`);
} else if (result.status === 'evaluated') {
  const {model: _model, ...metrics} = result;
  console.log(JSON.stringify(metrics, null, 2));
} else console.log(JSON.stringify(result, null, 2));
