import { LunarSelect, LunarOption } from '../../components/LunarSelect';
import { useEffect, useRef, useState } from 'react';
import { Copy, save, Studio, useUrl } from '../shared/Local';
import { ToolFileInput } from '../shared/tool-file-input';
import { isOcrLanguage, OCR_LANGUAGE_LABELS, OCR_TIMEOUT_MS, readOcrImage, type OcrLanguage } from './input';
import { canExportSearchable } from './pdf-overlay';
import { inspectPdf, PDF_TIMEOUT_MS, pdfTextExport, type PdfPage, type PdfScan, type PdfSource } from './pdf-types';
import type { OcrProgress } from './recognize';
import './styles.css';

const labels: Record<OcrProgress['stage'], string> = {
  image: 'Menyiapkan gambar…',
  engine: 'Memuat mesin OCR…',
  language: 'Memuat bahasa…',
  text: 'Mengenali teks…',
  pdf: 'Menyiapkan halaman PDF…',
};

type Source = ({ kind: 'image' } & Awaited<ReturnType<typeof readOcrImage>>) | PdfSource;

function PagePreview({ page }: { page: PdfPage }) {
  const url = useUrl(page.thumbnail);
  return (
    <>
      {url && <figure className="ocr-preview"><img src={url} alt={`Pratinjau halaman ${page.number}`} /></figure>}
      {page.existingText && <p>Teks asli PDF digunakan pada halaman ini.</p>}
      {page.text
        ? <label>Hasil teks<textarea className="ocr-text" rows={6} value={page.text} readOnly /></label>
        : <p>Tidak ditemukan teks pada halaman ini.</p>}
    </>
  );
}

