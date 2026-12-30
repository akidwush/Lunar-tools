import { analyzeImage, type AnalysisProgress, type LifeReport } from './index.ts';
import { decodeLocalImage, importFailure, type ImportFailure } from './browser-image.ts';
import { assessImageOrigin } from './origin/index.ts';

export type LifeRequest = { type: 'analyze'; id: number; file: File } | { type: 'cancel'; id: number };
export type BrowserResult = {
  readonly image: LifeReport['image'];
  readonly coverage: LifeReport['analysisCoverage'];
  readonly provenance: LifeReport['metadata']['provenance']['state'];
  readonly assessment: ReturnType<typeof assessImageOrigin>;
  readonly processingMs: number;
  readonly estimatedResidentBytes: number;
  readonly preview?: Blob;
};
export type LifeReply =
  | { type: 'ready'; supported: boolean }
  | { type: 'progress'; id: number; progress: AnalysisProgress | { stage: 'decode' } }
  | { type: 'result'; id: number; result: BrowserResult }
  | { type: 'error'; id: number; reason: ImportFailure | 'cancelled' | 'failed' };

let active: { id: number; controller: AbortController } | undefined;
const send = (reply: LifeReply) => self.postMessage(reply);
send({ type: 'ready', supported: typeof createImageBitmap === 'function' && typeof OffscreenCanvas !== 'undefined' });

self.onmessage = ({ data }: MessageEvent<LifeRequest>) => {
  if (data.type === 'cancel') {
    if (active?.id === data.id) active.controller.abort();
    return;
  }
  if (active) return;
  const controller = new AbortController();
  active = { id: data.id, controller };
  void run(data, controller.signal);
};

async function run(job: Extract<LifeRequest, { type: 'analyze' }>, signal: AbortSignal) {
  const { id } = job;
  const start = performance.now();
  try {
    send({ type: 'progress', id, progress: { stage: 'decode' } });
    const { input, preview } = await decodeLocalImage(job.file, signal, true);
    const report = await analyzeImage(input, {
      signal,
      onProgress: progress => send({ type: 'progress', id, progress }),
    });
    signal.throwIfAborted();
    send({
      type: 'result', id, result: {
        image: report.image, coverage: report.analysisCoverage, provenance: report.metadata.provenance.state,
        assessment: assessImageOrigin(report), processingMs: performance.now() - start,
        estimatedResidentBytes: report.performance.estimatedResidentBytes, preview,
      },
    });
  } catch (error) {
    send({ type: 'error', id, reason: signal.aborted ? 'cancelled' : importFailure(error) });
  } finally {
    active = undefined;
  }
}
