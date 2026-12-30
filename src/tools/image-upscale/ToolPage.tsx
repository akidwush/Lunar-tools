import {useEffect,useRef,useState} from 'react';
import {Download,ImagePlus,RotateCcw} from 'lucide-react';
import {ImageZoom,useImagePreview} from '../shared/image-preview';
import {useUrl} from '../shared/Local';
import {readRasterResponse} from '../shared/raster-response';
import {markDownload} from '../../platform/library';
import '../shared/image-workspace.css';
import './styles.css';
type Result={width:number;height:number;actualScale?:number}&({imageData:string}|{blob:Blob});
const HD4_MAX_PIXELS=4096*4096;
const HD4_MAX_BYTES=24*1024*1024;

async function resultJson(response:Response):Promise<Record<string,unknown>>{
 const data:unknown=await response.json().catch(()=>null);
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Permintaan tidak dapat diproses.');
 return Object.fromEntries(Object.entries(data));
}

export default function ToolPage(){
 const [file,setFile]=useState<File|null>(null),[preview,setPreview]=useState(''),[dimensions,setDimensions]=useState<{width:number;height:number}|null>(null);
 const [scale,setScale]=useState(4),[style,setStyle]=useState('art'),[noise,setNoise]=useState(1),[split,setSplit]=useState(50);
 const [result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [mode,setMode]=useState<'legacy'|'hd4'>('hd4');
 const [service,setService]=useState<'loading'|'ready'|'disabled'|'error'>('loading');
 const [configAttempt,retryConfig]=useState(0);
 useEffect(()=>{
  const abort=new AbortController();
  const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(10_000)]);
  void fetch('/api/tools/image-upscale/config',{credentials:'same-origin',signal}).then(async response=>{
   if(!response.ok)throw Error();
   const data:unknown=await response.json();
   if(!data||typeof data!=='object'||!('available' in data)||typeof data.available!=='boolean')throw Error();
   if(abort.signal.aborted)return;
   setMode('mode' in data&&data.mode==='legacy'?'legacy':'hd4');
   setService(data.available?'ready':'disabled');
  }).catch(()=>{if(!abort.signal.aborted)setService('error')});
  return()=>abort.abort();
 },[configAttempt]);
 const picker=useRef<HTMLInputElement>(null);
 const viewport=useImagePreview(Boolean(preview));
 const binaryUrl=useUrl(result&&'blob' in result?result.blob:undefined);
 const resultUrl=result&&'imageData' in result?result.imageData:binaryUrl;
 function reset(){setFile(null);setDimensions(null);setResult(null);setError('');setScale(4);setStyle('art');setNoise(1);setSplit(50);viewport.fit();if(picker.current)picker.current.value='';}
 const controller=useRef<AbortController|null>(null);
 useEffect(()=>()=>{controller.current?.abort()},[]);
 useEffect(()=>{if(!file){setPreview('');return;}const url=URL.createObjectURL(file);setPreview(url);return ()=>URL.revokeObjectURL(url)},[file]);
 function select(next:File|undefined){if(!next)return;viewport.fit();setSplit(50);setError('');setResult(null);setDimensions(null);if(!['image/jpeg','image/png','image/webp'].includes(next.type)||next.size>(mode==='hd4'?2_500_000:3_000_000)){setFile(null);setError('Pilih JPG, PNG atau WebP maksimal '+(mode==='hd4'?'2,5':'3')+' MB.');return;}setFile(next);}
 async function execute(body:Record<string,unknown>,signal:AbortSignal,accept='application/json'){
  const response=await fetch('/api/tools/image-upscale/execute',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',Accept:accept},body:JSON.stringify(body),signal});
  if(!response.ok){
   const {error:code}=await resultJson(response);
   const messages:Record<string,string>={
    HD4_NO_DIMENSION_GAIN:'Vector Ink belum menghasilkan resolusi lebih tinggi.',
    HD4_RATE_LIMITED:'Batas permintaan Vector Ink tercapai. Coba lagi nanti.',
    HD4_PROVIDER_UNAVAILABLE:'Koneksi ke Vector Ink gagal. Coba lagi nanti.',
    HD4_PROVIDER_ACCESS:'Akun provider belum memiliki akses HD4.',
    HD4_OUTPUT_LIMIT:'Hasil terlalu besar. Pilih gambar yang lebih kecil.',
    HD4_INPUT_LIMIT:'Pilih gambar maksimal 2,5 MB.',
    HD4_INPUT_FORMAT:'Gunakan JPG, PNG, atau WebP yang valid.',
    HD4_BUSY:'Engine sedang memproses gambar lain. Coba lagi nanti.',
    HD4_PROVIDER_ERROR:'Vector Ink gagal memproses gambar. Coba lagi nanti.',
    HD4_OUTPUT_FORMAT:'Vector Ink mengembalikan format gambar yang tidak didukung.',
    HD4_OUTPUT_INVALID:'Vector Ink mengembalikan gambar yang tidak valid.',
    HD4_INPUT_INVALID:'Gambar tidak dapat diproses. Gunakan JPG, PNG, atau WebP hingga 4 MP.',
    HD4_TIMEOUT:'Vector Ink belum merespons. Coba gambar yang lebih kecil.',
    SERVICE_UNAVAILABLE:'Engine belum aktif di server ini.',
   };
   throw Error(typeof code==='string'&&Object.hasOwn(messages,code)?messages[code]:'Permintaan tidak dapat diproses.');
  }
  return response;
 }
 async function process(){
  if(!file||!dimensions||busy||service!=='ready')return;
  const abort=new AbortController();controller.current=abort;setBusy(true);setError('');setResult(null);
  try{
   if(mode==='legacy'&&dimensions.width*dimensions.height*scale*scale>16_000_000)throw Error('Dimensi hasil melebihi batas 16 megapiksel.');
   const imageData=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(Error('Gambar tidak terbaca.'));reader.onerror=()=>reject(Error('Gambar tidak terbaca.'));reader.readAsDataURL(file);});
   abort.signal.throwIfAborted();
   if(mode==='hd4'){
    if(file.size>2_500_000)throw Error('Pilih gambar maksimal 2,5 MB.');
    const response=await execute({action:'enhance-v4',imageData},abort.signal,'image/*, application/json');
    const raster=await readRasterResponse(response,HD4_MAX_BYTES).catch(error=>{
     abort.signal.throwIfAborted();
     throw Error(error instanceof Error&&error.message==='RASTER_TOO_LARGE'?'Hasil terlalu besar. Pilih gambar yang lebih kecil.':'Unduhan hasil HD4 tidak lengkap atau tidak valid.');
    });
    if(raster){
     const actualScale=Math.min(raster.width/dimensions.width,raster.height/dimensions.height);
     if(raster.width*raster.height>HD4_MAX_PIXELS||actualScale<1.05)throw Error('Hasil HD4 tidak valid.');
     abort.signal.throwIfAborted();
     setResult({...raster,actualScale:Number(actualScale.toFixed(4))});
     return;
    }
    const data=await resultJson(response);
    if(data.state!=='success'||data.engine!=='hd4'||typeof data.imageData!=='string'||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(data.imageData)||typeof data.width!=='number'||typeof data.height!=='number'||!Number.isSafeInteger(data.width)||!Number.isSafeInteger(data.height)||data.width<1||data.height<1||data.width*data.height>HD4_MAX_PIXELS||Math.min(data.width/dimensions.width,data.height/dimensions.height)<1.05||typeof data.actualScale!=='number'||!Number.isFinite(data.actualScale)||Math.abs(data.actualScale-Math.min(data.width/dimensions.width,data.height/dimensions.height))>.0001)throw Error('Hasil HD4 tidak valid.');
    setResult({imageData:data.imageData,width:data.width,height:data.height,actualScale:data.actualScale});
    return;
   }
   const job=await resultJson(await execute({action:'create',imageData,fileName:file.name,...dimensions,scale,style,noise},abort.signal));
   if(typeof job.id!=='string')throw Error('Pekerjaan tidak tersedia.');
   const data=await resultJson(await execute({action:'status',id:job.id},abort.signal));
   if(data.state!=='success'||typeof data.imageData!=='string'||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(data.imageData)||data.width!==dimensions.width*scale||data.height!==dimensions.height*scale)throw Error('Hasil belum tersedia atau pemrosesan gagal.');
   setResult({imageData:data.imageData,width:dimensions.width*scale,height:dimensions.height*scale});
  }catch(e){if(!abort.signal.aborted)setError(e instanceof Error?e.message:'Pemrosesan gagal.');}
  finally{if(controller.current===abort){controller.current=null;setBusy(false);}}
 }
 const resultMime=result&&'blob' in result?result.blob.type:resultUrl?.split(/[;:]/)[1];
 const downloadName='upscale.'+(resultMime==='image/jpeg'?'jpg':resultMime==='image/webp'?'webp':'png');
 return <section className="upscale-page image-workspace">
 <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={busy} onChange={e=>{select(e.target.files?.[0]);e.target.value='';}}/>
 {(mode==='hd4'||file)&&<div className="image-workspace-header">
  {mode==='hd4'&&<p>Image HD Enhancer V4 · Skala otomatis</p>}
  {file&&<button type="button" disabled={busy} onClick={()=>picker.current?.click()}><ImagePlus size={18} aria-hidden="true"/>Ganti gambar</button>}
 </div>}
 <div className="image-workspace-stage">
 <div ref={viewport.viewport} className={'upscale-preview image-workspace-canvas'+(preview?' is-pannable':'')}
  {...viewport.handlers} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy)select(e.dataTransfer.files[0]);}}>
  {preview?<div className="image-workspace-image-layer" style={viewport.style}>
   <img draggable={false} src={preview} alt="Gambar asli"
    onError={()=>{setDimensions(null);setError('Gambar tidak dapat dibuka. Pilih file lain.');}}
    onLoad={e=>setDimensions({width:e.currentTarget.naturalWidth,height:e.currentTarget.naturalHeight})}/>
  </div>:<button className="image-workspace-upload" disabled={busy} onClick={()=>picker.current?.click()}><ImagePlus size={27} aria-hidden="true"/><span>Pilih gambar</span><small>JPG, PNG, WebP · Maks. {mode==='hd4'?'2,5':'3'} MB</small></button>}
  {resultUrl&&<div className="upscale-result-window" style={{clipPath:'inset(0 '+(100-split)+'% 0 0)'}}>
   <div className="image-workspace-image-layer" style={viewport.style}><img draggable={false} src={resultUrl} alt="Hasil perbesar"/></div>
  </div>}
  {result&&split>0&&split<100&&<span className="upscale-split-line" style={{insetInlineStart:split+'%'}} aria-hidden="true"/>}
 </div>
 {preview&&<div className="image-workspace-meta">
  <span className="image-workspace-file" title={file?.name}>{file?.name}</span>
  {dimensions&&<span>{dimensions.width} × {dimensions.height}{result?' → '+result.width+' × '+result.height+(result.actualScale?' ('+result.actualScale+'×)':''):''}</span>}
 </div>}
 {result&&<div className="upscale-compare"><span>Hasil</span><input aria-label="Perbandingan gambar" type="range" min={0} max={100} value={split} onChange={e=>setSplit(Number(e.target.value))}/><span>Asli</span></div>}
 </div>
 {preview&&<div className="upscale-toolbar">
  <ImageZoom preview={viewport}/>
  <button aria-label="Reset" disabled={busy} onClick={reset}><RotateCcw size={18} aria-hidden="true"/></button>
 </div>}
 {mode==='legacy'&&<div className="upscale-settings">
 <label className="upscale-field"><span>Skala <output>{scale}×</output></span><input aria-label="Skala" type="range" min={2} max={4} step={2} disabled={busy} value={scale} onChange={e=>setScale(Number(e.target.value))}/><span className="upscale-ticks"><span>2×</span><span>4×</span></span></label>
 <fieldset><legend>Jenis</legend><div className="upscale-segment">{['art','photo'].map(v=><button key={v} aria-pressed={style===v} disabled={busy} onClick={()=>setStyle(v)}>{v==='art'?'Art':'Photo'}</button>)}</div></fieldset>
 <label className="upscale-field"><span>Noise reduction <output>{noise}</output></span><input aria-label="Noise reduction" type="range" min={-1} max={3} step={1} disabled={busy} value={noise} onChange={e=>setNoise(Number(e.target.value))}/><span className="upscale-ticks">{[-1,0,1,2,3].map(n=><span key={n}>{n}</span>)}</span></label>
 </div>}
 {service!=='ready'&&<div className="image-workspace-status">
  <p role="status">{service==='loading'?'Memeriksa engine…':service==='error'?'Status engine gagal dimuat.':mode==='hd4'?'Vector Ink HD4 belum aktif di server ini.':'Engine perbesar gambar belum aktif di server ini.'}</p>
  {service!=='loading'&&<button type="button" onClick={()=>{setService('loading');retryConfig(n=>n+1);}}>Cek lagi</button>}
 </div>}
 {error&&<p className="image-workspace-error" role="alert">{error}</p>}
 {busy&&<p className="image-workspace-feedback" role="status">{mode==='hd4'?'Memproses dengan Vector Ink…':'Memperbesar gambar…'}</p>}
 <div className="image-workspace-actions">
  <button className={result?'':'image-workspace-primary'} disabled={!dimensions||busy||service!=='ready'} onClick={()=>void process()}>{busy?'Memproses…':mode==='hd4'?'Tingkatkan gambar':'Perbesar gambar '+scale+'×'}</button>
  {busy&&<button onClick={()=>controller.current?.abort()}>Batalkan</button>}
  {resultUrl&&<a className="image-workspace-primary" download={downloadName} href={resultUrl} onClick={()=>markDownload(downloadName)}><Download size={18} aria-hidden="true"/>Unduh</a>}
 </div></section>
}
