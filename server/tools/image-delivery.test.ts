import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import sharp from 'sharp';

function noisyPrefix(bytes:Buffer,length:number){
 let state=13;
 for(let index=0;index<length;index++){
  state=(Math.imul(state,1664525)+1013904223)>>>0;
  bytes[index]=state>>>24;
 }
 return bytes;
}

test('authorized tool routes stream large raster results and explain unavailable Remove BG configuration',async t=>{
 const width=736,height=1104;
 const hdWidth=width*4,hdHeight=height*4;
 const source=await sharp({create:{width,height,channels:3,background:'#c84c3a'}}).jpeg().toBuffer();
 const hdOutput=await sharp(noisyPrefix(Buffer.alloc(hdWidth*hdHeight*3),5_000_000),{
  raw:{width:hdWidth,height:hdHeight,channels:3}
 }).png().toBuffer();
 assert.ok(hdOutput.length>4_500_000);
 const maskWidth=1024,maskHeight=1024;
 const maskSource=await sharp({create:{width:maskWidth,height:maskHeight,channels:3,background:'#c84c3a'}}).png().toBuffer();
 const mask=await sharp(noisyPrefix(Buffer.alloc(maskWidth*maskHeight*4),maskWidth*maskHeight*4),{
  raw:{width:maskWidth,height:maskHeight,channels:4}
 }).png().toBuffer();
 assert.ok(mask.length>3_000_000);
 const previous=process.env;
 process.env={
  ...previous,VERCEL:'1',APP_ORIGIN:'https://lunar-fixture.invalid',
  SUPABASE_URL:'https://supabase-fixture.invalid',SUPABASE_SECRET_KEY:'test-secret',
  SUPABASE_PUBLISHABLE_KEY:'test-public',HD4_PROVIDER_AUTHORIZED:'true',HD4_PROVIDER_PROTOCOL:'callable',
  HD4_PROVIDER_URL:'',HD4_PROVIDER_TOKEN:'',
  REMOVE_BG_PROVIDER_AUTHORIZED:'true',REMOVE_BG_PROVIDER_UID:'',REMOVE_BG_PROVIDER_TOKEN:'',
  REMOVE_BG_PROVIDER_URL:'',VECTOR_INK_REMOVE_BG_ENABLED:'true',
 };
 t.after(()=>{process.env=previous});
 const localFetch=globalThis.fetch;
 let tokenUid:string|undefined;
 t.mock.method(globalThis,'fetch',async(input:URL|string,init?:RequestInit)=>{
  const target=new URL(String(input));
  if(target.hostname==='supabase-fixture.invalid'){
   if(target.pathname==='/auth/v1/user')return Response.json({id:'fixture'});
   if(target.pathname==='/rest/v1/tools')return Response.json([{category_id:'tools',active:true,access_policy:'member'}]);
   if(target.pathname==='/rest/v1/categories')return Response.json([{id:'tools',active:true}]);
   if(['/rest/v1/profiles','/rest/v1/admin_users','/rest/v1/website_settings'].includes(target.pathname))return Response.json([]);
  }
  if(target.hostname==='us-central1-vector-ink.cloudfunctions.net'){
   if(target.pathname==='/upscaleImage')return Response.json({result:{image:{b64_json:hdOutput.toString('base64')}}});
   if(target.pathname==='/getToken'){
    const data=JSON.parse(String(init?.body)).data;
    assert.deepEqual(Object.keys(data).sort(),['key','uid']);
    tokenUid=data.uid;
    assert.match(tokenUid??'',/^nx-[a-f0-9]{32}$/);
    return Response.json({result:'fixture-provider-token'});
   }
   if(target.pathname==='/removeBackground'){
    const data=JSON.parse(String(init?.body)).data;
    assert.equal(data.token,'fixture-provider-token');
    assert.equal(data.ssuid,tokenUid);
    return Response.json({result:{image:{b64_json:mask.toString('base64')}}});
   }
  }
  throw Error('Unmocked test destination');
 });
 const {handleRequest}=await import('../handler.ts');
 const server=createServer(handleRequest);
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(()=>{server.closeAllConnections();server.close()});
 const address=server.address();
 if(!address||typeof address==='string')throw Error('Missing HTTP fixture address');
 const base='http://127.0.0.1:'+address.port+'/api/tools/';
 const headers={Cookie:'__Host-lunar=fixture',Origin:'https://lunar-fixture.invalid','Content-Type':'application/json'};
 const bgConfig=base+'remove-bg/config';
 assert.equal((await localFetch(bgConfig)).status,403);
 assert.deepEqual(await (await localFetch(bgConfig,{headers})).json(),{vectorAiAvailable:true});
 assert.equal(tokenUid,undefined);

 async function execute(id:string,body:object,accept:string){
  return localFetch(base+id+'/execute',{method:'POST',headers:{...headers,Accept:accept},body:JSON.stringify(body)});
 }
 const hdBody={action:'enhance-v4',imageData:'data:image/jpeg;base64,'+source.toString('base64')};
 const legacy=await execute('image-upscale',hdBody,'application/json');
 assert.equal(legacy.status,502);
 assert.deepEqual(await legacy.json(),{error:'HD4_OUTPUT_LIMIT'});
 const hd=await execute('image-upscale',hdBody,'image/*, application/json');
 assert.equal(hd.status,200);
 assert.equal(hd.headers.get('content-type'),'image/png');
 assert.equal(hd.headers.get('transfer-encoding'),'chunked');
 assert.equal(hd.headers.get('X-Lunar-Image-Width'),String(hdWidth));
 assert.equal(hd.headers.get('X-Lunar-Image-Height'),String(hdHeight));
 assert.deepEqual(Buffer.from(await hd.arrayBuffer()),hdOutput);
 const bgBody={imageData:'data:image/png;base64,'+maskSource.toString('base64')};
 const bg=await execute('remove-bg',bgBody,'image/*, application/json');
 assert.equal(bg.status,200);
 assert.equal(bg.headers.get('content-type'),'image/png');
 const delivered=Buffer.from(await bg.arrayBuffer());
 assert.ok(delivered.length>3_000_000);
 const metadata=await sharp(delivered).metadata();
 assert.deepEqual([metadata.width,metadata.height,metadata.hasAlpha],[maskWidth,maskHeight,true]);
 assert.deepEqual(await sharp(delivered).raw().toBuffer(),await sharp(mask).raw().toBuffer());
});
