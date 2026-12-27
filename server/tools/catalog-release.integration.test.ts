import {implementedTools} from './manifest.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planCatalogRegistration} from '../../scripts/catalog-sync.ts';
import {createSupabaseCatalogStore} from './supabase-catalog-store.ts';
import type {NewTool} from './catalog-sync.ts';
test('actual release plan binds registry and read-only adapter in preview and production',async()=>{
 const keys=['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','SUPABASE_SECRET_KEY','VERCEL_ENV'] as const;
 const saved=keys.map(key=>process.env[key]);const original=globalThis.fetch;
 const calls:{origin:string;method:string}[]=[];
 try{
 globalThis.fetch=async(input,init)=>{
  const url=new URL(String(input));calls.push({origin:url.origin,method:String(init?.method)});
  assert.ok(url.hostname.endsWith('.invalid'));
  return Response.json(url.searchParams.has('id')?[]:url.pathname.endsWith('/categories')?[{id:'converter',active:true},{id:'eksternal',active:true},{id:'tools',active:true}]:[]);
 };
 for(const stage of ['preview','production']){
  process.env.VERCEL_ENV=stage;
  process.env.SUPABASE_URL='https://'+stage+'.invalid';
  process.env.SUPABASE_PUBLISHABLE_KEY='fixture-public';
  process.env.SUPABASE_SECRET_KEY='fixture-secret';
  const start=calls.length;
  const result=await planCatalogRegistration();
  assert.equal(result.mode,'dry-run');assert.deepEqual(result.pending,implementedTools.map(t=>t.id));assert.deepEqual(result.blockers,[]);
  assert.deepEqual(result.registrations.map(({id,category_id,active,access_policy})=>({id,category_id,active,access_policy})),[
   {id:'auto-trace',category_id:'converter',active:false,access_policy:'member'},
   {id:'image-upscale',category_id:'tools',active:false,access_policy:'member'},
   ...implementedTools.slice(2).map(t=>({id:t.id,category_id:t.registration.categoryId,active:false,access_policy:'member'}))
  ]);
  const row:NewTool={id:'auto-trace',name:'Auto Trace',category_id:'converter',active:false,access_policy:'member',maintenance:false,maintenance_message:'',sort_order:0,version:1};
  await assert.rejects(createSupabaseCatalogStore().insert(row),{code:'PRODUCTION_WRITE_BLOCKED'});
  assert.ok(calls.length>start);assert.ok(calls.slice(start).every(c=>c.origin==='https://'+stage+'.invalid'&&c.method==='GET'));
 }
 }finally{globalThis.fetch=original;keys.forEach((key,i)=>{const value=saved[i];if(value===undefined)delete process.env[key];else process.env[key]=value;});}
});
