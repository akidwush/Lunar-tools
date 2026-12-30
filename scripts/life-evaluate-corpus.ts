import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { ORIGINS, type Origin } from '../src/tools/ai-image-detector/origin/classifier.ts';
import { evaluateOrigins, fitOriginModel, validateSplits, type LabeledObservation, type Split } from '../src/tools/ai-image-detector/origin/evaluation.ts';
import { runProbabilityExperiment, type ProbabilityObservation } from '../src/tools/ai-image-detector/origin/probability-evaluation.ts';
import { PROBABILITY_CODEC, PROBABILITY_SCHEMA } from '../src/tools/ai-image-detector/origin/probability.ts';
import type { measureCorpusFile, measureProbabilityFile } from '../src/tools/ai-image-detector/tests/origin-experiment.ts';

const splits = ['train', 'calibration', 'test'] as const;
const licenses = ['CC0-1.0', 'CC-BY-2.0', 'CC-BY-3.0', 'CC-BY-4.0', 'CC-BY-SA-3.0', 'CC-BY-SA-3.0-GR', 'CC-BY-SA-4.0', 'Public Domain', 'Apache-2.0'] as const;
const processes: Record<Origin, string> = {
  photography: 'camera', 'human-illustration': 'human-authored',
  'ai-generated': 'full-generation', 'ai-edited': 'localized-ai-edit',
};

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw Error('Expected corpus record.');
  return value as Record<string, unknown>;
}

function required(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw Error('A required corpus field is missing.');
  return value;
}

function publicReference(value: unknown) {
  const url = new URL(required(value));
  if (url.protocol !== 'https:' || url.username || url.password || url.search) {
    throw Error('Use public HTTPS source citations without credentials or query strings.');
  }
}

function member<T extends string>(options: readonly T[], input: unknown): T {
  const value = options.find(option => option === input);
  if (!value) throw Error('Invalid corpus category or license.');
  return value;
}

function parseManifest(input: unknown) {
  if (!Array.isArray(input) || input.length === 0 || input.length > 400) throw Error('Expected 1–400 corpus entries.');
  const ids = new Set<string>();
  const digests = new Map<string, Split>();
  return input.map(value => {
    const row = record(value);
    const id = required(row.id);
    const sha256 = required(row.sha256);
    const sourceId = required(row.sourceId);
    const split = member(splits, row.split);
    const label = member(ORIGINS, row.label);
    if (!/^[a-z0-9-]+$/.test(id) || ids.has(id) || !/^[a-f0-9]{64}$/.test(sha256)) {
      throw Error('Invalid or repeated corpus ID or invalid file hash.');
    }
    ids.add(id);
    const previous = digests.get(sha256);
    if (previous && previous !== split) throw Error('Identical image bytes in different splits.');
    digests.set(sha256, split);
    if (row.process !== processes[label]) throw Error('Document the transformation behind the label: ' + id);
    publicReference(row.reference);
    if (!Array.isArray(row.credits) || row.credits.length < (label === 'ai-edited' ? 2 : 1)) {
      throw Error('Missing original-image or derivative credit: ' + id);
    }
    for (const value of row.credits) {
      const credit = record(value);
      required(credit.author);
      publicReference(credit.reference);
      member(licenses, credit.license);
    }
    const generatorFamily = label.startsWith('ai-') ? required(row.generatorFamily) : undefined;
    const cropRightHalf = row.transform === 'right-half';
    if (row.transform !== undefined && !cropRightHalf) throw Error('Unknown source crop: ' + id);
    return { id, sha256, sourceId, split, label, generatorFamily, cropRightHalf, domain: typeof row.domain === 'string' ? row.domain : undefined };
  });
}

const [, , manifestPath, port = '5173', mode] = process.argv;
if (!manifestPath || !/^\d{1,5}$/.test(port)) throw Error('Usage: life-evaluate-corpus.ts <manifest.json> [loopback port] [--probability]');
const manifest = parseManifest(JSON.parse(await readFile(manifestPath, 'utf8')));
validateSplits(manifest);
const origin = 'http://127.0.0.1:' + port;
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
  await page.route(origin + '/life-corpus', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><title>LIFE corpus evaluation</title><input type="file" id="image">',
  }));
  await page.goto(origin + '/life-corpus');
  const rows: LabeledObservation[] = [];
  const probabilityRows: (ProbabilityObservation & { sha256: string })[] = [];
  const rejected: { id: string; message: string }[] = [];
  for (const { id, sha256, sourceId, split, label, generatorFamily, cropRightHalf, domain } of manifest) {
    const buffer = await readFile(resolve(dirname(manifestPath), id + '.image'));
    if (createHash('sha256').update(buffer).digest('hex') !== sha256) throw Error('Unexpected bytes for ' + id);
    await page.locator('#image').setInputFiles({ name: id, mimeType: 'application/octet-stream', buffer });
    try {
      if (mode === '--probability') {
        const signals = await page.evaluate(async ({ path, crop }) => {
          const module: { measureProbabilityFile: typeof measureProbabilityFile } = await import(path);
          const file = document.querySelector<HTMLInputElement>('#image')?.files?.[0];
          if (!file) throw Error('No local input.');
          return module.measureProbabilityFile(file, crop);
        }, { path: '/src/tools/ai-image-detector/tests/origin-experiment.ts', crop: cropRightHalf });
        probabilityRows.push({id, sourceId, split, label, generatorFamily, domain, sha256, signals});
        continue;
      }
      const result = await page.evaluate(async ({ path, stress, crop }) => {
        const module: { measureCorpusFile: typeof measureCorpusFile } = await import(path);
        const file = document.querySelector<HTMLInputElement>('#image')?.files?.[0];
        if (!file) throw Error('No local input.');
        return module.measureCorpusFile(file, stress, crop);
      }, { path: '/src/tools/ai-image-detector/tests/origin-experiment.ts', stress: split === 'test', crop: cropRightHalf });
      for (const { variant, evidence } of result) {
        rows.push({ id: id + '/' + variant, sourceId, split, label, generatorFamily, variant, evidence });
      }
    } catch (error) {
      rejected.push({ id, message: error instanceof Error ? error.message.split('\n')[0] : 'decode failed' });
    }
  }
  if (mode === '--probability') {
    console.log(JSON.stringify({ schema: PROBABILITY_SCHEMA, codec: PROBABILITY_CODEC, browser: browser.version(), rejected,
      rows: probabilityRows, evaluation: runProbabilityExperiment(probabilityRows) }, null, 2));
  } else {
    const fit = fitOriginModel(rows);
    const model = fit.status === 'experimental' ? fit.model : undefined;
    const canonical = rows.filter(row => row.variant === 'original');
    const selection = splits.map(split => ({
      split, sources: new Set(manifest.filter(row => row.split === split).map(row => row.sourceId)).size,
      classes: ORIGINS.map(label => ({
        label, submitted: manifest.filter(row => row.split === split && row.label === label).length,
        complete: canonical.filter(row => row.split === split && row.label === label && row.evidence.vector !== null).length,
      })),
    }));
    console.log(JSON.stringify({ browser: browser.version(), selection, rejected,
      fit: fit.status === 'experimental' ? { status: fit.status, counts: fit.counts } : fit,
      canonical: evaluateOrigins(canonical, model), stress: evaluateOrigins(rows, model) }, null, 2));
  }
} finally {
  await browser.close();
}
