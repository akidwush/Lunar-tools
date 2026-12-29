import { useEffect, useRef, useState } from 'react';
import { checkTool } from '../../public/catalog';
import { openEditor } from '../remove-bg-editor/transfer';
import { Studio, save, useUrl } from '../shared/Local';
import { IMAGE_ERROR, IMAGE_TYPES, MAX_IMAGE_PIXELS, checkRasterFile } from './raster';
import { runVectorBg, VectorBgError } from './remote';
import type { Reply } from './worker';
import './styles.css';

type Result = Extract<Reply, { stage: 'done' }>;
type Stage = 'idle' | 'prepare' | 'model' | 'inference' | 'vector';
const STAGES: Record<Exclude<Stage, 'idle'>, string> = {
  prepare: 'Menyiapkan gambar…',
  model: 'Memuat model lokal…',
  inference: 'Memisahkan subjek…',
  vector: 'Memproses dengan Vector AI…',
};

export default function RemoveBackground() {
  const [selection, setSelection] = useState<{ file: File; needsResize: boolean }>();
  const [result, setResult] = useState<Result>();
  const [stage, setStage] = useState<Stage>('idle');
  const [error, setError] = useState('');
  const [original, setOriginal] = useState(false);
  const [editorAvailable, setEditorAvailable] = useState(false);
  const [vectorAvailable,setVectorAvailable]=useState(false);
  const [mode,setMode]=useState<'vector'|'local'>('local');
  const [resultEngine,setResultEngine]=useState<'vector'|'local'>('local');
  const remote=useRef<AbortController|null>(null);
  const file = selection?.file;
  const source = result?.source ?? (selection?.needsResize ? undefined : file);
  const sourceUrl = useUrl(source);
  const resultUrl = useUrl(result?.png);
  const showingSource = original || !resultUrl;
  const sourceLabel = result?.source ? (resultEngine==='vector'?'Gambar yang disiapkan':'Gambar yang diperkecil') : 'Gambar asli';
  const worker = useRef<Worker | null>(null);
  const chosen = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function terminate() {
    clearTimeout(timer.current);
    remote.current?.abort(); remote.current=null;
    worker.current?.terminate();
    worker.current = null;
  }

  useEffect(() => () => {
    chosen.current++;
    terminate();
  }, []);

  useEffect(() => {
    let active = true;
    const abort=new AbortController();
    void fetch('/api/tools/remove-bg/config',{credentials:'same-origin',signal:abort.signal}).then(async response=>{
      if(!response.ok)return;
      const data:unknown=await response.json();
      if(active&&data&&typeof data==='object'&&'vectorAiAvailable' in data&&data.vectorAiAvailable===true){setVectorAvailable(true);setMode('vector');}
    }).catch(()=>{});
    void checkTool('remove-bg-editor').then((access) => {
      if (active && access?.allowed === true) setEditorAvailable(true);
    }, () => {});
    return () => { active = false; abort.abort(); };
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

  function startLocal() {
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
          setResultEngine('local');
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

  async function startVector(){
    if(!file||stage!=='idle')return;
    const abort=new AbortController();remote.current=abort;
    const current=chosen.current;
    setResult(undefined);setOriginal(false);setError('');setStage('vector');
    timer.current=setTimeout(()=>{abort.abort();if(remote.current===abort){remote.current=null;setStage('idle');setError('Vector AI melewati batas waktu. Gunakan AI lokal.');}},60_000);
    try{
      const data=await runVectorBg(file,abort.signal);
      if(chosen.current===current&&remote.current===abort){setResult(data);setResultEngine('vector');}
    }catch(error){
      if(!abort.signal.aborted&&remote.current===abort)setError(error instanceof VectorBgError?error.message:error instanceof Error?error.message:'Vector AI gagal. Gunakan AI lokal.');
    }finally{
      if(remote.current===abort){clearTimeout(timer.current);remote.current=null;setStage('idle');}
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
      {vectorAvailable&&<fieldset className="pair" aria-label="Engine Remove BG">
        <button type="button" disabled={stage!=='idle'} aria-pressed={mode==='vector'} onClick={()=>{setMode('vector');setError('');}}>Vector AI · Online</button>
        <button type="button" disabled={stage!=='idle'} aria-pressed={mode==='local'} onClick={()=>{setMode('local');setError('');}}>AI lokal</button>
      </fieldset>}
      {error && <p role="alert">{error}</p>}
      {stage !== 'idle' && <p role="status">{STAGES[stage]}</p>}
      {stage !== 'idle' ? (
        <button onClick={() => { terminate(); setStage('idle'); }}>Batalkan</button>
      ) : (
        <button className="primary" onClick={()=>mode==='vector'?void startVector():startLocal()} disabled={!file}>
          {selection?.needsResize ? 'Perkecil ke 3 MP dan hapus latar' : mode==='vector'&&file&&file.size>2_950_000?'Optimalkan ukuran dan hapus latar':'Hapus latar'}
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
          <p>{result.width} × {result.height} px · {resultEngine==='vector'?'Vector AI V4':'AI lokal'}</p>
        </>
      )}
    </Studio>
  );
}
