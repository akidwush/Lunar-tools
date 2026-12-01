import {test} from 'node:test';
import assert from 'node:assert/strict';
import {syncValidatedCatalog} from './catalog-sync.ts';
import {createMockCatalogStore} from './supabase-catalog-store.ts';
import type {ToolDefinition} from './manifest.ts';
for(const ambiguous of [false,true])test('partial failure and safe rerun '+ambiguous,async()=>{
 const definitions:ToolDefinition[]=['a','b','c'].map(id=>({id,name:id,mode:'offline',contractVersion:1,registration:{categoryId:'converter',defaultAccess:'member',defaultActive:false}}));
 const rows=new Map<string,Record<string,unknown>>();let fail=true;const posts:string[]=[];
 const store=createMockCatalogStore(async(input,init)=>{
  const url=new URL(String(input));const filter=url.searchParams.get('id');
  if(init?.method==='POST'){
   const row:Record<string,unknown>=JSON.parse(String(init.body));const id=String(row.id);posts.push(id);
   if(id==='b'&&fail){if(ambiguous)throw Object.assign(new Error('fixture'),{name:'TimeoutError'});return Response.json({code:'23503'},{status:409});}
   assert.ok(!rows.has(id));rows.set(id,row);return Response.json([row]);
  }
  assert.equal(init?.method,'GET');
  if(ambiguous&&fail&&filter==='eq.b')throw new Error('fixture');
  const data=url.pathname.endsWith('/categories')?[{id:'converter',active:true}]:[...rows.values()];
  return Response.json(data.filter(r=>!filter||(filter.startsWith('gt.')?String(r.id)>filter.slice(3):r.id===filter.slice(3))));
 },async()=>{},()=>0);
 const first=await syncValidatedCatalog(store,definitions,[],true);
 assert.deepEqual(first.inserted,['a']);assert.deepEqual(first.failed,ambiguous?[]:['b']);assert.deepEqual(first.uncertain,ambiguous?['b']:[]);assert.deepEqual(first.notAttempted,['c']);assert.deepEqual(first.existing,[]);assert.deepEqual(first.concurrent,[]);
 assert.deepEqual(posts,['a','b']);const before=structuredClone(rows.get('a'));fail=false;
 const second=await syncValidatedCatalog(store,definitions,[],true);
 assert.deepEqual(second.existing,['a']);assert.deepEqual(second.inserted,['b','c']);assert.deepEqual(second.blockers,[]);assert.deepEqual(second.notAttempted,[]);assert.deepEqual(rows.get('a'),before);assert.equal(rows.size,3);
});
