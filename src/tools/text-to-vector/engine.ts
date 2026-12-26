import * as opentype from 'opentype.js';
import type { Font, Path } from 'opentype.js';
import { MAX_FONT_BYTES, MAX_TEXT_LENGTH, VECTOR_SIZE, type Settings } from './options.ts';

type GlyphPath = { path: Path; label: string };

export function readFont(bytes: ArrayBuffer) {
  if (bytes.byteLength < 12 || bytes.byteLength > MAX_FONT_BYTES) throw Error('Pilih font TTF atau OTF hingga 8 MiB.');
  const signature = new DataView(bytes).getUint32(0);
  if (signature !== 0x00010000 && signature !== 0x4f54544f && signature !== 0x74727565) {
    throw Error('Pilih font TTF atau OTF yang valid.');
  }
  try {
    const library: { parse?: typeof opentype.parse; default?: typeof opentype } = opentype;
    const parse = library.parse ?? library.default?.parse;
    if (!parse) throw Error('Parser OpenType tidak tersedia.');
    return parse(bytes);
  } catch {
    throw Error('Font gagal dibaca. Pilih font OpenType atau TrueType lain.');
  }
}

const fmt = (n: number) => Number(n.toFixed(5));
const escape = (text: string) => text
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function pathData(path: Path) {
  return path.commands.map((command) => {
    switch (command.type) {
      case 'M':
      case 'L':
        return `${command.type}${fmt(command.x)} ${fmt(command.y)}`;
      case 'Q':
        return `Q${fmt(command.x1)} ${fmt(command.y1)} ${fmt(command.x)} ${fmt(command.y)}`;
      case 'C':
        return `C${fmt(command.x1)} ${fmt(command.y1)} ${fmt(command.x2)} ${fmt(command.y2)} ${fmt(command.x)} ${fmt(command.y)}`;
      case 'Z':
        return 'Z';
    }
  }).join(' ');
}

export function textSvg(font: Font, settings: Settings) {
  const text = settings.text.trim().replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
  const lines = text.split('\n');
  if (!text || settings.text.length > MAX_TEXT_LENGTH || lines.length > 12 ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)) {
    throw Error('Masukkan teks hingga 400 karakter dan 12 baris.');
  }
  const { fontSize, tracking, padding, mode, paint, fill, stroke, strokeWidth } = settings;
  const inRange = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max;
  if (!inRange(fontSize, 8, 900) || !inRange(tracking, -20, 120) || !inRange(padding, 0, 400) ||
      !inRange(strokeWidth, 0.1, 20) || ![fill, stroke].every((color) => /^#[a-f0-9]{6}$/i.test(color))) {
    throw Error('Periksa ukuran, jarak, padding, dan warna vektor.');
  }
  for (const character of text) {
    if (!/\s/u.test(character) && !font.hasChar(character)) {
      throw Error(`Font tidak memuat karakter “${character}”. Pilih font lain.`);
    }
  }

  const paths: GlyphPath[] = [];
  const render = { kerning: true, letterSpacing: tracking / fontSize };
  const add = (path: Path, label: string) => {
    if (path.commands.length) paths.push({ path, label });
  };
  for (const [lineIndex, line] of lines.entries()) {
    const baseline = lineIndex * fontSize * 1.25;
    if (mode === 'character') {
      font.forEachGlyph(line, 0, baseline, fontSize, render, (glyph, x, y, size, options) => {
        add(glyph.getPath(x, y, size, options, font), glyph.name || `Karakter ${paths.length + 1}`);
      });
    } else {
      let x = 0;
      for (const word of line.match(/\s+|\S+/gu) ?? []) {
        if (word.trim()) add(font.getPath(word, x, baseline, fontSize, render), word);
        x += font.getAdvanceWidth(word, fontSize, render);
      }
    }
  }
  if (!paths.length) throw Error('Teks tidak menghasilkan path vektor.');
  const boxes = paths.map(({ path }) => path.getBoundingBox());
  const minX = Math.min(...boxes.map(({ x1 }) => x1));
  const minY = Math.min(...boxes.map(({ y1 }) => y1));
  const maxX = Math.max(...boxes.map(({ x2 }) => x2));
  const maxY = Math.max(...boxes.map(({ y2 }) => y2));
  const width = maxX - minX;
  const height = maxY - minY;
  if (![minX, minY, maxX, maxY].every(Number.isFinite) || width <= 0 || height <= 0) {
    throw Error('Batas path font tidak valid.');
  }
  const paintedMargin = paint === 'fill' ? 0 : strokeWidth * 2;
  const size = VECTOR_SIZE - 2 * padding - 2 * paintedMargin;
  const scale = Math.min(1, size / width, size / height);
  const offsetX = (VECTOR_SIZE - width * scale) / 2 - minX * scale;
  const offsetY = (VECTOR_SIZE - height * scale) / 2 - minY * scale;
  const fillValue = paint === 'stroke' ? 'none' : fill;
  const strokeValue = paint === 'fill' ? 'none' : stroke;
  const contents = paths.map(({ path, label }) =>
    `<path aria-label="${escape(label.slice(0, 80))}" d="${pathData(path)}" />`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VECTOR_SIZE} ${VECTOR_SIZE}" width="${VECTOR_SIZE}" height="${VECTOR_SIZE}"><g transform="translate(${fmt(offsetX)} ${fmt(offsetY)}) scale(${fmt(scale)})" fill="${fillValue}" stroke="${strokeValue}" stroke-width="${strokeWidth}" stroke-linejoin="round">${contents}</g></svg>`;
}
