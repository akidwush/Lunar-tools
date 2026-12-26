import { useEffect, useRef, useState } from 'react';
import { openEditor } from '../remove-bg-editor/transfer';
import { Studio, save, useUrl } from '../shared/Local';
import { IMAGE_ERROR, IMAGE_TYPES, checkRasterFile } from './raster';
import type { Reply } from './worker';
import './styles.css';

type Result = Extract<Reply, { stage: 'done' }>;
type Stage = 'idle' | 'prepare' | 'model' | 'inference';
const STAGES: Record<Exclude<Stage, 'idle'>, string> = {
  prepare: 'Menyiapkan gambar…',
  model: 'Memuat model lokal…',
  inference: 'Memisahkan subjek…',
};

export default function RemoveBackground() {
  const [file, setFile] = useState<File>();
  const [result, setResult] = useState<Result>();
  const [stage, setStage] = useState<Stage>('idle');
  const [error, setError] = useState('');
  const [original, setOriginal] = useState(false);
  const sourceUrl = useUrl(file);
  const resultUrl = useUrl(result?.png);
  const worker = useRef<Worker | null>(null);
  const chosen = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function terminate() {
    clearTimeout(timer.current);
    worker.current?.terminate();
    worker.current = null;
  }

  useEffect(() => () => {
    chosen.current++;
    terminate();
  }, []);

  async function choose(next: File) {
    const selection = ++chosen.current;
    if (stage !== 'idle') terminate();
    setStage('idle');
    setResult(undefined);
    setOriginal(false);
    setFile(undefined);
    setError('');
    try {
      await checkRasterFile(next);
      if (chosen.current === selection) setFile(next);
    } catch {
      if (chosen.current === selection) setError(IMAGE_ERROR);
    }
  }

  function start() {
    if (!file || stage !== 'idle') return;
    setResult(undefined);
    setOriginal(false);
    setError('');
    setStage('prepare');

    function fail(message: string) {
      terminate();
      setStage('idle');
      setError(message);
    }

    try {
      const current = worker.current ?? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      worker.current = current;
      current.onerror = () => fail('Pemrosesan lokal gagal. Muat ulang halaman lalu coba lagi.');
      current.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (current !== worker.current) return;
        if (data.stage === 'error') return fail(data.message);
        if (data.stage === 'done') {
          clearTimeout(timer.current);
          setResult(data);
          setStage('idle');
        } else setStage(data.stage);
      };
      timer.current = setTimeout(() => fail('Pemrosesan melewati 75 detik. Coba gambar lain.'), 75_000);
      current.postMessage(file);
    } catch {
      fail('Pemrosesan lokal tidak dapat dimulai.');
    }
  }

  return (
    <Studio title="Remove BG">
      <label>
        JPG, PNG, WebP · 3 MP
        <input type="file" accept={IMAGE_TYPES.join(',')} onChange={(event) => {
          const next = event.target.files?.[0];
          event.target.value = '';
          if (next) void choose(next);
        }} />
      </label>
      {sourceUrl && (
        <figure className="remove-bg-preview">
          <img src={original || !resultUrl ? sourceUrl : resultUrl} alt={original || !resultUrl ? 'Gambar asli' : 'Hasil tanpa latar'} />
        </figure>
      )}
      {error && <p role="alert">{error}</p>}
      {stage !== 'idle' && <p role="status">{STAGES[stage]}</p>}
      {stage !== 'idle' ? (
        <button onClick={() => { terminate(); setStage('idle'); }}>Batalkan</button>
      ) : (
        <button className="primary" onClick={start} disabled={!file}>Hapus latar</button>
      )}
      {result && file && (
        <>
          <div className="pair">
            <button aria-pressed={original} onClick={() => setOriginal(!original)}>Lihat {original ? 'hasil' : 'asli'}</button>
            <button onClick={() => openEditor({ source: file, result: result.png })}>Buka editor latar</button>
          </div>
          <button className="primary" onClick={() => save(result.png, file.name.replace(/\.[^.]+$/, '') + '-tanpa-latar.png')}>
            Unduh PNG
          </button>
          <p>{result.width} × {result.height} px</p>
        </>
      )}
    </Studio>
  );
}
