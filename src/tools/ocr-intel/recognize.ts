import workerAsset from 'tesseract.js/dist/worker.min.js?url';
import coreAsset from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';
import { fitsOcrImage, type OcrLanguage } from './input';
import { MAX_OCR_TEXT } from './pdf-types';

export type OcrProgress = { stage: 'image' | 'engine' | 'language' | 'text' | 'pdf'; fraction?: number; page?: number; total?: number };

const models = {
  eng: () => import('./models/eng.traineddata.gz?url&no-inline'),
  ind: () => import('./models/ind.traineddata.gz?url&no-inline'),
} as const;
type Model = keyof typeof models;
type Step = 'load' | 'loadLanguage' | 'initialize' | 'recognize';

// This adapter targets the pinned Tesseract.js 7 worker protocol. Owning the Worker
// allows cancellation during core and language initialization as well as recognition.
function step(worker: Worker, action: Step, payload: object, signal: AbortSignal, transfer: Transferable[] = [],
  progress?: (fraction: number) => void): Promise<unknown> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    function clean() {
      signal.removeEventListener('abort', abort);
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
    }
    function fail(error: unknown) {
      clean();
      reject(error);
    }
    function abort() { fail(signal.reason); }
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = worker.onmessageerror = () => fail(Error('Mesin OCR lokal gagal berjalan. Coba lagi.'));
    worker.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (!data || typeof data !== 'object' || !('jobId' in data) || data.jobId !== action || !('status' in data)) return;
      if (data.status === 'reject') return fail(Error('Mesin OCR lokal gagal membaca gambar. Coba gambar lain.'));
      if (!('data' in data)) return;
      if (data.status === 'resolve') {
        clean();
        resolve(data.data);
      } else if (data.status === 'progress') {
        const report = data.data;
        if (report && typeof report === 'object' && 'progress' in report
          && typeof report.progress === 'number' && Number.isFinite(report.progress)) {
          progress?.(Math.min(1, Math.max(0, report.progress)));
        }
      }
    };
    try {
      worker.postMessage({ workerId: 'lunar-ocr', jobId: action, action, payload }, transfer);
    } catch (error) {
      fail(error);
    }
  });
}

function sameOrigin(asset: string) {
  const url = new URL(asset, location.href);
  if (url.origin !== location.origin) throw Error('Aset OCR lokal tidak dapat dimuat.');
  return url.href;
}

async function prepareImage(file: File, signal: AbortSignal) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    signal.throwIfAborted();
    if (!fitsOcrImage(bitmap.width, bitmap.height)) throw Error('Gunakan gambar hingga 6 MP dan 4096 px per sisi.');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw Error('Kanvas OCR tidak tersedia di browser ini.');
    context.fillStyle = 'white';
    context.fillRect(0, 0, bitmap.width, bitmap.height);
    context.drawImage(bitmap, 0, 0);
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(Error('Gambar gagal disiapkan.')), 'image/png');
    });
    signal.throwIfAborted();
    return await png.arrayBuffer();
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}

export async function openRecognizer(language: OcrLanguage, signal: AbortSignal,
  progress: (update: OcrProgress) => void) {
  signal.throwIfAborted();

  progress({ stage: 'engine' });
  const worker = new Worker(sameOrigin(workerAsset));
  const stopWorker = () => {
    signal.removeEventListener('abort', stopWorker);
    worker.terminate();
  };
  signal.addEventListener('abort', stopWorker, { once: true });
  try {
    await step(worker, 'load', { options: { lstmOnly: true, corePath: sameOrigin(coreAsset) } }, signal);

    progress({ stage: 'language' });
    const codes: Model[] = language === 'ind+eng' ? ['ind', 'eng'] : [language];
    const data = await Promise.all(codes.map(async (code) => {
      const model = await models[code]();
      const response = await fetch(sameOrigin(model.default), { signal, redirect: 'error' });
      if (!response.ok) throw Error('Berkas bahasa OCR gagal dimuat. Coba lagi.');
      return { code, bytes: await response.arrayBuffer() };
    }));
    const langs = data.map(({ code, bytes }) => ({ code, data: new Uint8Array(bytes) }));
    await step(worker, 'loadLanguage', { langs, options: { lstmOnly: true, gzip: true, cacheMethod: 'none' } },
      signal, data.map(({ bytes }) => bytes));
    await step(worker, 'initialize', { langs: codes, oem: 1, config: {} }, signal);

    return {
      async recognize(image: ArrayBuffer, geometry = false) {
        progress({ stage: 'text' });
        const output = await step(worker, 'recognize',
          { image: new Uint8Array(image), options: {}, output: { text: true, blocks: geometry } },
          signal, [image], (fraction) => progress({ stage: 'text', fraction }));
        if (!output || typeof output !== 'object' || !('text' in output) || typeof output.text !== 'string') {
          throw Error('Hasil OCR tidak dapat dibaca.');
        }
        const text = output.text.trim();
        if (text.length > MAX_OCR_TEXT) throw Error('Teks terlalu panjang. Potong dokumen dan coba lagi.');
        return { text, output };
      },
      close: stopWorker,
    };
  } catch (error) {
    stopWorker();
    throw error;
  }
}

export async function recognize(file: File, language: OcrLanguage, signal: AbortSignal,
  progress: (update: OcrProgress) => void): Promise<string> {
  progress({ stage: 'image' });
  const image = await prepareImage(file, signal);
  const worker = await openRecognizer(language, signal, progress);
  try {
    return (await worker.recognize(image)).text;
  } finally {
    worker.close();
  }
}
