import test from 'node:test';
import assert from 'node:assert/strict';
import { ORIGINS } from '../origin/classifier.ts';
import { DIMENSIONS, estimateProbability } from '../origin/probability.ts';
import { isAi, runProbabilityExperiment, summarizeProbabilities, type ProbabilityObservation } from '../origin/probability-evaluation.ts';

test('probability metrics separate errors from abstentions and use proper scoring', () => {
  const result = summarizeProbabilities([
    {truth:true, probability:0.9}, {truth:false, probability:0.8}, {truth:true, probability:0.2},
    {truth:false, probability:0.1}, {truth:true, probability:null},
  ], 0.5);
  assert.equal(result.falsePositive, 1);
  assert.equal(result.falseNegative, 1);
  assert.equal(result.precision, 0.5);
  assert.equal(result.recall, 0.5);
  assert.equal(result.recallIncludingAbstention, 1/3);
  assert.equal(result.coverage, 0.8);
  assert.ok(Math.abs((result.brier ?? 0) - 0.325) < 1e-9);
  assert.ok(Math.abs((result.calibrationError ?? 0) - 0.4) < 1e-9);
});

function rows() {
  const result: ProbabilityObservation[] = [];
  for (const split of ['train','calibration','test'] as const) {
    for (const label of ORIGINS) for (let i = 0; i < 10; i++) {
      const id = [split,label,i].join('-');
      const signals = Array.from({length:DIMENSIONS}, (_, n) =>
        (isAi(label) ? 1 : -1) + (label === 'ai-edited' && n % 2 === 0 ? 1 : 0) + i / 100);
      result.push({id,sourceId:id,split,label,signals,generatorFamily:isAi(label) ? split + '-' + label : undefined});
    }
  }
  return result;
}

test('fits calibrated regression from separate partitions, and rejects source leakage', () => {
  const data = rows();
  const fitted = runProbabilityExperiment(data);
  assert.equal(fitted.status,'evaluated');
  if (fitted.status !== 'evaluated') return;
  assert.equal(fitted.modelApproved,true);
  assert.ok(fitted.model);
  const knownAI = data.find(row => row.label === 'ai-generated')!;
  const result = estimateProbability(knownAI.signals, fitted.model);
  assert.ok(result && result.ai > 0.5 && result.ai < 1);
  assert.equal(result.ai + result.nonAi,1);
  assert.equal(estimateProbability(Array<number>(DIMENSIONS).fill(100), fitted.model),null);
  assert.equal(estimateProbability(knownAI.signals),null);
  const testIndex = data.findIndex(row => row.split === 'test');
  const leaked = [...data];
  leaked[testIndex] = {...leaked[testIndex],sourceId:data[0].sourceId};
  assert.throws(() => runProbabilityExperiment(leaked),/leaks across splits/);
  const uninformative = data.map(row => ({...row,signals:Array<number>(DIMENSIONS).fill(1)}));
  const failed = runProbabilityExperiment(uninformative);
  assert.equal(failed.status,'evaluated');
  if (failed.status === 'evaluated') assert.equal(failed.model,null);
});
