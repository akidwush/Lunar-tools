import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeImage } from '../index.ts';
import { collectEvidence, EVIDENCE_SCHEMA, type OriginEvidence } from '../origin/evidence.ts';
import { decideOrigin, MIN_CALIBRATION_SOURCES, ORIGINS } from '../origin/classifier.ts';
import { evaluateOrigins, fitOriginModel, validateSplits, type LabeledObservation } from '../origin/evaluation.ts';
import { fixture } from './fixtures.ts';

const evidence = (vector: readonly number[]): OriginEvidence => ({
  schema: EVIDENCE_SCHEMA, vector, quality: [], opaqueCoverage: 1, groups: [],
});
function syntheticObservations() {
  const rows: LabeledObservation[] = [];
  for (const [index, label] of ORIGINS.entries()) for (const split of ['train', 'calibration', 'test'] as const) {
    const count = split === 'test' ? 1 : split === 'train' ? 6 : MIN_CALIBRATION_SOURCES;
    for (let i = 0; i < count; i++) {
      const id = label + '-' + split + '-' + i;
      const base = 0.1 + 0.2 * index;
      const v = base + (split === 'test' ? 0 : (i % 3 - 1) * 0.007);
      rows.push({ id, sourceId: id, split, label, variant: 'original',
        generatorFamily: label.startsWith('ai-') ? 'fixture-' + split : undefined,
        evidence: evidence(Array(6).fill(v)) });
    }
  }
  return rows;
}

test('LIFE origin baseline abstains with and without metadata and leaves Phase 01 unchanged', async () => {
  const report = await analyzeImage(fixture('benchmark', 64, 64));
  assert.equal(report.classification, 'not_evaluated');
  const original = collectEvidence(report);
  assert.equal(original.vector?.length, 6);
  const marked = collectEvidence({ ...report, metadata: { ...report.metadata, provenance: {
    state: 'unverified', carriers: ['png-caBX'],
  } } });
  assert.deepEqual(marked, original);
  assert.deepEqual(decideOrigin(original), {
    status: 'uncertain', reasons: ['calibration-not-validated'],
  });
  const small = collectEvidence(await analyzeImage(fixture('transparent', 10, 10)));
  assert.equal(small.vector, null);
  assert.ok(small.quality.includes('small-overview') && small.quality.includes('low-opaque-coverage'));
  const incompatible = collectEvidence({ ...report, metadata: { ...report.metadata, dimensions: { width: 192, height: 128 } } });
  assert.ok(incompatible.quality.includes('dimension-conflict'));
});

test('evidence fusion prototypes and compatibility protocol fit only independent development rows', () => {
  const rows = syntheticObservations();
  const fit = fitOriginModel(rows);
  assert.equal(fit.status, 'experimental');
  if (fit.status !== 'experimental') return;
  for (const row of rows.filter(x => x.split === 'test')) {
    assert.deepEqual(decideOrigin(row.evidence, fit.model), {
      status: 'classified', label: row.label, compatible: [row.label],
    });
  }
  assert.equal(decideOrigin(evidence([1, 1, 1, 1, 1, 1]), fit.model).status, 'uncertain');
  const disagree = decideOrigin(evidence([0.1, 0.1, 0.3, 0.3, 0.7, 0.7]), fit.model);
  assert.equal(disagree.status, 'uncertain');
  assert.equal(fitOriginModel(rows.filter(x => x.split !== 'calibration')).status, 'insufficient');
  assert.equal(fitOriginModel(rows.filter(x => !(x.label === 'ai-edited' && x.split === 'calibration' && x.id.endsWith('-1')))).status, 'insufficient');

  const decision = evaluateOrigins(rows, fit.model);
  assert.equal(decision.overall.coverage, 1);
  assert.equal(decision.overall.accuracyAmongDecided, 1);
  assert.equal(decision.overall.calibration.setInclusion, 1);
  const baseline = evaluateOrigins(rows);
  assert.equal(baseline.overall.coverage, 0);
  assert.equal(baseline.overall.uncertain, 4);
  assert.equal(baseline.overall.accuracyAmongDecided, null);
  assert.equal(baseline.overall.calibration.setInclusion, null);
  assert.ok(baseline.overall.classes.every(c => c.recallIncludingAbstention === 0 && c.precision === null &&
    c.falseNegative === 0 && c.missedIncludingAbstention === 1));
});

test('a set singleton still abstains when the evidence groups contradict each other', () => {
  const rows = syntheticObservations();
  const fit = fitOriginModel(rows);
  assert.equal(fit.status, 'experimental');
  if (fit.status !== 'experimental') return;
  const altered = { ...fit.model, classes: fit.model.classes.map(item => ({
    ...item, calibratedDistances: item.label === 'photography' ? Array(MIN_CALIBRATION_SOURCES).fill(100) : item.calibratedDistances,
  })) };
  assert.deepEqual(decideOrigin(evidence([0.1, 0.1, 0.3, 0.3, 0.1, 0.1]), altered), {
    status: 'uncertain', reasons: ['conflicting-evidence'], compatible: ['photography'],
  });
});

test('evaluation rejects source and family leakage, and reports errors separately from abstentions', () => {
  const rows = syntheticObservations();
  const [source] = rows;
  const derivative: LabeledObservation = { ...source, id: 'same-source-derivative', split: 'test', variant: 'resized' };
  assert.throws(() => validateSplits([...rows, derivative]), /Source group leaks/);
  const generated = rows.find(x => x.label === 'ai-generated' && x.split === 'train');
  assert.ok(generated);
  assert.throws(() => validateSplits([...rows, { ...generated, id: 'seen-family', sourceId: 'fresh', split: 'test' }]), /Generator family leaks/);
  const fit = fitOriginModel(rows);
  assert.equal(fit.status, 'experimental');
  if (fit.status !== 'experimental') return;
  const target = rows.find(x => x.split === 'test' && x.label === 'ai-generated');
  assert.ok(target);
  const wrong = { ...target, evidence: evidence([0.1, 0.1, 0.1, 0.1, 0.1, 0.1]) };
  const evaluation = evaluateOrigins(rows.map(row => row.id === target.id ? wrong : row), fit.model);
  assert.equal(evaluation.overall.classes.find(c => c.label === 'photography')?.falsePositive, 1);
  assert.equal(evaluation.overall.classes.find(c => c.label === 'ai-generated')?.falseNegative, 1);
  assert.equal(evaluation.overall.uncertain, 0);
});

test('calibration can use paired classes inside one split and rejects repeated class originals', () => {
  const rows = syntheticObservations();
  const camera = rows.find(row => row.split === 'calibration' && row.label === 'photography');
  const edited = rows.find(row => row.split === 'calibration' && row.label === 'ai-edited');
  assert.ok(camera && edited);
  const paired = rows.map(row => row === edited ? { ...row, sourceId: camera.sourceId } : row);
  const fit = fitOriginModel(paired);
  assert.equal(fit.status, 'experimental');
  assert.ok(fit.counts.every(count => count.calibration === MIN_CALIBRATION_SOURCES));
  assert.throws(() => fitOriginModel([...paired, { ...camera, id: 'duplicate-camera' }]), /source and class/);
  assert.throws(() => validateSplits([
    ...paired, { ...edited, id: 'family-in-train', sourceId: 'independent-photo', split: 'train' },
  ]), /Generator family leaks/);
});
