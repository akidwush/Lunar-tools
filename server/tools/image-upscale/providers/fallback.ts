import {PrimaryError, type ImageInput, type Created, type Status} from './primary.ts';
const BASE='https://bigjpg-ebon.vercel.app/api/bigjpg';
const TASK=/^[A-Za-z0-9_-]{1,128}$/;
const HOSTS=['zjpjg.com','jpghd.com','bigjpg.com','aliyuncs.com'];
export function trustedResult(value:unknown):string{
 if(typeof value!=='string')throw new PrimaryError('BIGJPG_RESULT_INVALID','unknown');
 let url:URL;
 try{url=new URL(value);}catch{throw new PrimaryError('BIGJPG_RESULT_INVALID','unknown');}
 if(url.protocol!=='https:'||url.username||url.password||url.port||!HOSTS.some(h=>url.hostname===h||url.hostname.endsWith('.'+h)))throw new PrimaryError('BIGJPG_RESULT_INVALID','unknown');
 return url.toString();
}
function record(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw new PrimaryError('BIGJPG_INVALID_RESPONSE','unknown');
 return Object.fromEntries(Object.entries(value));
}
export function normalizeStatus(value:unknown,taskId:string):Status{
 const data=record(value);
 if(!TASK.test(taskId)||(data.taskId!=null&&data.taskId!==taskId))throw new PrimaryError('BIGJPG_INVALID_RESPONSE','unknown');
 if(data.status==='error')return {state:'failed',taskId,code:'BIGJPG_PROVIDER_FAILED'};
 if(data.ok!==true)throw new PrimaryError('BIGJPG_INVALID_RESPONSE','unknown');
 if(data.status==='queued'||data.status==='processing')return {state:'processing',taskId};
 if(data.status!=='success')throw new PrimaryError('BIGJPG_INVALID_RESPONSE','unknown');
 return {state:'success',taskId,resultUrl:trustedResult(data.imageUrl||data.downloadUrl)};
}
// Isolated protocol adapter. Requires authorized transport and decoded-image validation.
export function createFallbackAdapter(request:typeof fetch,validateImage:(input:ImageInput,signal:AbortSignal)=>Promise<void>){
 async function json(query:URLSearchParams,init:RequestInit,signal:AbortSignal,timeout:number):Promise<unknown>{
  const deadline=AbortSignal.any([signal,AbortSignal.timeout(timeout)]);
  try{
   const response=await request(BASE+'?'+query,{...init,redirect:'error',cache:'no-store',signal:deadline});
   if(!response.ok){await response.body?.cancel();throw new PrimaryError(response.status===429?'BIGJPG_RATE_LIMITED':response.status===401||response.status===403?'BIGJPG_ACCESS_DENIED':'BIGJPG_UPSTREAM_ERROR','unknown');}
   if(!response.body)throw new PrimaryError('BIGJPG_INVALID_RESPONSE','unknown');
   const reader=response.body.getReader();const chunks:Uint8Array[]=[];let size=0;
   try{while(true){deadline.throwIfAborted();const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>1048576)throw new PrimaryError('BIGJPG_INVALID_RESPONSE','unknown');chunks.push(part.value);}
    const value:unknown=JSON.parse(Buffer.concat(chunks).toString('utf8'));return value;
   }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
  }catch(e){if(e instanceof PrimaryError)throw e;throw new PrimaryError(signal.aborted?'BIGJPG_CANCELLED':deadline.aborted?'BIGJPG_TIMEOUT':'BIGJPG_INVALID_RESPONSE',signal.aborted?'cancelled':'unknown');}
 }
 async function create(input:ImageInput,signal:AbortSignal):Promise<Created>{
  if(input.scale!==2&&input.scale!==4||input.bytes.byteLength===0||input.bytes.byteLength>3000000)throw new PrimaryError('BIGJPG_UPLOAD_INVALID','definitive');
  await validateImage(input,signal);signal.throwIfAborted();
  const ext=input.mime==='image/png'?'png':input.mime==='image/webp'?'webp':'jpg';
  const raw=input.fileName.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,100).replace(/[\\/]/g,'-').replace(/[^a-z0-9._-]+/gi,'-').replace(/-+/g,'-').replace(/^[-.]+|[-.]+$/g,'');
  const fileName=((raw||'nexora-gambar').replace(/\.(?:jpe?g|png|webp)$/i,'').slice(0,80)||'nexora-gambar')+'.'+ext;
  const payload={imageData:'data:'+input.mime+';base64,'+Buffer.from(input.bytes).toString('base64'),fileName,style:input.style,noise:input.noise,scale:input.scale};
  const data=record(await json(new URLSearchParams({action:'create'}),{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(payload)},signal,110000));
  if(data.ok!==true||data.status!=='queued'||typeof data.taskId!=='string'||!TASK.test(data.taskId))throw new PrimaryError('BIGJPG_TASK_REJECTED','unknown');
  return {state:'queued',taskId:data.taskId};
 }
 async function status(taskId:string,signal:AbortSignal):Promise<Status>{
  if(!TASK.test(taskId))throw new PrimaryError('BIGJPG_TASK_ID_INVALID','definitive');
  return normalizeStatus(await json(new URLSearchParams({action:'status',taskId}),{method:'GET',headers:{Accept:'application/json'}},signal,40000),taskId);
 }
 return {create,status};
}
