import test from 'node:test';import assert from 'node:assert/strict';
import {runAutoTrace,validateTracePayload} from './route.ts';
import type {TracePayload} from './engine.ts';
const png=Buffer.from('89504e470d0a1a0a00000000','hex').toString('base64');
test('Auto Trace rejects invalid payload',()=>{assert.equal(validateTracePayload({action:'bad',image:png}).error,'INVALID_ACTION');assert.equal(validateTracePayload({action:'color-trace',image:'not-an-image'}).ok,false);});
test('Auto Trace preserves exact provider SVG and options',async()=>{const svg='<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>';const seen:TracePayload[]=[];const r=await runAutoTrace({action:'color-trace',image:png,options:{pathPrecision:8}},{fetchProvider:async p=>{seen.push(p);return svg}});assert.equal(r.status,200);assert.equal(r.body.svg,svg);assert.equal(seen[0]?.image,png);assert.equal(seen[0]?.pathPrecision,8);});
test('Auto Trace does not accept unsafe provider output',async()=>{const r=await runAutoTrace({action:'color-trace',image:png},{fetchProvider:async()=>'<svg><script>alert(1)</script></svg>'});assert.equal(r.status,502);assert.equal(r.body.error,'PROVIDER_INVALID_SVG');});
test('Auto Trace failure has no SVG and no fallback',async()=>{const r=await runAutoTrace({action:'color-trace',image:png},{fetchProvider:async()=>{throw Object.assign(new Error('offline'),{status:504,providerCode:'PROVIDER_TIMEOUT'})}});assert.equal(r.status,504);assert.equal('svg' in r.body,false);});
