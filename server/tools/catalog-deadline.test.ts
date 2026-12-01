import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMockCatalogStore} from './supabase-catalog-store.ts';
import type {NewTool} from './catalog-sync.ts';
const row:NewTool={id:'auto-trace',name:'Auto Trace',category_id:'converter',active:false,access_policy:'member',maintenance:false,maintenance_message:'',sort_order:0,version:1};
const timeout=()=>Object.assign(new Error('fixture'),{name:'TimeoutError'});
test('deadline expires before retry or reconciliation starts',async()=>{
 let now=0,calls=0;
 const store=createMockCatalogStore(async()=>{calls++;now=35000;throw timeout()},async()=>{assert.fail('sleep')},()=>0,()=>now);
 await assert.rejects(store.insert(row),{code:'INSERT_UNCERTAIN'});assert.equal(calls,1);
});
test('deadline expires during backoff without another request',async()=>{
 let now=0,calls=0;
 const store=createMockCatalogStore(async()=>{calls++;return Response.json({code:'40001'},{status:409})},async()=>{now=35000},()=>0,()=>now);
 await assert.rejects(store.insert(row),{code:'INSERT_UNCERTAIN'});assert.equal(calls,1);
});
test('deadline expires during reconciliation even if row is returned',async()=>{
 let now=0;const methods:string[]=[];
 const store=createMockCatalogStore(async(_,init)=>{methods.push(String(init?.method));if(init?.method==='POST')throw timeout();now=35000;return Response.json([row])},async()=>{assert.fail('sleep')},()=>0,()=>now);
 await assert.rejects(store.insert(row),{code:'INSERT_UNCERTAIN'});assert.deepEqual(methods,['POST','GET']);
});
test('remaining deadline below request timeout prevents late success',async()=>{
 let now=0;const methods:string[]=[];
 const store=createMockCatalogStore(async(_,init)=>{methods.push(String(init?.method));assert.ok(init?.signal);if(methods.length===1){now=34900;throw timeout()}now=35001;return Response.json([])},async()=>{assert.fail('sleep')},()=>0,()=>now);
 await assert.rejects(store.insert(row),{code:'INSERT_UNCERTAIN'});assert.deepEqual(methods,['POST','GET']);
});
test('Retry-After exceeding remaining deadline never sleeps or retries',async()=>{
 let now=0,calls=0;
 const store=createMockCatalogStore(async()=>{calls++;now=34500;return Response.json({}, {status:429,headers:{'Retry-After':'1'}})},async()=>{assert.fail('sleep')},()=>0,()=>now);
 await assert.rejects(store.insert(row),{status:429});assert.equal(calls,1);
});
