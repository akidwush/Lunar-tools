import {createHash} from 'node:crypto';
import {isIP} from 'node:net';
import {VECTOR_INK_REMOVE_BG_TOKEN,vectorInkImageTransport} from '../vector-ink-image-transport.ts';

// Asu d7ebeee, lib/vector-ink-remove-background.js. Provider-approved generator flow.
const GENERATOR_KEY='vi-generator';
const TOKEN_RESPONSE_LIMIT=32*1024;
export const ASU_REMOVE_BG_USER_AGENT='All-Tools-Nexora-RemoveBG/1.0';

export interface AsuRemoveBgClient {
 address:string;
 userAgent?:string;
}

export class AsuTokenError extends Error {
 readonly code:string;
 readonly status:number;
 constructor(code:string,status:number){
  super(code);
  this.code=code;
  this.status=status;
 }
}

const asRecord=(value:unknown):Record<string,unknown>|undefined=>
 value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value)):undefined;

function safeText(value:unknown,max:number){
 return typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max):'';
}

export function asuClient(fallbackAddress:string,userAgent?:string,vercelAddress?:string|string[]):AsuRemoveBgClient{
 const edge=process.env.VERCEL==='1'&&typeof vercelAddress==='string'?vercelAddress.trim():'';
 return {address:isIP(edge)?edge:fallbackAddress,userAgent};
}

export function asuRemoveBgEnabled(env:NodeJS.ProcessEnv){
 return !['0','false','off','no'].includes((env.VECTOR_INK_REMOVE_BG_ENABLED??'true').trim().toLowerCase());
}

export function asuRemoveBgTimeout(env:NodeJS.ProcessEnv=process.env){
 return Math.min(Math.max(Number(env.VECTOR_INK_REMOVE_BG_TIMEOUT_MS)||45_000,1_000),55_000);
}

async function readTokenEnvelope(response:Response){
 const reader=response.body?.getReader();
 if(!reader)throw new AsuTokenError('REMOVE_BG_INVALID_TOKEN',502);
 const chunks:Uint8Array[]=[];
 let size=0;
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>TOKEN_RESPONSE_LIMIT)throw new AsuTokenError('REMOVE_BG_INVALID_TOKEN',502);
   chunks.push(value);
  }
  return asRecord(JSON.parse(Buffer.concat(chunks,size).toString('utf8')));
 }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock()}
}

export async function requestAsuRemoveBgToken(
 client:AsuRemoveBgClient,
 signal:AbortSignal,
 request=vectorInkImageTransport(VECTOR_INK_REMOVE_BG_TOKEN,VECTOR_INK_REMOVE_BG_TOKEN,TOKEN_RESPONSE_LIMIT),
 env:NodeJS.ProcessEnv=process.env,
){
 const ip=safeText(client.address,180)||'unknown';
 const ua=safeText(client.userAgent,400)||'no-user-agent';
 const uid='nx-'+createHash('sha256').update(ip+'|'+ua).digest('hex').slice(0,32);
 const timeout=Math.min(Math.max(Number(env.VECTOR_INK_REMOVE_BG_TOKEN_TIMEOUT_MS)||10_000,1_000),20_000);
 const bounded=AbortSignal.any([signal,AbortSignal.timeout(timeout)]);
 let response:Response;
 try{
  bounded.throwIfAborted();
  response=await request(VECTOR_INK_REMOVE_BG_TOKEN,{
   method:'POST',cache:'no-store',redirect:'error',signal:bounded,
   headers:{Accept:'application/json','Content-Type':'application/json','User-Agent':ASU_REMOVE_BG_USER_AGENT},
   body:JSON.stringify({data:{uid,key:GENERATOR_KEY}}),
  });
 }catch{
  throw bounded.aborted?new AsuTokenError('REMOVE_BG_TIMEOUT',504):new AsuTokenError('REMOVE_BG_UNAVAILABLE',503);
 }

 // Preserve the provider's access and quota decisions without retrying issuance.
 if(response.status===401||response.status===403||response.status===429){
  await response.body?.cancel().catch(()=>undefined);
  throw response.status===429?new AsuTokenError('REMOVE_BG_RATE_LIMITED',429):new AsuTokenError('REMOVE_BG_PROVIDER_ACCESS',503);
 }
 let payload:Record<string,unknown>|undefined;
 try{
  payload=await readTokenEnvelope(response);
  bounded.throwIfAborted();
 }catch{
  throw bounded.aborted?new AsuTokenError('REMOVE_BG_TIMEOUT',504):new AsuTokenError('REMOVE_BG_INVALID_TOKEN',502);
 }
 if(!response.ok||payload?.error){
  const error=asRecord(payload?.error);
  const hint=safeText(error?.message??error?.status??payload?.message??payload?.error,300).toLowerCase();
  if(/unauth|forbidden|permission/.test(hint))throw new AsuTokenError('REMOVE_BG_PROVIDER_ACCESS',503);
  if(/rate|quota|too many|resource.exhausted/.test(hint))throw new AsuTokenError('REMOVE_BG_RATE_LIMITED',429);
  throw new AsuTokenError('REMOVE_BG_PROVIDER_ERROR',503);
 }
 const value=payload&&Object.hasOwn(payload,'result')?payload.result:payload?.data;
 const rawToken=typeof value==='string'?value:asRecord(value)?.token;
 const token=typeof rawToken==='string'?rawToken.trim():'';
 if(!token||token.length>8192||/[\u0000-\u001f\u007f]/.test(token))throw new AsuTokenError('REMOVE_BG_INVALID_TOKEN',502);
 return {uid,token};
}
