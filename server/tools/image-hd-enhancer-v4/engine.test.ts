import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
import sharp from 'sharp';
import {createEnhancer} from './engine.ts';
import {buildResultMetadata,decodeHD4Upload,readRaster,type Format} from './raster.ts';
import {normalizeUpscalePayload,upscaleUploadedImage,VECTOR_INK_UPSCALE_URL} from './providers/vector-ink.ts';
import {normalizeHD4Response,requestHD4,uploadTemporaryImage} from './providers/hd4.ts';
import {getImage,normalizeInputUrl,type Request} from './transport.ts';

const fresh=()=>new AbortController().signal;
const generated=(width:number,height:number,format:Format='png')=>sharp({create:{width,height,channels:4,background:'#6e2f9d80'}}).toFormat(format).toBuffer();
const png=await generated(20,16);
const large=await generated(31,24);
const input=await readRaster(png,fresh(),true);
const upload={mode:'upload',imageData:'data:image/png;base64,'+png.toString('base64')};
const settings={vector:true,fallback:true,temporaryUpload:true,key:'fixture-hd4-credential',vectorTimeout:45_000};
const json=(value:unknown,status=200)=>({status,type:'application/json',location:'',body:Buffer.from(JSON.stringify(value))});
const binary=(body:Buffer,type='image/png')=>({status:200,type,location:'',body});
const encoded=large.toString('base64');

test('callable preserves bytes and accepts source envelope variants',async()=>{
 const request:Request=async(url,options)=>{
  assert.equal(url.href,VECTOR_INK_UPSCALE_URL);
  assert.equal(options.method,'POST');
  assert.deepEqual(JSON.parse(options.body?.toString()??''),{data:{image:png.toString('base64')}});
  return json({result:JSON.stringify({image:{b64_json:encoded}})});
 };
 const result=await upscaleUploadedImage(input,fresh(),1000,request);
 assert.equal(result.width,31);
 assert.equal(result.height,24);
 assert.deepEqual(result.buffer,large);
 for(const variant of [{data:{image:{base64:encoded}}},{result:{image:encoded}},{result:{b64_json:encoded.replace(/=+$/,'')}}]){
  assert.deepEqual(normalizeUpscalePayload(variant),large);
 }
 for(const value of ['data:image/png;base64,'+encoded,'a=======','////=']){
  assert.throws(()=>normalizeUpscalePayload({result:{image:value}}));
 }
});

test('callable classifies rejection, quota, malformed responses, timeout and insufficient gain',async()=>{
 for(const [status,payload,code] of [
  [403,{},'VECTOR_INK_UPSCALE_AUTH_REQUIRED'],
  [429,{},'VECTOR_INK_UPSCALE_RATE_LIMITED'],
  [429,{error:{details:{requireAuth:true}}},'VECTOR_INK_UPSCALE_FREE_LIMIT_REACHED'],
  [500,{},'VECTOR_INK_UPSCALE_UPSTREAM_ERROR'],
  [200,{result:{image:png.toString('base64')}},'VECTOR_INK_UPSCALE_NO_DIMENSION_GAIN']
 ] as const)await assert.rejects(upscaleUploadedImage(input,fresh(),1000,async()=>json(payload,status)),{code});
 await assert.rejects(upscaleUploadedImage(input,fresh(),1000,async()=>binary(Buffer.from('{'))),{code:'VECTOR_INK_UPSCALE_INVALID_RESPONSE'});
 await assert.rejects(upscaleUploadedImage(input,fresh(),10,async(_url,{signal})=>{
  await sleep(500,undefined,{signal});return json({});
 }),{code:'VECTOR_INK_UPSCALE_TIMEOUT'});
});

