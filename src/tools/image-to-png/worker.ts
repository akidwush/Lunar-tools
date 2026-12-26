import { processPixels, type Settings } from './engine';
type Job = { pixels: Uint8ClampedArray; width: number; height: number; options: Settings };
export type Reply = { progress: number } | { error: true } | { result: ReturnType<typeof processPixels> };
self.onmessage = ({ data }: MessageEvent<Job>) => {
  try {
    const result = processPixels(data.pixels, data.width, data.height, data.options, (progress) =>
      self.postMessage({ progress }),
    );
    self.postMessage({ result }, { transfer: [result.pixels.buffer] });
  } catch {
    self.postMessage({ error: true });
  }
};
