export const MAX_QUOTE = 700;
export const MAX_AUTHOR = 100;
export type Fragment = { text: string; highlighted: boolean };
type Word = Fragment[];
type Line = { words: Word[]; justify: boolean };

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function markedText(line: string): Fragment[] {
  return line.split(/(\[[^\[\]]+\])/u).flatMap((part, index) => {
    if (!part) return [];
    const highlighted = index % 2 === 1;
    return [{ text: highlighted ? part.slice(1, -1) : part, highlighted }];
  });
}

export function quoteLines(text: string, maxWidth: number, measure: (text: string) => number): Line[] {
  const width = (word: Word) => word.reduce((sum, fragment) => sum + measure(fragment.text), 0);
  const space = measure(' ');
  return text.split(/\r?\n/u).flatMap((paragraph) => {
    const words: Word[] = [];
    let word: Word = [];
    for (const { text, highlighted } of markedText(paragraph)) {
      for (const part of text.split(/(\s+)/u).filter(Boolean)) {
        if (!part.trim()) {
          if (word.length) words.push(word);
          word = [];
        } else word.push({ text: part, highlighted });
      }
    }
    if (word.length) words.push(word);

    const output: Line[] = [];
    let line: Word[] = [];
    let used = 0;
    function flush(justify: boolean) {
      output.push({ words: line, justify });
      line = [];
      used = 0;
    }
    for (const next of words) {
      const size = width(next);
      if (line.length && used + space + size > maxWidth) flush(true);
      if (size <= maxWidth) {
        used += size + (line.length ? space : 0);
        line.push(next);
        continue;
      }
      let chunk: Word = [];
      for (const fragment of next) {
        for (const { segment } of graphemes.segment(fragment.text)) {
          const last = chunk.at(-1);
          const nextWidth = last?.highlighted === fragment.highlighted
            ? used - measure(last.text) + measure(last.text + segment)
            : used + measure(segment);
          if (used && nextWidth > maxWidth) {
            line.push(chunk);
            flush(false);
            chunk = [];
          }
          const current = chunk.at(-1);
          if (current?.highlighted === fragment.highlighted) current.text += segment;
          else chunk.push({ text: segment, highlighted: fragment.highlighted });
          used = width(chunk);
        }
      }
      if (chunk.length) line.push(chunk);
    }
    flush(false);
    return output;
  });
}
