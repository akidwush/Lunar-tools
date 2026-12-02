import {test} from 'node:test';
import assert from 'node:assert/strict';
import {syncCatalog} from '../../scripts/catalog-sync.ts';
import {createMockCatalogStore,createSupabaseCatalogStore} from './supabase-catalog-store.ts';
import {implementedTools} from './manifest.ts';
const definition=implementedTools[0];
const existing={id:definition.id,name:'Custom Auto Trace',category_id:'tools',access_policy:'vvip',active:true,maintenance:true,maintenance_message:'Custom maintenance',sort_order:42,version:7,updated_at:'2026-01-01T00:00:00Z'};
const expected={id:definition.id,name:definition.name,category_id:definition.registration.categoryId,active:false,access_policy:'member',maintenance:false,maintenance_message:'',sort_order:0,version:1};
const expectedRows=implementedTools.map(t=>({...expected,id:t.id,name:t.name,category_id:t.registration.categoryId}));
const ids=implementedTools.map(t=>t.id);
function fixture(initial:Record<string,unknown>[]=[]){
 const rows=structuredClone(initial);
 const calls:{method:string;path:string;prefer:string|null;body:unknown}[]=[];
 const store=createMockCatalogStore(async(input,init)=>{
  const url=new URL(String(input));const method=init?.method||'GET';
  const prefer=new Headers(init?.headers).get('prefer');
  const body:unknown=init?.body?JSON.parse(String(init.body)):null;
  calls.push({method,path:url.pathname,prefer,body});
  assert.ok(!prefer?.includes('merge-duplicates'));
  assert.ok(['GET','POST'].includes(method));
  if(method==='POST'){
   assert.equal(url.pathname,'/rest/v1/tools');const target=expectedRows.find(row=>body&&typeof body==='object'&&'id' in body&&row.id===body.id);assert.ok(target);assert.deepEqual(body,target);
   if(rows.some(r=>r.id===target.id))return Response.json({code:'23505'},{status:409});
   const inserted={...target,updated_at:'2026-01-02T00:00:00Z'};rows.push(inserted);return Response.json([inserted]);
  }
  const source=url.pathname.endsWith('/categories')?[{id:'converter',active:true},{id:'tools',active:true}]:[...rows].sort((left,right)=>String(left.id).localeCompare(String(right.id)));
  const filter=url.searchParams.get('id');
  return Response.json(source.filter(r=>!filter||(filter.startsWith('gt.')?String(r.id)>filter.slice(3):r.id===filter.slice(3))));
 });
 return {rows,calls,store};
}
test('existing admin configuration remains byte-for-byte unchanged across three syncs',async()=>{
 const f=fixture([existing,...expectedRows.slice(1)]);const before=JSON.stringify(f.rows);
 for(let i=0;i<3;i++){const result=await syncCatalog(f.store,true);assert.deepEqual(result.existing,[...ids].sort());assert.deepEqual(result.blockers,[]);assert.deepEqual(result.inserted,[]);}
 assert.equal(JSON.stringify(f.rows),before);assert.equal(f.calls.length,12);assert.ok(f.calls.every(c=>c.method==='GET'));
});
test('three syncs register exactly once with manifest defaults and no manual timestamp',async()=>{
 const f=fixture();const dry=await syncCatalog(f.store);assert.deepEqual(dry.pending,ids);assert.ok(f.calls.every(c=>c.method==='GET'));
 const first=await syncCatalog(f.store,true);assert.deepEqual(first.inserted,ids);assert.deepEqual(first.blockers,[]);
 const before=structuredClone(f.rows);
 for(let i=0;i<2;i++){const result=await syncCatalog(f.store,true);assert.deepEqual(result.inserted,[]);assert.deepEqual(result.existing,[...ids].sort());assert.deepEqual(result.blockers,[]);}
 assert.deepEqual(f.rows,before);assert.equal(f.rows.length,ids.length);
 const writes=f.calls.filter(c=>c.method!=='GET');assert.equal(writes.length,ids.length);assert.deepEqual(writes,expectedRows.map(body=>({method:'POST',path:'/rest/v1/tools',prefer:'return=representation',body})));
});
test('duplicate reconciliation confirms existing row without changing any admin field',async()=>{
 const f=fixture([existing]);const before=structuredClone(f.rows);
 assert.equal(await f.store.insert({...expected,active:false,access_policy:'member',maintenance:false,maintenance_message:'',sort_order:0,version:1}),'existing');
 assert.deepEqual(f.rows,before);assert.deepEqual(f.calls.map(c=>c.method),['POST','GET']);
});
test('production adapter refuses registration',async()=>{
 await assert.rejects(createSupabaseCatalogStore().insert({...expected,active:false,access_policy:'member',maintenance:false,maintenance_message:'',sort_order:0,version:1}),{code:'PRODUCTION_WRITE_BLOCKED'});
});
