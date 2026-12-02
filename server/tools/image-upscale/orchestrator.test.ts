import test from 'node:test';
import assert from 'node:assert/strict';
import {runUpscale,type UpscaleProvider} from './orchestrator.ts';
import type {ImageInput} from './providers/primary.ts';
const input:ImageInput={bytes:Uint8Array.of(1),mime:'image/png',width:1,height:1,fileName:'a.png',scale:4,style:'art',noise:1};
const signal=()=>new AbortController().signal;
const wait=async()=>{};
test('terminal primary failure switches once',async()=>{
 const calls:string[]=[];
 const primary:UpscaleProvider={async create(){calls.push('primary');return {state:'queued',taskId:'a'};},async status(){return {state:'failed',taskId:'a',code:'BIGJPG_PROVIDER_FAILED'};}};
 const fallback:UpscaleProvider={async create(){calls.push('fallback');return {state:'queued',taskId:'b'};},async status(){return {state:'success',taskId:'b',resultUrl:'https://example.org/a.png'};}};
 assert.equal((await runUpscale(input,{primary,fallback},signal(),wait,{deadlineMs:60000,allowFallback:()=>true})).state,'success');
 assert.deepEqual(calls,['primary','fallback']);
});
test('ambiguous create never switches',async()=>{
 let count=0;
 const primary:UpscaleProvider={async create(){throw Error('timeout');},async status(){throw Error('unexpected');}};
 const fallback:UpscaleProvider={async create(){count++;throw Error('unexpected');},async status(){throw Error('unexpected');}};
 assert.equal((await runUpscale(input,{primary,fallback},signal(),wait)).state,'outcome_unknown');
 assert.equal(count,0);
});
