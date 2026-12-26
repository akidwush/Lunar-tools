import type { InteractiveSegmenter } from '@mediapipe/tasks-vision';
import { checkImage, fitsImage, IMAGE_ERROR } from './image';
import { combineMasks, cropMask, fit, type Mask, type Point } from './mask';
import { openSegmenter, readMask } from './runtime';

export type Command =
  | { op: 'open'; file: File; lowMemory: boolean }
  | { op: 'select'; points: Point[] }
  | { op: 'export'; crop: boolean; soft: boolean };
export type Reply =
  | { stage: 'image'; width: number; height: number }
  | { stage: 'ready' }
  | { stage: 'mask'; mask?: Mask }
  | { stage: 'output'; cutout: Blob; mask: Blob; width: number; height: number }
  | { stage: 'error'; message: string };

let source: ImageBitmap | undefined;
let sample: OffscreenCanvas | undefined;
let segmenter: InteractiveSegmenter | undefined;
let selection: Mask | undefined;
let cached = new Map<string, Mask>();
let limit = 32_000_000;

function reply(data: Reply) {
  self.postMessage(data);
}

async function prepare(file: File, lowMemory: boolean) {
  await checkImage(file);
  source = await createImageBitmap(file);
  if (!fitsImage(source.width, source.height)) throw Error(IMAGE_ERROR);
  const { width, height } = source;
  reply({ stage: 'image', width, height });
  limit = lowMemory ? 12_000_000 : 32_000_000;
  const [w, h] = fit(width, height, Math.min(1, (lowMemory ? 512 : 640) / Math.max(width, height)));
  sample = new OffscreenCanvas(w, h);
  const ctx = sample.getContext('2d', { alpha: false });
  if (!ctx) throw Error('Kanvas gambar tidak tersedia.');
  ctx.drawImage(source, 0, 0, w, h);
  segmenter = await openSegmenter();
  reply({ stage: 'ready' });
}

function select(points: Point[]) {
  const machine = segmenter;
  const image = sample;
  if (!machine || !image) throw Error('Model belum siap.');
  if (points.length > 8) throw Error('Gunakan maksimal 8 titik.');
  const next = new Map<string, Mask>();
  const candidates = points.map((point) => {
    const key = `${point.x},${point.y}`;
    let mask = cached.get(key);
    if (!mask) {
      const answer = machine.segment(image, { keypoint: { x: point.x, y: point.y } });
      try { mask = readMask(answer, point); } finally { answer.close(); }
    }
    next.set(key, mask);
    return { mask, kind: point.kind };
  });
  selection = combineMasks(candidates);
  cached = next;
  reply({ stage: 'mask', mask: selection });
}

async function output(crop: boolean, soft: boolean) {
  if (!source || !selection) throw Error('Pilih objek terlebih dahulu.');
  const [w, h] = fit(source.width, source.height, Math.min(1, Math.sqrt(limit / (source.width * source.height))));
  const rect = cropMask(selection, w, h, crop);
  const stencil = new OffscreenCanvas(selection.width, selection.height);
  const stencilContext = stencil.getContext('2d');
  const canvas = new OffscreenCanvas(rect.width, rect.height);
  const ctx = canvas.getContext('2d');
  if (!ctx || !stencilContext) throw Error('Ekspor PNG tidak tersedia.');
  const pixels = stencilContext.createImageData(selection.width, selection.height);
  for (let i = 0; i < selection.alpha.length; i++) {
    const offset = i * 4;
    pixels.data[offset] = 255;
    pixels.data[offset + 1] = 255;
    pixels.data[offset + 2] = 255;
    pixels.data[offset + 3] = selection.alpha[i];
  }
  stencilContext.putImageData(pixels, 0, 0);
  const sx = source.width / w, sy = source.height / h;
  const mx = selection.width / w, my = selection.height / h;
  const drawMask = () => ctx.drawImage(stencil, rect.x * mx, rect.y * my, rect.width * mx, rect.height * my,
    0, 0, rect.width, rect.height);
  ctx.drawImage(source, rect.x * sx, rect.y * sy, rect.width * sx, rect.height * sy, 0, 0, rect.width, rect.height);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.imageSmoothingEnabled = soft;
  if (soft) ctx.filter = 'blur(1px)';
  drawMask();
  const cutout = await canvas.convertToBlob({ type: 'image/png' });
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, rect.width, rect.height);
  drawMask();
  const mask = await canvas.convertToBlob({ type: 'image/png' });
  reply({ stage: 'output', cutout, mask, width: rect.width, height: rect.height });
}

self.onmessage = async ({ data }: MessageEvent<Command>) => {
  try {
    if (data.op === 'open') await prepare(data.file, data.lowMemory);
    else if (data.op === 'select') select(data.points);
    else await output(data.crop, data.soft);
  } catch (error) {
    reply({ stage: 'error', message: error instanceof Error && !/wasm|mediapipe|webgl|emscripten|graph/i.test(error.message)
      ? error.message : 'Model lokal gagal diproses pada browser ini.' });
  }
};