test('result magic and real decoder validate all formats and reject forged or oversize rasters',async()=>{
 for(const format of ['png','webp','jpeg','gif','avif'] as const){
  const bytes=await generated(26,19,format);
  const result=await readRaster(bytes,fresh());
  assert.equal(result.format,format);
  assert.deepEqual([result.width,result.height],[26,19]);
 }
 const frames=Buffer.concat([Buffer.alloc(16*8*4,75),Buffer.alloc(16*8*4,190)]);
 for(const format of ['gif','webp'] as const){
  const animated=await sharp(frames,{raw:{width:16,height:16,channels:4,pageHeight:8}}).toFormat(format,{delay:[100,100]}).toBuffer();
  assert.equal((await sharp(animated).metadata()).pages,2);
  const result=await readRaster(animated,fresh(),format==='webp');
  assert.deepEqual([result.width,result.height],[16,8]);
 }
 await assert.rejects(readRaster(png.subarray(0,24),fresh()),{code:'HD4_INVALID_RESPONSE'});
 const forged=Buffer.from(png);
 forged.writeUInt32BE(40_000,16);
 await assert.rejects(readRaster(forged,fresh()),{code:'HD4_INVALID_RESPONSE'});
 await assert.rejects(decodeHD4Upload('data:image/jpeg;base64,'+png.toString('base64'),fresh()),{code:'HD4_UPLOAD_INVALID'});
 const jpeg=await sharp({create:{width:20,height:16,channels:3,background:'gray'}}).jpeg().withMetadata({orientation:6}).toBuffer();
 const result=await readRaster(jpeg,fresh(),true);
 assert.deepEqual([result.width,result.height],[16,20]);
 assert.equal(buildResultMetadata(result,null,'hd4-url').status,'unknown');
 assert.equal(buildResultMetadata(input,input,'hd4-fallback').status,'enhance-only');
 assert.equal(buildResultMetadata(result,input,'hd4-fallback',{width:40,height:32}).originalScale,.4);
});

test('HD4 handles binary, octet stream, JSON, text and validated redirects with URL ordering',async()=>{
 const source=new URL('https://images.example.org/source.png');
 const resultUrl='https://results.example.org/final.png';
 const nested={data:{thumbnail:'https://results.example.org/thumb.png',url:'https://results.example.org/low.png',result:{enhancedImageUrl:resultUrl}}};
 assert.equal(normalizeHD4Response(nested,source,settings.key)?.href,resultUrl);
 assert.equal(normalizeHD4Response({result:{url:source.href},preview:resultUrl},source,settings.key),null);
 for(const fixture of [binary(large),binary(large,'application/octet-stream'),json(nested),
  binary(Buffer.from(resultUrl),'text/plain'),{...binary(Buffer.alloc(0)),status:302,location:resultUrl}]){
  const result=await requestHD4(source,settings.key,fresh(),async url=>{
   if(url.hostname==='sylvatica.cloud'){
    assert.equal(url.searchParams.get('url'),source.href);
    assert.equal(url.searchParams.get('apikey'),settings.key);
    return fixture;
   }
   assert.equal(url.href,resultUrl);
   return binary(large);
  });
  assert.deepEqual(result.buffer,large);
 }
 await assert.rejects(requestHD4(source,settings.key,fresh(),async()=>binary(large,'image/jpeg')),{code:'HD4_INVALID_RESPONSE'});
 await assert.rejects(requestHD4(source,settings.key,fresh(),async()=>json({output:source.href})),{code:'HD4_EMPTY_RESULT'});
 await assert.rejects(requestHD4(source,settings.key,fresh(),async()=>json({message:'quota exceeded'},429)),{code:'HD4_RATE_LIMITED'});
});

test('fallback staging requires consent and gates, keeps source out of results, and times out',async()=>{
 const calls:string[]=[];
 const request:Request=async(url,options)=>{
  calls.push(url.hostname);
  if(url.href===VECTOR_INK_UPSCALE_URL)return json({},500);
  if(url.hostname==='litterbox.catbox.moe'){
   assert.equal(options.method,'POST');
   assert.match(options.body?.toString('latin1')??'',/name="time"\r\n\r\n1h/);
   assert.ok(options.body?.includes(png));
   return binary(Buffer.from('https://litter.catbox.moe/staging.png'),'text/plain');
  }
  if(url.hostname==='sylvatica.cloud')return binary(large);
  throw Error('unexpected destination');
 };
 const enhance=createEnhancer(request);
 await assert.rejects(enhance('a',upload,settings,fresh()),{code:'VECTOR_INK_UPSCALE_UPSTREAM_ERROR'});
 assert.deepEqual(calls,['us-central1-vector-ink.cloudfunctions.net']);
 const result=await enhance('a',{...upload,allowTemporaryUpload:true},settings,fresh());
 assert.equal(result.meta.engine,'hd4-fallback');
 assert.deepEqual(calls.slice(1),['us-central1-vector-ink.cloudfunctions.net','litterbox.catbox.moe','sylvatica.cloud']);
 await assert.rejects(enhance('a',upload,{...settings,vector:false},fresh()),{code:'HD4_CONFIGURATION_ERROR'});
 await assert.rejects(uploadTemporaryImage(input,fresh(),50,async()=>binary(Buffer.from('https://other.example.org/a.png'))),{code:'HD4_UPLOAD_FAILED'});
 await assert.rejects(uploadTemporaryImage(input,fresh(),10,async(_url,{signal})=>{
  await sleep(500,undefined,{signal});return binary(Buffer.alloc(0));
 }),{code:'HD4_UPLOAD_TIMEOUT'});
});

