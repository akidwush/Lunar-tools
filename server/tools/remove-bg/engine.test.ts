import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {createRemoveBgEngine,RemoveBgError,inspectRemoveBgConfig,removeBgConfig,MAX_REMOVE_BG_INPUT} from './engine.ts';
import {runRemoveBg} from './route.ts';
import {requestAsuRemoveBgToken} from './asu-provider.ts';
import {VECTOR_INK_REMOVE_BG,VECTOR_INK_REMOVE_BG_TOKEN} from '../vector-ink-image-transport.ts';
const config={endpoint:'https://authorized.example.invalid/removeBackground',token:'fixture-token',uid:'fixture-uid'};
const sig=new AbortController().signal;
const data=(png:Buffer)=>'data:image/png;base64,'+png.toString('base64');
const image=(width=8,height=6)=>sharp({create:{width,height,channels:4,background:'#ddaa88'}}).png().toBuffer();
async function mask(width=8,height=6){
 const pixels=Buffer.alloc(width*height*4);
 for(let i=0;i<width*height;i++){pixels[i*4]=210;pixels[i*4+1]=120;pixels[i*4+2]=80;pixels[i*4+3]=i%width>=2?255:0}
 return sharp(pixels,{raw:{width,height,channels:4}}).webp({lossless:true}).toBuffer();
}
const response=(bytes:Buffer)=>Response.json({result:{image:{b64_json:bytes.toString('base64')}}});
test('Remove BG config requires authorization and stable credentials',()=>{
 const enabled={REMOVE_BG_PROVIDER_AUTHORIZED:'true'};
 assert.deepEqual(removeBgConfig(enabled),{endpoint:VECTOR_INK_REMOVE_BG,asu:true});
 assert.equal(removeBgConfig({...enabled,VECTOR_INK_REMOVE_BG_ENABLED:'false'}),null);
 assert.equal(removeBgConfig({...enabled,REMOVE_BG_PROVIDER_URL:'https://authorized.example.invalid/removeBackground'}),null);
 const env={REMOVE_BG_PROVIDER_AUTHORIZED:'true',REMOVE_BG_PROVIDER_TOKEN:config.token,REMOVE_BG_PROVIDER_UID:config.uid,REMOVE_BG_PROVIDER_URL:config.endpoint};
 assert.deepEqual(removeBgConfig(env),config);
 assert.equal(removeBgConfig({...env,REMOVE_BG_PROVIDER_URL:'https://127.0.0.1/bg'}),null);
 assert.equal(removeBgConfig({...env,REMOVE_BG_PROVIDER_TOKEN:'a\nb'}),null);
 assert.deepEqual(inspectRemoveBgConfig({}),{reason:'authorization'});
 assert.deepEqual(inspectRemoveBgConfig({...enabled,VECTOR_INK_REMOVE_BG_ENABLED:'false'}),{reason:'token'});
 assert.deepEqual(inspectRemoveBgConfig({...env,REMOVE_BG_PROVIDER_UID:' '}),{reason:'uid'});
 assert.deepEqual(inspectRemoveBgConfig({...env,REMOVE_BG_PROVIDER_TOKEN:'a\nb'}),{reason:'credentials'});
 assert.deepEqual(inspectRemoveBgConfig({...env,REMOVE_BG_PROVIDER_URL:'http://invalid.example'}),{reason:'endpoint'});
});
test('exact donor callable request, one call, validated transparent PNG and dimensions',async()=>{
 const input=await image(),output=await mask();let calls=0;
 const result=await createRemoveBgEngine(config,async(url,init)=>{
  calls++;assert.equal(url,config.endpoint);assert.equal(init?.redirect,'error');
  assert.deepEqual(JSON.parse(String(init?.body)),{data:{token:config.token,ssuid:config.uid,dataUrl:data(input)}});
  return response(output);
 })(data(input),sig);
 assert.equal(calls,1);assert.equal(result.mime,'image/png');
 assert.equal(result.mime,'image/png');
 const {data:bytes,info}=await sharp(result.bytes).raw().toBuffer({resolveWithObject:true});
 assert.deepEqual([info.width,info.height,info.channels],[8,6,4]);assert.equal(bytes[3],0);assert.equal(bytes[3*4+3],255);
});
test('official Remove BG accepts wrapped JSON and a MIME-prefixed mask',async()=>{
 const active=removeBgConfig({
  REMOVE_BG_PROVIDER_AUTHORIZED:'true',REMOVE_BG_PROVIDER_TOKEN:config.token,REMOVE_BG_PROVIDER_UID:config.uid
 });
 assert.ok(active);
 const output=await mask();
 const result=await createRemoveBgEngine(active,async(url)=>{
  assert.equal(url,'https://us-central1-vector-ink.cloudfunctions.net/removeBackground');
  return Response.json({result:JSON.stringify({image:{base64:'data:image/webp;base64,\n'+output.toString('base64')}})});
 })(data(await image()),sig);
 assert.equal(result.mime,'image/png');
 assert.equal((await sharp(result.bytes).metadata()).format,'png');
});
test('Asu TypeScript flow requests a token with the same client UID before uploading',async()=>{
 const config=removeBgConfig({REMOVE_BG_PROVIDER_AUTHORIZED:'true'});
 assert.ok(config);
 const source=data(await image()),output=await mask();
 const client={address:'192.0.2.41',userAgent:'Lunar fixture browser'};
 let tokenCalls=0,imageCalls=0;
 let issuedUid:string|undefined;
 const issue:typeof fetch=async(url,init)=>{
  tokenCalls++;
  assert.equal(url,VECTOR_INK_REMOVE_BG_TOKEN);
  assert.deepEqual(Object.keys(JSON.parse(String(init?.body)).data).sort(),['key','uid']);
  const {uid}=JSON.parse(String(init?.body)).data;
  assert.match(uid,/^nx-[a-f0-9]{32}$/);
  if(issuedUid)assert.equal(uid,issuedUid);
  issuedUid=uid;
  return Response.json({result:{token:'mock-provider-token-'+tokenCalls}});
 };
 const enhance=createRemoveBgEngine(config,async(url,init)=>{
  imageCalls++;
  assert.equal(url,VECTOR_INK_REMOVE_BG);
  assert.equal(tokenCalls,imageCalls);
  assert.deepEqual(JSON.parse(String(init?.body)),{
   data:{token:'mock-provider-token-'+tokenCalls,dataUrl:source,ssuid:issuedUid}
  });
  return response(output);
 },(identity,signal)=>requestAsuRemoveBgToken(identity,signal,issue));
 const first=await enhance(source,sig,true,client);
 const second=await enhance(source,sig,true,client);
 assert.equal(first.mime,'image/png');
 assert.deepEqual(first.bytes,second.bytes);
 assert.equal(tokenCalls,2);
 assert.equal(imageCalls,2);
});

