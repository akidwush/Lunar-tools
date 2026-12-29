import {isIP} from 'node:net';
import {decodeImage,INPUT_PIXELS,OUTPUT_PIXELS} from './decoder.ts';
import {createSecureTransport} from './transport.ts';
import type {Mime} from './providers/primary.ts';

export const HD4_MAX_INPUT=2_500_000;
export const HD4_MAX_OUTPUT=3_000_000; // JSON base64 remains below Vercel's response limit.
export class Hd4Error extends Error {
 readonly code:string;readonly status:number;
 constructor(code:string,status:number){super(code);this.code=code;this.status=status}
}
export type Hd4Config={endpoint:string;token?:string};
export type Hd4Result={state:'success';imageData:string;width:number;height:number;actualScale:number;engine:'hd4'};
const reject=(code:string,status=400):never=>{throw new Hd4Error(code,status)};

/** Only an explicitly authorized, operator-configured HTTPS binary HD4-compatible endpoint.
 * No hardcoded internal Vector Ink URL, credentials, scraping, bypass, or automatic retries. */
export function hd4Config(env:NodeJS.ProcessEnv=process.env):Hd4Config|null {
 if(env.HD4_PROVIDER_AUTHORIZED!=='true'||!env.HD4_PROVIDER_URL)return null;
 try {
  const url=new URL(env.HD4_PROVIDER_URL);
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash||url.search||isIP(url.hostname)||!url.hostname.includes('.'))return null;
  if(/\r|\n/.test(env.HD4_PROVIDER_TOKEN??''))return null;
  return {endpoint:url.href,token:env.HD4_PROVIDER_TOKEN||undefined};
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

export function createHd4Engine(config:Hd4Config,request= createSecureTransport('hd4',HD4_MAX_OUTPUT,config.endpoint), decode=decodeImage) {
 let inflight=0;
 return async function enhance(source:unknown,signal:AbortSignal):Promise<Hd4Result>{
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
   const headers:Record<string,string>={Accept:'image/png, image/jpeg, image/webp','Content-Type':'application/json'};
   if(config.token)headers.Authorization='Bearer '+config.token;
   let response:Response;
   try{
    response=await request(config.endpoint,{method:'POST',headers,redirect:'error',signal:bounded,body:JSON.stringify({imageData:'data:'+input.mime+';base64,'+input.bytes.toString('base64')})});
   }catch{return reject(bounded.aborted?'HD4_TIMEOUT':'HD4_PROVIDER_UNAVAILABLE',bounded.aborted?504:503);}
   if(!response.ok){await response.body?.cancel().catch(()=>undefined);return reject(response.status===429?'HD4_RATE_LIMITED':response.status===401||response.status===403?'HD4_PROVIDER_ACCESS':'HD4_PROVIDER_ERROR',response.status===429?429:503);}
   let mime:Mime;
   try{mime=mimeOf(response.headers.get('content-type'));}catch(error){await response.body?.cancel().catch(()=>undefined);throw error;}
   const declared=Number(response.headers.get('content-length'));
   if(Number.isFinite(declared)&&declared>HD4_MAX_OUTPUT){await response.body?.cancel();return reject('HD4_OUTPUT_LIMIT',502);}
   if(!response.body)return reject('HD4_OUTPUT_FORMAT',502);
   const reader=response.body.getReader(), chunks:Uint8Array[]=[];
   let length=0;
   try{
    while(true){bounded.throwIfAborted();const part=await reader.read();if(part.done)break;length+=part.value.length;if(length>HD4_MAX_OUTPUT)return reject('HD4_OUTPUT_LIMIT',502);chunks.push(part.value);}
   }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
   if(!length)return reject('HD4_OUTPUT_FORMAT',502);
   const bytes=Buffer.concat(chunks);
   let after:{width:number;height:number};
   try{after=await decode(bytes,mime,bounded,OUTPUT_PIXELS);}
   catch{return reject('HD4_OUTPUT_INVALID',502);}
   bounded.throwIfAborted();
   const actualScale=Math.min(after.width/before.width,after.height/before.height);
   if(actualScale<1.05)return reject('HD4_NO_DIMENSION_GAIN',422);
   return {state:'success',imageData:'data:'+mime+';base64,'+bytes.toString('base64'),width:after.width,height:after.height,actualScale:Number(actualScale.toFixed(4)),engine:'hd4'};
  }finally{inflight--;}
 };
}
