import { create } from './engine';
type Editor = ReturnType<typeof create>;
export type Command =
  | { op: 'init'; bitmap: ImageBitmap }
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
      const { bitmap } = m,
        { width, height } = bitmap;
      const ctx = new OffscreenCanvas(width, height).getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const data = ctx.getImageData(0, 0, width, height).data;
      raster = create(width, height, data, data);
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
