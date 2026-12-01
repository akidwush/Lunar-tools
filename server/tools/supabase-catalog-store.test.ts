import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMockCatalogStore,createSupabaseCatalogStore} from './supabase-catalog-store.ts';
import {SupabaseError} from '../supabase-transport.ts';
import type {NewTool} from './catalog-sync.ts';
const row:NewTool={id:'auto-trace',name:'Auto Trace',category_id:'converter',active:false,access_policy:'member',maintenance:false,maintenance_message:'',sort_order:0,version:1};
const category={id:'converter',active:true};
const tool={id:row.id,category_id:row.category_id};
test('reads categories and tools across short pages until empty',async()=>{
 const calls:string[]=[];
 const store=createMockCatalogStore(async(input,init)=>{const u=new URL(String(input));calls.push(u.href);assert.equal(init?.method,'GET');return Response.json(u.searchParams.has('id')?[]:u.pathname.endsWith('/categories')?[category]:[tool]);});
 assert.deepEqual(await store.read(),{categories:['converter'],tools:[tool]});assert.equal(calls.length,4);
});
test('rejects malformed and missing fields',async()=>{
 for(const data of [{},[{id:'converter'}],[{id:'INVALID',active:true}]]){
 const store=createMockCatalogStore(async()=>Response.json(data));
 await assert.rejects(store.read(),(e:unknown)=>e instanceof SupabaseError&&e.code==='INVALID_CATALOG_RESPONSE');
 }
});
test('rejects duplicate catalog IDs across pages',async()=>{
 const store=createMockCatalogStore(async(input)=>Response.json(String(input).includes('/categories')?[category]:[]));
 await assert.rejects(store.read(),{code:'INVALID_CATALOG_RESPONSE'});
});
test('rejects missing tool category',async()=>{
 const store=createMockCatalogStore(async(input)=>Response.json(String(input).includes('/categories')?[]:[{id:row.id}]));
 await assert.rejects(store.read(),{code:'INVALID_CATALOG_RESPONSE'});
});
test('insert sends exact defaults with POST only',async()=>{
 const store=createMockCatalogStore(async(input,init)=>{assert.equal(new URL(String(input)).pathname,'/rest/v1/tools');assert.equal(init?.method,'POST');assert.deepEqual(JSON.parse(String(init?.body)),row);return Response.json([tool]);});
 assert.equal(await store.insert(row),'inserted');
});
test('duplicate key reconciles by ID without overwrite',async()=>{
 const methods:string[]=[];
 const store=createMockCatalogStore(async(input,init)=>{methods.push(init?.method||'');if(init?.method==='POST')return Response.json({code:'23505'},{status:409});assert.equal(new URL(String(input)).searchParams.get('id'),'eq.auto-trace');return Response.json([{...tool,category_id:'tools'}]);});
 assert.equal(await store.insert(row),'existing');assert.deepEqual(methods,['POST','GET']);
});
test('foreign key and unrelated conflict are not duplicate success',async()=>{
 for(const code of ['23503','40001']){
 const store=createMockCatalogStore(async()=>Response.json({code,message:'sensitive fixture'},{status:409}));
 await assert.rejects(store.insert(row),(e:unknown)=>e instanceof SupabaseError&&e.code===code&&!e.message.includes('sensitive'));
 }
});
test('timeout and unauthorized responses are sanitized',async()=>{
 const timeout=createMockCatalogStore(async()=>{throw Object.assign(new Error('sensitive fixture'),{name:'TimeoutError'})});
 await assert.rejects(timeout.read(),{code:'TIMEOUT',message:'SERVICE_UNAVAILABLE'});
 const unauthorized=createMockCatalogStore(async()=>Response.json({message:'sensitive fixture'},{status:401}));
 await assert.rejects(unauthorized.read(),{status:401,message:'UPSTREAM_REJECTED'});
});
test('production adapter rejects insert before transport',async()=>{
 await assert.rejects(createSupabaseCatalogStore().insert(row),{code:'PRODUCTION_WRITE_BLOCKED'});
});
