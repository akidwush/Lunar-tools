import {useEffect,useRef,useState} from 'react';
import {ImagePlus,Minus,Plus,Maximize,RotateCcw} from 'lucide-react';
import './styles.css';
export default function ToolPage(){
 const [file,setFile]=useState<File|null>(null),[preview,setPreview]=useState(''),[dimensions,setDimensions]=useState<{width:number;height:number}|null>(null);
 const [scale,setScale]=useState(4),[style,setStyle]=useState('art'),[noise,setNoise]=useState(1),[split,setSplit]=useState(50);
 const [result,setResult]=useState<{imageData:string;width:number;height:number;actualScale?:number}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [mode,setMode]=useState<'legacy'|'hd4'>('legacy'),[available,setAvailable]=useState<boolean|null>(null);
 useEffect(()=>{const abort=new AbortController();void fetch('/api/tools/image-upscale/config',{credentials:'same-origin',signal:abort.signal}).then(async response=>{if(!response.ok){setAvailable(false);return;}const data:unknown=await response.json();if(data&&typeof data==='object'){if('mode' in data&&data.mode==='hd4')setMode('hd4');setAvailable('available' in data&&data.available===true);}}).catch(()=>{if(!abort.signal.aborted)setAvailable(false)});return()=>abort.abort()},[]);
 const [zoom,setZoom]=useState(1),[pan,setPan]=useState({x:0,y:0});
 const picker=useRef<HTMLInputElement>(null);
 const pointers=useRef(new Map<number,{x:number;y:number}>());
 const clamp=(n:number)=>Math.min(10,Math.max(1,n));
 function fit(){setZoom(1);setPan({x:0,y:0});}
 function reset(){setFile(null);setDimensions(null);setResult(null);setError('');setScale(4);setStyle('art');setNoise(1);setSplit(50);fit();if(picker.current)picker.current.value='';}
 const controller=useRef<AbortController|null>(null);
 useEffect(()=>()=>{controller.current?.abort()},[]);
 useEffect(()=>{if(!file){setPreview('');return;}const url=URL.createObjectURL(file);setPreview(url);return ()=>URL.revokeObjectURL(url)},[file]);
 function select(next:File|undefined){if(!next)return;fit();setSplit(50);setError('');setResult(null);setDimensions(null);if(!['image/jpeg','image/png','image/webp'].includes(next.type)||next.size>(mode==='hd4'?2_500_000:3_000_000)){setFile(null);setError('Pilih JPG, PNG atau WebP maksimal '+(mode==='hd4'?'2,5':'3')+' MB.');return;}setFile(next);}
 async function execute(body:Record<string,unknown>,signal:AbortSignal):Promise<Record<string,unknown>>{
  const response=await fetch('/api/tools/image-upscale/execute',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
  const data:unknown=await response.json();if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Permintaan tidak dapat diproses.');
  if(!response.ok){const error='error' in data?data.error:undefined;throw Error(error==='HD4_NO_DIMENSION_GAIN'?'Engine belum menghasilkan resolusi lebih tinggi.':error==='HD4_RATE_LIMITED'?'Batas provider tercapai. Coba lagi nanti.':error==='SERVICE_UNAVAILABLE'?'Engine belum tersedia.':error==='HD4_PROVIDER_ACCESS'?'Akses provider belum tersedia.':error==='HD4_OUTPUT_LIMIT'?'Ukuran hasil melebihi batas server.':'Permintaan tidak dapat diproses.');}
  return Object.fromEntries(Object.entries(data));
 }
 async function process(){
  if(!file||!dimensions||busy||!available)return;
  const abort=new AbortController();controller.current=abort;setBusy(true);setError('');setResult(null);
  try{
   if(mode==='legacy'&&dimensions.width*dimensions.height*scale*scale>16_000_000)throw Error('Dimensi hasil melebihi batas 16 megapiksel.');
   const imageData=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(Error('Gambar tidak terbaca.'));reader.onerror=()=>reject(Error('Gambar tidak terbaca.'));reader.readAsDataURL(file);});
   abort.signal.throwIfAborted();
   if(mode==='hd4'){
    if(file.size>2_500_000)throw Error('Pilih gambar maksimal 2,5 MB.');
    const data=await execute({action:'enhance-v4',imageData},abort.signal);
    if(data.state!=='success'||data.engine!=='hd4'||typeof data.imageData!=='string'||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(data.imageData)||typeof data.width!=='number'||typeof data.height!=='number'||!Number.isSafeInteger(data.width)||!Number.isSafeInteger(data.height)||data.width<1||data.height<1||data.width*data.height>16_000_000||Math.min(data.width/dimensions.width,data.height/dimensions.height)<1.05||typeof data.actualScale!=='number'||!Number.isFinite(data.actualScale)||Math.abs(data.actualScale-Math.min(data.width/dimensions.width,data.height/dimensions.height))>.0001)throw Error('Hasil HD4 tidak valid.');
    setResult({imageData:data.imageData,width:data.width,height:data.height,actualScale:data.actualScale});
    return;
   }
   const job=await execute({action:'create',imageData,fileName:file.name,...dimensions,scale,style,noise},abort.signal);
   if(typeof job.id!=='string')throw Error('Pekerjaan tidak tersedia.');
   const data=await execute({action:'status',id:job.id},abort.signal);
   if(data.state!=='success'||typeof data.imageData!=='string'||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(data.imageData)||data.width!==dimensions.width*scale||data.height!==dimensions.height*scale)throw Error('Hasil belum tersedia atau pemrosesan gagal.');
   setResult({imageData:data.imageData,width:dimensions.width*scale,height:dimensions.height*scale});
  }catch(e){if(!abort.signal.aborted)setError(e instanceof Error?e.message:'Pemrosesan gagal.');}
  finally{if(controller.current===abort){controller.current=null;setBusy(false);}}
 }
 return <section className="upscale-page">
 <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={busy} onChange={e=>{select(e.target.files?.[0]);e.target.value='';}}/>
 <div className="upscale-workspace">
 <div className="upscale-toolbar">
 <button aria-label="Pilih gambar" disabled={busy} onClick={()=>picker.current?.click()}><ImagePlus size={19}/></button>
 <div className="upscale-zoom"><button aria-label="Perkecil zoom" disabled={!preview||zoom<=1} onClick={()=>setZoom(z=>clamp(z/1.25))}><Minus size={17}/></button><output>{Math.round(zoom*100)}%</output><button aria-label="Perbesar zoom" disabled={!preview||zoom>=10} onClick={()=>setZoom(z=>clamp(z*1.25))}><Plus size={17}/></button></div>
 <button aria-label="Sesuaikan canvas" onClick={fit} disabled={!preview}><Maximize size={18}/></button><button aria-label="Reset" disabled={busy} onClick={reset}><RotateCcw size={18}/></button>
 </div>
 <div className="upscale-preview" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy)select(e.dataTransfer.files[0]);}}
 onWheel={e=>{if(preview)setZoom(z=>clamp(z*Math.exp(-e.deltaY*.002)));}}
 onPointerDown={e=>{if(!preview)return;e.currentTarget.setPointerCapture(e.pointerId);pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});}}
 onPointerMove={e=>{const old=pointers.current.get(e.pointerId);if(!old)return;const other=[...pointers.current.entries()].find(([id])=>id!==e.pointerId)?.[1];const next={x:e.clientX,y:e.clientY};pointers.current.set(e.pointerId,next);if(other){const a=Math.hypot(old.x-other.x,old.y-other.y),b=Math.hypot(next.x-other.x,next.y-other.y);if(a>0)setZoom(z=>clamp(z*b/a));}else setPan(p=>({x:p.x+next.x-old.x,y:p.y+next.y-old.y}));}}
 onPointerUp={e=>pointers.current.delete(e.pointerId)} onPointerCancel={e=>pointers.current.delete(e.pointerId)} onLostPointerCapture={e=>pointers.current.delete(e.pointerId)}>
 {preview?<div className="upscale-image-layer" style={{transform:'translate('+pan.x+'px,'+pan.y+'px) scale('+zoom+')'}}><img draggable={false} src={preview} alt="Gambar asli" onLoad={e=>setDimensions({width:e.currentTarget.naturalWidth,height:e.currentTarget.naturalHeight})}/>{result&&<img draggable={false} src={result.imageData} alt="Hasil perbesar" style={{clipPath:'inset(0 '+(100-split)+'% 0 0)'}}/>}</div>:<button className="upscale-upload" disabled={busy} onClick={()=>picker.current?.click()}><ImagePlus size={30}/><span>Pilih gambar</span><small>JPG, PNG, WebP</small></button>}
 </div>
 {result&&<div className="upscale-compare"><span>Hasil</span><input aria-label="Perbandingan gambar" type="range" min={0} max={100} value={split} onChange={e=>setSplit(Number(e.target.value))}/><span>Asli</span></div>}
 {dimensions&&<div className="upscale-meta">{dimensions.width} × {dimensions.height}{result?' → '+result.width+' × '+result.height+(result.actualScale?' ('+result.actualScale+'×)':''):''}</div>}
 </div>
 {mode==='legacy'&&<div className="upscale-settings">
 <label className="upscale-field"><span>Skala <output>{scale}×</output></span><input aria-label="Skala" type="range" min={2} max={4} step={2} disabled={busy} value={scale} onChange={e=>setScale(Number(e.target.value))}/><span className="upscale-ticks"><span>2×</span><span>4×</span></span></label>
 <fieldset><legend>Jenis</legend><div className="upscale-segment">{['art','photo'].map(v=><button key={v} aria-pressed={style===v} disabled={busy} onClick={()=>setStyle(v)}>{v==='art'?'Art':'Photo'}</button>)}</div></fieldset>
 <label className="upscale-field"><span>Noise reduction <output>{noise}</output></span><input aria-label="Noise reduction" type="range" min={-1} max={3} step={1} disabled={busy} value={noise} onChange={e=>setNoise(Number(e.target.value))}/><span className="upscale-ticks">{[-1,0,1,2,3].map(n=><span key={n}>{n}</span>)}</span></label>
 </div>}
 {mode==='hd4'&&<p className="upscale-meta">Image HD Enhancer V4 · Skala otomatis</p>}{available!==true&&<p role="status">{available===null?'Memeriksa engine…':'Engine belum tersedia.'}</p>}
 {error&&<p role="alert">{error}</p>}<div className="upscale-actions"><button className="upscale-primary" disabled={!dimensions||busy||!available} onClick={()=>void process()}>{busy?'Memproses…':mode==='hd4'?'Tingkatkan gambar':'Perbesar gambar '+scale+'×'}</button>{busy&&<button onClick={()=>controller.current?.abort()}>Batalkan</button>}{result&&<a download={'upscale.'+(result.imageData.startsWith('data:image/jpeg')?'jpg':result.imageData.startsWith('data:image/webp')?'webp':'png')} href={result.imageData}>Unduh</a>}</div></section>
}
