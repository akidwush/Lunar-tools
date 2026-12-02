import sharp from 'sharp';

export const MAX_UPLOAD_BYTES=2_500_000;
export const INPUT_PIXELS=20_000_000;
export const OUTPUT_PIXELS=32_000_000;
export type Format='jpeg'|'png'|'webp'|'gif'|'avif';
export type Dimensions={width:number;height:number};
export type Raster=Dimensions&{buffer:Buffer;format:Format};
export type Engine='vector-ink-upscale'|'hd4-fallback'|'hd4-url';

export class Hd4Error extends Error {
 readonly code:string;
 readonly status:number;
 constructor(code:string,status=502){super(code);this.code=code;this.status=status;}
}

export function sniffImageMime(bytes:Buffer):Format|null{
 const ascii=(start:number,end:number)=>bytes.toString('ascii',start,end);
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'jpeg';
 if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'png';
 if(ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP')return 'webp';
 if(['GIF87a','GIF89a'].includes(ascii(0,6)))return 'gif';
 if(ascii(4,8)==='ftyp'&&['avif','avis'].includes(ascii(8,12)))return 'avif';
 return null;
}

export function decodeBase64(value:string,maxBytes:number){
 if(value.length>4*Math.ceil(maxBytes/3))throw new Hd4Error('HD4_RESPONSE_TOO_LARGE',413);
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(value)||value.length%4===1)throw new Hd4Error('HD4_INVALID_BASE64');
 const bytes=Buffer.from(value,'base64');
 const canonical=bytes.toString('base64');
 if(value!==canonical&&value!==canonical.replace(/=+$/,''))throw new Hd4Error('HD4_INVALID_BASE64');
 if(bytes.length>maxBytes)throw new Hd4Error('HD4_RESPONSE_TOO_LARGE',413);
 return bytes;
}

let activeDecodes=0;
export async function readRaster(buffer:Buffer,signal:AbortSignal,input=false):Promise<Raster>{
 const format=sniffImageMime(buffer);
 const limit=input?INPUT_PIXELS:OUTPUT_PIXELS;
 if(!format||(input&&!['png','jpeg','webp'].includes(format)))throw new Hd4Error(input?'HD4_UPLOAD_INVALID':'HD4_INVALID_RESPONSE',input?415:502);
 signal.throwIfAborted();
 if(activeDecodes>=2)throw new Hd4Error('HD4_BUSY',503);
 activeDecodes++;
 try{
  const image=sharp(buffer,{limitInputPixels:limit,failOn:'warning',sequentialRead:true,animated:true}).timeout({seconds:8});
  const meta=await image.metadata();
  signal.throwIfAborted();
  const {width,height}=meta.autoOrient;
  const pages=meta.pages??1;
  const decodedHeight=meta.pageHeight??meta.height;
  if(meta.format!==(format==='avif'?'heif':format)||!width||!height||!decodedHeight||
     width>12_000||height>12_000||width*height>limit||
     (meta.width??width)*decodedHeight*pages>limit||(input&&pages!==1))throw Error('raster bounds');
  await image.stats();
  signal.throwIfAborted();
  const rotated=meta.orientation!==undefined&&meta.orientation>=5&&meta.orientation<=8;
  return {buffer,format,width:rotated?decodedHeight:width,height:rotated?height:decodedHeight};
 }catch(error){
  signal.throwIfAborted();
  throw new Hd4Error(input?'HD4_UPLOAD_INVALID':'HD4_INVALID_RESPONSE',input?415:502);
 }finally{activeDecodes--;}
}

export function actualScaleValue(input:Dimensions|null,output:Dimensions){
 return input?Number(Math.min(output.width/input.width,output.height/input.height).toFixed(4)):null;
}

export function buildResultMetadata(output:Raster,input:Dimensions|null,engine:Engine,original:Dimensions|null=input){
 const actualScale=actualScaleValue(input,output);
 const originalScale=actualScaleValue(original,output);
 const status=actualScale===null?'unknown':actualScale>=1.05?'upscaled':'enhance-only';
 return {inputWidth:input?.width??null,inputHeight:input?.height??null,outputWidth:output.width,outputHeight:output.height,
  format:output.format,bytes:output.buffer.length,engine,actualScale,originalScale,status};
}

export async function decodeHD4Upload(value:unknown,signal:AbortSignal){
 if(typeof value!=='string'||!value)throw new Hd4Error('HD4_UPLOAD_REQUIRED',400);
 if(value.length>3_400_000)throw new Hd4Error('HD4_UPLOAD_TOO_LARGE',413);
 const match=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(value.trim());
 if(!match)throw new Hd4Error('HD4_UPLOAD_INVALID',415);
 let bytes:Buffer;
 try{bytes=decodeBase64(match[2],MAX_UPLOAD_BYTES);}
 catch(error){if(error instanceof Hd4Error&&error.status===413)throw new Hd4Error('HD4_UPLOAD_TOO_LARGE',413);throw new Hd4Error('HD4_UPLOAD_INVALID',415);}
 if(sniffImageMime(bytes)!==match[1].toLowerCase())throw new Hd4Error('HD4_UPLOAD_INVALID',415);
 return readRaster(bytes,signal,true);
}
