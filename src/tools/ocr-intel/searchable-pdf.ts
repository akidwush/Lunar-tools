import fontkit from '@pdf-lib/fontkit';
import {
  beginText, endText, PDFDict, PDFDocument, PDFName, popGraphicsState, pushGraphicsState,
  setFontAndSize, setTextMatrix, setTextRenderingMode, showText, TextRenderingMode,
} from 'pdf-lib';
import fontUrl from '../text-to-vector/NotoSans-Regular.ttf?url';
import { canExportSearchable, wordTextMatrix } from './pdf-overlay';
import { OcrPdfError, type PdfScan } from './pdf-types';

export async function searchablePdf(scan: PdfScan, signal: AbortSignal) {
  if (!canExportSearchable(scan.pages)) throw new OcrPdfError('Posisi teks tidak lengkap. Gunakan TXT.');

  try {
    const pdf = await PDFDocument.load(await scan.document.arrayBuffer(), { updateMetadata: false, throwOnInvalidObject: true });
    signal.throwIfAborted();
    if (pdf.catalog.has(PDFName.of('Perms')) || pdf.context.enumerateIndirectObjects().some(
      ([, object]) => object instanceof PDFDict && object.has(PDFName.of('ByteRange')),
    )) throw new OcrPdfError('PDF bertanda tangan tidak dapat diubah. Gunakan TXT.');

    const pages = pdf.getPages();
    if (pages.length !== scan.pages.length) throw new OcrPdfError('Jumlah halaman PDF tidak cocok.');

    const response = await fetch(fontUrl, { signal, redirect: 'error' });
    if (!response.ok) throw new OcrPdfError('Font PDF gagal dimuat. Coba lagi atau unduh TXT.');
    pdf.registerFontkit(fontkit);
    const font = await pdf.embedFont(await response.arrayBuffer(), { subset: true });
    const codePoints = new Set(font.getCharacterSet());
    const capHeight = font.heightAtSize(1, { descender: false });
    for (const { number, overlay } of scan.pages) {
      signal.throwIfAborted();
      if (!overlay?.words.length) continue;

      const page = pages[number - 1];
      const fontKey = page.node.newFontDictionary(font.name, font.ref);
      const operators = [pushGraphicsState(), beginText(), setFontAndSize(fontKey, 1), setTextRenderingMode(TextRenderingMode.Invisible)];
      for (const word of overlay.words) {
        if ([...word.text].some(character => !codePoints.has(character.codePointAt(0) ?? -1))) {
          throw new OcrPdfError('Font PDF tidak mendukung sebagian karakter hasil OCR. Gunakan TXT.');
        }
        const matrix = wordTextMatrix(overlay.transform, word, font.widthOfTextAtSize(word.text, 1), capHeight);
        operators.push(setTextMatrix(...matrix), showText(font.encodeText(word.text)));
      }
      page.pushOperators(...operators, endText(), popGraphicsState());
    }
    const bytes = await pdf.save({ updateFieldAppearances: false, addDefaultPage: false });
    signal.throwIfAborted();
    return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof OcrPdfError) throw error;
    throw new OcrPdfError('Salinan PDF tidak dapat dibuat. Teks masih dapat diunduh sebagai TXT.');
  }
}
