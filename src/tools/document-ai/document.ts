export const MAX_PDF_BYTES = 12 * 1024 ** 2;
export const MAX_TXT_BYTES = 192 * 1024;
export const MAX_PAGES = 40;
export const MAX_EXTRACTED = 120_000;
export const MAX_SHARED = 24_000;
export const MAX_QUESTION = 500;
export const EXTRACTION_TIMEOUT = 30_000;

export type DocumentText = { name: string; kind: 'pdf' | 'txt'; parts: readonly Part[] };
export type Part = { id: number; text: string };
export class DocumentError extends Error {}

export function partLabel(kind: DocumentText['kind'], id: number) {
  return (kind === 'pdf' ? 'Halaman ' : 'Bagian ') + id;
}

export function plainText(bytes: Uint8Array): Part[] {
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new DocumentError('TXT harus memakai encoding UTF-8.'); }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) throw new DocumentError('File TXT mengandung data biner.');
  text = text.replace(/\r\n?/g, '\n').trim();
  if (!text) throw new DocumentError('Dokumen tidak berisi teks.');
  if (text.length > MAX_EXTRACTED) throw new DocumentError('Dokumen melebihi 120.000 karakter. Pisahkan dokumen dan coba lagi.');

  const parts: Part[] = [];
  const length = 6000;
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + length, text.length);
    if (end < text.length) {
      const newline = text.lastIndexOf('\n', end - 1);
      if (newline > start + length / 2) end = newline + 1;
      else if (text.charCodeAt(end) >= 0xdc00 && text.charCodeAt(end) <= 0xdfff) end -= 1;
    }
    parts.push({ id: parts.length + 1, text: text.slice(start, end).trim() });
    start = end;
  }
  return parts;
}

export function selectedParts(document: DocumentText, first: number, last: number) {
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || first > last || last > document.parts.length) {
    return { parts: [], characters: 0, error: 'Pilih rentang yang valid.' };
  }
  const parts = document.parts.slice(first - 1, last).filter(part => part.text.trim());
  const characters = parts.reduce((length, part) => length + part.text.length, 0);
  const error = !characters ? 'Bagian ini tidak berisi teks.' :
    characters > MAX_SHARED ? 'Pilih rentang yang muat dalam 24.000 karakter.' : '';
  return { parts, characters, error };
}

export function exportText(source: DocumentText) {
  return source.parts.map(part => `${partLabel(source.kind, part.id)}\n${part.text}`).join('\n\n');
}

export async function extractDocument(file: File, signal: AbortSignal, report: (page: number, total: number) => void): Promise<DocumentText> {
  signal.throwIfAborted();
  const name = file.name;
  const extension = name.split('.').at(-1)?.toLowerCase();
  if (extension !== 'pdf' && extension !== 'txt') throw new DocumentError('Pilih file PDF atau TXT.');
  if (!file.size) throw new DocumentError('File kosong.');
  if (extension === 'pdf' && file.size > MAX_PDF_BYTES) throw new DocumentError('PDF maksimal 12 MiB.');
  if (extension === 'txt' && file.size > MAX_TXT_BYTES) throw new DocumentError('TXT maksimal 192 KiB.');

  const bytes = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  if (extension === 'txt') return { name, kind: 'txt', parts: plainText(bytes) };
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') throw new DocumentError('Header PDF tidak valid.');
  const { pdfText } = await import('./pdf-text');
  signal.throwIfAborted();
  return { name, kind: 'pdf', parts: await pdfText(bytes, signal, report) };
}
