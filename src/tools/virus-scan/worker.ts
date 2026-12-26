import { inspectFile, type Report } from './engine.ts';

export type WorkerResult = { report: Report } | { error: string };

self.onmessage = async ({ data: file }: MessageEvent<File>) => {
  try {
    const output: WorkerResult = { report: await inspectFile(file) };
    self.postMessage(output);
  } catch (failure) {
    const output: WorkerResult = { error: failure instanceof Error ? failure.message : 'File tidak dapat diperiksa.' };
    self.postMessage(output);
  }
};
