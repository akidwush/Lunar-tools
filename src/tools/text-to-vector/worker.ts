import { convert, defaultOptions } from '../svg-to-alight-xml/converter';
import { parseArtwork } from '../svg-to-alight-xml/source';
import { readFont, textSvg } from './engine';
import { MAX_FONT_BYTES, type Settings } from './options';
import sans from './NotoSans-Regular.ttf?url';
import serif from './NotoSerif-Bold.ttf?url';

export type Command = { settings: Settings; customFont?: File };
export type Result = { xml: string; svg: string; layers: number };
export type Reply = { result: Result } | { error: string };

async function fontBytes(command: Command): Promise<ArrayBuffer> {
  const { customFont, settings } = command;
  if (customFont) {
    if (customFont.size > MAX_FONT_BYTES) throw Error('Pilih font TTF atau OTF hingga 8 MiB.');
    return customFont.arrayBuffer();
  }
  const response = await fetch(settings.font === 'serif' ? serif : sans, { cache: 'force-cache' });
  if (!response.ok) throw Error('Font lokal gagal dimuat.');
  return response.arrayBuffer();
}

self.onmessage = async ({ data }: MessageEvent<Command>) => {
  try {
    const font = readFont(await fontBytes(data));
    const svg = textSvg(font, data.settings);
    const art = parseArtwork(svg);
    const result = convert(art, {
      ...defaultOptions(art, data.settings.text.split(/\r?\n/u)[0]),
      nested: false,
      fps: data.settings.fps,
      duration: data.settings.duration,
    });
    const reply: Reply = { result: { svg, xml: result.xml, layers: result.shapes } };
    self.postMessage(reply);
  } catch (error) {
    const reply: Reply = { error: error instanceof Error ? error.message : 'Konversi teks gagal.' };
    self.postMessage(reply);
  }
};
