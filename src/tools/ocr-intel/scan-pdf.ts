import { AnnotationMode, getDocument, GlobalWorkerOptions, type PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { OcrLanguage } from './input';
import type { openRecognizer, OcrProgress } from './recognize';
import { positionedWords } from './word-boxes';
import { MAX_OCR_TEXT, MAX_PDF_PAGES, OcrPdfError, renderScale, type PdfPage, type PdfMatrix, type PdfScan } from './pdf-types';

GlobalWorkerOptions.workerSrc = workerUrl;

const THUMB_SIZE = 320;
type Report = (stage: OcrProgress) => void;

function imageBlob(canvas: HTMLCanvasElement, type: 'image/jpeg' | 'image/png') {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new OcrPdfError('Halaman gagal disiapkan untuk OCR.')), type, 0.75);
  });
}

async function thumbnail(canvas: HTMLCanvasElement) {
  const small = document.createElement('canvas');
  const scale = Math.min(1, THUMB_SIZE / Math.max(canvas.width, canvas.height));
  small.width = Math.max(1, Math.round(canvas.width * scale));
  small.height = Math.max(1, Math.round(canvas.height * scale));
  try {
    const context = small.getContext('2d', { alpha: false });
    if (!context) throw new OcrPdfError('Pratinjau halaman tidak tersedia.');
    context.drawImage(canvas, 0, 0, small.width, small.height);
    return await imageBlob(small, 'image/jpeg');
  } finally {
    small.width = small.height = 0;
  }
}

async function originalText(page: PDFPageProxy, signal: AbortSignal) {
  const reader = page.streamTextContent().getReader();
  let text = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      for (const item of value.items) {
        if (!('str' in item)) continue;
        text += item.str + (item.hasEOL ? '\n' : ' ');
        if (text.length > MAX_OCR_TEXT) throw new OcrPdfError('Teks PDF terlalu panjang. Pisahkan dokumen dan coba lagi.');
      }
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  return text.trim();
}

function matrix(numbers: number[]): PdfMatrix {
  const [a, b, c, d, e, f] = numbers;
  if (numbers.length !== 6 || !numbers.every(Number.isFinite) || Math.abs(a * d - b * c) < 1e-8) {
    throw new OcrPdfError('Transformasi halaman PDF tidak didukung.');
  }
  return [a, b, c, d, e, f];
}

export async function scanPdf(file: File, language: OcrLanguage, signal: AbortSignal, report: Report): Promise<PdfScan> {
  report({ stage: 'pdf' });
  const bytes = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  const originalDocument = new Blob([bytes], { type: 'application/pdf' });
  const task = getDocument({
    data: bytes,
    disableFontFace: true,
    maxImageSize: 16_000_000,
    canvasMaxAreaInBytes: 16_000_000,
    useSystemFonts: true,
    stopAtErrors: true,
    enableXfa: false,
    useWasm: false,
    useWorkerFetch: false,
  });
  const destroy = () => { void task.destroy().catch(() => {}); };
  signal.addEventListener('abort', destroy, { once: true });
  let recognizer: Awaited<ReturnType<typeof openRecognizer>> | undefined;
  let number = 1;
  let total = 0;
  const pageReport: Report = update => report({ ...update, page: number, total });
  const pages: PdfPage[] = [];
  let characters = 0;
  try {
    const pdf = await task.promise;
    signal.throwIfAborted();
    const permissions = await pdf.getPermissions();
    if (permissions !== null) throw new OcrPdfError('PDF terenkripsi. Gunakan salinan PDF tanpa enkripsi.');
    total = pdf.numPages;
    if (!total || total > MAX_PDF_PAGES) throw new OcrPdfError('PDF maksimal 12 halaman. Pisahkan dokumen dan coba lagi.');
    for (number = 1; number <= total; number += 1) {
      signal.throwIfAborted();
      pageReport({ stage: 'pdf' });
      const page = await pdf.getPage(number);
      const canvas = document.createElement('canvas');
      try {
        const existing = await originalText(page, signal);
        const original = page.getViewport({ scale: 1 });
        const scale = existing ? Math.min(1, THUMB_SIZE / Math.max(original.width, original.height)) : renderScale(original.width, original.height);
        const viewport = page.getViewport({ scale });
        const transform = matrix(viewport.transform);
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const rendering = page.render({ canvas, viewport, annotationMode: AnnotationMode.DISABLE, background: 'white' });
        const stop = () => rendering.cancel();
        signal.addEventListener('abort', stop, { once: true });
        try { await rendering.promise; }
        finally { signal.removeEventListener('abort', stop); }
        signal.throwIfAborted();
        const thumb = await thumbnail(canvas);
        let text = existing;
        let overlay: PdfPage['overlay'];
        if (!existing) {
          if (!recognizer) {
            const { openRecognizer } = await import('./recognize');
            recognizer = await openRecognizer(language, signal, pageReport);
          }
          const image = await (await imageBlob(canvas, 'image/png')).arrayBuffer();
          signal.throwIfAborted();
          const result = await recognizer.recognize(image, true);
          text = result.text;
          const words = positionedWords(result.output, canvas.width, canvas.height);
          if (words?.length) overlay = { transform, words };
        }
        characters += text.length;
        if (characters > MAX_OCR_TEXT) throw new OcrPdfError('Hasil teks melebihi 200.000 karakter. Pisahkan dokumen.');
        pages.push({ number, text, existingText: !!existing, thumbnail: thumb, overlay });
      } finally {
        canvas.width = canvas.height = 0;
        page.cleanup();
      }
    }
    return { document: originalDocument, pages };
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof OcrPdfError) throw error;
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new OcrPdfError('PDF dilindungi kata sandi atau terenkripsi. Gunakan salinan PDF yang tidak terkunci.');
    }
    throw new OcrPdfError('PDF gagal diproses. Periksa dokumen dan aset OCR lalu coba lagi.');
  } finally {
    recognizer?.close();
    signal.removeEventListener('abort', destroy);
    if (!signal.aborted) await task.destroy().catch(() => {});
  }
}
