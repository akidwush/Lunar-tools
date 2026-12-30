import sharp from 'sharp';
import type {ImageInput} from './providers/primary.ts';
export const INPUT_PIXELS=4_000_000;
export const OUTPUT_PIXELS=16_000_000;
export const HD4_OUTPUT_PIXELS=4096*4096;
let active=0;
export async function decodeImage(bytes:Uint8Array,mime:ImageInput['mime'],signal:AbortSignal,pixelLimit=OUTPUT_PIXELS):Promise<{width:number;height:number}>{
 signal.throwIfAborted();
 const data=Buffer.from(bytes);
 const png=data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 const jpeg=data[0]===255&&data[1]===216&&data[2]===255;
 const webp=data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP';
 if(!((mime==='image/png'&&png)||(mime==='image/jpeg'&&jpeg)||(mime==='image/webp'&&webp)))throw Error('UPSCALE_IMAGE_SIGNATURE');
 if(!Number.isSafeInteger(pixelLimit)||pixelLimit<1||pixelLimit>HD4_OUTPUT_PIXELS)throw Error('UPSCALE_PIXEL_LIMIT');
 if(active>=1)throw Error('UPSCALE_DECODE_CAPACITY');
 active++;
 try{
  const image=sharp(data,{limitInputPixels:pixelLimit,failOn:'warning',sequentialRead:true});
  const metadata=await image.metadata();
  signal.throwIfAborted();
  if(metadata.format!==mime.slice(6)||!metadata.width||!metadata.height||metadata.width*metadata.height>pixelLimit||(metadata.pages??1)!==1)throw Error('UPSCALE_IMAGE_METADATA');
  const {info}=await image.raw().toBuffer({resolveWithObject:true});
  signal.throwIfAborted();
  if(info.width!==metadata.width||info.height!==metadata.height)throw Error('UPSCALE_IMAGE_DECODE');
  return {width:info.width,height:info.height};
 }finally{active--;}
}
