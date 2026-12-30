import { test, expect } from '@playwright/test';
import type { runCodecExperiment, runWorkerParity } from '../src/tools/ai-image-detector/tests/codec-experiment.ts';

test('LIFE reads real local PNG and JPEG re-encoding without external requests', async ({ page }, info) => {
  const origin = 'http://127.0.0.1:5173';
  const external: string[] = [];
  await page.route('**/*', route => {
    if (route.request().url().startsWith(origin + '/')) return route.continue();
    external.push(route.request().url());
    return route.abort();
  });
  await page.route(origin + '/life-codec-test', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>Local codec test</title>',
  }));
  await page.goto(origin + '/life-codec-test');
  const { report, worker } = await page.evaluate(async (moduleUrl) => {
    const module: { runCodecExperiment: typeof runCodecExperiment; runWorkerParity: typeof runWorkerParity } = await import(moduleUrl);
    return { report: await module.runCodecExperiment(), worker: await module.runWorkerParity() };
  }, '/src/tools/ai-image-detector/tests/codec-experiment.ts');
  expect(report.pngPixelExact).toBe(true);
  expect(worker).toEqual({ transferred: true, same: true });
  expect(external).toEqual([]);
  expect(report.reports.map(entry => [entry.format, entry.state, entry.dimensions])).toEqual([
    ['png', 'available', { width: 192, height: 128 }],
    ['jpeg', 'available', { width: 192, height: 128 }],
    ['jpeg', 'available', { width: 192, height: 128 }],
  ]);
  expect(report.reports[2].firstQuantization).toBeGreaterThan(report.reports[1].firstQuantization ?? 0);
  expect(report.reports[2].metrics).not.toEqual(report.reports[1].metrics);
  await info.attach('life-codec-experiment', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
  console.log('LIFE_CODEC ' + JSON.stringify(report));
});
