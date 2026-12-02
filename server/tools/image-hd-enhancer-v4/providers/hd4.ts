import {randomUUID} from 'node:crypto';
import {Hd4Error,readRaster,type Raster} from '../raster.ts';
import {getImage,record,requestPinned,safeExternalUrl,timed,type Request} from '../transport.ts';

const HD4_URL='https://sylvatica.cloud/api/tools/hd4';
const UPLOAD_URL='https://litterbox.catbox.moe/resources/internals/api.php';
export const MAX_HD4_BYTES=20*1024*1024;
const MAX_JSON_BYTES=2*1024*1024;
const priority=new Map<string,number>([
 ['enhancedimageurl',1],['enhancedurl',2],['enhancedimage',3],['upscaledimageurl',4],['upscaledurl',5],['upscaledimage',6],
 ['outputimageurl',8],['outputurl',9],['outputimage',10],['output',11],['resultimageurl',12],['resulturl',13],
 ['resultimage',14],['result',15],['imageurl',20],['image',21],['fileurl',30],['downloadurl',40],['download',41],
 ['url',50],['link',51],['src',52],['data',60]
]);
const envelopes=new Set(['result','data','payload','response','output','images','items']);
const rejected=new Set(['input','inputurl','source','sourceurl','original','originalurl','thumbnail','preview']);
const keyOf=(key:string)=>key.toLowerCase().replace(/[^a-z0-9]/g,'');

function sameLocation(left:URL,right:URL){
 return left.hostname.replace(/\.$/,'')===right.hostname.replace(/\.$/,'')&&left.pathname===right.pathname;
}

export function normalizeHD4Response(payload:unknown,input:URL,key:string){
 const candidates:{url:URL;rank:number;depth:number}[]=[];
 const seen=new Set<object>();
 function collect(value:unknown,depth:number,parent:string){
  if(value==null||depth>8||candidates.length>=40)return;
  if(typeof value==='string'){
   const rank=priority.get(parent);
   if(depth===0||rank!==undefined||envelopes.has(parent)){
    const url=safeExternalUrl(value,key);
    if(url&&!sameLocation(url,input))candidates.push({url,rank:rank??80,depth});
   }
   return;
  }
  if(typeof value!=='object'||seen.has(value))return;
  seen.add(value);
  if(Array.isArray(value)){for(const item of value)collect(item,depth+1,parent||'items');return;}
  for(const [name,item] of Object.entries(value)){
   const field=keyOf(name);
   if(!rejected.has(field)&&(typeof item==='object'||priority.has(field)))collect(item,depth+1,field);
  }
 }
 collect(payload,0,'');
 candidates.sort((a,b)=>a.rank-b.rank||a.depth-b.depth);
 return candidates[0]?.url??null;
}

function providerError(status:number,payload:unknown){
 const root=record(payload);
 const hint=[root.message,record(root.error).message,root.error].find(value=>typeof value==='string');
 const message=typeof hint==='string'?hint.slice(0,300).toLowerCase():'';
 if(status===429||/rate|limit|quota|too many/.test(message))return new Hd4Error('HD4_RATE_LIMITED',429);
 if([401,403].includes(status)||/api.?key|unauthor|forbidden|revoked/.test(message))return new Hd4Error('HD4_CONFIGURATION_ERROR',503);
 if(status===404||/not found|tidak ditemukan/.test(message))return new Hd4Error('HD4_NOT_FOUND',404);
 if([400,408,413,415,422].includes(status)||/unsupported|invalid|tidak valid|cannot|gagal|image|gambar/.test(message))return new Hd4Error('HD4_PROVIDER_REJECTED',400);
 return new Hd4Error('HD4_UPSTREAM_ERROR');
}

const isBinary=(type:string)=>type==='application/octet-stream'||/^image\/(avif|gif|jpe?g|png|webp)$/.test(type);
function matchesType(result:Raster,type:string){
 return !type||type==='application/octet-stream'||type==='image/'+result.format||(type==='image/jpg'&&result.format==='jpeg');
}

