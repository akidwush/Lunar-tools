import { useEffect, useRef, useState } from 'react';
import { Download, ImagePlus, Layers } from 'lucide-react';
import { checkTool } from '../../public/catalog';
import { openEditor } from '../remove-bg-editor/transfer';
import { save, useUrl } from '../shared/Local';
import { IMAGE_ERROR, IMAGE_TYPES, MAX_IMAGE_PIXELS, checkRasterFile } from './raster';
import { runVectorBg, VectorBgError } from './remote';
import type { Reply } from './worker';
import { ImageZoom, useImagePreview } from '../shared/image-preview';
import '../shared/image-workspace.css';
import './styles.css';

type Result = Extract<Reply, { stage: 'done' }>;
type Stage = 'idle' | 'prepare' | 'model' | 'inference' | 'vector';
const STAGES: Record<Exclude<Stage, 'idle'>, string> = {
  prepare: 'Menyiapkan gambar…',
  model: 'Memuat model lokal…',
  inference: 'Memisahkan subjek…',
  vector: 'Memproses dengan Vector AI…',
};

const vectorConfigMessages:Record<string,string>={
  authorization:'Server belum membaca REMOVE_BG_PROVIDER_AUTHORIZED=true.',
  token:'Server belum membaca token Vector Ink (REMOVE_BG_PROVIDER_TOKEN).',
  uid:'Server belum membaca UID Vector Ink (REMOVE_BG_PROVIDER_UID).',
  credentials:'Format token atau UID Vector Ink tidak valid.',
  endpoint:'URL Vector Ink di server tidak valid.',
};

