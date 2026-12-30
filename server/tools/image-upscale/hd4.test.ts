import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {createHd4Engine,hd4Config,Hd4Error} from './hd4.ts';
import {allowedDestination} from './transport.ts';
import {VECTOR_INK_UPSCALE,vectorInkImageTransport} from '../vector-ink-image-transport.ts';
const config={endpoint:'https://authorized.example.invalid/api/hd4',token:'fixture-token'};
const signal=new AbortController().signal;
const image=async(width:number,height:number,format:'png'|'webp'='png')=>sharp({create:{width,height,channels:4,background:'#454080'}}).toFormat(format).toBuffer();
const data=(bytes:Buffer)=>'data:image/png;base64,'+bytes.toString('base64');

test('HD4 fails closed before explicit operator authorization and exact destination',()=>{
 assert.equal(hd4Config({HD4_PROVIDER_URL:config.endpoint}),null);
 assert.equal(hd4Config({HD4_PROVIDER_AUTHORIZED:'true',HD4_PROVIDER_URL:'http://example.invalid'}),null);
 assert.equal(hd4Config({HD4_PROVIDER_AUTHORIZED:'true',HD4_PROVIDER_URL:'https://127.0.0.1/hd4'}),null);
 assert.equal(hd4Config({HD4_PROVIDER_AUTHORIZED:'true',HD4_PROVIDER_URL:'https://example.invalid/?token=secret'}),null);
 assert.deepEqual(hd4Config({HD4_PROVIDER_AUTHORIZED:'true',HD4_PROVIDER_URL:config.endpoint,HD4_PROVIDER_TOKEN:config.token}),{...config,protocol:'binary'});
 assert.equal(allowedDestination(config.endpoint,'hd4',config.endpoint).href,config.endpoint);
 assert.throws(()=>allowedDestination('https://other.example.invalid/hd4','hd4',config.endpoint));
});
test('official Vector Ink URL uses the callable protocol even when configured explicitly',()=>{
 const endpoint='https://us-central1-vector-ink.cloudfunctions.net/upscaleImage';
 const env={HD4_PROVIDER_AUTHORIZED:'true',HD4_PROVIDER_URL:endpoint};
 assert.equal(hd4Config(env)?.protocol,'callable');
 assert.equal(hd4Config({...env,HD4_PROVIDER_PROTOCOL:'binary'}),null);
});
test('official transport uses runtime HTTPS with redirects blocked and rejects any other destination',async(t)=>{
 const request=t.mock.method(globalThis,'fetch',async()=>new Response('{}'));
 const send=vectorInkImageTransport(VECTOR_INK_UPSCALE,VECTOR_INK_UPSCALE,1024);
 await assert.rejects(send('https://other.example.invalid/hd4',{method:'POST'}));
 await send(VECTOR_INK_UPSCALE,{method:'POST',redirect:'follow'});
 assert.equal(request.mock.callCount(),1);
 assert.deepEqual(request.mock.calls[0].arguments,[VECTOR_INK_UPSCALE,{method:'POST',cache:'no-store',redirect:'error'}]);
});
test('Vercel exposes the HD4 capability without enabling it or offering legacy',async()=>{
 const {upscaleAvailable,upscaleMode}=await import('./route.ts');
 const env={VERCEL:'1',UPSCALE_PROVIDER_AUTHORIZED:'true'};
 assert.equal(upscaleMode(env),'hd4');
 assert.equal(upscaleAvailable(env),false);
 assert.equal(upscaleAvailable({...env,HD4_PROVIDER_AUTHORIZED:'true'}),true);
 assert.equal(upscaleMode({UPSCALE_PROVIDER_AUTHORIZED:'true'}),'legacy');
});
test('HD4 sends one exact source and returns decoded real dimensions and MIME, never fake 4×',async()=>{
 const input=await image(8,6), output=await image(20,15,'webp');
 let calls=0;
 const request:typeof fetch=async(url,init)=>{
  calls++;assert.equal(url,config.endpoint);assert.equal(init?.method,'POST');assert.equal(init?.redirect,'error');
  assert.equal(new Headers(init?.headers).get('authorization'),'Bearer fixture-token');
  assert.deepEqual(JSON.parse(String(init?.body)),{imageData:data(input)});
  return new Response(output,{headers:{'content-type':'image/webp'}});
 };
 const out=await createHd4Engine(config,request)(data(input),signal);
 assert.equal(calls,1);assert.equal(out.actualScale,2.5);assert.equal(out.width,20);assert.equal(out.height,15);
 assert.equal(out.mime,'image/webp');
 assert.deepEqual(out.bytes,output);
});
test('HD4 rejects corrupt source without a provider call, rejects same-size output',async()=>{
 const input=await image(12,12);let calls=0;
 const request:typeof fetch=async()=>{calls++;return new Response(input,{headers:{'content-type':'image/png'}})};
 const engine=createHd4Engine(config,request);
 await assert.rejects(engine(data(Buffer.from('invalid')),signal),e=>e instanceof Hd4Error&&e.status===415);
 assert.equal(calls,0);
 await assert.rejects(engine(data(input),signal),e=>e instanceof Hd4Error&&e.code==='HD4_NO_DIMENSION_GAIN');
 assert.equal(calls,1);
});
for(const status of [401,429,503]){
 test('HD4 respects upstream status '+status+' without fallback or retry',async()=>{
  const input=await image(8,8);let calls=0;
  await assert.rejects(createHd4Engine(config,async()=>{calls++;return new Response('{}',{status})})(data(input),signal),e=>e instanceof Hd4Error&&(status===429?e.status===429:e.status===503));
  assert.equal(calls,1);
 });
}
test('HD4 rejects output MIME mismatch, oversize response, and aborted input',async()=>{
 const input=await image(8,8),result=await image(16,16);
 await assert.rejects(createHd4Engine(config,async()=>new Response(result,{headers:{'content-type':'image/jpeg'}}))(data(input),signal),e=>e instanceof Hd4Error&&e.code==='HD4_OUTPUT_INVALID');
 await assert.rejects(createHd4Engine(config,async()=>new Response(result,{headers:{'content-type':'image/png','content-length':'3000001'}}))(data(input),signal),e=>e instanceof Hd4Error&&e.code==='HD4_OUTPUT_LIMIT');
 const abort=new AbortController();abort.abort();let calls=0;
 await assert.rejects(createHd4Engine(config,async()=>{calls++;return new Response(result)})(data(input),abort.signal));assert.equal(calls,0);
});

