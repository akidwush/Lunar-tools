import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markedText, quoteLines } from './layout.ts';

test('marks multiple words and keeps ordinary brackets and adjacent punctuation', () => {
  assert.deepEqual(markedText('Satu [langkah kecil], [] sekarang'), [
    { text: 'Satu ', highlighted: false },
    { text: 'langkah kecil', highlighted: true },
    { text: ', [] sekarang', highlighted: false },
  ]);
  const [line] = quoteLines('[langkah], kecil', 20, (s) => s.length);
  assert.deepEqual(line.words[0], [{ text: 'langkah', highlighted: true }, { text: ',', highlighted: false }]);
});

test('wraps highlighted text, preserves line breaks and splits long Unicode words by grapheme', () => {
  const measure = (text: string) => [...new Intl.Segmenter().segment(text)].length;
  const lines = quoteLines('[áááá]\n\nakhir', 2, measure);
  assert.deepEqual(lines.map((line) => line.words[0]?.[0].text), ['áá', 'áá', undefined, 'ak', 'hi', 'r']);
  assert.equal(lines[0].words[0][0].highlighted, true);
  assert.equal(lines[1].words[0][0].highlighted, true);
});
