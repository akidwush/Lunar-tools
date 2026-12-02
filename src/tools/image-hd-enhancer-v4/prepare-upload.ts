const MAX_SOURCE_BYTES=12*1024*1024;
export const MAX_UPLOAD_BYTES=2_500_000;
const PIXELS=20_000_000;
const MAX_EDGE=12_000;
const MIN_EDGE=640;
const STEP=.88;
const QUALITIES=[.95,.92,.88,.84,.78];

type UploadMime='image/jpeg'|'image/png'|'image/webp';
export type PreparedUpload={data:string;bytes:number;originalBytes:number;mime:UploadMime;
 width:number;height:number;originalWidth:number;originalHeight:number;sentUncompressed:boolean;
 compressionApplied:boolean;compressionRatio:number};

function inspect(bytes:Uint8Array,mime:UploadMime){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const ascii=(offset:number,size:number)=>String.fromCharCode(...bytes.subarray(offset,offset+size));
 const u24=(i:number)=>bytes[i]+bytes[i+1]*256+bytes[i+2]*65536;
 if(mime==='image/png'&&bytes.length>=24&&view.getUint32(0)===0x89504e47&&view.getUint32(4)===0x0d0a1a0a&&ascii(12,4)==='IHDR'){
  return [view.getUint32(16),view.getUint32(20)];
 }
 if(mime==='image/jpeg'&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255){
  for(let i=2;i+8<bytes.length;){
   if(bytes[i++]!==255)break;
   while(bytes[i]===255)i++;
   const marker=bytes[i++];
   if(marker===217||marker===218||i+2>bytes.length)break;
   if(marker===1||(marker>=208&&marker<=215))continue;
   const length=view.getUint16(i);
   if(length<2||i+length>bytes.length)break;
   if(marker>=192&&marker<=207&&![196,200,204].includes(marker)&&length>=7)return [view.getUint16(i+5),view.getUint16(i+3)];
   i+=length;
  }
 }
 if(mime==='image/webp'&&ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP'){
  for(let i=12;i+8<=bytes.length;){
   const kind=ascii(i,4),length=view.getUint32(i+4,true),p=i+8;
   if(p+length>bytes.length)break;
   if(kind==='VP8X'&&length>=10)return [1+u24(p+4),1+u24(p+7)];
   if(kind==='VP8 '&&length>=10&&bytes[p+3]===157&&bytes[p+4]===1&&bytes[p+5]===42)return [view.getUint16(p+6,true)&16383,view.getUint16(p+8,true)&16383];
   if(kind==='VP8L'&&length>=5&&bytes[p]===47){
    const packed=view.getUint32(p+1,true);
    return [1+(packed&16383),1+((packed>>>14)&16383)];
   }
   i=p+length+(length%2);
  }
 }
 throw Error('File bukan gambar JPG, PNG, atau WebP yang valid.');
}

function dimensions(width:number,height:number){
 if(!width||!height||width>MAX_EDGE||height>MAX_EDGE||width*height>PIXELS)throw Error('Dimensi gambar melebihi 12.000 px atau 20 megapiksel.');
}

function readData(blob:Blob,signal:AbortSignal){
 return new Promise<string>((resolve,reject)=>{
  const reader=new FileReader();
  const cancel=()=>reader.abort();
  signal.addEventListener('abort',cancel,{once:true});
  reader.onloadend=()=>{
   signal.removeEventListener('abort',cancel);
   if(typeof reader.result==='string'&&!signal.aborted)resolve(reader.result);
   else reject(signal.reason??Error('Gambar tidak dapat dibaca.'));
  };
  if(signal.aborted){signal.removeEventListener('abort',cancel);reject(signal.reason);return;}
  reader.readAsDataURL(blob);
 });
}

async function encode(canvas:HTMLCanvasElement,mime:UploadMime,signal:AbortSignal){
 let candidate:Blob|undefined;
 for(const quality of mime==='image/png'?[undefined]:QUALITIES){
  signal.throwIfAborted();
  candidate=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>{
   if(!blob?.size||blob.type!==mime)reject(Error('Browser tidak dapat mempertahankan format gambar.'));
   else resolve(blob);
  },mime,quality));
  signal.throwIfAborted();
  if(candidate.size<=MAX_UPLOAD_BYTES)return candidate;
 }
 if(!candidate)throw Error('Gambar gagal disiapkan.');
 return candidate;
}

export async function prepareUpload(file:File,signal:AbortSignal):Promise<PreparedUpload>{
 const mime=file.type.toLowerCase();
 if(mime!=='image/jpeg'&&mime!=='image/png'&&mime!=='image/webp')throw Error('Format harus JPG, PNG, atau WebP.');
 if(!file.size||file.size>MAX_SOURCE_BYTES)throw Error('Pilih gambar hingga 12 MiB.');
 signal.throwIfAborted();
 const [rawWidth,rawHeight]=inspect(new Uint8Array(await file.arrayBuffer()),mime);
 dimensions(rawWidth,rawHeight);
 signal.throwIfAborted();
 const bitmap=await createImageBitmap(file);
 let canvas:HTMLCanvasElement|undefined;
 try{
  signal.throwIfAborted();
  const {width:originalWidth,height:originalHeight}=bitmap;
  dimensions(originalWidth,originalHeight);
  let width=originalWidth,height=originalHeight;
  let blob:Blob=file;
  const sentUncompressed=blob.size<=MAX_UPLOAD_BYTES;
  if(!sentUncompressed){
   canvas=document.createElement('canvas');
   for(;;){
    canvas.width=width;
    canvas.height=height;
    const context=canvas.getContext('2d',{alpha:mime!=='image/jpeg'});
    if(!context)throw Error('Browser tidak dapat menyiapkan gambar.');
    if(mime==='image/jpeg'){
     context.fillStyle='#fff';
     context.fillRect(0,0,width,height);
    }
    context.imageSmoothingEnabled=true;
    context.imageSmoothingQuality='high';
    context.drawImage(bitmap,0,0,width,height);
    blob=await encode(canvas,mime,signal);
    if(blob.size<=MAX_UPLOAD_BYTES)break;
    if(Math.max(width,height)<=MIN_EDGE)throw Error('Gambar masih terlalu besar setelah optimasi.');
    const ratio=Math.max(STEP,MIN_EDGE/Math.max(width,height));
    width=Math.max(1,Math.round(width*ratio));
    height=Math.max(1,Math.round(height*ratio));
   }
  }
  const data=await readData(blob,signal);
  return {data,bytes:blob.size,originalBytes:file.size,mime,width,height,originalWidth,originalHeight,
   sentUncompressed,compressionApplied:!sentUncompressed,compressionRatio:blob.size/file.size};
 }finally{
  bitmap.close();
  if(canvas){canvas.width=1;canvas.height=1;}
 }
}