test('route prevents guest execution and refuses invalid configured provider',async()=>{
 const {runImageUpscale,upscaleAvailable,upscaleMode}=await import('./route.ts');
 assert.equal((await runImageUpscale({action:'enhance-v4'},{signal})).status,401);
 const prior=[process.env.HD4_PROVIDER_AUTHORIZED,process.env.HD4_PROVIDER_URL] as const;
 try{
  process.env.HD4_PROVIDER_AUTHORIZED='true';process.env.HD4_PROVIDER_URL='http://invalid.example';
  assert.equal(upscaleMode(),'hd4');assert.equal(upscaleAvailable(),false);
  assert.deepEqual(await runImageUpscale({action:'enhance-v4'},{signal,ownerId:'fixture-user'}),{status:503,body:{error:'SERVICE_UNAVAILABLE'}});
 }finally{
  if(prior[0]===undefined)delete process.env.HD4_PROVIDER_AUTHORIZED;else process.env.HD4_PROVIDER_AUTHORIZED=prior[0];
  if(prior[1]===undefined)delete process.env.HD4_PROVIDER_URL;else process.env.HD4_PROVIDER_URL=prior[1];
 }
});

test('authorized donor callable protocol submits source bytes once and decodes nested payload',async()=>{
 const original=await image(8,6),output=await image(20,15,'webp');
 const cfg={...config,protocol:'callable' as const};
 let calls=0;
 const enhance=createHd4Engine(cfg,async(url,init)=>{
  calls++;assert.equal(url,cfg.endpoint);assert.equal(new Headers(init?.headers).get('authorization'),'Bearer fixture-token');
  assert.deepEqual(JSON.parse(String(init?.body)),{data:{image:original.toString('base64')}});
  return Response.json({result:JSON.stringify({image:{b64_json:output.toString('base64')}})});
 });
 const result=await enhance(data(original),signal);
 assert.equal(calls,1);assert.equal(result.actualScale,2.5);
 assert.equal(result.mime,'image/webp');
 assert.deepEqual(result.bytes,output);
});
test('callable errors honor provider authentication and quota responses',async()=>{
 const original=await image(8,8);
 for(const [status,expected] of [['RESOURCE_EXHAUSTED',429],['UNAUTHENTICATED',503]] as const){
  let calls=0;const enhance=createHd4Engine({...config,protocol:'callable'},async()=>{calls++;return Response.json({error:{status}})});
  await assert.rejects(enhance(data(original),signal),e=>e instanceof Hd4Error&&e.status===expected);
  assert.equal(calls,1);
 }
});

test('official callable preserves JPEG input bytes, decodes output, and reports measured scale', async () => {
 const active=hd4Config({HD4_PROVIDER_AUTHORIZED:'true'});
 assert.ok(active);
 const input=await sharp({create:{width:12,height:8,channels:3,background:'#454080'}}).jpeg().toBuffer();
 const output=await image(48,32);
 const engine=createHd4Engine(active,async(url,init)=>{
  assert.equal(url,VECTOR_INK_UPSCALE);
  assert.equal(new Headers(init?.headers).has('authorization'),false);
  assert.deepEqual(JSON.parse(String(init?.body)),{data:{image:input.toString('base64')}});
  return Response.json({result:{image:{b64_json:output.toString('base64')}}});
 });
 const result=await engine('data:image/jpeg;base64,'+input.toString('base64'),signal);
 assert.deepEqual([result.width,result.height,result.actualScale],[48,32,4]);
 assert.equal(result.mime,'image/png');
 assert.deepEqual(result.bytes,output);
});
