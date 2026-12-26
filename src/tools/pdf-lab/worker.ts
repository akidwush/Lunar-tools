import { inspect, run, type Job, type Output } from './engine';
export type Info = Awaited<ReturnType<typeof inspect>>;
export type Response = { info: Info } | { outputs: Output[] } | { label: string } | { error: string };
self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    if (data.mode === 'inspect') {
      self.postMessage({ info: await inspect(data.files[0].bytes) });
      return;
    }
    const outputs = await run(data, (_id, _i, _n, label) => self.postMessage({ label }));
    self.postMessage({ outputs }, { transfer: outputs.map((o) => o.bytes) });
  } catch {
    self.postMessage({ error: 'Periksa file, rentang halaman, dan isian PDF.' });
  }
};
