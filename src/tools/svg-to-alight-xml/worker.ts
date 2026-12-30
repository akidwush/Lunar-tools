import { convert, defaultOptions } from './converter';
import type { Options } from './options';
import { MAX_SVG_BYTES, parseArtwork } from './source';

export type Command = { file: File; options?: Options; inspect?: true };
export type Result = ReturnType<typeof convert>;
export type Reply =
  | { options: Options; source: string }
  | { options: Options; result: Result }
  | { options: Options; error: string }
  | { error: string; source?: string };

self.onmessage = async ({ data }: MessageEvent<Command>) => {
  let options: Options | undefined;
  let previewSource: string | undefined;
  try {
    if (!data.file.size || data.file.size > MAX_SVG_BYTES) throw Error('Pilih file SVG hingga 2 MiB.');
    const bytes = await data.file.arrayBuffer();
    let source: string;
    try {
      source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw Error('Simpan ulang file SVG sebagai UTF-8.');
    }
    const art = parseArtwork(source, () => { if (data.inspect) previewSource = source; });
    options = data.options ?? defaultOptions(art, data.file.name.replace(/\.svg$/i, ''));
    const reply: Reply = data.inspect ? { options, source } : { options, result: convert(art, options) };
    self.postMessage(reply);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Konversi SVG gagal.';
    const reply: Reply = options ? { options, error: message } : { error: message, source: previewSource };
    self.postMessage(reply);
  }
};
