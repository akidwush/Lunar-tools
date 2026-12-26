import {implementedTools} from './manifest.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {syncCatalog} from '../../scripts/catalog-sync.ts';
import {createMockCatalogStore,createSupabaseCatalogStore} from './supabase-catalog-store.ts';
import type {CatalogStore,NewTool} from './catalog-sync.ts';
test('default dry-run performs only GET and reports registration plan',async()=>{
 const methods:string[]=[];
 const store=createMockCatalogStore(async(input,init)=>{
 methods.push(String(init?.method));const url=new URL(String(input));
 return Response.json(url.searchParams.has('id')?[]:url.pathname.endsWith('/categories')?[{id:'converter',active:true},{id:'eksternal',active:true},{id:'tools',active:true}]:[]);
 });
 const result=await syncCatalog(store);
 assert.equal(result.mode,'dry-run');assert.deepEqual(result.pending,implementedTools.map(t=>t.id));assert.deepEqual(result.blockers,[]);assert.ok(methods.length>0);assert.ok(methods.every(m=>m==='GET'));
});
test('read failure prevents every insert',async()=>{
 let writes=0;const store:CatalogStore={read:async()=>{throw Error('fixture read failure')},insert:async()=>{writes++;return 'inserted'}};
 await assert.rejects(syncCatalog(store,true));assert.equal(writes,0);
});
test('duplicate snapshot identities block apply',async()=>{
 let writes=0;const store:CatalogStore={read:async()=>({categories:['converter','converter'],tools:[]}),insert:async()=>{writes++;return 'inserted'}};
 await assert.rejects(syncCatalog(store,true),{code:'INVALID_CATALOG_RESPONSE'});assert.equal(writes,0);
});
test('orphaned catalog row blocks apply',async()=>{
 let writes=0;const store:CatalogStore={read:async()=>({categories:['converter'],tools:[{id:'orphan',category_id:'converter'}]}),insert:async()=>{writes++;return 'inserted'}};
 const result=await syncCatalog(store,true);assert.deepEqual(result.orphaned,['orphan']);assert.ok(result.blockers.includes('orphan:CATALOG_ORPHAN'));assert.equal(writes,0);
});
test('production guard rejects before configuration or transport',async()=>{
 const row:NewTool={id:'auto-trace',name:'Auto Trace',category_id:'converter',active:false,access_policy:'member',maintenance:false,maintenance_message:'',sort_order:0,version:1};
 await assert.rejects(createSupabaseCatalogStore().insert(row),{code:'PRODUCTION_WRITE_BLOCKED'});
});
