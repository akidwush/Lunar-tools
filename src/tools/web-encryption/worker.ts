import {decryptArchive, encryptArchive} from './engine.ts';

export type Job = { mode: 'encrypt' | 'decrypt'; source: string; password: string };
export type Result = { text: string } | { error: string };

self.onmessage = async ({data}:MessageEvent<Job>) => {
  let result: Result;
  try {
    const run = data.mode === 'encrypt' ? encryptArchive : decryptArchive;
    result = { text: await run(data.source, data.password) };
  } catch (error) {
    result = { error: error instanceof Error ? error.message : 'Proses gagal.' };
  }
  self.postMessage(result);
};
