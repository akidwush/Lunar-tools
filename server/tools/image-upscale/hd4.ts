import {isIP} from 'node:net';
import {decodeImage,INPUT_PIXELS,HD4_OUTPUT_PIXELS} from './decoder.ts';
import {VECTOR_INK_UPSCALE,vectorInkImageTransport} from '../vector-ink-image-transport.ts';
import type {RasterResult} from '../image-result.ts';
import type {Mime} from './providers/primary.ts';

export const HD4_MAX_INPUT=2_500_000;
export const HD4_MAX_OUTPUT=3_000_000; // JSON base64 remains below Vercel's response limit.
export class Hd4Error extends Error {
 readonly code:string;readonly status:number;
 constructor(code:string,status:number){super(code);this.code=code;this.status=status}
}
export const HD4_MAX_STREAM_OUTPUT=24*1024*1024;
const callableLimit=(bytes:number)=>Math.ceil(bytes*4/3)+65_536;
export type Hd4Config={endpoint:string;token?:string;protocol?:'binary'|'callable'};
export type Hd4Result=RasterResult&{actualScale:number};
const reject=(code:string,status=400):never=>{throw new Hd4Error(code,status)};

/** Operator must have provider permission. The owner-confirmed donor callable
 * protocol is opt-in. No access-control bypass, spoofed client or automatic retry. */
export function hd4Config(env:NodeJS.ProcessEnv=process.env):Hd4Config|null {
 if(env.HD4_PROVIDER_AUTHORIZED!=='true')return null;
 try {
  const url=new URL(env.HD4_PROVIDER_URL||VECTOR_INK_UPSCALE);
  const isVectorInk=url.href===VECTOR_INK_UPSCALE;
  const protocol=env.HD4_PROVIDER_PROTOCOL?.trim()||(isVectorInk?'callable':'binary');
  if(protocol!=='binary'&&protocol!=='callable')return null;
  if(isVectorInk&&protocol!=='callable')return null;
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash||url.search||isIP(url.hostname)||!url.hostname.includes('.'))return null;
  if(/\r|\n/.test(env.HD4_PROVIDER_TOKEN??''))return null;
  return {endpoint:url.href,token:env.HD4_PROVIDER_TOKEN||undefined,protocol};
 }catch{return null}
}
function parseSource(data:unknown){
 if(typeof data!=='string'||!data)return reject('HD4_INPUT_INVALID',400);
 if(data.length>Math.ceil(HD4_MAX_INPUT*4/3)+64)return reject('HD4_INPUT_LIMIT',413);
 const match=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);
 if(!match)return reject('HD4_INPUT_FORMAT',415);
 const bytes=Buffer.from(match[2],'base64');
 if(!bytes.length||bytes.length>HD4_MAX_INPUT||bytes.toString('base64')!==match[2])return reject('HD4_INPUT_FORMAT',415);
 const mime=match[1] as Mime;
 return {bytes,mime};
}
function mimeOf(value:string|null):Mime{
 const type=value?.split(';')[0].trim().toLowerCase();
 if(type==='image/png'||type==='image/jpeg'||type==='image/webp')return type;
 return reject('HD4_OUTPUT_FORMAT',502);
}

