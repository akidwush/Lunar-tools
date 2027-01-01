import { OcrPdfError, type PdfMatrix, type PdfPage, type WordBox } from './pdf-types.ts';

export function canExportSearchable(pages: readonly PdfPage[]) {
  return pages.some(page => !!page.overlay?.words.length)
    && pages.every(page => page.existingText || !page.text || !!page.overlay?.words.length);
}

export function wordTextMatrix(transform: PdfMatrix, word: WordBox, unitWidth: number, unitCapHeight: number): PdfMatrix {
  const [a, b, c, d, e, f] = transform;
  const determinant = a * d - b * c;
  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-8
    || !(unitWidth > 0) || !(unitCapHeight > 0)) throw new OcrPdfError('Posisi teks PDF tidak valid.');
  const width = word.x1 - word.x0;
  const height = Math.max((word.y1 - word.y0) * 0.55, word.baseline - word.y0);
  // Invert the exact PDF.js viewport, including its origin, rotation and UserUnit.
  const toPage = (x: number, y: number) => [(d * x - c * y) / determinant, (a * y - b * x) / determinant];
  const [x, y] = toPage(word.x0 - e, word.baseline - f);
  const [rightX, rightY] = toPage(width, word.slope * width);
  const [upX, upY] = toPage(word.slope * height, -height);
  const matrix: PdfMatrix = [rightX / unitWidth, rightY / unitWidth, upX / unitCapHeight, upY / unitCapHeight, x, y];
  if (!matrix.every(Number.isFinite)) throw new OcrPdfError('Posisi teks PDF tidak valid.');
  return matrix;
}
