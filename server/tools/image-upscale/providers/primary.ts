// Source: original ZIP lib/bigjpg.js. Protocol-only adapter; no HTTP route or live enablement.
import {createHmac,randomBytes} from 'node:crypto';

export const BASE = 'https://bigjpg.jpghd.com';
export const MAX_IMAGE_BYTES = 3_000_000;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const TASK_RE = /^[a-f0-9]{16,64}$/i;
export const SCALE_MAP = {2:1,4:2,8:3,16:4} as const;
export type Scale = keyof typeof SCALE_MAP;
export type Mime = 'image/png'|'image/jpeg'|'image/webp';
export type Noise = -1|0|1|2|3;
export type Style = 'art'|'photo';
export type ImageInput = Readonly<{bytes:Uint8Array;mime:Mime;width:number;height:number;fileName:string;scale:Scale;style:Style;noise:Noise}>;
type Outcome = 'definitive'|'unknown'|'temporary'|'cancelled'|'policy';
export class PrimaryError extends Error {
 readonly code:string;
 readonly outcome:Outcome;
 constructor(code:string,outcome:Outcome){super(code);this.code=code;this.outcome=outcome;}
}
type Config = {host:string;bucket:string;key:string;secret:string};
type Upload = {config:Config;key:string;url:string};
export type Status = {state:'processing';taskId:string}|{state:'success';taskId:string;resultUrl:string}|{state:'failed';taskId:string;code:string};
export type Created = {state:'queued';taskId:string};
function record(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw new PrimaryError('BIGJPG_INVALID_RESPONSE','unknown');
 return Object.fromEntries(Object.entries(value));
}
function string(value:unknown):string {return typeof value==='string'?value:'';}
function headers(extra:Record<string,string>={}):Record<string,string>{return {Accept:'application/json','CLIENT-TYPE':'Android','User-Agent':'Nexora-BigJPG/1.0',...extra};}
export function optionsOf(value:unknown):{scale:Scale;style:Style;noise:Noise;x2:number}{
 const body=record(value);
 const s=String(body.scale??4),style=String(body.style??'art').toLowerCase(),n=String(body.noise??1);
 const scale=s==='2'?2:s==='4'?4:s==='8'?8:s==='16'?16:null;
 const noise=n==='-1'?-1:n==='0'?0:n==='1'?1:n==='2'?2:n==='3'?3:null;
 if(scale===null||noise===null||(style!=='art'&&style!=='photo'))throw new PrimaryError('BIGJPG_OPTIONS_INVALID','definitive');
 return {scale,style,noise,x2:SCALE_MAP[scale]};
}
export function parseConfig(value:unknown):Config{
 const c=record(record(value).app_oss_conf);
 const endpoint=string(c.endpoint),bucket=string(c.bucket),key=string(c.accesskeyid),secret=string(c.accesskeysecret);
 let u:URL;
 try{u=new URL(endpoint);}catch{throw new PrimaryError('BIGJPG_OSS_CONFIG_INVALID','definitive');}
 if(u.protocol!=='https:'||u.port||u.username||u.password||!/^oss-[a-z0-9-]+\.aliyuncs\.com$/i.test(u.hostname)||!/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/i.test(bucket)||!key||!secret||/[\r\n]/.test(key))throw new PrimaryError('BIGJPG_OSS_CONFIG_INVALID','definitive');
 return {host:u.hostname,bucket,key,secret};
}
export function ossAuth(c:Config,method:string,date:string,contentType:string,key:string,publicRead=false):string{
 const canonical=publicRead?'x-oss-object-acl:public-read\n':'';
 return 'OSS '+c.key+':'+createHmac('sha1',c.secret).update(method+'\n\n'+contentType+'\n'+date+'\n'+canonical+'/'+c.bucket+'/'+key).digest('base64');
}
function extension(mime:Mime){return mime==='image/png'?'png':mime==='image/webp'?'webp':'jpg';}
export function cleanFileName(name:string,mime:Mime):string{
 const base=(name||'gambar').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,100).replace(/[\\/]/g,'-').replace(/[^\w.-]/g,'-').replace(/\.(png|jpe?g|webp)$/i,'').replace(/^[-.]+|[-.]+$/g,'');
 return (base.slice(0,80)||'gambar')+'.'+extension(mime);
}
export function parseStatus(value:unknown,taskId:string):Status{
 if(!TASK_RE.test(taskId))throw new PrimaryError('BIGJPG_TASK_ID_INVALID','definitive');
 const row=record(value)[taskId];
 if(!Array.isArray(row)||!row.length)return {state:'processing',taskId};
 const s=string(row[0]).trim().toLowerCase();
 if(s==='error')return {state:'failed',taskId,code:'BIGJPG_PROVIDER_FAILED'};
 if(s!=='success')return {state:'processing',taskId};
 let u:URL;
 try{u=new URL(string(row[1]));}catch{throw new PrimaryError('BIGJPG_RESULT_INVALID','unknown');}
 if(u.protocol!=='https:'||u.username||u.password||u.port)throw new PrimaryError('BIGJPG_RESULT_INVALID','unknown');
 // URL is untrusted metadata, never fetched or exposed directly by this adapter.
 return {state:'success',taskId,resultUrl:u.toString()};
}
// Caller must supply authorized, destination-restricted transport and decoded image validation.
// No default fetch, no live credentials, no public route.
export function createPrimaryAdapter(request:typeof fetch,validateImage:(input:ImageInput,signal:AbortSignal)=>Promise<void>){
 const pending=new Map<string,{upload:Upload;release:()=>void}>();
 async function send(url:string,init:RequestInit,signal:AbortSignal,timeout:number):Promise<Response>{
  try{return await request(url,{...init,redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(timeout)])});}
  catch{throw new PrimaryError(signal.aborted?'BIGJPG_CANCELLED':'BIGJPG_UPSTREAM_UNAVAILABLE',signal.aborted?'cancelled':'unknown');}
 }
 async function json(url:string,init:RequestInit,signal:AbortSignal):Promise<unknown>{
  const deadline=AbortSignal.any([signal,AbortSignal.timeout(30000)]);
  const res=await send(url,init,deadline,30000);
  if(!res.ok){await res.body?.cancel();throw new PrimaryError(res.status===429?'BIGJPG_RATE_LIMITED':res.status===401||res.status===403?'BIGJPG_ACCESS_DENIED':'BIGJPG_UPSTREAM_ERROR','unknown');}
  if(!res.body)throw new PrimaryError('BIGJPG_INVALID_RESPONSE','unknown');
  const reader=res.body.getReader();const chunks:Uint8Array[]=[];let size=0;
  try{
   while(true){deadline.throwIfAborted();const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>MAX_RESPONSE_BYTES)throw new PrimaryError('BIGJPG_INVALID_RESPONSE','unknown');chunks.push(part.value);}
   const value:unknown=JSON.parse(Buffer.concat(chunks).toString('utf8'));return value;
  }catch{throw new PrimaryError('BIGJPG_INVALID_RESPONSE','unknown');}
  finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
 }
 async function cleanup(up:Upload):Promise<void>{
  const date=new Date().toUTCString();
  try{const r=await send(up.url,{method:'DELETE',headers:{Date:date,Authorization:ossAuth(up.config,'DELETE',date,'',up.key)}},AbortSignal.timeout(3500),3500);await r.body?.cancel();}catch{/* best effort; caller must track lifecycle */}
 }
 async function create(input:ImageInput,signal:AbortSignal):Promise<Created>{
  if(input.bytes.byteLength===0||input.bytes.byteLength>MAX_IMAGE_BYTES)throw new PrimaryError('BIGJPG_UPLOAD_INVALID','definitive');
  await validateImage(input,signal);signal.throwIfAborted();
  const opts=optionsOf(input);
  const c=parseConfig(await json(BASE+'/conf',{headers:headers(),cache:'no-store'},signal));
  const key='upload/'+new Date().toISOString().slice(0,10)+'/'+Date.now()+'-'+randomBytes(6).toString('hex')+'.'+extension(input.mime);
  const url='https://'+c.bucket+'.'+c.host+'/'+key.split('/').map(encodeURIComponent).join('/');
  const up={config:c,key,url};const date=new Date().toUTCString();
  try{
   const r=await send(url,{method:'PUT',headers:{Date:date,'Content-Type':input.mime,'x-oss-object-acl':'public-read','Cache-Control':'no-store',Authorization:ossAuth(c,'PUT',date,input.mime,key,true)},body:Buffer.from(input.bytes)},signal,45000);
   await r.body?.cancel();
   if(!r.ok)throw new PrimaryError(r.status===429?'BIGJPG_RATE_LIMITED':r.status===401||r.status===403?'BIGJPG_ACCESS_DENIED':'BIGJPG_OSS_UPLOAD_FAILED',r.status===429||r.status===401||r.status===403?'unknown':'definitive');
   signal.throwIfAborted();
  }catch(e){await cleanup(up);throw e;}
  // After submission begins, failure is ambiguous: do not delete a potentially active source.
  const payload={x2:opts.x2,style:opts.style,noise:opts.noise,file_name:cleanFileName(input.fileName,input.mime),files_size:input.bytes.byteLength,file_width:input.width,file_height:input.height,input:url};
  const data=record(await json(BASE+'/task',{method:'POST',headers:headers({'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'}),body:new URLSearchParams({conf:JSON.stringify(payload)}).toString(),cache:'no-store'},signal));
  const taskId=string(data.info).trim();
  if(string(data.status).toLowerCase()!=='ok'||!TASK_RE.test(taskId))throw new PrimaryError('BIGJPG_TASK_REJECTED','unknown');
  if(!signal.aborted&&pending.size<32&&!pending.has(taskId)){
   const release=()=>{
    pending.delete(taskId);
    signal.removeEventListener('abort',release);
   };
   pending.set(taskId,{upload:up,release});
   // A stopped poll must release local bookkeeping without deleting a potentially active upload.
   signal.addEventListener('abort',release,{once:true});
  }
  return {state:'queued',taskId};
 }
 async function status(taskId:string,signal:AbortSignal):Promise<Status>{
  if(!TASK_RE.test(taskId))throw new PrimaryError('BIGJPG_TASK_ID_INVALID','definitive');
  const result=parseStatus(await json(BASE+'/free?'+new URLSearchParams({fids:JSON.stringify([taskId])}),{method:'GET',headers:headers(),cache:'no-store'},signal),taskId);
  if(result.state!=='processing'){
   const entry=pending.get(taskId);
   if(entry){entry.release();await cleanup(entry.upload);}
  }
  return result;
 }
 return {create,status};
}