export async function requestHD4(input:URL,key:string,signal:AbortSignal,request:Request=requestPinned,timeout=55_000,path?:string){
 if(!key)throw new Hd4Error('HD4_CONFIGURATION_ERROR',503);
 return timed(signal,timeout,'HD4_TIMEOUT',async budget=>{
  const target=new URL(HD4_URL);
  if(path){
   if(!/^\/(?!\/)[a-zA-Z0-9/_-]+$/.test(path))throw new Hd4Error('HD4_CONFIGURATION_ERROR',503);
   target.pathname=path;
  }
  target.search=new URLSearchParams({url:input.href,apikey:key}).toString();
  const reply=await request(target,{signal:budget,maxBytes:type=>isBinary(type)?MAX_HD4_BYTES:MAX_JSON_BYTES,
   headers:{Accept:'image/avif,image/webp,image/png,image/jpeg,application/json;q=0.9,*/*;q=0.5','User-Agent':'Lunar-Tools-HD4/1.0'}});
  const ok=reply.status>=200&&reply.status<300;
  if(ok&&isBinary(reply.type)){
   const result=await readRaster(reply.body,budget);
   if(!matchesType(result,reply.type))throw new Hd4Error('HD4_INVALID_RESPONSE');
   return result;
  }
  let resultUrl:URL|null;
  if(reply.status>=300&&reply.status<400&&reply.location){
   resultUrl=safeExternalUrl(new URL(reply.location,target).href,key);
  }else{
   const raw=reply.body.toString('utf8').trim();
   let payload:unknown;
   try{payload=JSON.parse(raw);}catch{payload=raw;}
   const root=record(payload);
   if(!ok||root.ok===false||root.success===false||root.status===false)throw providerError(reply.status,payload);
   resultUrl=normalizeHD4Response(payload,input,key);
  }
  if(!resultUrl)throw new Hd4Error('HD4_EMPTY_RESULT',422);
  const image=await getImage(resultUrl,budget,MAX_HD4_BYTES,request,url=>sameLocation(url,input)||(url.origin===target.origin&&url.pathname===target.pathname)||!safeExternalUrl(url.href,key));
  const result=await readRaster(image.body,budget);
  if(!matchesType(result,image.type))throw new Hd4Error('HD4_INVALID_RESPONSE');
  return result;
 });
}

export async function uploadTemporaryImage(image:Raster,signal:AbortSignal,timeout:number,request:Request=requestPinned){
 return timed(signal,timeout,'HD4_UPLOAD_TIMEOUT',async budget=>{
  const boundary='lunar-'+randomUUID();
  const extension=image.format==='jpeg'?'jpg':image.format;
  const prefix=Buffer.from(
   `--${boundary}\r\nContent-Disposition: form-data; name="reqtype"\r\n\r\nfileupload\r\n`+
   `--${boundary}\r\nContent-Disposition: form-data; name="time"\r\n\r\n1h\r\n`+
   `--${boundary}\r\nContent-Disposition: form-data; name="fileToUpload"; filename="lunar-hd4.${extension}"\r\nContent-Type: image/${image.format}\r\n\r\n`);
  const response=await request(new URL(UPLOAD_URL),{method:'POST',signal:budget,maxBytes:4096,
   headers:{Accept:'text/plain','Content-Type':'multipart/form-data; boundary='+boundary},
   body:Buffer.concat([prefix,image.buffer,Buffer.from(`\r\n--${boundary}--\r\n`)])});
  const url=safeExternalUrl(response.body.toString('utf8'));
  if(response.status<200||response.status>=300||url?.protocol!=='https:'||url.hostname!=='litter.catbox.moe')throw new Hd4Error('HD4_UPLOAD_FAILED');
  return url;
 });
}
