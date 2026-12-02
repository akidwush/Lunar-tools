import {createHash} from 'node:crypto';
import {buildResultMetadata,decodeHD4Upload,Hd4Error,readRaster,type Dimensions,type Raster} from './raster.ts';
import {getImage,normalizeInputUrl,requestPinned,timed,type Request} from './transport.ts';
import {requestHD4,uploadTemporaryImage} from './providers/hd4.ts';
import {upscaleUploadedImage} from './providers/vector-ink.ts';

type Settings={vector:boolean;fallback:boolean;temporaryUpload:boolean;key:string;vectorTimeout:number;hd4Path?:string};
type Result={image:Raster;meta:ReturnType<typeof buildResultMetadata>;original?:Raster};
type Task={promise:Promise<Result>;controller:AbortController;listeners:number};

function originalDimensions(body:Record<string,unknown>):Dimensions|null{
 const {originalWidth:width,originalHeight:height}=body;
 if(typeof width!=='number'||typeof height!=='number'||!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||
    width<1||height<1||width>12_000||height>12_000||width*height>20_000_000)return null;
 return {width,height};
}

export function createEnhancer(request:Request=requestPinned,deadline=105_000){
 const inflight=new Map<string,Task>();
 async function join(owner:string,identity:string,signal:AbortSignal,run:(budget:AbortSignal)=>Promise<Result>){
  signal.throwIfAborted();
  const key=createHash('sha256').update(JSON.stringify([owner,identity])).digest('hex');
  let task=inflight.get(key);
  if(!task||task.controller.signal.aborted){
   if(!task&&inflight.size>=12)throw new Hd4Error('HD4_BUSY',503);
   const controller=new AbortController();
   const promise=timed(controller.signal,deadline,'HD4_TIMEOUT',run).finally(()=>{
    if(inflight.get(key)?.controller===controller)inflight.delete(key);
   });
   task={promise,controller,listeners:0};
   inflight.set(key,task);
  }
  const active=task;
  active.listeners++;
  let cancel:()=>void=()=>{};
  try{
   const cancelled=new Promise<never>((_,reject)=>{
    cancel=()=>reject(signal.reason);
    signal.addEventListener('abort',cancel,{once:true});
   });
   return await Promise.race([active.promise,cancelled]);
  }finally{
   signal.removeEventListener('abort',cancel);
   if(--active.listeners===0&&signal.aborted)active.controller.abort();
  }
 }
 return async function enhance(owner:string,body:Record<string,unknown>,settings:Settings,signal:AbortSignal){
  if(body.mode==='url'){
   if(!settings.fallback||!settings.key)throw new Hd4Error('HD4_CONFIGURATION_ERROR',503);
   const url=normalizeInputUrl(body.url);
   return join(owner,'url:'+url.href,signal,async budget=>{
    const original=await timed(budget,10_000,'HD4_TIMEOUT',s=>getImage(url,s,12*1024*1024,request));
    const input=await readRaster(original.body,budget,true);
    const image=await requestHD4(original.url,settings.key,budget,request,55_000,settings.hd4Path);
    if(image.buffer.equals(input.buffer))throw new Hd4Error('HD4_EMPTY_RESULT',422);
    return {image,original:input,meta:buildResultMetadata(image,input,'hd4-url')};
   });
  }
  if(body.mode!=='upload')throw new Hd4Error('HD4_UPLOAD_INVALID',400);
  const fallback=settings.fallback&&settings.temporaryUpload&&Boolean(settings.key)&&body.allowTemporaryUpload===true;
  if(!settings.vector&&!fallback)throw new Hd4Error('HD4_CONFIGURATION_ERROR',503);
  const original=originalDimensions(body);
  if(typeof body.imageData!=='string'||body.imageData.length>3_400_000)throw new Hd4Error('HD4_UPLOAD_INVALID',415);
  const identity=createHash('sha256').update(body.imageData).update(JSON.stringify([original,fallback])).digest('hex');
  return join(owner,'upload:'+identity,signal,async budget=>{
   const input=await decodeHD4Upload(body.imageData,budget);
   const large=input.buffer.length>1_000_000;
   const originalSize=original&&original.width>=input.width&&original.height>=input.height?original:input;
   if(settings.vector){
    try{
     const image=await upscaleUploadedImage(input,budget,Math.min(large?38_000:55_000,settings.vectorTimeout),request);
     return {image,meta:buildResultMetadata(image,input,'vector-ink-upscale',originalSize)};
    }catch(error){
     budget.throwIfAborted();
     if(!fallback||!(error instanceof Hd4Error))throw error;
    }
   }
   const staged=await uploadTemporaryImage(input,budget,large?20_000:10_000,request);
   const image=await requestHD4(staged,settings.key,budget,request,55_000,settings.hd4Path);
   if(image.buffer.equals(input.buffer))throw new Hd4Error('HD4_EMPTY_RESULT',422);
   return {image,meta:buildResultMetadata(image,input,'hd4-fallback',originalSize)};
  });
 };
}
