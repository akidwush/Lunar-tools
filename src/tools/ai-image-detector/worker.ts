import { analyzeImage, type AnalysisProgress, type LifeReport } from './index.ts';
import { decodeLocalImage, importFailure, type ImportFailure } from './browser-image.ts';
import { assessImageOrigin } from './origin/index.ts';
import { normalizeProbabilityInput } from './origin/normalization.ts';
import { VALIDATED_MODEL } from './origin/validated-model.ts';
import { parseMetadata } from './core/metadata.ts';

export type LifeRequest = { type: 'analyze'; id: number; file: File } | { type: 'cancel'; id: number };
export type BrowserResult = {
  readonly image: LifeReport['image'];
  readonly provenance: LifeReport['metadata']['provenance']['state'];
  readonly assessment: ReturnType<typeof assessImageOrigin>;
  readonly processingMs: number;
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
    const metadata = parseMetadata(input.originalBytes);
    const { width, height, rgba } = input;
    let visible = 0, opaque = 0;
    for (let i = 3; i < rgba.length; i += 4) {
      if (rgba[i] !== 0) visible++;
      if (rgba[i] === 255) opaque++;
    }
    const opaqueCoverage = opaque / (width * height);
    const visibleCoverage = visible / (width * height);
    let normalized: typeof input | undefined;
    if (VALIDATED_MODEL && Math.min(width, height) >= 32 && visibleCoverage >= 0.15) {
      try {
        normalized = await normalizeProbabilityInput(input, signal);
      } catch {
        // The original raster can still supply measurements if normalization is unavailable.
        signal.throwIfAborted();
      }
    }
    const report = await analyzeImage(normalized ?? input, {
      signal,
      onProgress: progress => send({ type: 'progress', id, progress }),
    });
    signal.throwIfAborted();
    send({
      type: 'result', id, result: {
        image: { width, height, format: metadata.format }, provenance: metadata.provenance.state,
        assessment: assessImageOrigin(report, { width, height, opaqueCoverage, visibleCoverage, normalized: Boolean(normalized) }),
        processingMs: performance.now() - start, preview,
      },
    });
  } catch (error) {
    send({ type: 'error', id, reason: signal.aborted ? 'cancelled' : importFailure(error) });
  } finally {
    active = undefined;
  }
}
