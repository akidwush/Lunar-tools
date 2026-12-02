import {test} from 'node:test';
import assert from 'node:assert/strict';
import {syncCatalog} from '../../scripts/catalog-sync.ts';
import {createMockCatalogStore} from './supabase-catalog-store.ts';
for(const count of [2,10,50])test('concurrent registration: '+count+' independent instances',async()=>{
 const rows=new Map<string,Record<string,unknown>>();
 let arrivals=0,posts=0,conflicts=0;
 let release:()=>void=()=>{};
 const barrier=new Promise<void>(resolve=>{release=resolve});
 const request:typeof fetch=async(input,init)=>{
  const url=new URL(String(input));const method=init?.method;
  assert.ok(method==='GET'||method==='POST');
  assert.ok(!new Headers(init?.headers).get('prefer')?.includes('merge-duplicates'));
  if(method==='POST'){
   posts++;if(++arrivals===count)release();await barrier;
   const row:Record<string,unknown>=JSON.parse(String(init?.body));
   assert.ok(row.id==='auto-trace'||row.id==='image-upscale'||row.id==='image-hd-enhancer-v4');
   if(rows.has(String(row.id))){conflicts++;return Response.json({code:'23505'},{status:409});}
   rows.set(String(row.id),row);return Response.json([row]);
  }
  const filter=url.searchParams.get('id');
  const data=url.pathname.endsWith('/categories')?[{id:'converter',active:true},{id:'tools',active:true}]:[...rows.values()].sort((left,right)=>String(left.id).localeCompare(String(right.id)));
  return Response.json(data.filter(r=>!filter||(filter.startsWith('gt.')?String(r.id)>filter.slice(3):r.id===filter.slice(3))));
 };
 const stores=Array.from({length:count},()=>createMockCatalogStore(request));
 const results=await Promise.all(stores.map(s=>syncCatalog(s,true)));
 assert.equal(rows.size,3);assert.equal(posts,count*3);assert.equal(conflicts,(count-1)*3);
 assert.equal(results.flatMap(r=>r.inserted).length,3);
 assert.equal(results.flatMap(r=>r.concurrent).length,(count-1)*3);
 assert.ok(results.every(r=>!r.blockers.length));
 const row=rows.get('auto-trace');assert.ok(row);
 Object.assign(row,{name:'Custom',access_policy:'vvip',active:true,maintenance:true,maintenance_message:'Custom',sort_order:42,version:7,updated_at:'2026-01-01T00:00:00Z'});
 const before=structuredClone(row);
 await Promise.all(stores.map(s=>syncCatalog(s,true)));
 assert.deepEqual(rows.get('auto-trace'),before);assert.equal(posts,count*3);
});