test('direct URL uses HD4 and rejects identical bytes and unsafe redirect destinations',async()=>{
 const url='https://origin.example.org/source.png';
 const seen:string[]=[];
 const runner=createEnhancer(async url=>{
  seen.push(url.hostname);
  return binary(url.hostname==='sylvatica.cloud'?large:png);
 });
 const result=await runner('a',{mode:'url',url},settings,fresh());
 assert.deepEqual(seen,['origin.example.org','sylvatica.cloud']);
 assert.equal(result.meta.actualScale,1.5);
 assert.equal(result.meta.engine,'hd4-url');
 assert.equal(result.meta.status,'upscaled');
 await assert.rejects(createEnhancer(async()=>binary(png))('a',{mode:'url',url},settings,fresh()),{code:'HD4_EMPTY_RESULT'});
 assert.throws(()=>normalizeInputUrl('http://127.0.0.1/a'));
 await assert.rejects(getImage(new URL(url),fresh(),100,async()=>({...binary(Buffer.alloc(0)),status:302,location:'http://127.0.0.1/a'})));
});

test('cancellation prevents fallback, and deduplication never crosses accounts',async()=>{
 const controller=new AbortController();
 let calls=0;
 const enhance=createEnhancer(async(url,options)=>{
  assert.equal(url.href,VECTOR_INK_UPSCALE_URL);
  calls++;
  if(controller.signal.aborted)return json({result:{image:encoded}});
  controller.abort();
  options.signal.throwIfAborted();
  return json({},500);
 });
 await assert.rejects(enhance('owner',{...upload,allowTemporaryUpload:true},settings,controller.signal));
 assert.equal(calls,1);
 const dedup=createEnhancer(async()=>{
  calls++;
  await sleep(10);
  return json({result:{image:encoded}});
 });
 const [a,b,c]=await Promise.all([dedup('a',upload,settings,fresh()),dedup('a',upload,settings,fresh()),dedup('b',upload,settings,fresh())]);
 assert.equal(a,b);assert.notEqual(a,c);
 assert.equal(calls,3);
});

test('the pipeline deadline cancels provider I/O without starting staging',async()=>{
 const calls:string[]=[];
 const runner=createEnhancer(async(url,{signal})=>{
  calls.push(url.hostname);
  await sleep(500,undefined,{signal});
  return json({});
 },100);
 await assert.rejects(runner('owner',{...upload,allowTemporaryUpload:true},settings,fresh()),{code:'HD4_TIMEOUT'});
 assert.deepEqual(calls,['us-central1-vector-ink.cloudfunctions.net']);
});

test('an aborted subscriber does not cancel another subscriber of the same account',async()=>{
 const controller=new AbortController();
 let started=()=>{};
 const ready=new Promise<void>(resolve=>{started=resolve;});
 let release=()=>{};
 const finish=new Promise<void>(resolve=>{release=resolve;});
 let calls=0;
 const runner=createEnhancer(async()=>{
  calls++;
  started();
  await finish;
  return json({result:{image:encoded}});
 });
 const first=runner('owner',upload,settings,controller.signal);
 const second=runner('owner',upload,settings,fresh());
 await ready;
 controller.abort();
 await assert.rejects(first);
 release();
 assert.equal((await second).meta.engine,'vector-ink-upscale');
 assert.equal(calls,1);
});
