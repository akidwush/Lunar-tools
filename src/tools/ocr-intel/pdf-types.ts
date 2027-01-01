export const MAX_PDF_BYTES = 12 * 1024 ** 2;
export const MAX_PDF_PAGES = 12;
export const MAX_PDF_PIXELS = 4_000_000;
export const MAX_PDF_SIDE = 4096;
export const PDF_TIMEOUT_MS = 180_000;
export const MAX_OCR_TEXT = 200_000;
export const MAX_WORDS_PER_PAGE = 3000;

export type PdfMatrix = readonly [number, number, number, number, number, number];
export type WordBox = { text: string; x0: number; y0: number; x1: number; y1: number; baseline: number; slope: number };
export type PdfPage = {
  number: number;
  text: string;
  existingText: boolean;
  thumbnail: Blob;
  overlay?: { transform: PdfMatrix; words: readonly WordBox[] };
};
export type PdfScan = { document: Blob; pages: PdfPage[] };
export type PdfSource = { kind: 'pdf'; file: File };

export class OcrPdfError extends Error {}

export async function inspectPdf(file: File): Promise<PdfSource> {
  if (!file.size || file.size > MAX_PDF_BYTES) throw new OcrPdfError('PDF maksimal 12 MiB.');
  const header = await file.slice(0, 5).text();
  if (header !== '%PDF-') throw new OcrPdfError('Header PDF tidak valid.');
  return { kind: 'pdf', file };
}

export function renderScale(width: number, height: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new OcrPdfError('Dimensi halaman PDF tidak valid.');
  }
  return Math.min(200 / 72, Math.sqrt(MAX_PDF_PIXELS / (width * height)), MAX_PDF_SIDE / Math.max(width, height));
}

export function pdfTextExport(pages: readonly PdfPage[]) {
  return pages.map(page => `Halaman ${page.number}\n${page.text}`).join('\n\n');
}
