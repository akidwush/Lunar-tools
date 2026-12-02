const root='/api/tools/image-hd-enhancer-v4';
const MAX_BYTES=24*1024*1024;
const object=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value)):{};
const number=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>0;

function matchesSignature(bytes:Uint8Array,format:string){
 const ascii=(from:number,to:number)=>String.fromCharCode(...bytes.subarray(from,to));
 switch(format){
  case 'jpeg':return bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  case 'png':return [137,80,78,71,13,10,26,10].every((byte,index)=>bytes[index]===byte);
  case 'webp':return ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP';
  case 'gif':return ['GIF87a','GIF89a'].includes(ascii(0,6));
  case 'avif':return ascii(4,8)==='ftyp'&&['avif','avis'].includes(ascii(8,12));
  default:return false;
 }
}

export type EnhancementInput={mode:'upload';imageData:string;originalWidth:number;originalHeight:number;allowTemporaryUpload:boolean}|{mode:'url';url:string};

export async function getConfig(signal:AbortSignal){
 const response=await fetch(root+'/config',{signal});
 if(!response.ok)throw Error('Akses enhancer tidak tersedia.');
 const result=object(await response.json());
 return {upload:result.upload===true,vector:result.vector===true,url:result.url===true,temporaryUpload:result.temporaryUpload===true};
}

const messages:Readonly<Record<string,string>>={
 HD4_CONFIGURATION_ERROR:'Provider belum tersedia.',
 HD4_RATE_LIMITED:'Batas permintaan tercapai. Coba lagi sebentar.',
 RATE_LIMITED:'Batas permintaan tercapai. Coba lagi sebentar.',
 HD4_URL_INVALID:'Gunakan URL gambar publik yang valid.',
 HD4_NOT_FOUND:'Gambar tidak ditemukan.',
 HD4_TIMEOUT:'Waktu proses habis. Coba lagi.',
 HD4_UPLOAD_TIMEOUT:'Waktu upload sementara habis.',
 HD4_DEPLOYMENT_RESULT_LIMIT:'Ukuran hasil melebihi batas deployment ini.',
 HD4_EMPTY_RESULT:'Provider belum menghasilkan gambar baru.',
 VECTOR_INK_UPSCALE_NO_DIMENSION_GAIN:'Provider tidak meningkatkan resolusi.',
 VECTOR_INK_UPSCALE_AUTH_REQUIRED:'Provider memerlukan akses yang belum tersedia.',
 VECTOR_INK_UPSCALE_RATE_LIMITED:'Batas permintaan provider tercapai.',
 VECTOR_INK_UPSCALE_FREE_LIMIT_REACHED:'Kuota provider tercapai.'
};
export async function enhance(input:EnhancementInput,signal:AbortSignal,onValidate:()=>void){
 const budget=AbortSignal.any([signal,AbortSignal.timeout(120_000)]);
 const response=await fetch(root+'/execute',{method:'POST',signal:budget,headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
 if(!response.ok){
  const body=object(await response.json().catch(()=>null));
  throw Error(typeof body.error==='string'?messages[body.error]??'Gambar gagal diproses.':'Gambar gagal diproses.');
 }
 onValidate();
 let raw:unknown;
 try{raw=JSON.parse(response.headers.get('x-lunar-image-metadata')??'');}catch{throw Error('Metadata hasil tidak valid.');}
 const meta=object(raw);
 const {format,engine,status,actualScale,originalScale,outputWidth,outputHeight,inputWidth,inputHeight,bytes,originalFormat,originalBytes}=meta;
 if((format!=='jpeg'&&format!=='png'&&format!=='webp'&&format!=='gif'&&format!=='avif')||
    (engine!=='vector-ink-upscale'&&engine!=='hd4-fallback'&&engine!=='hd4-url')||
    (status!=='upscaled'&&status!=='enhance-only'&&status!=='unknown')||
    !number(outputWidth)||!number(outputHeight)||!Number.isInteger(outputWidth)||!Number.isInteger(outputHeight)||outputWidth*outputHeight>32_000_000||
    !number(bytes)||bytes>MAX_BYTES||(actualScale!==null&&!number(actualScale))||(originalScale!==null&&!number(originalScale))||
    (inputWidth!==null&&!number(inputWidth))||(inputHeight!==null&&!number(inputHeight)))throw Error('Metadata hasil tidak valid.');
 const originalSize=originalBytes===undefined?0:originalBytes;
 if(typeof originalSize!=='number'||!Number.isSafeInteger(originalSize)||originalSize<0||originalSize>12*1024*1024||
    (originalSize>0&&(input.mode!=='url'||(originalFormat!=='png'&&originalFormat!=='jpeg'&&originalFormat!=='webp')))||
    response.headers.get('content-type')!==(originalSize?'application/octet-stream':'image/'+format))throw Error('Metadata hasil tidak valid.');
 const expected=bytes+originalSize;
 if(!response.body)throw Error('Hasil kosong.');
 const reader=response.body.getReader();
 const chunks:Uint8Array<ArrayBuffer>[]=[];
 let received=0;
 try{
  while(true){
   const part=await reader.read();
   if(part.done)break;
   received+=part.value.byteLength;
   if(received>expected)throw Error('Ukuran hasil tidak valid.');
   chunks.push(new Uint8Array(part.value));
  }
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 if(received!==expected)throw Error('Ukuran hasil tidak valid.');
 const body=new Blob(chunks);
 const blob=body.slice(0,bytes,'image/'+format);
 if(!matchesSignature(new Uint8Array(await blob.slice(0,12).arrayBuffer()),format))throw Error('Format hasil tidak valid.');
 budget.throwIfAborted();
 const bitmap=await createImageBitmap(blob);
 try{
  budget.throwIfAborted();
  if(bitmap.width!==outputWidth||bitmap.height!==outputHeight)throw Error('Dimensi hasil tidak valid.');
 }finally{bitmap.close();}
 const original=originalSize&&typeof originalFormat==='string'?body.slice(bytes,expected,'image/'+originalFormat):null;
 if(original&&typeof originalFormat==='string'&&!matchesSignature(new Uint8Array(await original.slice(0,12).arrayBuffer()),originalFormat))throw Error('Format pratinjau asli tidak valid.');
 budget.throwIfAborted();
 return {blob,original,format,engine,status,actualScale,originalScale,outputWidth,outputHeight,inputWidth,inputHeight,bytes};
}
