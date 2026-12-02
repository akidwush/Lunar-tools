import test from 'node:test';
import assert from 'node:assert/strict';
import {JobStore} from './jobs.ts';
import type {ImageInput} from './providers/primary.ts';
const input:ImageInput={bytes:Uint8Array.of(1),mime:'image/png',width:1,height:1,fileName:'a.png',scale:4,style:'art',noise:1};
test('concurrent submissions share one logical job per owner',async()=>{
 const store=new JobStore();
 const jobs=await Promise.all(Array.from({length:10},async()=>store.submit('owner',input)));
 assert.equal(new Set(jobs.map(j=>j.id)).size,1);
 assert.equal(jobs.filter(j=>!j.duplicate).length,1);
 assert.notEqual(store.submit('other',input).id,jobs[0].id);
 assert.throws(()=>store.read('other',jobs[0].id),/NOT_FOUND/);
});
test('expiration aborts job and rejects stale completion',()=>{
 let now=0;const store=new JobStore(()=>now,100);
 const job=store.submit('owner',input);now=101;
 assert.throws(()=>store.read('owner',job.id),/NOT_FOUND/);
 assert.equal(job.signal.aborted,true);
 assert.throws(()=>store.finish('owner',job.id,{state:'failed'}),/NOT_FOUND/);
});
test('cancellation prevents late completion',()=>{
 const store=new JobStore();const job=store.submit('owner',input);
 store.cancel('owner',job.id);
 assert.equal(job.signal.aborted,true);
 assert.equal(store.finish('owner',job.id,{state:'failed'}),false);
 assert.equal(store.read('owner',job.id).state,'cancelled');
});
test('capacity fails closed',()=>{
 const store=new JobStore(Date.now,10000,1);
 store.submit('owner',input);
 assert.throws(()=>store.submit('other',input),/CAPACITY/);
});

test('aggregate result cache fails closed and releases expired capacity',()=>{
 let now=0;const store=new JobStore(()=>now,100,4,8,10);
 const first=store.submit('first',input);
 const result={state:'success',result:{bytes:new Uint8Array(6),mime:'image/png',width:4,height:4}} as const;
 assert.equal(store.finish('first',first.id,result),true);
 now=50;
 const second=store.submit('second',input);
 assert.throws(()=>store.finish('second',second.id,result),/CACHE_LIMIT/);
 assert.equal(store.read('second',second.id).state,'running');
 now=101;
 assert.equal(store.finish('second',second.id,result),true);
 assert.equal(store.read('second',second.id).state,'success');
});
