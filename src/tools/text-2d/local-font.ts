import { MAX_FONT_BYTES } from '../text-to-vector/options';

export type LocalFont = { file: File; name: string; face: FontFace };

// Asu previews custom fonts with FontFace. Lunar loads the user's bytes directly.
export async function readLocalFont(file: File, request: number): Promise<LocalFont> {
  const extension = /\.(ttf|otf)$/i.exec(file.name);
  if (!extension || file.size < 12 || file.size > MAX_FONT_BYTES) {
    throw Error('Pilih font TTF atau OTF hingga 8 MiB.');
  }
  if (typeof FontFace !== 'function') throw Error('Browser ini belum mendukung font lokal.');
  const stem = file.name.slice(0, -extension[0].length).normalize('NFKD')
    .replace(/[^a-z0-9_-]/gi, '').slice(0, 64) || 'LunarCustomFont';
  const name = stem + extension[0].toLowerCase();
  try {
    const face = await new FontFace('LunarText2dLocal' + request, await file.arrayBuffer()).load();
    return { file, name, face };
  } catch {
    throw Error('Font gagal dimuat. Pilih font OpenType atau TrueType lain.');
  }
}
