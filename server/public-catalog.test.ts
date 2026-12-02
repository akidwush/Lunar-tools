import test from 'node:test';
import assert from 'node:assert/strict';
import {publicCatalog} from './public-catalog.ts';
import {implementedTools} from './tools/manifest.ts';
import {previewEntries} from './preview-catalog.ts';

const categories=[...new Set(implementedTools.map(t=>t.registration.categoryId))].map(id=>({id,active:true}));
const roles=['guest','member','vvip','suspended'];
test('every registered active tool has identical public visibility across roles and access policies',()=>{
 for(const access_policy of ['guest','member','vvip']){
  for(const maintenance of [false,true]){
   const rows=implementedTools.map(t=>({id:t.id,category_id:t.registration.categoryId,active:true,maintenance,access_policy}));
   const expected=rows.map(t=>t.id);
   for(const role of roles){
    const result=publicCatalog(role,categories,rows);
    assert.deepEqual(result.tools.map(t=>t.id),expected);
    const allowed=!maintenance&&role!=='suspended'&&(access_policy==='guest'||role==='vvip'||(access_policy==='member'&&role==='member'));
    assert.ok(result.tools.every(t=>t.allowed===allowed));
   }
   for(const role of roles){
    assert.deepEqual(publicCatalog(role,categories,rows.map(t=>({...t,active:false}))).tools,[]);
    assert.deepEqual(publicCatalog(role,categories.map(c=>({...c,active:false})),rows).tools,[]);
    assert.deepEqual(publicCatalog(role,categories,[{...rows[0],id:'unregistered-fixture'}]).tools,[]);
   }
  }
 }
});
test('preview projections are equally visible without granting guest execution',()=>{
 const rows=previewEntries([],categories);
 assert.equal(rows.length,implementedTools.length);
 for(const role of roles)assert.deepEqual(publicCatalog(role,categories,rows).tools.map(t=>t.id),rows.map(t=>t.id));
 assert.ok(publicCatalog('guest',categories,rows).tools.every(t=>!t.allowed));
});
