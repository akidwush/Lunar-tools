import { spawnSync } from 'node:child_process';
import { arch, availableParallelism, cpus, platform, release, totalmem } from 'node:os';
import { fileURLToPath } from 'node:url';
import { analyzeImage, LIFE_LIMITS, LifeError, type LifeReport } from '../index.ts';
import { fixture } from './fixtures.ts';

const time = (value: number) => Math.round(value * 1000) / 1000;

async function measure(size: number) {
  const input = fixture('benchmark', size, size);
  const trials: LifeReport[] = [];
  for (let i = 0; i < 3; i++) trials.push(await analyzeImage(input));
  const canonical = ({ performance: _performance, ...stable }: LifeReport) => JSON.stringify(stable);
  const first = trials[0];
  const middle = (values: number[]) => time(values.sort((a, b) => a - b)[1]);
  const timings = Object.fromEntries(Object.keys(first.performance.moduleMs)
    .map(key => [key, middle(trials.map(report => report.performance.moduleMs[key]))]));
  return {
    size, firstMs: time(first.performance.totalMs), medianMs: middle(trials.map(report => report.performance.totalMs)),
    moduleMedianMs: timings, peakRssKiB: process.resourceUsage().maxRSS,
    estimatedResidentBytes: first.performance.estimatedResidentBytes,
    patches: first.analysisCoverage.scales.filter(scale => scale.method === 'native-patch').length,
    valid: first.features.filter(f => f.status === 'valid').length,
    unavailable: first.features.filter(f => f.status === 'unavailable').length,
    deterministic: trials.every(trial => canonical(trial) === canonical(first)),
  };
}

async function code(promise: Promise<unknown>) {
  try { await promise; return 'unexpected-success'; }
  catch (error) { if (error instanceof LifeError) return error.code; throw error; }
}

const [, , mode, value] = process.argv;
if (mode === '--size') {
  const size = Number(value);
  if (!Number.isInteger(size) || size < 1 || size > LIFE_LIMITS.maxSide) throw Error('Invalid benchmark size.');
  console.log(JSON.stringify(await measure(size)));
} else {
  if (mode !== undefined) throw Error('Run without arguments or with --size and a supported side length.');
  const results: unknown[] = [];
  const self = fileURLToPath(import.meta.url);
  for (const n of [256, 512, 1024, 2048, 4096]) {
    const child = spawnSync(process.execPath, ['--experimental-strip-types', self, '--size', String(n)], { encoding: 'utf8' });
    if (child.status !== 0) throw Error('Benchmark subprocess failed: ' + (child.stderr || child.error?.message));
    results.push(JSON.parse(child.stdout));
  }
  const c = new AbortController(), started = performance.now();
  const cancellation = await code(analyzeImage(fixture('noise', 256, 256), {
    signal: c.signal,
    onProgress: p => { if (p.stage === 'color') setTimeout(() => c.abort(), 0); },
  }));
  const cancellationMs = time(performance.now() - started);
  const limits = await code(analyzeImage({ ...fixture('constant', 1, 1), width: LIFE_LIMITS.maxSide + 1 }));
  const budget = await code(analyzeImage(fixture('constant', 32, 32), { memoryLimitBytes: 100 }));
  console.log(JSON.stringify({ environment: { node: process.version, os: platform(), arch: arch(), kernel: release(),
    cpu: cpus()[0]?.model, schedulingParallelism: availableParallelism(), reportedRamBytes: totalmem() }, results,
    rejection: { cancellation, cancellationMs, limits, budget } }, null, 2));
}
