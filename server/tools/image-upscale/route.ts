import {createSecuredUpscaleEngine} from './secured-engine.ts';
import {rasterDataUrl,type ToolResult} from '../image-result.ts';
import type {ImageInput} from './providers/primary.ts';
import {createHd4Engine,hd4Config,Hd4Error} from './hd4.ts';

export const MAX_UPSCALE_JSON_BYTES=4_010_000;
let engine:ReturnType<typeof createSecuredUpscaleEngine>|undefined;
export function upscaleMode(env:NodeJS.ProcessEnv=process.env){
 return env.VERCEL==='1'||env.HD4_PROVIDER_AUTHORIZED==='true'?'hd4':'legacy';
}
export function upscaleAvailable(env:NodeJS.ProcessEnv=process.env){
 return upscaleMode(env)==='hd4'?!!hd4Config(env):env.UPSCALE_PROVIDER_AUTHORIZED==='true';
}
let hd4:ReturnType<typeof createHd4Engine>|undefined;
export async function runImageUpscale(body:Record<string,unknown>,context:{signal:AbortSignal;ownerId?:string;streamImage?:boolean}):Promise<ToolResult>{
 const owner=context.ownerId;
 if(!owner)return {status:401,body:{error:'TOOL_ACCESS_DENIED'}};
 if(!upscaleAvailable())return {status:503,body:{error:'SERVICE_UNAVAILABLE'}};
 if(upscaleMode()==='hd4'){
  if(body.action!=='enhance-v4'||Object.keys(body).some(key=>key!=='action'&&key!=='imageData'))return {status:400,body:{error:'HD4_INPUT_INVALID'}};
  const config=hd4Config();if(!config)return {status:503,body:{error:'SERVICE_UNAVAILABLE'}};
  hd4??=createHd4Engine(config);
  try{
   const image=await hd4(body.imageData,context.signal,context.streamImage);
   if(context.streamImage)return {status:200,image};
   return {status:200,body:{state:'success',engine:'hd4',imageData:rasterDataUrl(image),width:image.width,height:image.height,actualScale:image.actualScale}};
  }
  catch(e){return {status:e instanceof Hd4Error?e.status:context.signal.aborted?499:502,body:{error:e instanceof Hd4Error?e.code:'HD4_REQUEST_FAILED'}}}
 }
 engine??=createSecuredUpscaleEngine();
 try{
  context.signal.throwIfAborted();
  if(body.action==='status'||body.action==='cancel'){
   if(typeof body.id!=='string'||! /^[0-9a-f-]{36}$/.test(body.id))return {status:400,body:{error:'INVALID_ID'}};
   if(body.action==='cancel'){engine.cancel(owner,body.id);return {status:200,body:{ok:true}};}
   const state=engine.status(owner,body.id);
   if(state.state==='success'){
    const {bytes,mime,width,height}=state.result;
    return {status:200,body:{state:'success',imageData:'data:'+mime+';base64,'+Buffer.from(bytes).toString('base64'),width,height}};
   }
   return {status:200,body:{state:state.state}};
  }
  const {imageData,width,height,scale,style,noise,fileName}=body;
  if(body.action!=='create'||typeof imageData!=='string'||imageData.length>4_000_030||typeof width!=='number'||typeof height!=='number'||(scale!==2&&scale!==4)||(style!=='art'&&style!=='photo')||(noise!==-1&&noise!==0&&noise!==1&&noise!==2&&noise!==3)||typeof fileName!=='string'||fileName.length>200)return {status:400,body:{error:'UPSCALE_INPUT_INVALID'}};
  const match=/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(imageData);
  if(!match)return {status:400,body:{error:'UPSCALE_INPUT_INVALID'}};
  const mime=match[1];
  if(mime!=='image/jpeg'&&mime!=='image/png'&&mime!=='image/webp')return {status:400,body:{error:'UPSCALE_INPUT_INVALID'}};
  const bytes=Buffer.from(match[2],'base64');
  if(bytes.toString('base64')!==match[2])return {status:400,body:{error:'UPSCALE_INPUT_INVALID'}};
  const input:ImageInput={bytes,mime,width,height,scale,style,noise,fileName};
  const job=await engine.create(owner,input,context.signal);
  return {status:200,body:job};
 }catch(e){
  if(e instanceof Error&&e.message==='UPSCALE_JOB_NOT_FOUND')return {status:404,body:{error:'NOT_FOUND'}};
  return {status:400,body:{error:'UPSCALE_REQUEST_FAILED'}};
 }
}
