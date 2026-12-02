import test from 'node:test';
import assert from 'node:assert/strict';
import {createUpscaleEngine} from './engine.ts';
import type {ImageInput} from './providers/primary.ts';
import type {UpscaleProvider} from './orchestrator.ts';
const input:ImageInput={bytes:Uint8Array.of(1),mime:'image/png',width:2,height:3,fileName:'a.png',scale:4,style:'art',noise:1};
for(const mismatch of [false,true]){
 test('integrated result gate mismatch='+mismatch,async()=>{
  let creates=0;
  const primary:UpscaleProvider={async create(){creates++;return {state:'queued',taskId:'a'};},async status(){return {state:'success',taskId:'a',resultUrl:'https://example.org/result.png'};}};
  const fallback:UpscaleProvider={async create(){throw Error('unexpected fallback');},async status(){throw Error('unexpected fallback');}};
  const engine=createUpscaleEngine({providers:{primary,fallback},validateInput:async()=>{},validateResult:async()=>({bytes:Uint8Array.of(2),mime:'image/png',width:mismatch?7:8,height:12}),wait:async()=>{},policy:{deadlineMs:10000,allowFallback:()=>false}});
  const signal=new AbortController().signal;
  const [a,b]=await Promise.all([engine.create('owner',input,signal),engine.create('owner',input,signal)]);
  assert.equal(a.id,b.id);assert.equal(creates,1);
  assert.equal(engine.status('owner',a.id).state,mismatch?'failed':'success');
  assert.throws(()=>engine.status('other',a.id),/NOT_FOUND/);
 });
}
