import {createRemoveBgEngine,removeBgConfig,RemoveBgError} from './engine.ts';
export const MAX_REMOVE_BG_JSON_BYTES=4_010_000;
let instance:ReturnType<typeof createRemoveBgEngine>|undefined;
export function removeBgAvailable(){return removeBgConfig()!==null}
export async function runRemoveBg(body:Record<string,unknown>,context:{signal:AbortSignal;ownerId?:string}){
 if(!context.ownerId)return {status:401,body:{error:'TOOL_ACCESS_DENIED'}};
 const config=removeBgConfig();
 if(!config)return {status:503,body:{error:'REMOVE_BG_PROVIDER_UNCONFIGURED'}};
 if(Object.keys(body).some(key=>key!=='imageData')||typeof body.imageData!=='string')return {status:400,body:{error:'REMOVE_BG_INVALID_IMAGE'}};
 try{
  instance??=createRemoveBgEngine(config);
  return {status:200,body:await instance(body.imageData,context.signal)};
 }catch(error){return error instanceof RemoveBgError?{status:error.status,body:{error:error.code}}:{status:503,body:{error:'REMOVE_BG_UNAVAILABLE'}}}
}
