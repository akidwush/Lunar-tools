import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import glueUrl from 'onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url';
import wasmUrl from 'onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url';
import modelUrl from './u2netp.onnx?url';
import { IMAGE_ERROR, MODEL_SIDE, checkRasterFile, matte, modelInput, processingSize, validSourceSize } from './raster';

export type Reply =
  | { stage: 'model' | 'inference' }
  | { stage: 'done'; png: Blob; width: number; height: number; source?: File }
  | { stage: 'error'; message: string };

env.wasm.numThreads = 1;
env.wasm.proxy = false;
env.wasm.wasmPaths = {
  mjs: new URL(glueUrl, self.location.origin).href,
  wasm: new URL(wasmUrl, self.location.origin).href,
};
let session: InferenceSession | undefined;
let busy = false;

function post(reply: Reply) {
  self.postMessage(reply);
}

async function remove(file: File) {
  await checkRasterFile(file);
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error(IMAGE_ERROR); });
  if (!validSourceSize(bitmap.width, bitmap.height)) {
    bitmap.close();
    throw new Error(IMAGE_ERROR);
  }
  const [width, height] = processingSize(bitmap.width, bitmap.height);
  const resized = width !== bitmap.width || height !== bitmap.height;
  const sample = new OffscreenCanvas(MODEL_SIDE, MODEL_SIDE);
  const sampleContext = sample.getContext('2d');
  const image = new OffscreenCanvas(width, height);
  const imageContext = image.getContext('2d');
  try {
    if (!sampleContext || !imageContext) throw new Error('Kanvas tidak tersedia pada browser ini.');
    sampleContext.drawImage(bitmap, 0, 0, MODEL_SIDE, MODEL_SIDE);
    if (resized) imageContext.imageSmoothingQuality = 'high';
    imageContext.drawImage(bitmap, 0, 0, width, height);
  } finally {
    bitmap.close();
  }
  const source = resized
    ? new File([await image.convertToBlob({ type: 'image/png' })], file.name.replace(/\.[^.]+$/, '') + '.png', { type: 'image/png' })
    : undefined;

  if (!session) {
    post({ stage: 'model' });
    session = await InferenceSession.create(new URL(modelUrl, self.location.origin).href, {
      executionProviders: ['wasm'],
    }).catch(() => { throw new Error('Model lokal gagal dimuat. Muat ulang halaman lalu coba lagi.'); });
  }
  post({ stage: 'inference' });
  const pixels = sampleContext.getImageData(0, 0, MODEL_SIDE, MODEL_SIDE);
  const input = new Tensor('float32', modelInput(pixels.data), [1, 3, MODEL_SIDE, MODEL_SIDE]);
  const [maskName] = session.outputNames;
  const outputs = await session.run({ [session.inputNames[0]]: input }, [maskName])
    .catch(() => { throw new Error('Segmentasi lokal gagal. Coba gambar lain.'); })
    .finally(() => input.dispose());
  const output = outputs[maskName];
  try {
    if (!(output.data instanceof Float32Array)) throw new Error('Mask model tidak valid.');
    sampleContext.putImageData(new ImageData(matte(output.data), MODEL_SIDE, MODEL_SIDE), 0, 0);
  } finally {
    output.dispose();
  }
  imageContext.globalCompositeOperation = 'destination-in';
  imageContext.imageSmoothingQuality = 'high';
  imageContext.drawImage(sample, 0, 0, width, height);
  post({ stage: 'done', png: await image.convertToBlob({ type: 'image/png' }), width, height, source });
}

self.onmessage = async ({ data: file }: MessageEvent<File>) => {
  if (busy) return;
  busy = true;
  try {
    await remove(file);
  } catch (error) {
    post({ stage: 'error', message: error instanceof Error ? error.message : 'Gagal memotong latar.' });
  } finally {
    busy = false;
  }
};
