export type Section = { title: string; content: string };
export type Payload = {
  sections: Section[];
  filename: string;
  settings?: {
    paperSize?: string;
    fontFamily?: string;
    fontSize?: number;
    lineHeight?: number;
    margin?: number;
    startEachSectionOnNewPage?: boolean;
  };
};
var MAX_SECTIONS = 5;
var MAX_SECTION_CHARS = 80000;
var MAX_TOTAL_CHARS = 220000;

function clamp(value: unknown, fallback: number, min: number, max: number) {
  var number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function safeFilename(value: string) {
  return (
    String(value || 'lunar-document')
      .trim()
      .replace(/\.pdf$/i, '')
      .normalize('NFKD')
      .replace(/[^a-z0-9 _-]+/gi, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 64) || 'lunar-document'
  );
}

function normalizePayload(body: Payload) {
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new Error('Payload dokumen tidak valid.');
  if (!Array.isArray(body.sections) || body.sections.length < 1 || body.sections.length > MAX_SECTIONS) {
    throw new Error('Dokumen wajib memiliki 1-5 bagian.');
  }
  var totalChars = 0;
  var sections = body.sections.map(function (section, index) {
    var title = String((section && section.title) || '')
      .trim()
      .slice(0, 180);
    var content = String((section && section.content) || '')
      .replace(/\r\n?/g, '\n')
      .trim();
    if (content.length > MAX_SECTION_CHARS)
      throw new Error('Isi bagian ' + (index + 1) + ' terlalu panjang.');
    totalChars += title.length + content.length;
    return { title: title, content: content };
  });
  if (
    !sections.some(function (section) {
      return section.title || section.content;
    })
  ) {
    throw new Error('Masukkan judul atau isi dokumen terlebih dahulu.');
  }
  if (totalChars > MAX_TOTAL_CHARS) throw new Error('Total isi dokumen terlalu panjang.');
  var input = body.settings && typeof body.settings === 'object' ? body.settings : {};
  return {
    sections: sections,
    settings: {
      paperSize: input.paperSize === 'A4' ? 'A4' : 'A5',
      fontFamily: input.fontFamily === 'Times-Roman' ? 'Times-Roman' : 'Helvetica',
      fontSize: clamp(input.fontSize, 11, 8, 18),
      lineHeight: clamp(input.lineHeight, 1.5, 1.1, 2.2),
      margin: clamp(input.margin, 42, 20, 90),
      startEachSectionOnNewPage: input.startEachSectionOnNewPage !== false,
    },
    filename: safeFilename(body.filename),
    totalChars: totalChars,
  };
}

function splitLongToken(token: string, maxWidth: number, measure: (s: string) => number) {
  var glyphs = Array.from(String(token || ''));
  var parts: string[] = [];
  var current = '';
  glyphs.forEach(function (glyph) {
    var candidate = current + glyph;
    if (current && measure(candidate) > maxWidth) {
      parts.push(current);
      current = glyph;
    } else current = candidate;
  });
  if (current) parts.push(current);
  return parts.length ? parts : [''];
}

function wrapLine(value: string, maxWidth: number, measure: (s: string) => number) {
  var text = String(value || '')
    .replace(/[\t\f\v]+/g, ' ')
    .trim();
  if (!text) return [''];
  var words = text.split(/\s+/u);
  var lines: string[] = [];
  var current = '';
  words.forEach(function (word) {
    var pieces = measure(word) > maxWidth ? splitLongToken(word, maxWidth, measure) : [word];
    pieces.forEach(function (piece) {
      var candidate = current ? current + ' ' + piece : piece;
      if (current && measure(candidate) > maxWidth) {
        lines.push(current);
        current = piece;
      } else current = candidate;
    });
  });
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

function documentLines(content: string, maxWidth: number, measure: (s: string) => number) {
  var output: { text: string; blank: boolean }[] = [];
  String(content || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .forEach(function (sourceLine) {
      if (!sourceLine.trim()) output.push({ text: '', blank: true });
      else
        wrapLine(sourceLine, maxWidth, measure).forEach(function (line) {
          output.push({ text: line, blank: false });
        });
    });
  return output;
}

export { normalizePayload, wrapLine, documentLines, MAX_SECTIONS, MAX_SECTION_CHARS };
