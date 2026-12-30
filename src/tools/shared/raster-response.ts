export async function readRasterResponse(response:Response,maximumBytes:number){
 const mime=response.headers.get('content-type')?.split(';')[0].trim();
 if(mime!=='image/png'&&mime!=='image/jpeg'&&mime!=='image/webp')return null;
 const width=Number(response.headers.get('X-Lunar-Image-Width'));
 const height=Number(response.headers.get('X-Lunar-Image-Height'));
 if(!Number.isSafeInteger(width)||width<1||!Number.isSafeInteger(height)||height<1)throw Error('RASTER_DIMENSIONS_INVALID');
 const reader=response.body?.getReader();
 if(!reader)throw Error('RASTER_EMPTY');
 const chunks:Uint8Array<ArrayBuffer>[]=[];
 let size=0;
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>maximumBytes)throw Error('RASTER_TOO_LARGE');
   chunks.push(value);
  }
 }finally{
  await reader.cancel().catch(()=>undefined);
  reader.releaseLock();
 }
 if(!size)throw Error('RASTER_EMPTY');
 return {blob:new Blob(chunks,{type:mime}),width,height};
}
