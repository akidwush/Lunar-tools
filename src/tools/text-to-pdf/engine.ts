import * as PDF from 'pdf-lib';
import * as Layout from './layout.ts';
export function generate(
  payloadInput: Layout.Payload,
  onProgress?: (current: number, total: number, label: string) => void,
) {
  return Promise.resolve()
    .then(async function () {
      if (!PDF || !Layout) throw new Error('Engine PDF lokal gagal dimuat.');
      var payload = Layout.normalizePayload(payloadInput);
      var settings = payload.settings;
      var pdfDoc = await PDF.PDFDocument.create();
      var regularName =
        settings.fontFamily === 'Times-Roman' ? PDF.StandardFonts.TimesRoman : PDF.StandardFonts.Helvetica;
      var boldName =
        settings.fontFamily === 'Times-Roman'
          ? PDF.StandardFonts.TimesRomanBold
          : PDF.StandardFonts.HelveticaBold;
      var regularFont = await pdfDoc.embedFont(regularName);
      var boldFont = await pdfDoc.embedFont(boldName);
      var footerFont = await pdfDoc.embedFont(PDF.StandardFonts.Helvetica);
      var pageSize = settings.paperSize === 'A4' ? PDF.PageSizes.A4 : PDF.PageSizes.A5;
      var margin = settings.margin;
      var fontSize = settings.fontSize;
      var lineHeight = fontSize * settings.lineHeight;
      var titleSize = Math.min(24, Math.max(fontSize + 3, fontSize * 1.42));
      var titleLineHeight = titleSize * 1.25;
      let page: PDF.PDFPage;
      var cursorY = 0;
      var consumed = 0;

      function progress(current: number, label: string) {
        if (typeof onProgress === 'function')
          onProgress(Math.min(current, payload.totalChars), payload.totalChars, label);
      }

      function addPage() {
        page = pdfDoc.addPage(pageSize);
        cursorY = page.getHeight() - margin;
        return page;
      }

      function ensureSpace(required: number) {
        if (!page || cursorY - required < margin) addPage();
      }

      function measure(font: PDF.PDFFont, size: number) {
        var cache = new Map<string, number>();
        return function (text: string) {
          var key = String(text || '');
          if (!cache.has(key)) cache.set(key, font.widthOfTextAtSize(key, size));
          return cache.get(key)!;
        };
      }

      var bodyMeasure = measure(regularFont, fontSize);
      var titleMeasure = measure(boldFont, titleSize);
      addPage();

      payload.sections.forEach(function (section, sectionIndex) {
        if (sectionIndex > 0 && settings.startEachSectionOnNewPage) addPage();
        if (section.title) {
          var titleWidth = page.getWidth() - margin * 2;
          var titleLines = Layout.wrapLine(section.title, titleWidth, titleMeasure);
          ensureSpace(titleLines.length * titleLineHeight + lineHeight * 1.5);
          titleLines.forEach(function (line) {
            page.drawText(line, {
              x: margin,
              y: cursorY - titleSize,
              size: titleSize,
              font: boldFont,
              color: PDF.rgb(0.08, 0.09, 0.12),
            });
            cursorY -= titleLineHeight;
          });
          cursorY -= lineHeight * 0.55;
          consumed += section.title.length;
        }

        if (section.content) {
          var bodyWidth = page.getWidth() - margin * 2;
          var lines = Layout.documentLines(section.content, bodyWidth, bodyMeasure);
          lines.forEach(function (line, lineIndex) {
            ensureSpace(lineHeight);
            if (!line.blank) {
              page.drawText(line.text, {
                x: margin,
                y: cursorY - fontSize,
                size: fontSize,
                font: regularFont,
                color: PDF.rgb(0.08, 0.09, 0.12),
              });
              consumed += line.text.length;
            } else consumed += 1;
            cursorY -= lineHeight;
            if (lineIndex % 24 === 0) progress(consumed, 'Menyusun bagian ' + (sectionIndex + 1));
          });
        }
      });

      var pages = pdfDoc.getPages();
      var pageCount = pages.length;
      pages.forEach(function (item, index) {
        var label = 'Halaman ' + (index + 1) + ' / ' + pageCount;
        var size = 8;
        var width = footerFont.widthOfTextAtSize(label, size);
        item.drawText(label, {
          x: Math.max(margin, (item.getWidth() - width) / 2),
          y: Math.max(8, margin * 0.38),
          size: size,
          font: footerFont,
          color: PDF.rgb(0.42, 0.45, 0.5),
        });
      });
      pdfDoc.setTitle(payload.sections[0].title || payload.filename);
      pdfDoc.setCreator('Lunar Auto PDF — local pdf-lib engine');
      pdfDoc.setProducer('Lunar Auto PDF');
      pdfDoc.setCreationDate(new Date());
      pdfDoc.setModificationDate(new Date());
      progress(payload.totalChars, 'Menyimpan PDF lokal');
      var bytes = await pdfDoc.save({ useObjectStreams: true, addDefaultPage: false });
      return { bytes: bytes, pages: pageCount, filename: payload.filename + '.pdf' };
    })
    .catch(function (error) {
      var message = String((error && error.message) || 'PDF gagal dibuat.');
      if (/WinAnsi|cannot encode|encoding/i.test(message)) {
        throw new Error(
          'Dokumen memuat karakter yang belum didukung font PDF standar. Hapus emoji atau gunakan karakter Latin umum.',
        );
      }
      throw error;
    });
}
