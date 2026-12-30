import {createRemoveBgEngine,inspectRemoveBgConfig,removeBgConfig,RemoveBgError} from './engine.ts';
import type {AsuRemoveBgClient} from './asu-provider.ts';
import {rasterDataUrl,type ToolResult} from '../image-result.ts';
export const MAX_REMOVE_BG_JSON_BYTES=4_010_000;
let instance:ReturnType<typeof createRemoveBgEngine>|undefined;
export function removeBgCapability(){
 const inspected=inspectRemoveBgConfig();
 return 'config' in inspected?{vectorAiAvailable:true}:{vectorAiAvailable:false,reason:inspected.reason};
}
export async function runRemoveBg(body:Record<string,unknown>,context:{signal:AbortSignal;ownerId?:string;streamImage?:boolean;removeBgClient?:AsuRemoveBgClient}):Promise<ToolResult>{
 if(!context.ownerId)return {status:401,body:{error:'TOOL_ACCESS_DENIED'}};
 const config=removeBgConfig();
 if(!config)return {status:503,body:{error:'REMOVE_BG_PROVIDER_UNCONFIGURED'}};
 if(Object.keys(body).some(key=>key!=='imageData')||typeof body.imageData!=='string')return {status:400,body:{error:'REMOVE_BG_INVALID_IMAGE'}};
 try{
  instance??=createRemoveBgEngine(config);
  const image=await instance(body.imageData,context.signal,context.streamImage,context.removeBgClient);
  if(context.streamImage)return {status:200,image};
  return {status:200,body:{imageData:rasterDataUrl(image),width:image.width,height:image.height,engine:'vector-ink-v4'}};
 }catch(error){return error instanceof RemoveBgError?{status:error.status,body:{error:error.code}}:{status:503,body:{error:'REMOVE_BG_UNAVAILABLE'}}}
}
