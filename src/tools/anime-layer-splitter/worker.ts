import { runJob, type Options } from './engine';
self.onmessage = async ({ data }: MessageEvent<{ file: File; options: Options }>) => {
  try {
    const blob = await runJob(data.file, data.options, (event) => {
      if (event.type === 'snapshot') self.postMessage(event, { transfer: [event.bytes] });
      else self.postMessage(event);
    });
    self.postMessage({ type: 'done', blob });
  } catch (e) {
    self.postMessage({ type: 'error', message: e instanceof Error ? e.message : 'PSD tidak valid.' });
  }
};
