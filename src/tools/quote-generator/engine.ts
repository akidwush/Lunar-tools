import { MAX_AUTHOR, MAX_QUOTE, quoteLines } from './layout';

export const QUOTE_WIDTH = 1080;
export const QUOTE_HEIGHT = 1350;
const MARGIN = 126;
const TEXT_WIDTH = QUOTE_WIDTH - MARGIN * 2;
const INK = '#1c1c1c';
const SHEET = '#f2f0ec';

export function drawQuote(canvas: HTMLCanvasElement, quote: string, author: string) {
  const content = quote.trim();
  if (!content || content.length > MAX_QUOTE || author.length > MAX_AUTHOR) throw Error('Isi kutipan tidak valid.');
  const context = canvas.getContext('2d');
  if (!context) throw Error('Kanvas tidak tersedia.');
  canvas.width = QUOTE_WIDTH;
  canvas.height = QUOTE_HEIGHT;
  const top = 155;
  const bottom = author.trim() ? 1070 : 1165;
  const textHeight = bottom - top;
  const measure = (text: string) => context.measureText(text).width;
  let fontSize = 84;
  let lines: ReturnType<typeof quoteLines>;
  for (;;) {
    context.font = `${fontSize}px Georgia, serif`;
    lines = quoteLines(content, TEXT_WIDTH, measure);
    if (lines.length * fontSize * 1.35 <= textHeight) break;
    if (fontSize <= 28) throw Error('Kutipan terlalu panjang untuk kanvas. Kurangi baris atau teks.');
    fontSize -= 4;
  }

  context.fillStyle = SHEET;
  context.fillRect(0, 0, QUOTE_WIDTH, QUOTE_HEIGHT);
  context.fillStyle = INK;
  context.fillRect(MARGIN, top - 40, 76, 5);
  context.textBaseline = 'middle';
  const lineHeight = fontSize * 1.35;
  let y = (top + bottom) / 2 - (lines.length - 1) * lineHeight / 2;
  for (const { words, justify } of lines) {
    const inkWidth = words.flat().reduce((sum, fragment) => sum + measure(fragment.text), 0);
    const normalSpace = measure(' ');
    const gap = justify && words.length > 1
      ? Math.min(normalSpace * 2.5, (TEXT_WIDTH - inkWidth) / (words.length - 1))
      : normalSpace;
    let x = MARGIN;
    for (const word of words) {
      for (const fragment of word) {
        const width = measure(fragment.text);
        if (fragment.highlighted) {
          context.fillStyle = INK;
          context.fillRect(x - 1, y - fontSize * 0.54, width + 2, fontSize * 1.13);
        }
        context.fillStyle = fragment.highlighted ? SHEET : INK;
        context.fillText(fragment.text, x, y);
        x += width;
      }
      x += gap;
    }
    y += lineHeight;
  }
  if (author.trim()) {
    context.fillStyle = INK;
    context.font = '36px Georgia, serif';
    context.fillText(author.trim(), MARGIN, 1190, TEXT_WIDTH);
  }
}
