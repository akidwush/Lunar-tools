import sharp from 'sharp';
import {isIP} from 'node:net';
import {decodeImage} from '../image-upscale/decoder.ts';
import {VECTOR_INK_REMOVE_BG,vectorInkImageTransport} from '../vector-ink-image-transport.ts';
import {ASU_REMOVE_BG_USER_AGENT,AsuTokenError,asuRemoveBgEnabled,asuRemoveBgTimeout,requestAsuRemoveBgToken,type AsuRemoveBgClient} from './asu-provider.ts';

export const MAX_REMOVE_BG_INPUT=2_950_000;
export const MAX_REMOVE_BG_PIXELS=3_000_000;
export const MAX_REMOVE_BG_OUTPUT=3_000_000;
export const MAX_REMOVE_BG_STREAM_OUTPUT=14*1024*1024;
const callableLimit=(bytes:number)=>Math.ceil(bytes*4/3)+65_536;
type Mime='image/jpeg'|'image/png'|'image/webp';
export type RemoveBgConfig={endpoint:string;token:string;uid:string}|{endpoint:typeof VECTOR_INK_REMOVE_BG;asu:true};
export class RemoveBgError extends Error {
 readonly code:string;readonly status:number;
 constructor(code:string,status:number){super(code);this.code=code;this.status=status}
}
const fail=(code:string,status=400):never=>{throw new RemoveBgError(code,status)};
type RemoveBgConfigResult={config:RemoveBgConfig}|{reason:'authorization'|'token'|'uid'|'credentials'|'endpoint'};
export function inspectRemoveBgConfig(env:NodeJS.ProcessEnv=process.env):RemoveBgConfigResult{
 if(env.REMOVE_BG_PROVIDER_AUTHORIZED?.trim()!=='true')return {reason:'authorization'};
 const token=env.REMOVE_BG_PROVIDER_TOKEN?.trim(),uid=env.REMOVE_BG_PROVIDER_UID?.trim();
 try{
  const url=new URL(env.REMOVE_BG_PROVIDER_URL?.trim()||VECTOR_INK_REMOVE_BG);
  if(url.protocol!=='https:'||url.username||url.password||url.hash||url.search||url.port||isIP(url.hostname)||!url.hostname.includes('.'))return {reason:'endpoint'};
  if(!token&&url.href===VECTOR_INK_REMOVE_BG&&asuRemoveBgEnabled(env))return {config:{endpoint:url.href,asu:true}};
  if(!token)return {reason:'token'};
  if(!uid)return {reason:'uid'};
  if(token.length>8192||uid.length>256||/[\r\n]/.test(token+uid))return {reason:'credentials'};
  return {config:{endpoint:url.href,token,uid}};
 }catch{return {reason:'endpoint'}}
}
export function removeBgConfig(env:NodeJS.ProcessEnv=process.env):RemoveBgConfig|null{
 const inspected=inspectRemoveBgConfig(env);
 return 'config' in inspected?inspected.config:null;
}
const asRecord=(value:unknown):Record<string,unknown>|null=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value)):null;
function imageBytes(value:unknown,max:number,source=false){
 if(typeof value!=='string'||value.length>Math.ceil(max*4/3)+64)return fail(source?'REMOVE_BG_INPUT_LIMIT':'REMOVE_BG_OUTPUT_LIMIT',source?413:502);
 const match=/^data:(image\/(?:png|jpeg|webp));base64,([\s\S]+)$/.exec(value);
 if(source&&!match)return fail('REMOVE_BG_INVALID_IMAGE',415);
 const encoded=match?.[2]??value;
 const raw=source?encoded:encoded.replace(/\s+/g,'');
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(raw))return fail(source?'REMOVE_BG_INVALID_IMAGE':'REMOVE_BG_INVALID_OUTPUT',source?415:502);
 const bytes=Buffer.from(raw,'base64');
 if(!bytes.length||bytes.length>max||bytes.toString('base64').replace(/=+$/,'')!==raw.replace(/=+$/,''))return fail(source?'REMOVE_BG_INVALID_IMAGE':'REMOVE_BG_INVALID_OUTPUT',source?415:502);
 return {bytes,mime:match?.[1] as Mime|undefined};
}
function callableImage(payload:unknown,outputLimit:number){
 const root=asRecord(payload);
 if(!root)return fail('REMOVE_BG_INVALID_OUTPUT',502);
 const error=asRecord(root.error);
 if(error){
  if(error.status==='RESOURCE_EXHAUSTED')return fail('REMOVE_BG_RATE_LIMITED',429);
  if(error.status==='UNAUTHENTICATED'||error.status==='PERMISSION_DENIED')return fail('REMOVE_BG_PROVIDER_ACCESS',503);
  return fail('REMOVE_BG_PROVIDER_ERROR',503);
 }
 let v=root.result??root.data;
 if(typeof v==='string'&&v.trimStart().startsWith('{')){
  try{v=JSON.parse(v)}catch{return fail('REMOVE_BG_INVALID_OUTPUT',502)}
 }
 const entry=asRecord(v),image=entry?.image, nested=asRecord(image);
 const encoded=typeof v==='string'?v:typeof image==='string'?image:nested?.b64_json??nested?.base64??entry?.b64_json??entry?.base64;
 return imageBytes(encoded,outputLimit).bytes;
}
export function createRemoveBgEngine(config:RemoveBgConfig,
 request=vectorInkImageTransport(config.endpoint,VECTOR_INK_REMOVE_BG,callableLimit(MAX_REMOVE_BG_STREAM_OUTPUT)),
 issueAsuToken=requestAsuRemoveBgToken){
 let active=0;
 return async(source:unknown,signal:AbortSignal,streamImage=false,client?:AsuRemoveBgClient)=>{
  const outputLimit=streamImage?MAX_REMOVE_BG_STREAM_OUTPUT:MAX_REMOVE_BG_OUTPUT;
  const responseLimit=callableLimit(outputLimit);
  const input=imageBytes(source,MAX_REMOVE_BG_INPUT,true);
  if(!input.mime)return fail('REMOVE_BG_INVALID_IMAGE',415);
  signal.throwIfAborted();
  const bounded=AbortSignal.any([signal,AbortSignal.timeout(55_000)]);
  if(active>=2)return fail('REMOVE_BG_BUSY',503);
  active++;
  try{
   let size:{width:number;height:number};
   try{size=await decodeImage(input.bytes,input.mime,bounded,MAX_REMOVE_BG_PIXELS)}
   catch{return fail('REMOVE_BG_INVALID_IMAGE',415)}
   const usesAsu='asu' in config;
   let credentials:{token:string;uid:string};
   try{
    if('asu' in config){
     if(!client)return fail('REMOVE_BG_UNAVAILABLE',503);
     credentials=await issueAsuToken(client,bounded);
    }else credentials=config;
   }catch(error){
    if(error instanceof AsuTokenError)return fail(error.code,error.status);
    throw error;
   }
   const imageSignal=usesAsu?AbortSignal.any([bounded,AbortSignal.timeout(asuRemoveBgTimeout())]):bounded;
   let response:Response;
   try{
    imageSignal.throwIfAborted();
    response=await request(config.endpoint,{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json',
     ...(usesAsu?{'User-Agent':ASU_REMOVE_BG_USER_AGENT}:{})},redirect:'error',signal:imageSignal,
     body:JSON.stringify({data:{token:credentials.token,dataUrl:'data:'+input.mime+';base64,'+input.bytes.toString('base64'),ssuid:credentials.uid}})});
   }catch{return fail(imageSignal.aborted?'REMOVE_BG_TIMEOUT':'REMOVE_BG_UNAVAILABLE',imageSignal.aborted?504:503)}
   if(!response.ok){await response.body?.cancel().catch(()=>undefined);return fail(response.status===429?'REMOVE_BG_RATE_LIMITED':response.status===401||response.status===403?'REMOVE_BG_PROVIDER_ACCESS':'REMOVE_BG_PROVIDER_ERROR',response.status===429?429:503)}
   let text:string;
   try{
    const reader=response.body?.getReader();
    if(!reader)return fail('REMOVE_BG_INVALID_OUTPUT',502);
    const chunks:Uint8Array[]=[];let length=0;
    try{while(true){imageSignal.throwIfAborted();const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>responseLimit){await reader.cancel();return fail('REMOVE_BG_OUTPUT_LIMIT',502)}chunks.push(value);}}
    finally{await reader.cancel().catch(()=>undefined);reader.releaseLock()}
    text=Buffer.concat(chunks).toString('utf8');
   }catch(error){
    if(error instanceof RemoveBgError)throw error;
    return fail(imageSignal.aborted?'REMOVE_BG_TIMEOUT':'REMOVE_BG_INVALID_OUTPUT',imageSignal.aborted?504:502);
   }
   let parsed:unknown;try{parsed=JSON.parse(text)}catch{return fail('REMOVE_BG_INVALID_OUTPUT',502)}
   const raw=callableImage(parsed,outputLimit);
   try{
    const image=sharp(raw,{limitInputPixels:MAX_REMOVE_BG_PIXELS,failOn:'warning',sequentialRead:true});
    const metadata=await image.metadata();
    if(!['png','webp'].includes(metadata.format??'')||!metadata.hasAlpha||(metadata.pages??1)!==1||metadata.width!==size.width||metadata.height!==size.height)return fail('REMOVE_BG_INVALID_OUTPUT',502);
    const stats=await image.stats();const alpha=stats.channels.at(-1);
    if(!alpha||alpha.min===255||alpha.max===0)return fail('REMOVE_BG_INVALID_MASK',502);
    const png=await image.png().toBuffer();
    bounded.throwIfAborted();
    if(png.length>outputLimit)return fail('REMOVE_BG_OUTPUT_LIMIT',502);
    return {bytes:png,mime:'image/png' as const,...size};
   }catch(error){if(error instanceof RemoveBgError)throw error;return fail('REMOVE_BG_INVALID_OUTPUT',502)}
  }finally{active--}
 };
}
