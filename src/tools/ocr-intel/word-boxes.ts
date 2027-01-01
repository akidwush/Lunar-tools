import { MAX_WORDS_PER_PAGE, type WordBox } from './pdf-types.ts';

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : undefined;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function points(value: unknown) {
  const data = object(value);
  if (!data) return;
  const { x0, y0, x1, y1 } = data;
  if (typeof x0 === 'number' && typeof y0 === 'number' && typeof x1 === 'number' && typeof y1 === 'number' &&
      [x0, y0, x1, y1].every(Number.isFinite)) return { x0, y0, x1, y1 };
}

export function positionedWords(output: unknown, width: number, height: number): WordBox[] | undefined {
  const words: WordBox[] = [];
  const blocks = object(output)?.blocks;
  if (!Array.isArray(blocks)) return;
  for (const block of blocks) {
    for (const paragraph of list(object(block)?.paragraphs)) {
      for (const line of list(object(paragraph)?.lines)) {
        const model = object(line);
        const baseline = points(model?.baseline);
        for (const value of list(model?.words)) {
          const word = object(value);
          const box = points(word?.bbox);
          const text = typeof word?.text === 'string' ? word.text.trim() : '';
          if (!text) continue;
          if (!box || box.x0 < 0 || box.y0 < 0 || box.x1 > width || box.y1 > height ||
            box.x1 <= box.x0 || box.y1 <= box.y0 || words.length >= MAX_WORDS_PER_PAGE || text.length > 300) return;

          const h = box.y1 - box.y0;
          let y = box.y1 - 0.16 * h;
          let slope = 0;
          if (baseline && baseline.x1 > baseline.x0) {
            const direction = (baseline.y1 - baseline.y0) / (baseline.x1 - baseline.x0);
            const atWord = baseline.y0 + (box.x0 - baseline.x0) * direction;
            if (Math.abs(direction) <= 0.4 && atWord >= box.y0 && atWord <= box.y1 + h * 0.3) {
              y = atWord;
              slope = direction;
            }
          }
          words.push({ text, ...box, baseline: y, slope });
        }
      }
    }
  }
  return words;
}
