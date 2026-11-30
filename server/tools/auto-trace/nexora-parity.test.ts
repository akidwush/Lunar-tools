/**
 * Behavioral parity fixtures from Nexora lib/auto-trace.js
 * blob 9be60224e35ead8d31dd13ed461977befeded76e (2026-11-30).
 * No remote provider calls: every HTTP response below is injected.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
 TRACE_DEFAULTS,COLOR_TIMEOUT_MS,VECTOR_INK_TRACE_URL,
 normalizeTraceOptions,validateBase64Image,validateProviderSvg,providerRequest
} from './engine.ts';
import type {TracePayload} from './engine.ts';

const png=Buffer.from('89504e470d0a1a0a00000000','hex').toString('base64');
const jpeg=Buffer.from('ffd8ff000000','hex').toString('base64');
const webp=Buffer.from('524946460000000057454250','hex').toString('base64');
const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient></defs><g transform="translate(2 3)"><rect width="3" height="3" fill="url(#g)"/></g></svg>';

test('Nexora 7-parameter defaults, clamps and 90-second provider contract',()=>{
 assert.equal(COLOR_TIMEOUT_MS,90000);
 assert.deepEqual(TRACE_DEFAULTS,{speckleSize:14,colorPrecision:6,cornerThreshold:60,segmentLength:5,spliceThreshold:45,maxIterations:6,pathPrecision:8});
 assert.deepEqual(normalizeTraceOptions({}),TRACE_DEFAULTS);
 assert.deepEqual(normalizeTraceOptions({
   speckleSize:-200,colorPrecision:100,cornerThreshold:999,segmentLength:0,
   spliceThreshold:-4,maxIterations:99,pathPrecision:0
 }),{speckleSize:0,colorPrecision:20,cornerThreshold:180,segmentLength:1,spliceThreshold:0,maxIterations:20,pathPrecision:1});
 assert.equal(normalizeTraceOptions({colorPrecision:'  ',pathPrecision:'x'}).colorPrecision,TRACE_DEFAULTS.colorPrecision);
});
test('byte signatures and provider SVG checks retain source behavior',()=>{
 for(const [bytes,mime] of [[png,'image/png'],[jpeg,'image/jpeg'],[webp,'image/webp']]){
  const valid=validateBase64Image(bytes);
  assert.equal(valid.ok,true);
  if(valid.ok)assert.equal(valid.mime,mime);
 }
 assert.equal(validateBase64Image('not-base64').ok,false);
 assert.equal(validateProviderSvg(svg),true);
 for(const bad of [
  '<svg><script>alert(1)</script></svg>',
  '<svg><foreignObject/></svg>',
  '<!DOCTYPE svg><svg/>',
  '<svg><g></svg>',
 ])assert.equal(validateProviderSvg(bad),false);
});
test('fixed Nexora provider payload, single request, full SVG response preserved',async()=>{
 const realFetch=globalThis.fetch;
 const calls:Array<{url:string;init?:RequestInit}>=[];
 globalThis.fetch=async (input,init)=>{
  calls.push({url:String(input),init});
  return new Response(JSON.stringify({result:svg}),{status:200,headers:{'Content-Type':'application/json'}});
 };
 try{
  const payload:TracePayload={image:png,...TRACE_DEFAULTS};
  const output=await providerRequest(payload,{timeoutMs:1000});
  assert.equal(output,svg);
  assert.equal(calls.length,1);
  assert.equal(calls[0]?.url,VECTOR_INK_TRACE_URL);
  assert.equal(calls[0]?.init?.method,'POST');
  assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)),{data:payload});
 }finally{globalThis.fetch=realFetch}
});
test('a rejected provider never switches engines or retries',async()=>{
 const realFetch=globalThis.fetch;
 let count=0;
 globalThis.fetch=async ()=>{
  count++;
  return new Response(JSON.stringify({error:{status:'UNAUTHENTICATED',message:'Provider denies access'}}),{status:403,headers:{'Content-Type':'application/json'}});
 };
 try{
  await assert.rejects(
   providerRequest({image:png,...TRACE_DEFAULTS},{timeoutMs:1000}),
   {status:503,providerCode:'PROVIDER_AUTH_REJECTED'}
  );
  assert.equal(count,1);
 }finally{globalThis.fetch=realFetch}
});
