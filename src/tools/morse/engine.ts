const dict: Record<string, string> = {
  A: '.-',
  B: '-...',
  C: '-.-.',
  D: '-..',
  E: '.',
  F: '..-.',
  G: '--.',
  H: '....',
  I: '..',
  J: '.---',
  K: '-.-',
  L: '.-..',
  M: '--',
  N: '-.',
  O: '---',
  P: '.--.',
  Q: '--.-',
  R: '.-.',
  S: '...',
  T: '-',
  U: '..-',
  V: '...-',
  W: '.--',
  X: '-..-',
  Y: '-.--',
  Z: '--..',
  '1': '.----',
  '2': '..---',
  '3': '...--',
  '4': '....-',
  '5': '.....',
  '6': '-....',
  '7': '--...',
  '8': '---..',
  '9': '----.',
  '0': '-----',
  ' ': '/',
};
const reverse = Object.fromEntries(Object.entries(dict).map(([letter, code]) => [code, letter]));
export function convert(input: string, decode: boolean) {
  const val = input.trim().toUpperCase();
  return decode
    ? val
        .split(' ')
        .filter(Boolean)
        .map((t) => (Object.hasOwn(reverse, t) ? reverse[t] : '?'))
        .join('')
    : Array.from(val, (c) => dict[c] || '?').join(' ');
}
