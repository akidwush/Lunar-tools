import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { DocumentError, MAX_EXTRACTED, MAX_PAGES, type Part } from './document';

GlobalWorkerOptions.workerSrc = workerUrl;

export async function pdfText(bytes: Uint8Array<ArrayBuffer>, signal: AbortSignal, report: (page: number, total: number) => void) {
  signal.throwIfAborted();
  const task = getDocument({
    data: bytes,
    enableXfa: false,
    useWasm: false,
    useWorkerFetch: false,
    disableFontFace: true,
    useSystemFonts: false,
    stopAtErrors: true,
  });
  const destroy = () => { void task.destroy().catch(() => {}); };
  signal.addEventListener('abort', destroy, { once: true });
  try {
    const pdf = await task.promise;
    signal.throwIfAborted();
    if (pdf.numPages > MAX_PAGES) throw new DocumentError('PDF maksimal 40 halaman. Pisahkan dokumen dan coba lagi.');
    const parts: Part[] = [];
    let totalCharacters = 0;
    for (let id = 1; id <= pdf.numPages; id += 1) {
      signal.throwIfAborted();
      const page = await pdf.getPage(id);
      const stream = page.streamTextContent().getReader();
      const fragments: string[] = [];
      try {
        for (;;) {
          const { value, done } = await stream.read();
          signal.throwIfAborted();
          if (done) break;
          for (const item of value.items) {
            if (!('str' in item)) continue;
            const piece = item.str + (item.hasEOL ? '\n' : ' ');
            totalCharacters += piece.length;
            if (totalCharacters > MAX_EXTRACTED) {
              throw new DocumentError('Teks PDF melebihi 120.000 karakter. Pisahkan dokumen dan coba lagi.');
            }
            fragments.push(piece);
          }
        }
      } finally {
        void stream.cancel().catch(() => {});
        stream.releaseLock();
        page.cleanup();
      }
      parts.push({ id, text: fragments.join('').replace(/ +\n/g, '\n').trim() });
      report(id, pdf.numPages);
    }
    if (!parts.some(part => part.text)) {
      throw new DocumentError('PDF tidak memiliki teks yang dapat diekstrak. Gunakan PDF berlapis teks atau TXT.');
    }
    return parts;
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof DocumentError) throw error;
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new DocumentError('PDF terkunci. Gunakan salinan PDF yang bisa dibuka.');
    }
    throw new DocumentError('PDF tidak dapat dibaca. Coba file lain.');
  } finally {
    signal.removeEventListener('abort', destroy);
    if (!signal.aborted) await task.destroy().catch(() => {});
  }
}
