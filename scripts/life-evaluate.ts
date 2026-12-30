import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { chromium } from '@playwright/test';
import { evaluateOrigins, fitOriginModel, type LabeledObservation } from '../src/tools/ai-image-detector/origin/evaluation.ts';
import { PILOT_SOURCES } from '../src/tools/ai-image-detector/tests/origin-sources.ts';
import type { measurePilotFile } from '../src/tools/ai-image-detector/tests/origin-experiment.ts';

const [, , directory, port = '5173'] = process.argv;
if (!directory || !/^\d{1,5}$/.test(port)) throw Error('Usage: life-evaluate.ts <local source directory> [loopback port]');
const origin = 'http://127.0.0.1:' + port;
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
  await page.route(origin + '/life-origin-pilot', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><title>LIFE pilot</title><input type="file" id="image">',
  }));
  await page.goto(origin + '/life-origin-pilot');
  const rows: LabeledObservation[] = [];
  const timing = [];
  for (const source of PILOT_SOURCES) {
    const buffer = await readFile(resolve(directory, source.id + '.image'));
    if (createHash('sha256').update(buffer).digest('hex') !== source.sha256) {
      throw Error('Source bytes differ from pinned rights/provenance record: ' + source.id);
    }
    const jpeg = source.archive.endsWith('.jpg');
    await page.locator('#image').setInputFiles({ name: source.id + (jpeg ? '.jpg' : '.png'),
      mimeType: jpeg ? 'image/jpeg' : 'image/png', buffer });
    const result = await page.evaluate(async ({ path, crop }) => {
      const module: { measurePilotFile: typeof measurePilotFile } = await import(path);
      const picker = document.getElementById('image');
      if (!(picker instanceof HTMLInputElement) || !picker.files?.[0]) throw Error('Missing local pilot file.');
      return module.measurePilotFile(picker.files[0], crop);
    }, { path: '/src/tools/ai-image-detector/tests/origin-experiment.ts', crop: source.cropRightHalf === true });
    for (const measurement of result) {
      const id = source.id + '/' + measurement.variant;
      rows.push({ id, sourceId: source.id, split: 'test', label: source.label, generatorFamily: source.family,
        variant: measurement.variant, evidence: measurement.evidence });
      timing.push({ id, image: measurement.image, engineMs: measurement.engineMs,
        estimatedResidentBytes: measurement.estimatedResidentBytes });
    }
  }
  const fit = fitOriginModel(rows);
  const originals = new Map(rows.filter(row => row.variant === 'original').map(row => [row.sourceId, row.evidence]));
  const measured = rows.map(({ id, sourceId, evidence }) => {
    const original = originals.get(sourceId)?.groups.flatMap(group => group.signals) ?? [];
    const signals = evidence.groups.flatMap(group => group.signals).map((signal, index) => {
      const reference = original[index]?.value;
      return { ...signal, delta: reference == null || signal.value === null ? null : signal.value - reference };
    });
    return { id, opaqueCoverage: evidence.opaqueCoverage, complete: evidence.vector !== null, signals };
  });
  console.log(JSON.stringify({ browser: browser.version(), fit, test: evaluateOrigins(rows), measured, timing }, null, 2));
} finally {
  await browser.close();
}
