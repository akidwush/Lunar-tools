import {actualScaleValue,decodeBase64,Hd4Error,readRaster,type Raster} from '../raster.ts';
import {record,requestPinned,timed,type Request} from '../transport.ts';

export const VECTOR_INK_UPSCALE_URL='https://us-central1-vector-ink.cloudfunctions.net/upscaleImage';
export const VECTOR_LIMIT=24*1024*1024;
export const MAX_CALLABLE_BYTES=Math.ceil(VECTOR_LIMIT*4/3)+2*1024*1024;

export function normalizeUpscalePayload(payload:unknown){
 const root=record(payload);
 let envelope=root.result??root.data;
 if(typeof envelope==='string'){
  try{envelope=JSON.parse(envelope);}catch{throw new Hd4Error('VECTOR_INK_UPSCALE_INVALID_RESPONSE');}
 }
 const callable=record(envelope);
 const image=record(callable.image);
 const encoded=image.b64_json??image.base64??(typeof callable.image==='string'?callable.image:callable.b64_json);
 if(typeof encoded!=='string'||!encoded.trim())throw new Hd4Error('VECTOR_INK_UPSCALE_INVALID_RESPONSE');
 return decodeBase64(encoded.trim(),VECTOR_LIMIT);
}

export async function upscaleUploadedImage(input:Raster,signal:AbortSignal,timeout:number,request:Request=requestPinned){
 return timed(signal,timeout,'VECTOR_INK_UPSCALE_TIMEOUT',async budget=>{
  const response=await request(new URL(VECTOR_INK_UPSCALE_URL),{method:'POST',signal:budget,maxBytes:MAX_CALLABLE_BYTES,
   headers:{Accept:'application/json','Content-Type':'application/json','User-Agent':'Lunar-Tools-HD4/1.0'},
   body:Buffer.from(JSON.stringify({data:{image:input.buffer.toString('base64')}}))});
  let payload:unknown;
  try{payload=JSON.parse(response.body.toString('utf8'));}
  catch{if(response.status>=200&&response.status<300)throw new Hd4Error('VECTOR_INK_UPSCALE_INVALID_RESPONSE');}
  const error=record(record(payload).error);
  if(response.status===401||response.status===403||error.status==='UNAUTHENTICATED'||error.status==='PERMISSION_DENIED')throw new Hd4Error('VECTOR_INK_UPSCALE_AUTH_REQUIRED',503);
  if(response.status===429||error.status==='RESOURCE_EXHAUSTED'){
   throw new Hd4Error(record(error.details).requireAuth===true?'VECTOR_INK_UPSCALE_FREE_LIMIT_REACHED':'VECTOR_INK_UPSCALE_RATE_LIMITED',429);
  }
  if(response.status>=300&&response.status<400)throw new Hd4Error('VECTOR_INK_UPSCALE_INVALID_RESPONSE');
  if(response.status<200||response.status>=300||record(payload).error)throw new Hd4Error('VECTOR_INK_UPSCALE_UPSTREAM_ERROR',503);
  const result=await readRaster(normalizeUpscalePayload(payload),budget);
  if(!['png','jpeg','webp'].includes(result.format))throw new Hd4Error('VECTOR_INK_UPSCALE_INVALID_RESPONSE');
  if((actualScaleValue(input,result)??0)<1.05)throw new Hd4Error('VECTOR_INK_UPSCALE_NO_DIMENSION_GAIN',422);
  return result;
 });
}
