import {useEffect,useRef,useState} from 'react';
import {prepareUpload,type PreparedUpload} from './prepare-upload';
import {enhance,getConfig,type EnhancementInput} from './api';
import {ImageWorkspace} from './ImageWorkspace';
import '../image-upscale/styles.css';
import './styles.css';

type Result=Awaited<ReturnType<typeof enhance>>;
type Phase='prepare'|'process'|'validate'|'done'|'idle';
const phaseText={prepare:'Menyiapkan gambar…',process:'Memproses gambar…',validate:'Memvalidasi hasil…',done:'Selesai',idle:''};
const showBytes=(value:number)=>new Intl.NumberFormat('id').format(value)+' byte';

function useObjectUrl(blob:Blob|null){
 const [current,setCurrent]=useState<{blob:Blob;url:string}|null>(null);
 useEffect(()=>{
  if(!blob){setCurrent(null);return;}
  const url=URL.createObjectURL(blob);
  setCurrent({blob,url});
  return ()=>URL.revokeObjectURL(url);
 },[blob]);
 return current?.blob===blob?current.url:'';
}

function publicUrl(text:string){
 try{
  const url=new URL(text.trim());
  return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&url.href.length<=4096?url.href:'';
 }catch{return '';}
}

export default function ToolPage(){
 const [config,setConfig]=useState<Awaited<ReturnType<typeof getConfig>>|null>(null);
 const [mode,setMode]=useState<'upload'|'url'>('upload');
 const [url,setUrl]=useState('');
 const [file,setFile]=useState<File|null>(null);
 const [prepared,setPrepared]=useState<PreparedUpload|null>(null);
 const [result,setResult]=useState<Result|null>(null);
 const [phase,setPhase]=useState<Phase>('idle');
 const [error,setError]=useState('');
 const [consent,setConsent]=useState(false);
 const [viewportKey,setViewportKey]=useState(0);
 const picker=useRef<HTMLInputElement>(null);
 const active=useRef<AbortController|null>(null);
 const attemptedUrl=useRef('');
 const originalFile=useObjectUrl(prepared?file:null);
 const originalUrl=useObjectUrl(result?.original??null);
 const output=useObjectUrl(result?.blob??null);
 const busy=phase==='prepare'||phase==='process'||phase==='validate';

 useEffect(()=>{
  const controller=new AbortController();
  void getConfig(controller.signal).then(value=>{if(!controller.signal.aborted)setConfig(value);}).catch(()=>{
   if(!controller.signal.aborted)setError('Konfigurasi enhancer tidak dapat dimuat.');
  });
  return ()=>{controller.abort();active.current?.abort();};
 },[]);

 function cancel(){
  const work=active.current;
  active.current=null;
  work?.abort();
  setPhase('idle');
 }
 function clear(){
  cancel();setFile(null);setPrepared(null);setResult(null);setError('');attemptedUrl.current='';
  setViewportKey(value=>value+1);
 }
 function reset(){
  clear();setUrl('');setMode('upload');setConsent(false);
  if(picker.current)picker.current.value='';
 }
 function start(){
  cancel();
  const controller=new AbortController();
  active.current=controller;
  setResult(null);setError('');
  return controller;
 }
 async function process(input:EnhancementInput,controller:AbortController){
  setPhase('process');
  const next=await enhance(input,controller.signal,()=>{if(active.current===controller)setPhase('validate');});
  if(active.current!==controller)return;
  setResult(next);
  setPhase('done');
 }
 async function run(controller:AbortController,work:()=>Promise<void>){
  try{await work();}
  catch(cause){
   if(!controller.signal.aborted&&active.current===controller){
    setError(cause instanceof Error?cause.message:'Gambar gagal diproses.');
    setPhase('idle');
   }
  }finally{if(active.current===controller)active.current=null;}
 }
 function uploadInput(value:PreparedUpload,allowTemporaryUpload=consent):EnhancementInput{
  return {mode:'upload',imageData:value.data,originalWidth:value.originalWidth,originalHeight:value.originalHeight,allowTemporaryUpload};
 }
 function select(next:File){
  clear();setMode('upload');setFile(next);setUrl('');
  const controller=start();
  setPhase('prepare');
  void run(controller,async()=>{
   const value=await prepareUpload(next,controller.signal);
   if(active.current!==controller)return;
   setPrepared(value);
   if(config?.vector||(config?.temporaryUpload&&consent))await process(uploadInput(value),controller);
   else setPhase('idle');
  });
 }
 function runUrl(automatic=false){
  const input=publicUrl(url);
  if(!input||active.current||!config?.url||(automatic&&attemptedUrl.current===input))return;
  attemptedUrl.current=input;
  const controller=start();
  void run(controller,()=>process({mode:'url',url:input},controller));
 }
 function runUpload(value:PreparedUpload,allow=consent){
  if(active.current||!(config?.vector||(config?.temporaryUpload&&allow)))return;
  const controller=start();
  void run(controller,()=>process(uploadInput(value,allow),controller));
 }

 const available=mode==='url'?config?.url:config?.upload;
 const canRun=mode==='url'?Boolean(publicUrl(url)):Boolean(prepared&&(config?.vector||consent));
 return <section className="upscale-page hd4-page" aria-label="Lunar Image HD Enhancer V4">
  <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={event=>{const next=event.target.files?.[0];if(next)select(next);event.target.value='';}}/>
  <div className="upscale-segment" aria-label="Sumber gambar">
   <button aria-pressed={mode==='upload'} onClick={()=>{if(mode!=='upload'){clear();setMode('upload');}}}>Upload</button>
   <button aria-pressed={mode==='url'} onClick={()=>{if(mode!=='url'){clear();setMode('url');}}}>URL</button>
  </div>
  {mode==='url'&&<form className="hd4-url" onSubmit={event=>{event.preventDefault();runUrl();}}>
   <label htmlFor="hd4-url">URL gambar</label>
   <input id="hd4-url" type="url" maxLength={4096} value={url} onChange={event=>{clear();setUrl(event.target.value);}} onBlur={()=>runUrl(true)} onPaste={event=>{
    const pasted=event.clipboardData.getData('text');
    if(!publicUrl(pasted))return;
    event.preventDefault();clear();setUrl(pasted);
    if(!config?.url)return;
    const controller=start();
    const input=publicUrl(pasted);
    attemptedUrl.current=input;void run(controller,()=>process({mode:'url',url:input},controller));
   }}/>
  </form>}
  <ImageWorkspace key={viewportKey} original={mode==='upload'?originalFile:originalUrl} result={output}
   onFile={select} onPick={()=>picker.current?.click()} onReset={reset}/>
  {mode==='upload'&&config?.temporaryUpload&&<label className="hd4-consent">
   <input type="checkbox" checked={consent} onChange={event=>{
    const allow=event.target.checked;
    setConsent(allow);
    if(allow&&prepared&&!config.vector&&!busy)runUpload(prepared,true);
   }}/>
   Izinkan pihak ketiga menyimpan gambar di tautan publik selama 1 jam untuk fallback
  </label>}
  {(prepared||result)&&<dl className="hd4-meta">
   {prepared&&<>
    <dt>Asli</dt><dd>{prepared.originalWidth} × {prepared.originalHeight} · {prepared.mime} · {showBytes(prepared.originalBytes)}</dd>
    <dt>Dikirim</dt><dd>{prepared.width} × {prepared.height} · {showBytes(prepared.bytes)} · {prepared.sentUncompressed?'Byte asli':`Dioptimalkan (${(100*prepared.compressionRatio).toFixed(1)}%)`}</dd>
   </>}
   {result&&<>
    {mode==='url'&&result.inputWidth&&result.inputHeight&&<><dt>Asli</dt><dd>{result.inputWidth} × {result.inputHeight}</dd></>}
    <dt>Hasil</dt><dd>{result.outputWidth} × {result.outputHeight} · {result.format.toUpperCase()} · {showBytes(result.bytes)}</dd>
    <dt>Engine</dt><dd>{result.engine==='vector-ink-upscale'?'Vector Ink':result.engine==='hd4-fallback'?'HD4 fallback':'HD4 URL'}</dd>
    <dt>Skala aktual</dt><dd>{result.actualScale===null?'Tidak diketahui':`${result.actualScale}×`}{result.originalScale!==null&&result.originalScale!==result.actualScale?` · ${result.originalScale}× dari asli`:''}</dd>
    <dt>Status</dt><dd>{result.status==='enhance-only'?(result.outputWidth===result.inputWidth&&result.outputHeight===result.inputHeight?'Enhanced only — resolusi tidak berubah':'Enhanced only · peningkatan di bawah 1,05×'):result.status==='upscaled'?'Resolusi meningkat':'Tidak diketahui'}</dd>
   </>}
  </dl>}
  {config&&!available&&<p className="hd4-status">Provider untuk mode ini belum tersedia.</p>}
  {mode==='url'&&result&&!originalUrl&&!result.original&&<p className="hd4-status">Pratinjau asli melebihi batas deployment.</p>}
  {available&&<p className="hd4-status">Gambar diproses oleh provider eksternal.</p>}
  {phase!=='idle'&&<p className="hd4-status" role="status">{phaseText[phase]}</p>}
  {error&&<p className="hd4-status" role="alert">{error}</p>}
  <div className="upscale-actions">
   <button className="upscale-primary" disabled={!available||!canRun||busy} onClick={()=>{if(mode==='url')runUrl();else if(prepared)runUpload(prepared);}}>Enhance Image</button>
   {busy&&<button onClick={cancel}>Batalkan</button>}
   {result&&output&&<a download={'lunar-hd4.'+(result.format==='jpeg'?'jpg':result.format)} href={output}>Unduh</a>}
  </div>
 </section>;
}