export default function OcrIntel() {
  const [source, setSource] = useState<Source>();
  const [reading, setReading] = useState(false);
  const [language, setLanguage] = useState<OcrLanguage>('ind');
  const [progress, setProgress] = useState<OcrProgress>();
  const [result, setResult] = useState<string>();
  const [document, setDocument] = useState<PdfScan>();
  const [selectedPage, setSelectedPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const inspection = useRef(0);
  const active = useRef<{ controller: AbortController; timer: ReturnType<typeof setTimeout> } | null>(null);
  const exportAbort = useRef<AbortController | null>(null);
  const url = useUrl(source?.kind === 'image' ? source.file : undefined);
  const page = document?.pages[selectedPage];
  const busy = !!progress || exporting;
  const stem = source?.file.name.replace(/\.[^.]+$/, '').replace(/[\x00-\x1f/\\]/g, '-').slice(0, 120) || 'teks';

  function cancel() {
    const previous = active.current;
    active.current = null;
    if (!previous) return;
    clearTimeout(previous.timer);
    previous.controller.abort();
  }
  useEffect(() => () => {
    inspection.current += 1;
    cancel();
    exportAbort.current?.abort();
  }, []);

  function clearResult() {
    setResult(undefined);
    setDocument(undefined);
    setSelectedPage(0);
  }

  async function select(file: File) {
    cancel();
    const token = ++inspection.current;
    setSource(undefined);
    setProgress(undefined);
    clearResult();
    setError('');
    setReading(true);
    try {
      const input: Source = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
        ? await inspectPdf(file)
        : { kind: 'image', ...await readOcrImage(file) };
      if (token === inspection.current) setSource(input);
    } catch (error) {
      if (token === inspection.current) setError(error instanceof Error ? error.message : 'File tidak dapat dibaca.');
    } finally {
      if (token === inspection.current) setReading(false);
    }
  }

  async function scan() {
    if (!source || active.current || exportAbort.current) return;
    const controller = new AbortController();
    const signal = controller.signal;
    const isPdf = source.kind === 'pdf';
    const timer = setTimeout(() => {
      if (active.current?.controller !== controller) return;
      cancel();
      setProgress(undefined);
      setError(isPdf ? 'OCR PDF melewati batas waktu. Coba dokumen dengan halaman lebih sedikit.'
        : 'OCR melewati batas waktu. Coba gambar yang lebih kecil.');
    }, isPdf ? PDF_TIMEOUT_MS : OCR_TIMEOUT_MS);
    const report = (update: OcrProgress) => {
      if (active.current?.controller === controller) setProgress(update);
    };
    active.current = { controller, timer };
    clearResult();
    setError('');
    setProgress({ stage: isPdf ? 'pdf' : 'image' });
    try {
      if (isPdf) {
        const { scanPdf } = await import('./scan-pdf');
        signal.throwIfAborted();
        const read = await scanPdf(source.file, language, signal, report);
        signal.throwIfAborted();
        setDocument(read);
      } else {
        const { recognize } = await import('./recognize');
        signal.throwIfAborted();
        const text = await recognize(source.file, language, signal, report);
        signal.throwIfAborted();
        if (text) setResult(text);
        else setError('Tidak ditemukan teks. Coba gunakan gambar yang lebih jelas.');
      }
    } catch (error) {
      if (active.current?.controller === controller) {
        setError(error instanceof Error && error.name !== 'TypeError'
          ? error.message : 'OCR gagal berjalan. Coba lagi dengan file yang valid.');
      }
    } finally {
      clearTimeout(timer);
      if (active.current?.controller === controller) {
        active.current = null;
        setProgress(undefined);
      }
    }
  }

  function downloadText(text: string) {
    save(new Blob([text], { type: 'text/plain;charset=utf-8' }), stem + '.txt');
  }

  async function downloadPdf() {
    if (!document || active.current || exportAbort.current) return;
    const controller = new AbortController();
    exportAbort.current = controller;
    setExporting(true);
    setError('');
    try {
      const { searchablePdf } = await import('./searchable-pdf');
      controller.signal.throwIfAborted();
      const blob = await searchablePdf(document, controller.signal);
      if (!controller.signal.aborted) save(blob, stem + '-searchable.pdf');
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Salinan PDF tidak dapat dibuat.');
    } finally {
      if (exportAbort.current === controller) {
        exportAbort.current = null;
        if (!controller.signal.aborted) setExporting(false);
      }
    }
  }

  return (
    <Studio title="OCR Intel">
      <label>
        Gambar atau PDF
        <ToolFileInput accept="image/jpeg,image/png,image/webp,application/pdf,.pdf" disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void select(file);
          }} />
      </label>
      <p className="ocr-caption">JPG, PNG, WebP hingga 10 MiB dan 6 MP. PDF hingga 12 MiB dan 12 halaman.</p>
      {reading && <p role="status">Memeriksa file…</p>}
      {source?.kind === 'pdf' && <p className="ocr-caption">{source.file.name}</p>}
      {source?.kind === 'image' && url && (
        <figure className="ocr-preview">
          <img src={url} alt="Gambar sumber" onError={() => {
            cancel();
            setSource(undefined);
            setProgress(undefined);
            setError('Gambar tidak dapat ditampilkan. Coba file lain.');
          }} />
          <figcaption>{source.file.name} · {source.width} × {source.height}</figcaption>
        </figure>
      )}
      <label>
        Bahasa teks
        <LunarSelect value={language} disabled={busy} onValueChange={selectedValue => {
          const next = selectedValue;
          if (isOcrLanguage(next)) {
            setLanguage(next);
            clearResult();
            setError('');
          }
        }}>
          {Object.entries(OCR_LANGUAGE_LABELS).map(([code, label]) => (
            <LunarOption key={code} value={code}>{label}</LunarOption>
          ))}
        </LunarSelect>
      </label>
      {progress ? (
        <>
          <p role="status">{progress.page && progress.total ? `Halaman ${progress.page} dari ${progress.total} · ` : ''}{labels[progress.stage]}</p>
          <progress aria-label="Kemajuan OCR" max={1} value={progress.fraction} />
          <button type="button" onClick={() => { cancel(); setProgress(undefined); }}>Batalkan</button>
        </>
      ) : <button type="button" className="primary" disabled={!source || reading || exporting} onClick={() => void scan()}>Kenali teks</button>}
      {error && <p role="alert">{error}</p>}
      {result !== undefined && (
        <>
          <label>
            Hasil teks
            <textarea className="ocr-text" rows={8} maxLength={200_000} value={result}
              onChange={(event) => setResult(event.target.value)} />
          </label>
          <div className="pair">
            <Copy value={result} />
            <button type="button" disabled={!result.trim()} onClick={() => downloadText(result)}>Unduh TXT</button>
          </div>
        </>
      )}
      {document && page && (
        <>
          {document.pages.length > 1 && (
            <label>
              Halaman hasil
              <LunarSelect value={selectedPage} onValueChange={selectedValue => setSelectedPage(Number(selectedValue))}>
                {document.pages.map((entry, index) => <LunarOption value={index} key={entry.number}>Halaman {entry.number}</LunarOption>)}
              </LunarSelect>
            </label>
          )}
          <PagePreview key={page.number} page={page} />
          <div className="pair">
            <Copy value={page.text} />
            <button type="button" disabled={!document.pages.some(entry => entry.text)}
              onClick={() => downloadText(pdfTextExport(document.pages))}>Unduh semua TXT</button>
          </div>
          {canExportSearchable(document.pages) && <button type="button" disabled={exporting} onClick={() => void downloadPdf()}>
            {exporting ? 'Menyiapkan PDF…' : 'Unduh PDF yang bisa dicari'}
          </button>}
        </>
      )}
    </Studio>
  );
}
