import {useEffect,useRef,useState} from 'react';
import './styles.css';
export default function ToolPage(){
 const [file,setFile]=useState<File|null>(null),[preview,setPreview]=useState(''),[dimensions,setDimensions]=useState<{width:number;height:number}|null>(null);
 const [scale,setScale]=useState(4),[style,setStyle]=useState('art'),[noise,setNoise]=useState(1),[split,setSplit]=useState(50);
 const [result,setResult]=useState<{imageData:string;width:number;height:number}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const controller=useRef<AbortController|null>(null);
 useEffect(()=>()=>{controller.current?.abort()},[]);
 useEffect(()=>{if(!file){setPreview('');return;}const url=URL.createObjectURL(file);setPreview(url);return ()=>URL.revokeObjectURL(url)},[file]);
 function select(next:File|undefined){if(!next)return;setError('');setResult(null);setDimensions(null);if(!['image/jpeg','image/png','image/webp'].includes(next.type)||next.size>3_000_000){setFile(null);setError('Pilih JPG, PNG atau WebP maksimal 3 MB.');return;}setFile(next);}
 async function execute(body:Record<string,unknown>,signal:AbortSignal):Promise<Record<string,unknown>>{
  const response=await fetch('/api/tools/image-upscale/execute',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
  const data:unknown=await response.json();if(!response.ok||!data||typeof data!=='object'||Array.isArray(data))throw Error('Permintaan tidak dapat diproses.');
  return Object.fromEntries(Object.entries(data));
 }
 async function process(){
  if(!file||!dimensions||busy)return;
  const abort=new AbortController();controller.current=abort;setBusy(true);setError('');setResult(null);
  try{
   if(dimensions.width*dimensions.height*scale*scale>16_000_000)throw Error('Dimensi hasil melebihi batas 16 megapiksel.');
   const imageData=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(Error('Gambar tidak terbaca.'));reader.onerror=()=>reject(Error('Gambar tidak terbaca.'));reader.readAsDataURL(file);});
   abort.signal.throwIfAborted();
   const job=await execute({action:'create',imageData,fileName:file.name,...dimensions,scale,style,noise},abort.signal);
   if(typeof job.id!=='string')throw Error('Pekerjaan tidak tersedia.');
   const data=await execute({action:'status',id:job.id},abort.signal);
   if(data.state!=='success'||typeof data.imageData!=='string'||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(data.imageData)||data.width!==dimensions.width*scale||data.height!==dimensions.height*scale)throw Error('Hasil belum tersedia atau pemrosesan gagal.');
   setResult({imageData:data.imageData,width:dimensions.width*scale,height:dimensions.height*scale});
  }catch(e){if(!abort.signal.aborted)setError(e instanceof Error?e.message:'Pemrosesan gagal.');}
  finally{if(controller.current===abort){controller.current=null;setBusy(false);}}
 }
 return <section className="upscale-page"><h1>Perbesar Gambar 4x</h1><div className="upscale-preview" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy)select(e.dataTransfer.files[0]);}}>
 {preview?<><img src={preview} alt="Gambar asli" onLoad={e=>setDimensions({width:e.currentTarget.naturalWidth,height:e.currentTarget.naturalHeight})}/>{result&&<img className="upscale-result" src={result.imageData} alt="Hasil perbesar" style={{clipPath:'inset(0 '+(100-split)+'% 0 0)'}}/>}</>:<label className="upscale-upload">Pilih gambar<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>select(e.target.files?.[0])}/></label>}
 </div>{result&&<label>Perbandingan<input type="range" min="0" max="100" value={split} onChange={e=>setSplit(Number(e.target.value))}/></label>}
 {dimensions&&<p>{dimensions.width} × {dimensions.height}{result?' → '+result.width+' × '+result.height:''}</p>}
 <div className="upscale-settings"><label>Skala<select disabled={busy} value={scale} onChange={e=>setScale(Number(e.target.value))}><option value={2}>2x</option><option value={4}>4x</option></select></label><label>Jenis<select disabled={busy} value={style} onChange={e=>setStyle(e.target.value)}><option value="art">Art</option><option value="photo">Photo</option></select></label><label>Noise reduction<select disabled={busy} value={noise} onChange={e=>setNoise(Number(e.target.value))}>{[-1,0,1,2,3].map(n=><option key={n} value={n}>{n}</option>)}</select></label></div>
 {error&&<p role="alert">{error}</p>}<div className="upscale-actions"><button disabled={!dimensions||busy} onClick={()=>void process()}>{busy?'Memproses…':'Perbesar gambar'}</button>{busy?<button onClick={()=>controller.current?.abort()}>Batalkan</button>:<button onClick={()=>{setFile(null);setDimensions(null);setResult(null);setError('')}}>Reset</button>}{result&&<a download={'upscale.'+(result.imageData.startsWith('data:image/jpeg')?'jpg':result.imageData.startsWith('data:image/webp')?'webp':'png')} href={result.imageData}>Unduh</a>}</div></section>
}
