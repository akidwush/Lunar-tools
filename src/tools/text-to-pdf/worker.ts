import { generate } from './engine';
import type { Payload } from './layout';
export type Reply =
  | { progress: number; label: string }
  | { error: string }
  | { pdf: Blob; filename: string; pages: number };
self.onmessage = async ({ data }: MessageEvent<Payload>) => {
  try {
    const { bytes, pages, filename } = await generate(data, (current, total, label) =>
      self.postMessage({ progress: current / total, label }),
    );
    self.postMessage({
      pdf: new Blob([Uint8Array.from(bytes)], { type: 'application/pdf' }),
      pages,
      filename,
    });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Pembuatan PDF gagal.' });
  }
};
