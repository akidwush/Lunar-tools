import {createEnhancer} from './engine.ts';
import {Hd4Error} from './raster.ts';

export const MAX_HD4_JSON_BYTES=3_405_000;
const VERCEL_RESPONSE_BUDGET=4_400_000;
const enhance=createEnhancer();

function settings(){
 const timeout=Number(process.env.VECTOR_INK_UPSCALE_TIMEOUT_MS);
 return {
  vector:process.env.HD4_VECTOR_INK_AUTHORIZED==='true'&&!['0','false','off','no'].includes(process.env.VECTOR_INK_UPSCALE_ENABLED?.trim().toLowerCase()??''),
  fallback:process.env.HD4_FALLBACK_AUTHORIZED==='true',
  temporaryUpload:process.env.HD4_TEMP_UPLOAD_AUTHORIZED==='true',
  key:process.env.KURONEKO_API_KEY?.trim()??'',
  hd4Path:process.env.KURONEKO_HD4_PATH,
  vectorTimeout:Number.isFinite(timeout)&&timeout>0?Math.min(55_000,Math.max(1000,timeout)):45_000
 };
}

export function enhancerConfig(){
 const active=settings();
 const url=active.fallback&&Boolean(active.key);
 const temporaryUpload=url&&active.temporaryUpload;
 return {upload:active.vector||temporaryUpload,vector:active.vector,url,temporaryUpload};
}

export async function runEnhancer(body:Record<string,unknown>,context:{signal:AbortSignal;ownerId?:string}){
 if(!context.ownerId)return {status:401,body:{error:'TOOL_ACCESS_DENIED'}};
 try{
  const {image,meta,original}=await enhance(context.ownerId,body,settings(),context.signal);
  if(process.env.VERCEL==='1'&&image.buffer.length>VERCEL_RESPONSE_BUDGET)throw new Hd4Error('HD4_DEPLOYMENT_RESULT_LIMIT',413);
  const includeOriginal=original&&(process.env.VERCEL!=='1'||image.buffer.length+original.buffer.length<=VERCEL_RESPONSE_BUDGET);
  const ext=image.format==='jpeg'?'jpg':image.format;
  return {status:200,body:null,image:{
   bytes:image.buffer,mime:'image/'+image.format,filename:'lunar-hd4.'+ext,
   metadata:JSON.stringify(includeOriginal?{...meta,originalFormat:original.format,originalBytes:original.buffer.length}:meta),
   original:includeOriginal?original.buffer:undefined
  }};
 }catch(error){
  if(context.signal.aborted)return {status:499,body:{error:'HD4_CANCELLED'}};
  if(error instanceof Hd4Error)return {status:error.status,body:{error:error.code}};
  return {status:502,body:{error:'HD4_UPSTREAM_ERROR'}};
 }
}
