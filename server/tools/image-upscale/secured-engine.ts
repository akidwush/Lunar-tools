import {decodeImage,INPUT_PIXELS,OUTPUT_PIXELS} from './decoder.ts';
import {createUpscaleEngine} from './engine.ts';
import {createPrimaryAdapter,type ImageInput} from './providers/primary.ts';
import {createFallbackAdapter} from './providers/fallback.ts';
import {createSecureTransport} from './transport.ts';
import type {ValidatedResult} from './jobs.ts';
import {setTimeout as sleep} from 'node:timers/promises';

export type ImageDecoder=(bytes:Uint8Array,mime:ImageInput['mime'],signal:AbortSignal,pixelLimit?:number)=>Promise<{width:number;height:number}>;
const MAX_RESULT_BYTES=32_000_000;
function mimeOf(value:string|null):ImageInput['mime']{
 const mime=value?.split(';')[0].trim().toLowerCase();
 if(mime==='image/jpeg'||mime==='image/png'||mime==='image/webp')return mime;
 throw Error('UPSCALE_RESULT_MIME');
}
// Internal composition only; authorization must precede construction and execution.
export function createSecuredUpscaleEngine(decode:ImageDecoder=decodeImage){
 const request=createSecureTransport('provider',1_048_576);
 const download=createSecureTransport('result',MAX_RESULT_BYTES);
 async function validateInput(input:ImageInput,signal:AbortSignal){
  signal.throwIfAborted();
  if(!input.bytes.length||input.bytes.length>3_000_000||input.scale!==2&&input.scale!==4)throw Error('UPSCALE_INPUT_INVALID');
  if(!Number.isSafeInteger(input.width)||!Number.isSafeInteger(input.height)||input.width<1||input.height<1||input.width*input.height>INPUT_PIXELS||input.width*input.height*input.scale*input.scale>OUTPUT_PIXELS)throw Error('UPSCALE_PIXEL_LIMIT');
  const size=await decode(input.bytes,input.mime,signal,INPUT_PIXELS);
  signal.throwIfAborted();
  if(size.width!==input.width||size.height!==input.height)throw Error('UPSCALE_INPUT_DIMENSION');
 }
 async function validateResult(url:string,input:ImageInput,signal:AbortSignal):Promise<ValidatedResult>{
  const response=await download(url,{method:'GET',redirect:'error',signal});
  if(!response.ok)throw Error('UPSCALE_RESULT_HTTP');
  const mime=mimeOf(response.headers.get('content-type'));
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(!bytes.length||bytes.length>MAX_RESULT_BYTES)throw Error('UPSCALE_RESULT_LIMIT');
  const size=await decode(bytes,mime,signal,OUTPUT_PIXELS);
  signal.throwIfAborted();
  if(size.width!==input.width*input.scale||size.height!==input.height*input.scale)throw Error('UPSCALE_DIMENSION_MISMATCH');
  return {bytes,mime,...size};
 }
 return createUpscaleEngine({
  providers:{primary:createPrimaryAdapter(request,validateInput),fallback:createFallbackAdapter(request,validateInput)},
  validateInput,validateResult,
  wait:async signal=>{await sleep(5000,undefined,{signal});},
  policy:{deadlineMs:600_000,allowFallback:code=>code==='BIGJPG_PROVIDER_FAILED'||code==='BIGJPG_OSS_UPLOAD_FAILED'}
 });
}
