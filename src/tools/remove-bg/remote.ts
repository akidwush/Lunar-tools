import { readRasterResponse } from '../shared/raster-response';
import {checkRasterFile,processingSize} from './raster';
const INPUT_LIMIT=2_950_000;
const OUTPUT_LIMIT=3_000_000;
const STREAM_OUTPUT_LIMIT=14*1024*1024;
export class VectorBgError extends Error{
 readonly code:string;
 constructor(code:string,message:string){super(message);this.code=code}
}
const messages:Record<string,string>={
 REMOVE_BG_PROVIDER_ACCESS:'Vector Ink menolak kredensial server. Gunakan AI lokal.',
 REMOVE_BG_RATE_LIMITED:'Batas Vector AI tercapai. Gunakan AI lokal atau coba nanti.',
 REMOVE_BG_PROVIDER_UNCONFIGURED:'Vector AI belum dikonfigurasi.',
 REMOVE_BG_OUTPUT_LIMIT:'Hasil Vector AI terlalu besar. Gunakan AI lokal.',
 REMOVE_BG_INVALID_MASK:'Vector AI tidak menghasilkan mask transparan yang valid.',
 REMOVE_BG_INVALID_OUTPUT:'Hasil Vector AI tidak valid. Gunakan AI lokal.',
 REMOVE_BG_TIMEOUT:'Vector AI melewati batas waktu.',
};
export function remoteError(code:string){return new VectorBgError(code,messages[code]??'Vector AI tidak tersedia. Gunakan AI lokal.')}
async function prepare(file:File,signal:AbortSignal){
 const [rawWidth,rawHeight]=await checkRasterFile(file);
 const bitmap=await createImageBitmap(file);
 let canvas:OffscreenCanvas|undefined;
 try{
  signal.throwIfAborted();
  // Preserve an already supported source byte-for-byte; otherwise resize once
  // against pixel and payload bounds. The editor receives the exact sent source.
  let [width,height]=processingSize(bitmap.width,bitmap.height);
  if(width===rawWidth&&height===rawHeight&&width===bitmap.width&&height===bitmap.height&&file.size<=INPUT_LIMIT)return {file,width,height};
  canvas=new OffscreenCanvas(width,height);
  let blob:Blob;
  while(true){
   signal.throwIfAborted();
   canvas.width=width;canvas.height=height;
   const context=canvas.getContext('2d');
   if(!context)throw Error('Kanvas tidak tersedia.');
   context.imageSmoothingQuality='high';context.drawImage(bitmap,0,0,width,height);
   blob=await canvas.convertToBlob({type:file.type==='image/jpeg'?'image/jpeg':file.type==='image/webp'?'image/webp':'image/png',quality:.94});
   if(blob.size<=INPUT_LIMIT)break;
   if(Math.max(width,height)<=640)throw Error('Gambar terlalu besar untuk Vector AI.');
   width=Math.max(1,Math.round(width*.88));height=Math.max(1,Math.round(height*.88));
  }
  return {file:new File([blob],file.name,{type:blob.type}),width,height};
 }finally{bitmap.close();if(canvas){canvas.width=1;canvas.height=1}}
}
function dataUrl(file:File,signal:AbortSignal){
 return new Promise<string>((resolve,reject)=>{
  const reader=new FileReader();
  const abort=()=>reader.abort();
  const cleanup=()=>signal.removeEventListener('abort',abort);
  reader.onload=()=>{cleanup();if(typeof reader.result==='string')resolve(reader.result);else reject(Error('Gagal membaca gambar.'))};
  reader.onerror=()=>{cleanup();reject(Error('Gagal membaca gambar.'))};
  reader.onabort=()=>{cleanup();reject(new DOMException('Aborted','AbortError'))};
  if(signal.aborted){reject(new DOMException('Aborted','AbortError'));return}
  signal.addEventListener('abort',abort,{once:true});reader.readAsDataURL(file);
 });
}
export async function runVectorBg(file:File,signal:AbortSignal){
 const prepared=await prepare(file,signal);
 let imageData:string;
 try{imageData=await dataUrl(prepared.file,signal)}
 catch(error){
  signal.throwIfAborted();
  const bytes=new Uint8Array(await prepared.file.arrayBuffer());
  signal.throwIfAborted();
  let binary='';for(let i=0;i<bytes.length;i+=0x6000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x6000));
  imageData='data:'+prepared.file.type+';base64,'+btoa(binary);
 }
 signal.throwIfAborted();
 let response:Response;try{response=await fetch('/api/tools/remove-bg/execute',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',Accept:'image/*, application/json'},body:JSON.stringify({imageData}),signal})}
 catch(error){signal.throwIfAborted();throw remoteError('REMOVE_BG_UNAVAILABLE')}
 const raster=response.ok?await readRasterResponse(response,STREAM_OUTPUT_LIMIT).catch(error=>{
  signal.throwIfAborted();
  throw remoteError(error instanceof Error&&error.message==='RASTER_TOO_LARGE'?'REMOVE_BG_OUTPUT_LIMIT':'REMOVE_BG_INVALID_OUTPUT');
 }):null;
 let png:Blob;
 if(raster){
  if(raster.blob.type!=='image/png'||raster.width!==prepared.width||raster.height!==prepared.height)throw remoteError('REMOVE_BG_INVALID_OUTPUT');
  png=raster.blob;
 }else{
  const value:unknown=await response.json().catch(()=>null);
  if(!value||typeof value!=='object')throw remoteError('REMOVE_BG_INVALID_OUTPUT');
  if(!response.ok)throw remoteError('error' in value&&typeof value.error==='string'?value.error:'REMOVE_BG_UNAVAILABLE');
  if(!('engine' in value)||value.engine!=='vector-ink-v4'||!('width' in value)||!('height' in value)||value.width!==prepared.width||value.height!==prepared.height||!('imageData' in value)||typeof value.imageData!=='string'||value.imageData.length>Math.ceil(OUTPUT_LIMIT*4/3)+64)throw remoteError('REMOVE_BG_INVALID_OUTPUT');
  const match=/^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value.imageData);
  if(!match)throw remoteError('REMOVE_BG_INVALID_OUTPUT');
  const raw=atob(match[1]);if(!raw.length||raw.length>OUTPUT_LIMIT)throw remoteError('REMOVE_BG_OUTPUT_LIMIT');
  png=new Blob([Uint8Array.from(raw,char=>char.charCodeAt(0))],{type:'image/png'});
 }
 const bitmap=await createImageBitmap(png).catch(()=>{throw remoteError('REMOVE_BG_INVALID_OUTPUT')});
 try{if(bitmap.width!==prepared.width||bitmap.height!==prepared.height)throw remoteError('REMOVE_BG_INVALID_OUTPUT')}
 finally{bitmap.close()}
 signal.throwIfAborted();
 return {stage:'done' as const,png,width:prepared.width,height:prepared.height,source:prepared.file===file?undefined:prepared.file};
}
