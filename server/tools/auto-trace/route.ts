type TraceBody={action?:unknown;image?:unknown;options?:unknown}|null|undefined;
import {createHash} from 'node:crypto';
import {normalizeTraceOptions,validateBase64Image,validateProviderSvg,providerRequest,isColorProviderEnabled} from './engine.ts';
export const MAX_UPLOAD_JSON_BYTES=3_350_000;
function errorDetails(error:unknown){
 if(!error||typeof error!=='object')return {status:undefined,providerCode:undefined};
 const status='status' in error&&typeof error.status==='number'?error.status:undefined;
 const providerCode='providerCode' in error&&typeof error.providerCode==='string'?error.providerCode:undefined;
 return {status,providerCode};
}
export function validateTracePayload(body:TraceBody){
 if(!body||body.action!=='color-trace')return {ok:false as const,status:400,error:'INVALID_ACTION'};
 const image=body.image;
 const check=validateBase64Image(image);
 if(check.ok===false)return {ok:false as const,status:check.code==='PAYLOAD_TOO_LARGE'?413:400,error:check.code};
 // validateBase64Image only accepts strings. Verify and carry the image value
 // into the discriminated union instead of asserting an unproven type later.
 if(typeof image!=='string')return {ok:false as const,status:400,error:'INVALID_IMAGE'};
 return {ok:true as const,image,options:normalizeTraceOptions(body.options)};
}
export async function runAutoTrace(body:TraceBody,{signal,fetchProvider=providerRequest}: {signal?:AbortSignal;fetchProvider?:typeof providerRequest}={}){
 if(!isColorProviderEnabled())return {status:503,body:{ok:false,error:'COLOR_PROVIDER_DISABLED'}};
 const check=validateTracePayload(body);
 if(!check.ok)return {status:check.status,body:{ok:false,error:check.error}};
 const started=Date.now();
 try{
  const svg=await fetchProvider({image:check.image,...check.options},{signal});
  if(!validateProviderSvg(svg))return {status:502,body:{ok:false,error:'PROVIDER_INVALID_SVG'}};
  return {status:200,body:{ok:true,svg,provider:'lunar-server',mode:'color',metadata:{options:check.options,svgSha256:createHash('sha256').update(svg).digest('hex'),providerDurationMs:Date.now()-started}}};
 }catch(error){
  const details=errorDetails(error);
  const status=[422,429,499,502,503,504].includes(details.status??0)?details.status!:502;
  return {status,body:{ok:false,error:details.providerCode||'PROVIDER_UNAVAILABLE',message:details.status===504?'Auto Trace melewati batas waktu.':details.status===429?'Terlalu banyak permintaan. Coba lagi nanti.':'Auto Trace gagal memproses gambar. Coba lagi nanti.'}};
 }
}