test('Asu token rate limit stops the job before image upload',async()=>{
 const config=removeBgConfig({REMOVE_BG_PROVIDER_AUTHORIZED:'true'});
 assert.ok(config);
 let tokenCalls=0,imageCalls=0;
 const enhance=createRemoveBgEngine(config,async()=>{
  imageCalls++;
  return Response.json({});
 },(identity,signal)=>requestAsuRemoveBgToken(identity,signal,async()=>{
  tokenCalls++;
  return Response.json({error:{status:'RESOURCE_EXHAUSTED'}},{status:429});
 }));
 await assert.rejects(enhance(data(await image()),sig,true,{address:'192.0.2.41'}),error=>
  error instanceof RemoveBgError&&error.code==='REMOVE_BG_RATE_LIMITED'&&error.status===429);
 assert.equal(tokenCalls,1);
 assert.equal(imageCalls,0);
});

test('reject malformed, oversized and aborted input without upload',async()=>{
 let calls=0;const f=createRemoveBgEngine(config,async()=>{calls++;return response(await mask())});
 await assert.rejects(f(data(Buffer.from('bad')),sig),e=>e instanceof RemoveBgError&&e.status===415);
 await assert.rejects(f(data(Buffer.alloc(MAX_REMOVE_BG_INPUT+100)),sig),e=>e instanceof RemoveBgError&&e.status===413);
 const controller=new AbortController();controller.abort();await assert.rejects(f(data(await image()),controller.signal));
 assert.equal(calls,0);
});
test('reject opaque, incorrect dimensions, nonimage and malformed output',async()=>{
 const input=data(await image());
 for(const bytes of [await image(),await mask(4,4),Buffer.from('bad')]){
  await assert.rejects(createRemoveBgEngine(config,async()=>response(bytes))(input,sig),e=>e instanceof RemoveBgError&&e.status===502);
 }
});
for(const status of [401,403,429,503]){
 test('no token minting, retry or provider fallback on HTTP '+status,async()=>{
  let calls=0;const input=data(await image());
  await assert.rejects(createRemoveBgEngine(config,async()=>{calls++;return new Response('{}',{status})})(input,sig),
   e=>e instanceof RemoveBgError&&(status===429?e.status===429:e.status===503));
  assert.equal(calls,1);
 });
}
test('callable-level quota denial stops without retry',async()=>{
 let calls=0;await assert.rejects(createRemoveBgEngine(config,async()=>{calls++;return Response.json({error:{status:'RESOURCE_EXHAUSTED'}})})(data(await image()),sig),e=>e instanceof RemoveBgError&&e.status===429);assert.equal(calls,1)
});
test('route rejects guest and unconfigured server mode',async()=>{
 assert.equal((await runRemoveBg({imageData:data(await image())},{signal:sig})).status,401);
 const original=process.env.REMOVE_BG_PROVIDER_AUTHORIZED;
 try{process.env.REMOVE_BG_PROVIDER_AUTHORIZED='false';assert.equal((await runRemoveBg({imageData:'x'},{signal:sig,ownerId:'member'})).status,503)}
 finally{if(original===undefined)delete process.env.REMOVE_BG_PROVIDER_AUTHORIZED;else process.env.REMOVE_BG_PROVIDER_AUTHORIZED=original}
});
