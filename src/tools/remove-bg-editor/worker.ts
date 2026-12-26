import { create } from './engine';
type Editor = ReturnType<typeof create>;
export type Command =
  | { op: 'init'; bitmap: ImageBitmap; result?: ImageBitmap }
  | { op: 'stroke'; points: Parameters<Editor['stroke']>[0]; options: Parameters<Editor['stroke']>[1] }
  | { op: 'begin' | 'end' | 'rollback' | 'undo' | 'redo' | 'reset' }
  | { op: 'wand'; x: number; y: number; tolerance: number }
  | { op: 'refine'; radius: number };
export type Reply =
  | { patch?: ReturnType<Editor['patch']> | null; history: ReturnType<Editor['history']> }
  | { error: true };
let raster: Editor | undefined;
self.onmessage = ({ data: m }: MessageEvent<Command>) => {
  try {
    let patch;
    if (m.op === 'init') {
      const { bitmap, result } = m,
        { width, height } = bitmap;
      const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
      try {
        if (!ctx || (result && (result.width !== width || result.height !== height))) throw Error();
        ctx.drawImage(bitmap, 0, 0);
        const original = ctx.getImageData(0, 0, width, height).data;
        if (result) {
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(result, 0, 0);
        }
        const base = result ? ctx.getImageData(0, 0, width, height).data : original;
        raster = create(width, height, original, base);
      } finally {
        bitmap.close();
        result?.close();
      }
      patch = raster.patch();
    } else {
      if (!raster) throw Error();
      switch (m.op) {
        case 'stroke':
          patch = raster.stroke(m.points, m.options);
          break;
        case 'wand':
          patch = raster.wand(m.x, m.y, m.tolerance);
          break;
        case 'refine':
          patch = raster.refine(m.radius);
          break;
        case 'begin':
        case 'end':
          raster[m.op]();
          break;
        default:
          patch = raster[m.op]();
      }
    }
    self.postMessage({ patch, history: raster.history() }, { transfer: patch ? [patch.data.buffer] : [] });
  } catch {
    self.postMessage({ error: true });
  }
};