export default function RemoveBackground() {
  const [selection, setSelection] = useState<{ file: File; needsResize: boolean }>();
  const [result, setResult] = useState<Result>();
  const [stage, setStage] = useState<Stage>('idle');
  const [error, setError] = useState('');
  const [original, setOriginal] = useState(false);
  const [editorAvailable, setEditorAvailable] = useState(false);
  const [vectorStatus,setVectorStatus]=useState<'loading'|'ready'|'disabled'|'error'>('loading');
  const [configAttempt,retryConfig]=useState(0);
  const [vectorConfigMessage,setVectorConfigMessage]=useState('');
  const [selectedMode,setSelectedMode]=useState<'vector'|'local'>();
  const mode=vectorStatus==='ready'?(selectedMode??'vector'):'local';
  const [resultEngine,setResultEngine]=useState<'vector'|'local'>('local');
  const remote=useRef<AbortController|null>(null);
  const file = selection?.file;
  const source = result?.source ?? (selection?.needsResize ? undefined : file);
  const sourceUrl = useUrl(source);
  const resultUrl = useUrl(result?.png);
  const showingSource = original || !resultUrl;
  const viewport = useImagePreview(Boolean(sourceUrl));
  const sourceLabel = result?.source ? (resultEngine==='vector'?'Gambar yang disiapkan':'Gambar yang diperkecil') : 'Gambar asli';
  const worker = useRef<Worker | null>(null);
  const picker = useRef<HTMLInputElement>(null);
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
    const abort=new AbortController();
    const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(10_000)]);
    void fetch('/api/tools/remove-bg/config',{credentials:'same-origin',signal}).then(async response=>{
      if(!response.ok)throw Error();
      const data:unknown=await response.json();
      if(!data||typeof data!=='object'||!('vectorAiAvailable' in data)||typeof data.vectorAiAvailable!=='boolean')throw Error();
      if(abort.signal.aborted)return;
      const reason='reason' in data&&typeof data.reason==='string'?data.reason:'';
      setVectorConfigMessage(Object.hasOwn(vectorConfigMessages,reason)?vectorConfigMessages[reason]:'');
      setVectorStatus(data.vectorAiAvailable?'ready':'disabled');
    }).catch(()=>{if(!abort.signal.aborted)setVectorStatus('error')});
    return()=>abort.abort();
  },[configAttempt]);

  useEffect(() => {
    let active = true;
    void checkTool('remove-bg-editor').then((access) => {
      if (active && access?.allowed === true) setEditorAvailable(true);
    }, () => {});
    return () => { active = false; };
  }, []);

  async function choose(next: File) {
    const selection = ++chosen.current;
    viewport.fit();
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
    setSelectedMode('local');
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
    if(!file||stage!=='idle'||vectorStatus!=='ready')return;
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
    <section className="local-tool image-workspace remove-bg-page">
      <h2 className="sr-only">Remove BG</h2>
      <input ref={picker} type="file" accept={IMAGE_TYPES.join(',')} hidden disabled={stage!=='idle'} onChange={(event) => {
          const next = event.target.files?.[0];
          event.target.value = '';
          if (next) void choose(next);
      }}/>
      <div className="image-workspace-header">
        <div className="remove-bg-mode" role="group" aria-label="Engine Remove BG">
          <button type="button" disabled={stage!=='idle'||vectorStatus!=='ready'} aria-pressed={mode==='vector'} onClick={()=>{setSelectedMode('vector');setError('');}}>Vector AI · Online</button>
          <button type="button" disabled={stage!=='idle'} aria-pressed={mode==='local'} onClick={()=>{setSelectedMode('local');setError('');}}>AI lokal</button>
        </div>
        {file&&<button type="button" disabled={stage!=='idle'} onClick={()=>picker.current?.click()}><ImagePlus size={18} aria-hidden="true"/>Ganti gambar</button>}
      </div>
      <div className="image-workspace-stage">
        <div ref={viewport.viewport} className={'image-workspace-canvas remove-bg-preview'+
          (sourceUrl?' is-pannable':'')+(result&&!showingSource?' has-transparency':'')} {...viewport.handlers}
          onDragOver={event=>event.preventDefault()} onDrop={event=>{
            event.preventDefault();
            const next=event.dataTransfer.files[0];
            if(next&&stage==='idle')void choose(next);
          }}>
          {sourceUrl?<div className="image-workspace-image-layer" style={viewport.style}>
            <img draggable={false} src={showingSource?sourceUrl:resultUrl} alt={showingSource?sourceLabel:'Hasil tanpa latar'}/>
          </div>
            :file?<span className="image-workspace-feedback">Gambar akan diperkecil saat diproses.</span>
              :<button className="image-workspace-upload" type="button" onClick={()=>picker.current?.click()}>
                <ImagePlus size={27} aria-hidden="true"/><span>Pilih gambar</span><small>JPG, PNG, WebP · Maks. 16 MP</small>
              </button>}
        </div>
        {file&&<div className="image-workspace-meta">
          <span className="image-workspace-file" title={file.name}>{file.name}</span>
          {result&&<span>{result.width} × {result.height} px · {resultEngine==='vector'?'Vector AI V4':'AI lokal'}</span>}
        </div>}
        {result&&<div className="remove-bg-comparison">
          <button type="button" aria-pressed={original} onClick={()=>setOriginal(!original)}>Lihat {original?'hasil':result.source?'sumber':'asli'}</button>
          {editorAvailable&&source&&<button type="button" onClick={()=>openEditor({source,result:result.png})}><Layers size={18} aria-hidden="true"/>Buka editor latar</button>}
        </div>}
      </div>
      {sourceUrl&&<ImageZoom preview={viewport}/>}
      {vectorStatus!=='ready'&&<div className="image-workspace-status">
        <p role="status">{vectorStatus==='loading'?'Memeriksa Vector Ink…':vectorStatus==='error'?'Status Vector Ink gagal dimuat.':vectorConfigMessage||'Vector Ink belum aktif di server ini.'}</p>
        {vectorStatus!=='loading'&&<button type="button" disabled={stage!=='idle'} onClick={()=>{setVectorStatus('loading');retryConfig(n=>n+1);}}>Cek lagi</button>}
      </div>}
      {error&&<p className="image-workspace-error" role="alert">{error}</p>}
      {stage!=='idle'&&<p className="image-workspace-feedback" role="status">{STAGES[stage]}</p>}
      <div className="image-workspace-actions">
        {stage!=='idle'?<button type="button" onClick={()=>{terminate();setStage('idle');}}>Batalkan</button>:
          <button type="button" className={result?'':'image-workspace-primary'} onClick={()=>mode==='vector'?void startVector():startLocal()} disabled={!file}>
            {selection?.needsResize?'Perkecil ke 3 MP dan hapus latar':mode==='vector'&&file&&file.size>2_950_000?'Optimalkan ukuran dan hapus latar':'Hapus latar'}
          </button>}
        {result&&file&&<button type="button" className="image-workspace-primary" onClick={()=>save(result.png,file.name.replace(/\.[^.]+$/,'')+'-tanpa-latar.png')}>
          <Download size={18} aria-hidden="true"/>Unduh PNG
        </button>}
      </div>
    </section>
  );
}
