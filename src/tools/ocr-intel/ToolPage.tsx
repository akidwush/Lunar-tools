import { useEffect, useRef, useState } from 'react';
import { Copy, save, Studio, useUrl } from '../shared/Local';
import { ToolFileInput } from '../shared/tool-file-input';
import { isOcrLanguage, OCR_LANGUAGE_LABELS, OCR_TIMEOUT_MS, readOcrImage, type OcrLanguage } from './input';
import type { OcrProgress } from './recognize';
import './styles.css';

const labels: Record<OcrProgress['stage'], string> = {
  image: 'Menyiapkan gambar…',
  engine: 'Memuat mesin OCR…',
  language: 'Memuat bahasa…',
  text: 'Mengenali teks…',
};

export default function OcrIntel() {
  const [source, setSource] = useState<Awaited<ReturnType<typeof readOcrImage>>>();
  const [reading, setReading] = useState(false);
  const [language, setLanguage] = useState<OcrLanguage>('ind');
  const [progress, setProgress] = useState<OcrProgress>();
  const [result, setResult] = useState<string>();
  const [error, setError] = useState('');
  const inspection = useRef(0);
  const active = useRef<{ controller: AbortController; timer: ReturnType<typeof setTimeout> } | null>(null);
  const url = useUrl(source?.file);

  function cancel() {
    const previous = active.current;
    active.current = null;
    if (!previous) return;
    clearTimeout(previous.timer);
    previous.controller.abort();
  }
  useEffect(() => () => { inspection.current += 1; cancel(); }, []);

  async function select(file: File) {
    cancel();
    const token = ++inspection.current;
    setSource(undefined);
    setProgress(undefined);
    setResult(undefined);
    setError('');
    setReading(true);
    try {
      const image = await readOcrImage(file);
      if (token === inspection.current) setSource(image);
    } catch (error) {
      if (token === inspection.current) setError(error instanceof Error ? error.message : 'Gambar tidak dapat dibaca.');
    } finally {
      if (token === inspection.current) setReading(false);
    }
  }

  async function scan() {
    if (!source || active.current) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      if (active.current?.controller !== controller) return;
      cancel();
      setProgress(undefined);
      setError('OCR melewati batas waktu. Coba gambar yang lebih kecil.');
    }, OCR_TIMEOUT_MS);
    active.current = { controller, timer };
    setResult(undefined);
    setError('');
    setProgress({ stage: 'image' });
    try {
      const { recognize } = await import('./recognize');
      controller.signal.throwIfAborted();
      const text = await recognize(source.file, language, controller.signal, (update) => {
        if (active.current?.controller === controller) setProgress(update);
      });
      if (active.current?.controller !== controller) return;
      if (text) setResult(text);
      else setError('Tidak ditemukan teks. Coba gunakan gambar yang lebih jelas.');
    } catch (error) {
      if (active.current?.controller === controller) {
        const reason = controller.signal.aborted ? controller.signal.reason : error;
        setError(reason instanceof Error && reason.name !== 'TypeError'
          ? reason.message : 'OCR gagal berjalan. Coba lagi dengan gambar yang valid.');
      }
    } finally {
      clearTimeout(timer);
      if (active.current?.controller === controller) {
        active.current = null;
        setProgress(undefined);
      }
    }
  }

  function download() {
    if (!source || !result?.trim()) return;
    const name = source.file.name.replace(/\.[^.]+$/, '').replace(/[\x00-\x1f/\\]/g, '-').slice(0, 120) || 'teks';
    save(new Blob([result], { type: 'text/plain;charset=utf-8' }), name + '.txt');
  }

  return (
    <Studio title="OCR Intel">
      <label>
        JPG, PNG, WebP · 10 MiB · 6 MP
        <ToolFileInput accept="image/jpeg,image/png,image/webp" disabled={!!progress}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void select(file);
          }} />
      </label>
      {reading && <p role="status">Memeriksa gambar…</p>}
      {source && url && (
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
        <select value={language} disabled={!!progress} onChange={(event) => {
          const next = event.target.value;
          if (isOcrLanguage(next)) {
            setLanguage(next);
            setResult(undefined);
          }
        }}>
          {Object.entries(OCR_LANGUAGE_LABELS).map(([code, label]) => (
            <option key={code} value={code}>{label}</option>
          ))}
        </select>
      </label>
      {progress ? (
        <>
          <p role="status">{labels[progress.stage]}</p>
          <progress aria-label="Kemajuan OCR" max={1} value={progress.fraction} />
          <button type="button" onClick={() => { cancel(); setProgress(undefined); }}>Batalkan</button>
        </>
      ) : <button type="button" className="primary" disabled={!source || reading} onClick={() => void scan()}>Kenali teks</button>}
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
            <button type="button" disabled={!result.trim()} onClick={download}>Unduh TXT</button>
          </div>
        </>
      )}
    </Studio>
  );
}
