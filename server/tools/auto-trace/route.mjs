import {createHash} from 'node:crypto';
import {normalizeTraceOptions,validateBase64Image,validateProviderSvg,providerRequest,isColorProviderEnabled} from './engine.mjs';
export const MAX_UPLOAD_JSON_BYTES=3_350_000;
export function validateTracePayload(body){
 if(!body||body.action!=='color-trace')return {ok:false,status:400,error:'INVALID_ACTION'};
 const check=validateBase64Image(body.image);
 if(!check.ok)return {ok:false,status:check.code==='PAYLOAD_TOO_LARGE'?413:400,error:check.code};
 return {ok:true,options:normalizeTraceOptions(body.options)};
}
export async function runAutoTrace(body,{signal,fetchProvider=providerRequest}={}){
 if(!isColorProviderEnabled())return {status:503,body:{ok:false,error:'COLOR_PROVIDER_DISABLED'}};
 const check=validateTracePayload(body);
 if(!check.ok)return {status:check.status,body:{ok:false,error:check.error}};
 const started=Date.now();
 try{
  const svg=await fetchProvider({image:body.image,...check.options},{signal});
  if(!validateProviderSvg(svg))return {status:502,body:{ok:false,error:'PROVIDER_INVALID_SVG'}};
  return {status:200,body:{ok:true,svg,provider:'lunar-server',mode:'color',metadata:{options:check.options,svgSha256:createHash('sha256').update(svg).digest('hex'),providerDurationMs:Date.now()-started}}};
 }catch(e){return {status:[422,429,499,502,503,504].includes(e?.status)?e.status:502,body:{ok:false,error:e?.providerCode||'PROVIDER_UNAVAILABLE',message:e?.status===504?'Auto Trace melewati batas waktu.':e?.status===429?'Terlalu banyak permintaan. Coba lagi nanti.':'Auto Trace gagal memproses gambar. Coba lagi nanti.'}};}
}
