import {lookup} from 'node:dns/promises';
import {request as httpsRequest} from 'node:https';
import {request as httpRequest} from 'node:http';
import {isIP} from 'node:net';
import {publicIPv4} from '../image-upscale/transport.ts';
import {Hd4Error} from './raster.ts';

export function safeExternalUrl(value:unknown,secret=''){
 if(typeof value!=='string')return null;
 const raw=value.trim();
 if(!raw||raw.length>8192||(secret&&raw.includes(secret)))return null;
 try{
  const url=new URL(raw.startsWith('//')?'https:'+raw:raw);
  const host=url.hostname.toLowerCase().replace(/\.$/,'');
  if(!['http:','https:'].includes(url.protocol)||url.port||url.username||url.password||
    !host.includes('.')||host.endsWith('.localhost')||host.endsWith('.local')||host.endsWith('.internal')||
    (isIP(host)&&!publicIPv4(host)))return null;
  if(secret&&decodeURIComponent(url.href).includes(secret))return null;
  url.hash='';
  return url;
 }catch{return null;}
}

export function normalizeInputUrl(value:unknown){
 if(typeof value!=='string'||!value.trim())throw new Hd4Error('HD4_URL_REQUIRED',400);
 if(value.trim().length>4096)throw new Hd4Error('HD4_URL_TOO_LONG',400);
 const url=safeExternalUrl(value);
 if(!url)throw new Hd4Error('HD4_URL_INVALID',400);
 return url;
}

type Reply={status:number;type:string;location:string;body:Buffer};
type Options={method?:'POST'|'GET';headers?:Record<string,string>;body?:Buffer;signal:AbortSignal;maxBytes:number|((type:string)=>number)};
export type Request=(url:URL,options:Options)=>Promise<Reply>;

export const requestPinned:Request=async(url,{method='GET',headers,body,signal,maxBytes})=>{
 if(!safeExternalUrl(url.href))throw new Hd4Error('HD4_URL_INVALID',400);
 signal.throwIfAborted();
 const addresses=await lookup(url.hostname,{all:true,family:4});
 signal.throwIfAborted();
 if(!addresses.length||addresses.some(({address})=>!publicIPv4(address)))throw new Hd4Error('HD4_URL_INVALID',400);
 const request=url.protocol==='https:'?httpsRequest:httpRequest;
 return new Promise<Reply>((resolve,reject)=>{
  const outbound=request({hostname:addresses[0].address,servername:url.hostname,
   port:url.protocol==='https:'?443:80,path:url.pathname+url.search,agent:false,signal,method,
   headers:{...headers,Host:url.host,'Accept-Encoding':'identity',...(body?{'Content-Length':String(body.length)}:{})}},response=>{
   const status=response.statusCode??502;
   const type=(response.headers['content-type']??'').split(';')[0].trim().toLowerCase();
   const location=response.headers.location??'';
   if(status>=300&&status<400){response.destroy();resolve({status,type,location,body:Buffer.alloc(0)});return;}
   const limit=typeof maxBytes==='number'?maxBytes:maxBytes(type);
   const encoding=response.headers['content-encoding'];
   if((encoding&&encoding!=='identity')||Number(response.headers['content-length'])>limit){
    response.destroy();reject(new Hd4Error('HD4_RESPONSE_TOO_LARGE'));return;
   }
   const chunks:Buffer[]=[];
   let bytes=0;
   response.on('error',reject);
   response.on('aborted',()=>reject(new Hd4Error('HD4_UPSTREAM_UNAVAILABLE')));
   response.on('data',(chunk:Buffer)=>{
    bytes+=chunk.length;
    if(bytes>limit){reject(new Hd4Error('HD4_RESPONSE_TOO_LARGE'));response.destroy();return;}
    chunks.push(chunk);
   });
   response.on('end',()=>resolve({status,type,location,body:Buffer.concat(chunks,bytes)}));
  });
  outbound.on('error',reject);
  outbound.end(body);
 });
};

export async function getImage(initial:URL,signal:AbortSignal,maxBytes:number,request=requestPinned,rejectUrl?:(url:URL)=>boolean){
 let url=initial;
 for(let hop=0;hop<=4;hop++){
  if(rejectUrl?.(url))throw new Hd4Error('HD4_INVALID_RESPONSE');
  const response=await request(url,{signal,maxBytes});
  if(response.status>=200&&response.status<300)return {url,body:response.body,type:response.type};
  if(response.status<300||response.status>=400||!response.location)throw new Hd4Error('HD4_NOT_FOUND',404);
  const next=safeExternalUrl(new URL(response.location,url).href);
  if(!next||(url.protocol==='https:'&&next.protocol!=='https:'))break;
  url=next;
 }
 throw new Hd4Error('HD4_INVALID_RESPONSE');
}

export function record(value:unknown):Record<string,unknown>{
 return value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value)):{};
}

export async function timed<T>(signal:AbortSignal,milliseconds:number,code:string,run:(budget:AbortSignal)=>Promise<T>){
 const deadline=AbortSignal.timeout(milliseconds);
 const budget=AbortSignal.any([signal,deadline]);
 let cancel:()=>void=()=>{};
 try{
  budget.throwIfAborted();
  const cancelled=new Promise<never>((_,reject)=>{
   cancel=()=>reject(budget.reason);
   budget.addEventListener('abort',cancel,{once:true});
  });
  const result=await Promise.race([run(budget),cancelled]);
  budget.throwIfAborted();
  return result;
 }catch(error){
  signal.throwIfAborted();
  if(deadline.aborted)throw new Hd4Error(code,504);
  if(error instanceof Hd4Error)throw error;
  throw new Hd4Error('HD4_UPSTREAM_UNAVAILABLE');
 }finally{budget.removeEventListener('abort',cancel);}
}
