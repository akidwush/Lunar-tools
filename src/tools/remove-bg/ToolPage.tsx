import { useEffect, useRef, useState } from 'react';
import { checkTool } from '../../public/catalog';
import { openEditor } from '../remove-bg-editor/transfer';
import { Studio, save, useUrl } from '../shared/Local';
import { IMAGE_ERROR, IMAGE_TYPES, MAX_IMAGE_PIXELS, checkRasterFile } from './raster';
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
  const [selection, setSelection] = useState<{ file: File; needsResize: boolean }>();
  const [result, setResult] = useState<Result>();
  const [stage, setStage] = useState<Stage>('idle');
  const [error, setError] = useState('');
  const [original, setOriginal] = useState(false);
  const [editorAvailable, setEditorAvailable] = useState(false);
  const file = selection?.file;
  const source = result?.source ?? (selection?.needsResize ? undefined : file);
  const sourceUrl = useUrl(source);
  const resultUrl = useUrl(result?.png);
  const showingSource = original || !resultUrl;
  const sourceLabel = result?.source ? 'Gambar yang diperkecil' : 'Gambar asli';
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

  useEffect(() => {
    let active = true;
    void checkTool('remove-bg-editor').then((access) => {
      if (active && access?.allowed === true) setEditorAvailable(true);
    }, () => {});
    return () => { active = false; };
  }, []);

  async function choose(next: File) {
    const selection = ++chosen.current;
    if (stage !== 'idle') terminate();
    setStage('idle');
    setResult(undefined);
    setOriginal(false);
    setSelection(undefined);
    setError('');
    try {
      const [width, height] = await checkRasterFile(next);
      if (chosen.current === selection) setSelection({ file: next, needsResize: width * height > MAX_IMAGE_PIXELS });
    } catch (error) {
      if (chosen.current === selection) setError(error instanceof Error ? error.message : IMAGE_ERROR);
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
        JPG, PNG, WebP · Maks. 16 MP
        <input type="file" accept={IMAGE_TYPES.join(',')} onChange={(event) => {
          const next = event.target.files?.[0];
          event.target.value = '';
          if (next) void choose(next);
        }} />
      </label>
      {selection?.needsResize && !sourceUrl && <p className="remove-bg-file-name">{file?.name}</p>}
      {sourceUrl && (
        <figure className="remove-bg-preview">
          <img src={showingSource ? sourceUrl : resultUrl} alt={showingSource ? sourceLabel : 'Hasil tanpa latar'} />
        </figure>
      )}
      {error && <p role="alert">{error}</p>}
      {stage !== 'idle' && <p role="status">{STAGES[stage]}</p>}
      {stage !== 'idle' ? (
        <button onClick={() => { terminate(); setStage('idle'); }}>Batalkan</button>
      ) : (
        <button className="primary" onClick={start} disabled={!file}>
          {selection?.needsResize ? 'Perkecil ke 3 MP dan hapus latar' : 'Hapus latar'}
        </button>
      )}
      {result && file && source && (
        <>
          <div className={editorAvailable ? 'pair' : undefined}>
            <button aria-pressed={original} onClick={() => setOriginal(!original)}>
              Lihat {original ? 'hasil' : result.source ? 'sumber' : 'asli'}
            </button>
            {editorAvailable && <button onClick={() => openEditor({ source, result: result.png })}>Buka editor latar</button>}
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