function sniffResult(bytes:Buffer):Mime{
 if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return 'image/webp';
 return reject('HD4_OUTPUT_FORMAT',502);
}
function record(value:unknown):Record<string,unknown>|null{
 return value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value)):null;
}
function parseCallable(bytes:Buffer,maxOutput:number):Buffer{
 let root:Record<string,unknown>|null;
 try{root=record(JSON.parse(bytes.toString('utf8')))}catch{return reject('HD4_OUTPUT_FORMAT',502)}
 if(!root)return reject('HD4_OUTPUT_FORMAT',502);
 const error=record(root.error);
 if(error){
  const status=error.status;
  if(status==='RESOURCE_EXHAUSTED')return reject('HD4_RATE_LIMITED',429);
  if(status==='UNAUTHENTICATED'||status==='PERMISSION_DENIED')return reject('HD4_PROVIDER_ACCESS',503);
  return reject('HD4_PROVIDER_ERROR',503);
 }
 let value=root.result??root.data;
 if(typeof value==='string'){try{value=JSON.parse(value)}catch{return reject('HD4_OUTPUT_FORMAT',502)}}
 const entry=record(value);if(!entry)return reject('HD4_OUTPUT_FORMAT',502);
 const img=entry.image;
 const fields=record(img);
 const candidate=(fields?.b64_json??fields?.base64)??(typeof img==='string'?img:entry.b64_json);
 if(typeof candidate!=='string')return reject('HD4_OUTPUT_FORMAT',502);
 const encoded=candidate.trim();
 if(encoded.length>Math.ceil(maxOutput*4/3)+4)return reject('HD4_OUTPUT_LIMIT',502);
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return reject('HD4_OUTPUT_FORMAT',502);
 const decoded=Buffer.from(encoded,'base64');
 if(decoded.length>maxOutput)return reject('HD4_OUTPUT_LIMIT',502);
 if(!decoded.length||decoded.toString('base64').replace(/=+$/,'')!==encoded.replace(/=+$/,''))return reject('HD4_OUTPUT_FORMAT',502);
 return decoded;
}
export function createHd4Engine(config:Hd4Config,request=vectorInkImageTransport(config.endpoint,VECTOR_INK_UPSCALE,config.protocol==='callable'?callableLimit(HD4_MAX_STREAM_OUTPUT):HD4_MAX_STREAM_OUTPUT), decode=decodeImage) {
 let inflight=0;
 return async function enhance(source:unknown,signal:AbortSignal,streamImage=false):Promise<Hd4Result>{
  signal.throwIfAborted();
  const input=parseSource(source);
  const bounded=AbortSignal.any([signal,AbortSignal.timeout(55_000)]);
  if(inflight>=2)return reject('HD4_BUSY',503);
  inflight++;
  try {
   let before:{width:number;height:number};
   try{before=await decode(input.bytes,input.mime,bounded,INPUT_PIXELS);}
   catch{return reject('HD4_INPUT_INVALID',415);}
   bounded.throwIfAborted();
   const callable=config.protocol==='callable';
   const outputLimit=streamImage?HD4_MAX_STREAM_OUTPUT:HD4_MAX_OUTPUT;
   const responseLimit=callable?callableLimit(outputLimit):outputLimit;
   const headers:Record<string,string>={Accept:callable?'application/json':'image/png, image/jpeg, image/webp','Content-Type':'application/json'};
   if(config.token)headers.Authorization='Bearer '+config.token;
   let response:Response;
   try{
    response=await request(config.endpoint,{method:'POST',headers,redirect:'error',signal:bounded,body:JSON.stringify(callable?{data:{image:input.bytes.toString('base64')}}:{imageData:'data:'+input.mime+';base64,'+input.bytes.toString('base64')})});
   }catch{return reject(bounded.aborted?'HD4_TIMEOUT':'HD4_PROVIDER_UNAVAILABLE',bounded.aborted?504:503);}
   if(!response.ok){await response.body?.cancel().catch(()=>undefined);return reject(response.status===429?'HD4_RATE_LIMITED':response.status===401||response.status===403?'HD4_PROVIDER_ACCESS':'HD4_PROVIDER_ERROR',response.status===429?429:503);}
   let mime:Mime|undefined;
   if(!callable){try{mime=mimeOf(response.headers.get('content-type'));}catch(error){await response.body?.cancel().catch(()=>undefined);throw error;}}
   const declared=Number(response.headers.get('content-length'));
   if(Number.isFinite(declared)&&declared>responseLimit){await response.body?.cancel();return reject('HD4_OUTPUT_LIMIT',502);}
   if(!response.body)return reject('HD4_OUTPUT_FORMAT',502);
   const reader=response.body.getReader(), chunks:Uint8Array[]=[];
   let length=0;
   try{
    while(true){bounded.throwIfAborted();const part=await reader.read();if(part.done)break;length+=part.value.length;if(length>responseLimit)return reject('HD4_OUTPUT_LIMIT',502);chunks.push(part.value);}
   }catch(error){
    if(error instanceof Hd4Error)throw error;
    return reject(bounded.aborted?'HD4_TIMEOUT':'HD4_PROVIDER_UNAVAILABLE',bounded.aborted?504:503);
   }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
   if(!length)return reject('HD4_OUTPUT_FORMAT',502);
   const raw=Buffer.concat(chunks);
   const bytes=callable?parseCallable(raw,outputLimit):raw;
   const detected=sniffResult(bytes);
   if(mime&&mime!==detected)return reject('HD4_OUTPUT_INVALID',502);
   mime=detected;
   let after:{width:number;height:number};
   try{after=await decode(bytes,mime,bounded,HD4_OUTPUT_PIXELS);}
   catch{return reject('HD4_OUTPUT_INVALID',502);}
   bounded.throwIfAborted();
   const actualScale=Math.min(after.width/before.width,after.height/before.height);
   if(actualScale<1.05)return reject('HD4_NO_DIMENSION_GAIN',422);
   return {bytes,mime,width:after.width,height:after.height,actualScale:Number(actualScale.toFixed(4))};
  }finally{inflight--;}
 };
}
