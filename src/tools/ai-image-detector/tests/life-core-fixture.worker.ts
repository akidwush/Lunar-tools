import { analyzeImage, LifeError, type ImageInput, type LifeReport } from '../index.ts';

export type WorkerResult = { ok: true; report: LifeReport } | { ok: false; error: string };

self.onmessage = ({ data }: MessageEvent<ImageInput>) => {
  void analyzeImage(data).then(
    report => self.postMessage({ ok: true, report } satisfies WorkerResult),
    error => self.postMessage({
      ok: false, error: error instanceof LifeError ? error.code : 'UNEXPECTED_ERROR',
    } satisfies WorkerResult),
  );
};
